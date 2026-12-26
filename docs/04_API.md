# API contract (base /api/v1)

All calls send: `Authorization: Bearer <Firebase ID token>` (except the WhatsApp webhook, which is verified by Meta's signature).
Money is integer paise (270000 = Rs 2,700). Times are ISO 8601 with offset, returned in Asia/Kolkata (`2027-06-20T06:00:00+05:30`).

## Changes in v2 (2026-12-26), agreed with the backend
- New optional fields on `POST /bookings` (`hours`, `days`, `tool_kind`, `wait_list`) and `GET /availability` (`field_id`, `days`, `tool_kind`).
- New endpoints: `GET /services`, `POST /uploads`, `GET /uploads/{name}`, `POST /bills/{id}/remind`, `GET /payments`,
  `POST /jobs/{booking_id}/waive-stuck`, `POST /chat/simulate`. `GET /dashboard/export` only if time allows.
- Roles: manager can also do tool rentals; owner can view farmers, bills and payments.
- One error format for every error (see Errors).
- Harvester bookings return a straw reaper suggestion. Breakdowns return the waiting farmers.
- Full sample JSON for every endpoint: `docs/10_API_SAMPLES.md` (by hour 3).

## Endpoints

| Method and path | Purpose | Roles |
|---|---|---|
| GET /me | Current user and role | any signed in |
| GET /villages, GET /resources, GET /services | Dropdown lists; services include rates | any signed in |
| GET /farmers?q= | Search | owner, manager, staff |
| GET /farmers/{id} | Farmer, fields, booking and bill history | owner, manager, staff |
| POST /farmers | Add farmer | manager, staff |
| POST /fields | Save field (area, unit = acre or bigha) | manager, staff |
| GET /availability?service=&date=&village_id=&hours=&field_id=&days=&tool_kind= | Free slots | manager, staff |
| POST /bookings | Create (or add to the waiting queue) | manager, staff |
| PATCH /bookings/{id} | Reschedule, cancel, priority (reason required for cancel and priority) | manager |
| GET /schedule?date= | Day view by machine and operator, plus the waiting queue | manager, staff, operator (own jobs only) |
| POST /jobs/{booking_id}/location | Operator GPS check-in just before starting (`stage=arriving`) or at start | operator (own job) |
| POST /jobs/{booking_id}/start | Start meter reading (plus optional GPS `lat`, `lng`) | operator (own job) |
| POST /jobs/{booking_id}/complete | End meter, acres, photo_url, stuck minutes | operator (own job) |
| POST /jobs/{booking_id}/confirm | Farmer confirms on operator's screen; bill is created | operator (own job) |
| POST /jobs/{booking_id}/waive-stuck | Waive stuck time from the bill (reason required, audited) | manager |
| POST /uploads | Upload a field photo (multipart, field `file`) | operator, manager, staff |
| GET /uploads/{name} | View an uploaded photo | any signed in |
| POST /diesel | Diesel fill | operator, manager |
| POST /breakdowns | Report breakdown; returns waiting farmers who get a message | operator, manager |
| POST /tools/{booking_id}/out, /in | Tool rental check-out / check-in | staff, manager |
| GET /bills?status=, GET /bills/{id} | Bills (`status` = unpaid, part_paid, paid) | owner, manager, staff |
| POST /bills/{id}/remind | Queue a WhatsApp due reminder to the farmer | manager, staff |
| GET /payments?from=&to=&bill_id= | Payment list | owner, manager, staff |
| POST /payments | Record payment (cash or upi) | manager, staff |
| POST /payments/{id}/reverse | Reverse a payment (reason required; original row is never edited or deleted) | manager |
| GET /dashboard?range=today,week,season | Numbers | owner, manager |
| GET /dashboard/export?range= | CSV (only if time allows) | owner, manager |
| GET /inbox | Chat, handover, missed-call and lead requests | manager, staff |
| POST /chat/simulate | Web chat simulator: send a message as a farmer's phone | manager |
| GET, POST /webhook/whatsapp (no /api/v1 prefix) | Meta verify challenge; incoming messages | Meta signature only |

## Booking request fields
| Field | Required | Notes |
|---|---|---|
| farmer_id | yes | |
| service | yes | rotavator, seed_drill, harvester, straw_reaper, small_tool |
| start_at | yes | |
| field_id | yes, except small_tool | Area for acre services comes from the field |
| hours | rotavator only | Planned hours; the bill uses the meter |
| days, tool_kind | small_tool only | tool_kind = sprayer or water_pump |
| wait_list | no | true = save as `pending` in the queue without reserving machines |

The client never sends a price, resource or user id; the backend chooses resources and computes the estimate.

## Example
POST /bookings
```json
{"farmer_id": 12, "field_id": 30, "service": "seed_drill", "start_at": "2027-06-20T06:00:00+05:30"}
```
201
```json
{"id": 101, "status": "confirmed", "estimate_paise": 270000, "resources": ["Tractor 3", "Seed Drill 2", "Ramesh"],
 "suggestion": null}
```
For a harvester booking, `suggestion` is
`{"service": "straw_reaper", "message": "Book a straw reaper after harvest?", "next_free": "2027-06-20T13:00:00+05:30"}`.

409
```json
{"error": "slot_taken", "message": "Tractor 3 is already booked", "next_free": "2027-06-20T11:30:00+05:30"}
```

## Errors
Every error has the same shape: `{"error": "<code>", "message": "<text>"}`, plus extra fields where useful.

| HTTP | error | When |
|---|---|---|
| 400 | bad_request | Rule broken (e.g. end meter below start, payment above balance) |
| 401 | invalid_token | Missing, expired or revoked token |
| 403 | not_registered | Valid token but no active user row |
| 403 | forbidden | Role or ownership not allowed |
| 404 | not_found | |
| 409 | slot_taken | Clash; includes `next_free` |
| 413 | file_too_large | Upload above 5 MB |
| 415 | unsupported_file | Upload not JPEG, PNG or WebP |
| 422 | validation_error | Bad input; includes `fields: [{"field": "...", "message": "..."}]` |

## Billing rules
- Rotavator: (meter_end - meter_start) x hourly rate. Stuck minutes are shown on the job and the bill.
  A manager may waive stuck time (reason saved in audit_log); the bill then gets a minus line for those minutes.
- Seed drill, harvester, straw reaper: confirmed acres x acre rate
- Tools: days x 300; late days (Rs 300 each) shown as a separate line. Deposits are tracked separately from dues (`held`) until check-in, then settled against the bill; refund = deposit - damage - unpaid charges, not below 0 (balance becomes a due)
- Payments are append-only: payment records are never edited or deleted; corrections are made with a reversal entry (manager only, reason required, audited)
- Group rate overrides the standard rate. No GST.
- Each job adds its meter hours to the machine's engine_hours.

## Uploads
- JPEG, PNG or WebP only (checked by file content, not just the name), max 5 MB.
- `GET /uploads/{name}` needs the Bearer token, so a plain `<img src>` will not work: fetch with the header and show a blob URL.

Sample payloads: see `docs/10_API_SAMPLES.md` (all endpoints) and Project_Guide.md.
