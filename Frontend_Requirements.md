# Frontend Requirements: Dharti Agri Rentals

A system for a farm machinery rental business near Indore: from a farmer's call to the last payment.
Design, layout and folder structure are your choice (Next.js). This lists only what the app must do.
We build separately and integrate later.

## Tech stack
| Part | Technology |
|---|---|
| Frontend | Next.js |
| Backend | Python, FastAPI |
| Database | PostgreSQL |
| Login | Firebase Authentication |
| AI agent | Gemini API (Groq Whisper as voice backup) |
| Farmer chat | WhatsApp Cloud API |
| Maps and travel time | Leaflet, OSRM demo server |
| Weather | Open-Meteo |

## Who uses it
| Role | Uses it for |
|---|---|
| Owner | Business numbers, dues |
| Manager / office staff | Farmers, bookings, schedule, bills, payments |
| Operator | Own jobs on a phone, in the field |

Farmers do not use the website. They use WhatsApp.

## Must have
1. **Login:** Google, or email and password (Firebase). Show screens by role.
2. **Farmers:** search, add, see history. Add fields with village, crop and area (bigha or acre).
3. **Booking:** choose farmer, field, service and date; see free slots. If the slot is taken, show the next free one.
4. **Schedule:** which machine and operator is busy or free, and the booking queue order. A priority change needs a reason.
5. **Operator screen:** today's jobs, start and end hour meter, acres, stuck time, field photo, farmer's confirmation on screen, diesel entry, report breakdown.
6. **Small tools:** check out and check in, condition, deposit, late days, damage, refund.
7. **Bills and payments:** bill with each job, acre and hour; cash or UPI; part payment; amount due; dues by village.
8. **Dashboard:** today, week and season; income and running cost per machine; how busy each is; money owed by village; share or export.

## Good to have (only after the above)
- Inbox for chat and missed-call requests
- Breakdown and service-due alerts, spare parts
- Operator hours and pay, subsidy claim status, loan EMI dues

## Services and rates
Rotavator Rs 1,000/hour, Seed Drill Rs 900/acre, Harvester Rs 2,000/acre,
Small Tools Rs 300/day with Rs 1,000 deposit. No GST.

## Rules
- Easy on a phone: large buttons; Hindi labels on operator screens.
- Show loading, empty and error messages.
- Do not calculate prices, bills or availability yourself. The backend sends them.

## For easy integration
- Use dummy data for now, kept in one place so it can be swapped for real APIs.
- Follow the field names in `04_API.md` (shared separately). Tell me if you need a new field or API.
- Keep the backend address in `.env.local`.
- Integrate login and one booking first, by hour 9.
