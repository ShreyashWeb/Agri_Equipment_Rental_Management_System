# Dharti Agri Rentals — Frontend (Next.js)

Unified farm machinery rental management system for **Dharti Agri Rentals** (1,200 small farmers across 40 villages near Indore).

Built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **Recharts**, **Lucide Icons**, and **Firebase Authentication**.

---

## Quick Start

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

By default, `NEXT_PUBLIC_USE_MOCK=true` so you can immediately explore every role and screen with realistic Indore farming data—no backend or Firebase keys required.

---

## Connecting to the Live FastAPI Backend

1. Set `NEXT_PUBLIC_USE_MOCK=false` in `.env.local`.
2. Verify `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api/v1`.
3. Fill in your Firebase project keys (`NEXT_PUBLIC_FIREBASE_*`) in `.env.local` (never commit `.env.local` to Git).
4. All API calls automatically attach `Authorization: Bearer <Firebase ID token>`.

All backend contract types and mock data live in three files for easy swapping:
- [`src/lib/types.ts`](./src/lib/types.ts) — exact field names matching the Project Guide & Frontend Design doc (money in **paise**, ISO `+05:30`, zero GST, CRM ticket stages).
- [`src/lib/permissions.ts`](./src/lib/permissions.ts) — role permissions & scope (`view_reports`, `view_dues`, `view_jobs`, etc.) powering the single dashboard widget registry in `src/components/widgets/DashboardWidgets.tsx`.
- [`src/lib/offline-queue.ts`](./src/lib/offline-queue.ts) — `localStorage` outbox for weak-network operator entries with auto-sync.
- [`src/lib/mock-data.ts`](./src/lib/mock-data.ts) — single source of dummy data for mock mode.
- [`src/lib/api.ts`](./src/lib/api.ts) — unified API adapter switching cleanly between mock and live FastAPI.

---

## Screens & Role Access

| Screen | Route | Owner | Manager | Staff | Operator |
| --- | --- | :---: | :---: | :---: | :---: |
| Login (Firebase + Demo Switcher) | `/login` | Yes | Yes | Yes | Yes |
| Business Dashboard (permission-gated widgets) | `/dashboard` | Yes | Yes | — | — |
| CRM Requests Queue (stages + rain/cancel reason) | `/requests` | — | Yes | Yes | — |
| Farmers & Saved Fields (acres/bigha) | `/farmers` | — | Yes | Yes | — |
| Booking (free slots + 409 conflict handler) | `/bookings` | — | Yes | Yes | — |
| Schedule & Fair Queue (priority reason) | `/schedule` | — | Yes | Yes | Own jobs |
| Operator Field Screen (offline-safe, हिंदी) | `/operator` | — | Diesel | — | Yes |
| Operator Job Record Detail | `/jobs/[id]` | — | Yes | — | Yes |
| Public Farmer SMS Confirmation (no login) | `/confirm/[token]` | — | Preview | Preview | Preview |
| Small Tools (deposit, late fee, damage) | `/tools` | — | Yes | Yes | — |
| Bills & Payments (Cash/UPI, part pay, No GST) | `/bills` | View | Yes | Yes | — |
| Unified Request Inbox *(good-to-have)* | `/inbox` | — | Yes | Yes | — |
| Maintenance, Spares & Payroll *(good-to-have)* | `/maintenance` | View | Yes | — | — |

---

## Demo Flow

1. Sign in as **Manager** (1-click demo login).
2. Open **Inbox** to inspect a Hindi WhatsApp voice note or missed call and click **Convert to Booking**.
3. On **Bookings**, pick a farmer, field, service, and slot. Toggle **"simulate 409 double-booking conflict"** to see the blocked slot banner and **Book Next Free Slot** button.
4. Switch to **Operator** (top/bottom demo switcher) for the phone-first Hindi screen: start meter → end meter + acres + stuck time + field photo → farmer confirmation → bill auto-generated.
5. Switch to **Staff** to test **Small Tools** check-in (late days + cracked tank damage deducted from ₹1,000 deposit) and **Bills** partial UPI/cash payment.
6. Switch to **Owner** to review the **Dashboard** (income vs. running cost chart, busy %, dues by village, 40% harvester subsidy claim, tractor loan EMIs, CSV export, and WhatsApp share summary).

---

## API Endpoints Integrated

- `GET /me`
- `GET /villages`, `GET /resources`
- `GET /farmers?q=`, `POST /farmers`, `GET /farmers/{id}`, `POST /fields`
- `GET /availability?service=&date=&village_id=&hours=`
- `POST /bookings` (handles `201` & `409 slot_taken`), `PATCH /bookings/{id}`
- `GET /schedule?date=`
- `POST /jobs/{booking_id}/start`, `/complete`, `/confirm`
- `POST /diesel`, `POST /breakdowns`
- `POST /tools/{booking_id}/out`, `/in`
- `GET /bills?status=`, `GET /bills/{id}`, `POST /payments`
- `GET /dashboard?range=today|week|season`
- `GET /inbox`
