# API Sample JSON (v2)

Base URL: `http://localhost:8000/api/v1`
Header on every protected call: `Authorization: Bearer <Firebase ID token>`
All money is **integer paise** (`270000` = Rs 2,700). All timestamps are ISO 8601 in **Asia/Kolkata (`+05:30`)**.
All data below is dummy sample data.

---

## Health & Auth

### `GET /health` (no auth)
```json
{"status": "ok", "db": "ok", "time": "2027-06-20T09:15:00+05:30"}
```

### `GET /me`
```json
{"id": 1, "name": "Asha", "role": "manager", "email": "asha@example.com"}
```

---

## Reference Dropdowns

### `GET /villages`
```json
[
  {"id": 1, "name": "Sample Village", "district": "Indore", "acres_per_bigha": 0.625, "lat": 22.7512, "lng": 75.9014, "travel_minutes": 25},
  {"id": 2, "name": "Kheda", "district": "Indore", "acres_per_bigha": 0.625, "lat": 22.7801, "lng": 75.9420, "travel_minutes": 35}
]
```

### `GET /resources`
```json
[
  {"id": 1, "type": "tractor", "kind": "tractor", "name": "Tractor 3", "status": "available", "engine_hours": 412.5, "next_service_hours": 500.0},
  {"id": 9, "type": "implement", "kind": "seed_drill", "name": "Seed Drill 2", "status": "available", "engine_hours": 0.0, "next_service_hours": null},
  {"id": 18, "type": "tool", "kind": "sprayer", "name": "Sprayer 1", "status": "available", "engine_hours": 0.0, "next_service_hours": null},
  {"id": 25, "type": "operator", "kind": "operator", "name": "Ramesh", "status": "available", "engine_hours": 0.0, "next_service_hours": null}
]
```

### `GET /services`
```json
[
  {"code": "rotavator", "name_en": "Tractor + Rotavator", "name_hi": "ट्रैक्टर + रोटावेटर", "unit": "hour", "rate_paise": 100000, "deposit_paise": 0},
  {"code": "seed_drill", "name_en": "Seed Drill", "name_hi": "सीड ड्रिल", "unit": "acre", "rate_paise": 90000, "deposit_paise": 0},
  {"code": "harvester", "name_en": "Combine Harvester", "name_hi": "कम्बाइन हार्वेस्टर", "unit": "acre", "rate_paise": 200000, "deposit_paise": 0},
  {"code": "straw_reaper", "name_en": "Tractor + Straw Reaper", "name_hi": "ट्रैक्टर + स्ट्रॉ रीपर", "unit": "acre", "rate_paise": 120000, "deposit_paise": 0},
  {"code": "small_tool", "name_en": "Small Tool (Sprayer / Water Pump)", "name_hi": "छोटे उपकरण (स्प्रेयर / वॉटर पंप)", "unit": "day", "rate_paise": 30000, "deposit_paise": 100000}
]
```

---

## Farmers & Fields

### `GET /farmers?q=ram`
```json
[
  {
    "id": 12,
    "name": "Ramlal",
    "phone": "9000000001",
    "whatsapp_number": "919000000001",
    "village_id": 1,
    "village": "Sample Village",
    "group_id": null,
    "fields": [
      {"id": 30, "label": "Home field", "area_acres": 3.0, "entered_area": 3.0, "entered_unit": "acre", "crop": "soybean"}
    ]
  }
]
```

### `POST /farmers`
Request:
```json
{"name": "Ramlal", "phone": "9000000001", "village_id": 1, "whatsapp_number": "919000000001", "group_id": null}
```
201 Response:
```json
{"id": 12, "name": "Ramlal", "phone": "9000000001", "whatsapp_number": "919000000001", "village_id": 1, "village": "Sample Village", "group_id": null, "fields": []}
```

### `GET /farmers/{id}`
```json
{
  "id": 12,
  "name": "Ramlal",
  "phone": "9000000001",
  "whatsapp_number": "919000000001",
  "village_id": 1,
  "village": "Sample Village",
  "group_id": null,
  "fields": [
    {"id": 30, "label": "Home field", "area_acres": 3.0, "entered_area": 3.0, "entered_unit": "acre", "crop": "soybean"}
  ],
  "bookings": [
    {"id": 101, "service": "seed_drill", "start_at": "2027-06-20T06:00:00+05:30", "end_at": "2027-06-20T09:00:00+05:30", "status": "confirmed", "estimate_paise": 270000}
  ],
  "bills": [
    {"id": 501, "booking_id": 101, "total_paise": 270000, "paid_paise": 100000, "due_paise": 170000, "status": "part_paid"}
  ],
  "total_due_paise": 170000
}
```

### `POST /fields`
Request (accepts `acre` or `bigha`; backend converts and stores `area_acres`):
```json
{"farmer_id": 12, "village_id": 1, "label": "Canal field", "area": 4.0, "unit": "bigha", "crop": "wheat"}
```
201 Response:
```json
{"id": 31, "farmer_id": 12, "village_id": 1, "label": "Canal field", "area_acres": 2.5, "entered_area": 4.0, "entered_unit": "bigha", "crop": "wheat"}
```

---

## Availability, Bookings & Schedule

### `GET /availability?service=seed_drill&date=2027-06-20&village_id=1&field_id=30`
```json
{
  "service": "seed_drill",
  "date": "2027-06-20",
  "travel_minutes": 25,
  "duration_minutes": 180,
  "slots": [
    {"start_at": "2027-06-20T06:30:00+05:30", "end_at": "2027-06-20T09:30:00+05:30"},
    {"start_at": "2027-06-20T10:00:00+05:30", "end_at": "2027-06-20T13:00:00+05:30"}
  ]
}
```

### `POST /bookings`
Request (seed drill / harvester / straw reaper):
```json
{"farmer_id": 12, "field_id": 30, "service": "seed_drill", "start_at": "2027-06-20T06:00:00+05:30"}
```
Request (rotavator):
```json
{"farmer_id": 12, "field_id": 30, "service": "rotavator", "start_at": "2027-06-20T06:00:00+05:30", "hours": 2.5}
```
Request (small tool):
```json
{"farmer_id": 12, "service": "small_tool", "tool_kind": "sprayer", "days": 2, "start_at": "2027-06-20T08:00:00+05:30"}
```
201 Response:
```json
{
  "id": 101,
  "status": "confirmed",
  "start_at": "2027-06-20T06:00:00+05:30",
  "end_at": "2027-06-20T09:00:00+05:30",
  "travel_minutes": 25,
  "estimate_paise": 270000,
  "resources": ["Tractor 3", "Seed Drill 2", "Ramesh"],
  "hindi_message": "नमस्ते Ramlal जी, आपकी सीड ड्रिल बुकिंग #101 पक्की हो गई है। तारीख: 20-06-2027 06:00, अनुमानित राशि: ₹2,700।",
  "suggestion": null
}
```
For `service: "harvester"`, `suggestion` is:
```json
{"service": "straw_reaper", "message": "Book a straw reaper after harvest?", "next_free": "2027-06-20T13:00:00+05:30"}
```
409 Response (slot clash):
```json
{"error": "slot_taken", "message": "Tractor 3 is already booked", "next_free": "2027-06-20T11:30:00+05:30"}
```

### `PATCH /bookings/{id}` (manager)
Request (reschedule, cancel, or priority — `reason` required for cancel and priority):
```json
{"priority": 1, "priority_reason": "Rain expected tomorrow"}
```
200 Response:
```json
{"id": 101, "status": "confirmed", "start_at": "2027-06-20T06:00:00+05:30", "end_at": "2027-06-20T09:00:00+05:30", "priority": 1, "priority_reason": "Rain expected tomorrow"}
```

### `GET /schedule?date=2027-06-20`
(Operators receive only their own assigned jobs.)
```json
{
  "date": "2027-06-20",
  "items": [
    {
      "booking_id": 101,
      "farmer_name": "Ramlal",
      "village": "Sample Village",
      "field_label": "Home field",
      "area_acres": 3.0,
      "service": "seed_drill",
      "status": "confirmed",
      "start_at": "2027-06-20T06:00:00+05:30",
      "end_at": "2027-06-20T09:00:00+05:30",
      "travel_minutes": 25,
      "priority": 0,
      "requested_at": "2027-06-19T18:10:00+05:30",
      "resources": ["Tractor 3", "Seed Drill 2", "Ramesh"]
    }
  ],
  "waiting_queue": [
    {
      "booking_id": 105,
      "farmer_name": "Mohan",
      "village": "Kheda",
      "service": "seed_drill",
      "status": "pending",
      "priority": 0,
      "requested_at": "2027-06-19T19:00:00+05:30"
    }
  ]
}
```

---

## Operator Field Jobs, Uploads, Diesel & Breakdowns

### `POST /jobs/{booking_id}/start` (operator — own job)
Request:
```json
{"meter_start": 412.5}
```
200 Response:
```json
{"booking_id": 101, "status": "in_progress", "meter_start": 412.5, "started_at": "2027-06-20T06:05:00+05:30"}
```

### `POST /uploads` (multipart form field `file`; JPEG/PNG/WebP, max 5 MB)
201 Response:
```json
{"name": "a1b2c3d4e5f6.jpg", "url": "/api/v1/uploads/a1b2c3d4e5f6.jpg", "content_type": "image/jpeg", "size_bytes": 248120}
```

### `GET /uploads/{name}` (requires Bearer token)
Returns raw image bytes with `Content-Type: image/jpeg` (or `image/png` / `image/webp`).

### `POST /jobs/{booking_id}/complete` (operator — own job)
Request:
```json
{"meter_end": 415.5, "acres_done": 3.0, "stuck_minutes": 20, "photo_url": "/api/v1/uploads/a1b2c3d4e5f6.jpg"}
```
200 Response:
```json
{
  "booking_id": 101,
  "meter_start": 412.5,
  "meter_end": 415.5,
  "hours_worked": 3.0,
  "acres_done": 3.0,
  "stuck_minutes": 20,
  "stuck_waived_minutes": 0,
  "photo_url": "/api/v1/uploads/a1b2c3d4e5f6.jpg",
  "completed_at": "2027-06-20T09:05:00+05:30"
}
```

### `POST /jobs/{booking_id}/confirm` (operator — own job; creates the bill & updates `engine_hours`)
Request:
```json
{"farmer_name": "Ramlal"}
```
200 Response:
```json
{
  "booking_id": 101,
  "status": "completed",
  "confirmed_at": "2027-06-20T09:07:00+05:30",
  "confirmed_by_name": "Ramlal",
  "bill_id": 501,
  "total_paise": 270000
}
```

### `POST /jobs/{booking_id}/waive-stuck` (manager)
Request:
```json
{"waive_minutes": 20, "reason": "Muddy patch after rain"}
```
200 Response:
```json
{"booking_id": 101, "stuck_minutes": 20, "stuck_waived_minutes": 20, "bill_id": 501, "new_total_paise": 266667}
```

### `POST /diesel` (operator, manager)
Request:
```json
{"resource_id": 1, "booking_id": 101, "litres": 15.5, "amount_paise": 147250}
```
201 Response:
```json
{"id": 40, "resource_id": 1, "booking_id": 101, "litres": 15.5, "amount_paise": 147250, "filled_at": "2027-06-20T09:20:00+05:30"}
```

### `POST /breakdowns` (operator, manager)
Request:
```json
{"resource_id": 1, "booking_id": 101, "note": "Hydraulic hose burst"}
```
201 Response:
```json
{
  "id": 7,
  "resource_id": 1,
  "resource_name": "Tractor 3",
  "note": "Hydraulic hose burst",
  "reported_at": "2027-06-20T09:30:00+05:30",
  "affected_bookings": [
    {"booking_id": 102, "farmer_id": 15, "farmer_name": "Suresh", "phone": "9000000002", "start_at": "2027-06-20T11:00:00+05:30", "notification_status": "queued"}
  ]
}
```

---

## Small Tools

### `POST /tools/{booking_id}/out` (staff, manager)
(Deposit is tracked as `held` separately from dues until check-in.)
Request:
```json
{"condition_out": "Good, no leaks", "deposit_mode": "cash"}
```
201 Response:
```json
{
  "booking_id": 110,
  "resource_name": "Sprayer 1",
  "out_at": "2027-06-20T08:00:00+05:30",
  "due_at": "2027-06-22T08:00:00+05:30",
  "deposit_paise": 100000,
  "deposit_status": "held"
}
```

### `POST /tools/{booking_id}/in` (staff, manager)
Request:
```json
{"condition_in": "Nozzle cracked", "damage_paise": 20000}
```
200 Response:
```json
{
  "booking_id": 110,
  "in_at": "2027-06-23T10:00:00+05:30",
  "late_days": 2,
  "late_fee_paise": 60000,
  "damage_paise": 20000,
  "deposit_paise": 100000,
  "deposit_status": "settled",
  "deposit_applied_paise": 100000,
  "refund_paise": 0,
  "bill_id": 510,
  "total_paise": 140000,
  "due_paise": 40000
}
```

---

## Bills & Payments

### `GET /bills?status=unpaid`
```json
[
  {"id": 501, "booking_id": 101, "farmer_id": 12, "farmer": "Ramlal", "village": "Sample Village", "total_paise": 270000, "paid_paise": 100000, "due_paise": 170000, "status": "part_paid", "created_at": "2027-06-20T09:07:00+05:30"}
]
```

### `GET /bills/{id}`
```json
{
  "id": 501,
  "booking_id": 101,
  "farmer_id": 12,
  "farmer": "Ramlal",
  "village": "Sample Village",
  "stuck_minutes": 20,
  "stuck_waived_minutes": 0,
  "lines": [
    {"text": "Seed drill, 3.00 acres", "qty": 3.0, "unit": "acre", "rate_paise": 90000, "amount_paise": 270000}
  ],
  "payments": [
    {"id": 901, "amount_paise": 100000, "mode": "cash", "reference": null, "reverses_payment_id": null, "reason": null, "received_at": "2027-06-20T10:00:00+05:30"}
  ],
  "total_paise": 270000,
  "paid_paise": 100000,
  "due_paise": 170000,
  "status": "part_paid",
  "created_at": "2027-06-20T09:07:00+05:30"
}
```

### `POST /bills/{id}/remind` (manager, staff)
```json
{"notification_id": 88, "bill_id": 501, "status": "queued", "body": "नमस्ते Ramlal जी, आपका बिल #501 का बकाया ₹1,700 है। कृपया भुगतान करें।"}
```

### `GET /payments?bill_id=501`
```json
[
  {"id": 901, "bill_id": 501, "amount_paise": 100000, "mode": "cash", "reference": null, "reverses_payment_id": null, "reason": null, "received_at": "2027-06-20T10:00:00+05:30"}
]
```

### `POST /payments` (manager, staff)
Request:
```json
{"bill_id": 501, "amount_paise": 100000, "mode": "upi", "reference": "UTR41720001"}
```
201 Response:
```json
{"id": 902, "bill_id": 501, "amount_paise": 100000, "mode": "upi", "reference": "UTR41720001", "received_at": "2027-06-20T12:00:00+05:30", "bill_status": "part_paid", "due_paise": 70000}
```

### `POST /payments/{id}/reverse` (manager; original payment is never edited or deleted)
Request:
```json
{"reason": "Wrong UPI amount entered"}
```
201 Response:
```json
{"id": 903, "bill_id": 501, "amount_paise": -100000, "mode": "upi", "reverses_payment_id": 902, "reason": "Wrong UPI amount entered", "received_at": "2027-06-20T12:05:00+05:30", "bill_status": "part_paid", "due_paise": 170000}
```

---

## Dashboard, Inbox & Chat Simulator

### `GET /dashboard?range=week` (`today`, `week`, or `season`)
```json
{
  "range": "week",
  "from": "2027-06-14T00:00:00+05:30",
  "to": "2027-06-20T23:59:59+05:30",
  "income_paise": 8500000,
  "running_cost_paise": 2100000,
  "held_deposits_paise": 300000,
  "machines": [
    {"id": 1, "name": "Tractor 3", "income_paise": 1200000, "cost_paise": 300000, "busy_percent": 62}
  ],
  "dues_by_village": [
    {"village_id": 1, "village": "Sample Village", "due_paise": 450000}
  ]
}
```

### `GET /inbox` (manager, staff)
```json
[
  {"id": 14, "kind": "lead", "farmer_id": null, "phone": "919000009999", "text": "Kal subah tractor chahiye", "status": "open", "created_at": "2027-06-20T07:10:00+05:30"}
]
```

### `POST /chat/simulate` (manager only)
Request:
```json
{"phone": "919000000001", "text": "Kal subah 6 baje mere home field me seed drill chahiye"}
```
200 Response:
```json
{"reply": "नमस्ते Ramlal जी, कल 20-06-2027 सुबह 6:00 बजे Home field (3 एकड़) के लिए सीड ड्रिल खाली है। अनुमानित राशि ₹2,700। क्या बुकिंग पक्की कर दूँ? (हाँ बोलें)", "farmer_id": 12, "booking_id": null}
```

---

## Errors (same shape everywhere)
```json
{"error": "invalid_token", "message": "Invalid token"}
{"error": "not_registered", "message": "Not registered"}
{"error": "forbidden", "message": "Not allowed"}
{"error": "bad_request", "message": "Payment exceeds remaining balance"}
{"error": "validation_error", "message": "Some fields are missing or wrong", "fields": [{"field": "phone", "message": "String should match pattern '^[0-9]{10}$'"}]}
```
