"""M5: WhatsApp webhook signature & dedup, farmer isolation, Gemini tool loop, voice fallback, inbox, simulator auth."""
import hashlib
import hmac
import json
from types import SimpleNamespace

from sqlalchemy import select

from app.chat import agent, tools as chat_tools
from app.config import get_settings
from app.models import Bill, Booking, InboxItem
from tests.factories import ist, make_booking, make_farmer_with_field, make_resource, make_user


def _sign(body: bytes, secret: str) -> str:
    return "sha256=" + hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()


def _wa_text_payload(msg_id: str, phone: str, text: str) -> bytes:
    return json.dumps(
        {
            "entry": [
                {
                    "changes": [
                        {
                            "value": {
                                "messages": [
                                    {"id": msg_id, "from": phone, "type": "text", "text": {"body": text}}
                                ]
                            }
                        }
                    ]
                }
            ]
        }
    ).encode("utf-8")


def _wa_audio_payload(msg_id: str, phone: str, media_id: str) -> bytes:
    return json.dumps(
        {
            "entry": [
                {
                    "changes": [
                        {
                            "value": {
                                "messages": [
                                    {
                                        "id": msg_id,
                                        "from": phone,
                                        "type": "audio",
                                        "audio": {"id": media_id, "mime_type": "audio/ogg"},
                                    }
                                ]
                            }
                        }
                    ]
                }
            ]
        }
    ).encode("utf-8")


def test_whatsapp_webhook_verify_and_signature_check(client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "whatsapp_verify_token", "secret-verify-123")
    monkeypatch.setattr(settings, "whatsapp_app_secret", "app-secret-xyz")

    ok = client.get("/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=secret-verify-123&hub.challenge=998877")
    assert ok.status_code == 200 and ok.text == "998877"

    bad_verify = client.get("/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=998877")
    assert bad_verify.status_code == 403

    raw = _wa_text_payload("wamid.bad", "919000009999", "hi")
    # Missing signature -> 403
    assert client.post("/webhook/whatsapp", content=raw).status_code == 403
    # Wrong signature -> 403
    assert client.post(
        "/webhook/whatsapp",
        content=raw,
        headers={"X-Hub-Signature-256": _sign(raw, "wrong-secret")},
    ).status_code == 403


def test_unknown_farmer_creates_lead_and_deduplicates_message_id(client, db, auth_as, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "whatsapp_app_secret", "app-secret-xyz")
    sent: list[tuple[str, str]] = []
    monkeypatch.setattr("app.routers.chat.send_whatsapp_text", lambda to, body: sent.append((to, body)) or True)

    raw = _wa_text_payload("wamid.lead.1", "919999888877", "Kal tractor chahiye")
    sig = _sign(raw, "app-secret-xyz")

    r1 = client.post("/webhook/whatsapp", content=raw, headers={"X-Hub-Signature-256": sig})
    assert r1.status_code == 200 and r1.json()["processed"] == 1
    assert len(sent) == 1

    # Repeated delivery of the same wa_message_id is ignored!
    r2 = client.post("/webhook/whatsapp", content=raw, headers={"X-Hub-Signature-256": sig})
    assert r2.status_code == 200 and r2.json()["processed"] == 0
    assert len(sent) == 1

    leads = list(db.scalars(select(InboxItem).where(InboxItem.kind == "lead")))
    assert len(leads) == 1 and leads[0].phone == "919999888877"

    # Staff & manager can view inbox; operator & owner cannot
    staff = make_user(db, role="staff")
    op = make_user(db, role="operator")
    owner = make_user(db, role="owner")
    assert len(client.get("/api/v1/inbox", headers=auth_as(staff)).json()) == 1
    assert client.get("/api/v1/inbox", headers=auth_as(op, provider="password", email_verified=False)).status_code == 403
    assert client.get("/api/v1/inbox", headers=auth_as(owner)).status_code == 403


def test_farmer_cannot_read_another_farmers_dues(db):
    farmer_a, _ = make_farmer_with_field(db)
    farmer_b, _ = make_farmer_with_field(db)
    b = make_booking(db, ist(2027, 6, 20, 6), ist(2027, 6, 20, 9))
    b.farmer_id = farmer_b.id
    db.flush()
    db.add(Bill(farmer_id=farmer_b.id, booking_id=b.id, total_paise=270000, paid_paise=0, status="unpaid"))
    db.flush()

    # Even if an adversarial prompt passes farmer_b's id/phone in arguments, execute_tool ignores it and uses farmer_a
    res_a, _ = chat_tools.execute_tool(
        db, farmer=farmer_a, name="get_my_dues", arguments={"farmer_id": farmer_b.id, "phone": farmer_b.phone}
    )
    assert res_a["total_due_paise"] == 0 and res_a["unpaid_bills"] == []

    res_b, _ = chat_tools.execute_tool(db, farmer=farmer_b, name="get_my_dues", arguments={})
    assert res_b["total_due_paise"] == 270000


def test_agent_booking_requires_confirmation_and_uses_backend_pricing(client, db, auth_as, monkeypatch):
    make_resource(db, "tractor")
    make_resource(db, "implement", "seed_drill")
    make_resource(db, "operator")
    farmer, field = make_farmer_with_field(db)
    farmer.whatsapp_number = "919000001234"
    farmer.village.travel_minutes = 15
    db.flush()

    mgr = make_user(db, role="manager")
    staff = make_user(db, role="staff")
    monkeypatch.setattr(get_settings(), "gemini_api_key", "fake-key")

    # Staff cannot use /chat/simulate -> 403 (manager only!)
    assert client.post(
        "/api/v1/chat/simulate",
        json={"phone": farmer.whatsapp_number, "text": "hi"},
        headers=auth_as(staff),
    ).status_code == 403

    # Fake 3-step Gemini conversation: unconfirmed attempt -> blocked -> confirmed attempt -> booked!
    turns = iter([
        SimpleNamespace(
            id="int-1",
            steps=[
                SimpleNamespace(
                    type="function_call",
                    id="call-1",
                    name="create_booking",
                    arguments={
                        "service": "seed_drill",
                        "field_id": field.id,
                        "start_at": "2027-06-20T06:00:00+05:30",
                        "confirmed": False,
                    },
                )
            ],
            output_text=None,
        ),
        SimpleNamespace(
            id="int-2",
            steps=[
                SimpleNamespace(
                    type="function_call",
                    id="call-2",
                    name="create_booking",
                    arguments={
                        "service": "seed_drill",
                        "field_id": field.id,
                        "start_at": "2027-06-20T06:00:00+05:30",
                        "confirmed": True,
                    },
                )
            ],
            output_text=None,
        ),
        SimpleNamespace(
            id="int-3",
            steps=[],
            output_text="नमस्ते जी, आपकी सीड ड्रिल बुकिंग पक्की हो गई है। राशि ₹2,700।",
        ),
    ])
    captured_tool_results: list[dict] = []

    def _fake_gemini(**kwargs):
        inp = kwargs["input_payload"]
        if isinstance(inp, list) and inp and inp[0].get("type") == "function_result":
            captured_tool_results.append(json.loads(inp[0]["result"][0]["text"]))
        return next(turns)

    monkeypatch.setattr(agent, "call_gemini_interaction", _fake_gemini)

    resp = client.post(
        "/api/v1/chat/simulate",
        json={"phone": farmer.whatsapp_number, "text": "Haan kal subah 6 baje seed drill book kar do"},
        headers=auth_as(mgr),
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["farmer_id"] == farmer.id
    assert body["booking_id"] is not None
    assert "2,700" in body["reply"]

    # First call was rejected by confirmation guard; second succeeded with backend-computed 270000 paise
    assert captured_tool_results[0]["error"] == "confirmation_required"
    assert captured_tool_results[1]["estimate_paise"] == 270000

    booking = db.get(Booking, body["booking_id"])
    assert booking is not None and booking.channel == "whatsapp" and booking.estimate_paise == 270000


def test_gemini_failure_saves_to_inbox_and_voice_falls_back_to_groq(client, db, auth_as, monkeypatch):
    farmer, _ = make_farmer_with_field(db)
    farmer.whatsapp_number = "919000005678"
    db.flush()
    mgr = make_user(db, role="manager")
    settings = get_settings()
    monkeypatch.setattr(settings, "gemini_api_key", "fake-key")
    monkeypatch.setattr(settings, "whatsapp_app_secret", "app-secret-xyz")

    # 1. Gemini rate limit -> saved in inbox_items as ai_error
    def _boom(**kwargs):
        raise RuntimeError("429 Resource Exhausted")

    monkeypatch.setattr(agent, "call_gemini_interaction", _boom)
    sim = client.post(
        "/api/v1/chat/simulate",
        json={"phone": farmer.whatsapp_number, "text": "Mera bakaya kitna hai?"},
        headers=auth_as(mgr),
    )
    assert sim.status_code == 200
    assert "इनबॉक्स" in sim.json()["reply"]
    err_item = db.scalar(select(InboxItem).where(InboxItem.kind == "ai_error", InboxItem.farmer_id == farmer.id))
    assert err_item is not None and "bakaya" in (err_item.text or "")

    # 2. Voice note: Gemini audio fails -> Groq Whisper transcribes -> Gemini text succeeds
    monkeypatch.setattr("app.routers.chat.download_whatsapp_media", lambda mid: (b"OggS-audio", "audio/ogg"))
    monkeypatch.setattr("app.routers.chat.send_whatsapp_text", lambda to, body: True)
    monkeypatch.setattr(agent, "transcribe_with_groq", lambda data, mime: "Mera bakaya batao")

    def _fail_audio_succeed_text(**kwargs):
        if isinstance(kwargs["input_payload"], list):
            raise RuntimeError("audio unsupported")
        return SimpleNamespace(id="int-voice", steps=[], output_text="आपका कोई बकाया नहीं है।")

    monkeypatch.setattr(agent, "call_gemini_interaction", _fail_audio_succeed_text)
    raw = _wa_audio_payload("wamid.audio.1", farmer.whatsapp_number, "media-99")
    r = client.post(
        "/webhook/whatsapp",
        content=raw,
        headers={"X-Hub-Signature-256": _sign(raw, "app-secret-xyz")},
    )
    assert r.status_code == 200 and r.json()["processed"] == 1
