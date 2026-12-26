# Database

| Table | Main columns |
|---|---|
| users | id, firebase_uid (unique), name, role, active |
| villages | id, name, district, lat, lng |
| district_units | district, acres_per_bigha |
| farmers | id, name, phone (unique), village_id, group_id, whatsapp_number |
| farmer_groups | id, name, agreed rates |
| fields | id, farmer_id, village_id, label, area_acres, crop |
| resources | id, type (tractor, implement, harvester, tool, operator), name, status, engine_hours, next_service_hours |
| bookings | id, farmer_id, field_id, service, requested_at, start_at, end_at, status, priority_reason |
| booking_resources | booking_id, resource_id, period tstzrange, active |
| job_records | booking_id (unique), meter_start, meter_end, acres_done, stuck_minutes, photo_url, confirmed_at |
| diesel_logs | resource_id, booking_id, litres, amount, filled_at, by_user |
| tool_rentals | booking_id, out_at, due_at, in_at, condition_out, condition_in, deposit, damage, late_fee |
| bills, bill_lines | farmer_id, booking_id, total, paid, status |
| payments | bill_id, amount, mode (cash, upi), received_at, by_user |
| service_logs, spare_parts, breakdowns | maintenance |
| subsidy_claims, loan_emis | owner tracking |
| audit_log | user_id, action, before, after, at |

## Double booking: enforced by the database
One booking reserves every resource it needs (e.g. tractor, seed drill, operator).

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE booking_resources ADD CONSTRAINT no_overlap
  EXCLUDE USING gist (resource_id WITH =, period WITH &&) WHERE (active);
```

- period includes travel time before the job.
- Cancelling sets active = false.
- Insert all rows of a booking in one transaction; on conflict return HTTP 409.

## Bigha
Factor is per district and editable. Confirm the real local value; any seed value is sample data.
