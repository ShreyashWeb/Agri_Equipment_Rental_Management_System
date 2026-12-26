# Dharti Agri Rentals: Project Guide

## 1. The project
Dharti hires farm machines to about 1,200 small farmers in 40 villages near Indore.
It has 8 tractors, 5 seed drills, 2 combine harvesters, 2 straw reapers, small tools and 10 operators.
Today it runs on phone calls, a diary and a credit book. We are building one system for
booking, scheduling, field work, billing, payments and the owner's numbers.

| Problem today | Our answer |
|---|---|
| Requests get forgotten | Every request is saved; Hindi confirmation |
| Same machine promised twice | Database blocks overlapping bookings |
| Fights over bigha and hours | Field saved in acres; meter, photo, farmer confirmation |
| Diesel goes missing | Every fill logged against machine and job |
| Late or damaged tools | Check-out / check-in, late fee, deposit refund |
| Dues lost in the khata | Clear bills, reminders, dues by village |
| No idea which machine earns | Owner dashboard |

## 2. Team
| Who | Builds |
|---|---|
| Me | Backend, database, login checks, WhatsApp, AI agent |
| You | Whole frontend; design and structure are your choice |

## 3. Architecture
```
  Office / Owner / Operator                 Farmer
          |                                    |
          v                                    v
   Next.js website                      WhatsApp Cloud API
          |  REST + Firebase token             |  webhook
          v                                    v
  +------------------- FastAPI backend ---------------------+
  | auth | farmers | bookings | jobs | billing | tools      |
  | maintenance | dashboard | chat  <--> Gemini API         |
  +---------------------------+-----------------------------+
                              |
                     PostgreSQL database
          Outside services: Groq Whisper, OSRM, Open-Meteo
```
- The frontend talks only to FastAPI (and Firebase for login).
- Prices, availability and bills are calculated in the backend.
- The AI only understands messages and calls backend functions.

## 4. Tech stack
| Part | Technology |
|---|---|
| Frontend | Next.js |
| Backend | Python, FastAPI |
| Database | PostgreSQL |
| Login | Firebase Authentication |
| AI | Gemini API, Groq Whisper as voice backup |
| Farmer chat | WhatsApp Cloud API (test number) |
| Maps / weather | Leaflet, OSRM demo server, Open-Meteo |

## 5. Main flows
**Booking:** WhatsApp or call -> farmer, field, service, date -> free slot check (travel time included)
-> farmer confirms -> booking saved -> Hindi message. No free slot: show the next free one, or add to the
waiting queue (first come, first served; a manager can change priority with a reason).
Every harvester booking suggests a straw reaper booking after it.

**Field job:** operator opens today's job -> start meter -> work -> end meter, acres, stuck minutes, photo, diesel
-> farmer confirms on operator's phone -> bill is created -> machine engine hours updated.
Stuck minutes are shown on the job and the bill; a manager may waive them, with a reason.

**Breakdown:** operator or manager reports it -> machine marked broken -> list of waiting farmers
-> a message is queued to each of them.

**Payment:** bill -> cash or UPI, full or part -> remaining amount is a due -> reminder. Payment records are never edited or deleted; mistakes are fixed with a reversal entry.

**Small tool:** check out with deposit (held separately from dues until check-in) -> check in with condition -> late fee and damage -> deposit settled and refund.

**Login:** Firebase sign-in -> ID token sent to backend -> backend finds the role -> allowed screens.

## 6. Roles
| Screen | Owner | Manager | Staff | Operator |
|---|---|---|---|---|
| Dashboard | yes | yes | | |
| Farmers | view | yes | yes | |
| Booking | | yes | yes | |
| Schedule | | yes | yes | own jobs |
| Jobs, diesel | | diesel, waive stuck time | | yes |
| Tool rentals | | yes | yes | |
| Bills | view | yes | yes | |
| Payments | view | yes | yes | |
| Inbox | | yes | yes | |
| Chat simulator | | yes | | |

Full role table: docs/05_AUTH.md.

## 7. Services
| Code | Service | Rate |
|---|---|---|
| rotavator | Tractor + Rotavator | Rs 1,000 / hour |
| seed_drill | Seed Drill | Rs 900 / acre |
| harvester | Combine Harvester | Rs 2,000 / acre |
| small_tool | Sprayer, water pump | Rs 300 / day, Rs 1,000 deposit |
| straw_reaper | Tractor + Straw reaper | per acre, set by the office (sample value in seed data) |

No GST. Money comes from the API in paise (270000 = Rs 2,700).
Booking status: pending, confirmed, in_progress, completed, cancelled.
Times look like 2027-06-20T06:00:00+05:30.

## 8. Data (simple view)
village -> farmer -> field -> booking -> job record -> bill -> payments.
A booking reserves resources: tractor, implement or harvester, and operator.

## 9. API
Base: http://localhost:8000/api/v1. Header: `Authorization: Bearer <Firebase ID token>`

| Method and path | Purpose |
|---|---|
| GET /me | Name and role |
| GET /villages, GET /resources, GET /services | Dropdown lists, rates |
| GET, POST /farmers, GET /farmers/{id} | Search, add, history |
| POST /fields | Add field (acre or bigha) |
| GET /availability?service=&date=&village_id=&hours=&field_id=&days=&tool_kind= | Free slots |
| POST /bookings, PATCH /bookings/{id} | Create or queue, change |
| GET /schedule?date= | Calendar and waiting queue |
| POST /jobs/{booking_id}/start, /complete, /confirm, /waive-stuck | Field work |
| POST /uploads, GET /uploads/{name} | Field photos (login needed to view) |
| POST /diesel, POST /breakdowns | Operator entries |
| POST /tools/{booking_id}/out, /in | Tool rental |
| GET /bills?status=, GET /bills/{id}, POST /bills/{id}/remind | Bills, due reminder |
| GET /payments, POST /payments | Money |
| GET /dashboard?range=today, week or season | Owner numbers |
| GET /inbox, POST /chat/simulate | Requests inbox, web chat simulator (manager) |

The contract with roles and rules is docs/04_API.md. Every error looks like
`{"error": "<code>", "message": "<text>"}`. Full sample JSON for all endpoints: docs/10_API_SAMPLES.md.

Sample data for mocking:
```json
// GET /me
{"id": 1, "name": "Asha", "role": "manager"}

// GET /farmers?q=ram
[{"id": 12, "name": "Ramlal", "phone": "9000000001", "village": "Sample Village",
  "fields": [{"id": 30, "label": "Home field", "area_acres": 3.0, "crop": "soybean"}]}]

// GET /availability
{"slots": [{"start_at": "2027-06-20T06:00:00+05:30", "end_at": "2027-06-20T09:00:00+05:30"}]}

// POST /bookings (request)
{"farmer_id": 12, "field_id": 30, "service": "seed_drill", "start_at": "2027-06-20T06:00:00+05:30"}
// 201
{"id": 101, "status": "confirmed", "estimate_paise": 270000, "resources": ["Tractor 3", "Seed Drill 2", "Ramesh"],
 "suggestion": null}
// 409
{"error": "slot_taken", "message": "Tractor 3 is already booked", "next_free": "2027-06-20T11:30:00+05:30"}

// GET /bills/501
{"id": 501, "farmer": "Ramlal", "stuck_minutes": 0, "lines": [{"text": "Seed drill, 3 acres", "amount_paise": 270000}],
 "total_paise": 270000, "paid_paise": 100000, "due_paise": 170000, "status": "part_paid"}

// GET /dashboard?range=week
{"income_paise": 8500000, "running_cost_paise": 2100000,
 "machines": [{"name": "Tractor 3", "income_paise": 1200000, "cost_paise": 300000, "busy_percent": 62}],
 "dues_by_village": [{"village": "Sample Village", "due_paise": 450000}]}
```

## 10. Frontend must have
Login, farmers, booking, schedule with queue, operator screen (phone, Hindi labels),
tool rentals, bills and payments, dashboard. Details are in Frontend_Requirements.md.

## 11. Working together
- Use mock data first; do not wait for the backend.
- Tell each other before changing any field name.
- Sample JSON for every endpoint by hour 3 (docs/10_API_SAMPLES.md).
- Connect login and one booking by hour 9.
- Keep keys in env files, never in Git.

## 12. Demo story
Farmer sends a Hindi WhatsApp message -> booking -> double booking refused -> operator completes
the job -> bill and part payment -> owner dashboard shows income and dues.
