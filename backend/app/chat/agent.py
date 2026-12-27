"""Gemini Interactions API booking assistant + WhatsApp message orchestration."""
import base64
import json
import logging
import re
from typing import Any

from google import genai
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.chat.tools import TOOL_DECLARATIONS, execute_tool
from app.chat.voice import transcribe_with_groq
from app.config import get_settings
from app.models.activity import ChatMessage, ChatSession, InboxItem
from app.models.core import Farmer
from app.timeutil import ist_iso, now_utc

log = logging.getLogger("dharti.agent")

SYSTEM_PROMPT = (
    "You are the booking assistant of Dharti Agri Rentals. Reply in the farmer's language "
    "(Hindi, Hinglish, or English), in short simple sentences. Collect service, field, area or hours/days, and date. "
    "Use ONLY tool results for prices, availability, bookings, and dues — never guess a price or slot. "
    "Repeat the details and price and ask for explicit confirmation (e.g. 'haan') before calling create_booking "
    "with confirmed=true. You can only access the current verified farmer's own records. "
    "If unsure or if the farmer asks for something outside booking/dues, say so and call handover_to_office."
)

UNKNOWN_FARMER_REPLY = (
    "नमस्ते! आपका नंबर हमारे रिकॉर्ड में नहीं है। हमने आपका संदेश ऑफिस को भेज दिया है, वे जल्द संपर्क करेंगे।\n"
    "आप खुद भी 30 सेकंड में पंजीकरण कर सकते हैं: {register_url}"
)
AI_ERROR_REPLY = (
    "माफ कीजिए, अभी ऑटोमेटिक सेवा में दिक्कत है। आपका संदेश ऑफिस इनबॉक्स में सेव हो गया है, स्टाफ जल्द संपर्क करेगा।"
)


def normalize_phone(raw: str) -> tuple[str, str]:
    """Return (digits_only, last_10_digits)."""
    digits = re.sub(r"\D+", "", raw or "")
    last10 = digits[-10:] if len(digits) >= 10 else digits
    return digits, last10


def find_farmer_by_phone(db: Session, raw_phone: str) -> Farmer | None:
    digits, last10 = normalize_phone(raw_phone)
    if not digits:
        return None
    return db.scalar(
        select(Farmer)
        .options(selectinload(Farmer.village), selectinload(Farmer.fields))
        .where(or_(Farmer.whatsapp_number == digits, Farmer.phone == last10))
    )


def _farmer_context_prompt(farmer: Farmer) -> str:
    fields_desc = ", ".join(
        f"id={f.id} '{f.label}' ({float(f.area_acres)} acres, crop={f.crop or 'none'})"
        for f in farmer.fields
    ) or "no fields saved yet"
    return (
        f"{SYSTEM_PROMPT}\n\n"
        f"Current IST time: {ist_iso(now_utc())}\n"
        f"Verified farmer: name={farmer.name}, village={farmer.village.name if farmer.village else 'unknown'}, "
        f"fields=[{fields_desc}]."
    )


def call_gemini_interaction(
    *,
    model: str,
    api_key: str,
    system_instruction: str,
    input_payload: Any,
    tools: list[dict[str, Any]],
    previous_interaction_id: str | None = None,
) -> Any:
    """Thin wrapper around google-genai Interactions API so tests can mock it cleanly."""
    client = genai.Client(api_key=api_key)
    kwargs: dict[str, Any] = {
        "model": model,
        "system_instruction": system_instruction,
        "input": input_payload,
        "tools": tools,
    }
    if previous_interaction_id:
        kwargs["previous_interaction_id"] = previous_interaction_id
    return client.interactions.create(**kwargs)


def _extract_function_calls(interaction: Any) -> list[Any]:
    steps = getattr(interaction, "steps", None) or []
    return [s for s in steps if getattr(s, "type", None) == "function_call"]


def _run_agent_loop(
    db: Session,
    *,
    farmer: Farmer,
    input_payload: Any,
    previous_interaction_id: str | None,
) -> tuple[str, str | None, int | None]:
    """Run Gemini function calling loop (up to 5 rounds). Returns (reply_text, interaction_id, booking_id)."""
    settings = get_settings()
    if not settings.gemini_api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured")

    model = settings.gemini_model or "gemini-helium"
    sys_prompt = _farmer_context_prompt(farmer)
    created_booking_id: int | None = None

    interaction = call_gemini_interaction(
        model=model,
        api_key=settings.gemini_api_key,
        system_instruction=sys_prompt,
        input_payload=input_payload,
        tools=TOOL_DECLARATIONS,
        previous_interaction_id=previous_interaction_id,
    )

    for _ in range(5):
        calls = _extract_function_calls(interaction)
        if not calls:
            break

        tool_results: list[dict[str, Any]] = []
        for fc in calls:
            args = getattr(fc, "arguments", None) or {}
            if isinstance(args, str):
                args = json.loads(args)
            res_dict, b_id = execute_tool(db, farmer=farmer, name=fc.name, arguments=args)
            if b_id is not None:
                created_booking_id = b_id
            tool_results.append(
                {
                    "type": "function_result",
                    "name": fc.name,
                    "call_id": fc.id,
                    "result": [{"type": "text", "text": json.dumps(res_dict, ensure_ascii=False)}],
                }
            )

        interaction = call_gemini_interaction(
            model=model,
            api_key=settings.gemini_api_key,
            system_instruction=sys_prompt,
            input_payload=tool_results,
            tools=TOOL_DECLARATIONS,
            previous_interaction_id=getattr(interaction, "id", None),
        )

    reply = (getattr(interaction, "output_text", None) or "").strip()
    if not reply:
        reply = "जी, कृपया थोड़ा और बताइए — आपको कौन सी मशीन और किस तारीख को चाहिए?"
    return reply, getattr(interaction, "id", None), created_booking_id


def handle_incoming_message(
    db: Session,
    *,
    phone: str,
    text: str | None = None,
    audio_bytes: bytes | None = None,
    mime_type: str = "audio/ogg",
    wa_message_id: str | None = None,
) -> dict[str, Any]:
    """Handle one incoming farmer message (WhatsApp or manager simulator).

    Returns {"duplicate": bool, "reply": str | None, "farmer_id": int | None, "booking_id": int | None}.
    """
    digits, _ = normalize_phone(phone)
    kind = "audio" if audio_bytes is not None else "text"

    # 1. Deduplicate by wa_message_id so retries can never book twice (06_AI_AGENT.md)
    if wa_message_id:
        existing = db.scalar(select(ChatMessage).where(ChatMessage.wa_message_id == wa_message_id))
        if existing is not None:
            return {"duplicate": True, "reply": None, "farmer_id": existing.farmer_id, "booking_id": None}

    farmer = find_farmer_by_phone(db, digits)
    incoming_text = (text or "").strip()

    # Record incoming message (catching concurrent duplicate wa_message_id race)
    in_msg = ChatMessage(
        wa_message_id=wa_message_id,
        phone=digits,
        farmer_id=farmer.id if farmer else None,
        direction="in",
        kind=kind,
        text=incoming_text or ("[voice note]" if kind == "audio" else ""),
    )
    db.add(in_msg)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        return {"duplicate": True, "reply": None, "farmer_id": farmer.id if farmer else None, "booking_id": None}

    # 2. Unknown farmer -> save a lead for office verification (06_AI_AGENT.md)
    if farmer is None:
        lead_text = incoming_text
        if kind == "audio" and audio_bytes and not lead_text:
            try:
                lead_text = transcribe_with_groq(audio_bytes, mime_type)
            except Exception:
                lead_text = "[voice note from unknown number]"
        register_url = f"{get_settings().frontend_origin.rstrip('/')}/register-farmer"
        reply_text = UNKNOWN_FARMER_REPLY.format(register_url=register_url)
        db.add(InboxItem(kind="lead", farmer_id=None, phone=digits, text=lead_text, status="open"))
        db.add(ChatMessage(phone=digits, farmer_id=None, direction="out", kind="text", text=reply_text))
        db.commit()
        return {"duplicate": False, "reply": reply_text, "farmer_id": None, "booking_id": None}

    # 3. Load session for multi-turn context (previous_interaction_id)
    session_row = db.get(ChatSession, digits)
    prev_id = (session_row.draft or {}).get("previous_interaction_id") if session_row else None

    # 4. Run Gemini (multimodal audio first; fall back to Groq Whisper -> Gemini text; fall back to inbox on error)
    reply: str
    new_interaction_id: str | None = None
    booking_id: int | None = None

    try:
        if kind == "audio" and audio_bytes is not None:
            audio_input = [
                {
                    "type": "audio",
                    "data": base64.b64encode(audio_bytes).decode("ascii"),
                    "mime_type": mime_type,
                },
                {"type": "text", "text": "Understand the farmer's voice note and respond helpfully."},
            ]
            try:
                reply, new_interaction_id, booking_id = _run_agent_loop(
                    db, farmer=farmer, input_payload=audio_input, previous_interaction_id=prev_id
                )
            except Exception:
                # Backup: transcribe with Groq Whisper, then pass text to Gemini
                transcript = transcribe_with_groq(audio_bytes, mime_type)
                in_msg.text = transcript
                reply, new_interaction_id, booking_id = _run_agent_loop(
                    db, farmer=farmer, input_payload=transcript, previous_interaction_id=prev_id
                )
        else:
            reply, new_interaction_id, booking_id = _run_agent_loop(
                db, farmer=farmer, input_payload=incoming_text, previous_interaction_id=prev_id
            )
    except Exception as exc:
        log.warning("AI agent failed for phone %s: %s", digits, exc)
        db.add(
            InboxItem(
                kind="ai_error",
                farmer_id=farmer.id,
                phone=digits,
                text=incoming_text or "[voice note - AI error]",
                status="open",
            )
        )
        reply = AI_ERROR_REPLY

    # Save/update session context
    if new_interaction_id:
        if session_row is None:
            session_row = ChatSession(
                phone=digits,
                farmer_id=farmer.id,
                draft={"previous_interaction_id": new_interaction_id},
            )
            db.add(session_row)
        else:
            session_row.farmer_id = farmer.id
            session_row.draft = {**(session_row.draft or {}), "previous_interaction_id": new_interaction_id}
            session_row.updated_at = now_utc()

    db.add(ChatMessage(phone=digits, farmer_id=farmer.id, direction="out", kind="text", text=reply))
    db.commit()
    return {"duplicate": False, "reply": reply, "farmer_id": farmer.id, "booking_id": booking_id}
