# Dharti Agri Rentals — Complete System Architecture

![Dharti Agri Rentals System Architecture](./architecture_diagram.svg)

> [!NOTE]
> **Core Engineering Principle:** Pricing, slot availability, best-fit tractor assignment, bills, immutable payments, and partner revenue splits are **100% deterministic backend code** in FastAPI + PostgreSQL — never computed by an AI model.

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Users["Users and Channels"]
        F["Farmers (WhatsApp Text / Hindi Voice / No-Login Confirm + UPI QR)"]
        O["Field Operators (Mobile Web /operator + Live GPS)"]
        S["Office Staff and Manager (Web App: Bookings, Schedule, Bills, Maintenance)"]
        W["Owner (Web App: Dashboard, GPS Tracking, Partner Payouts)"]
    end

    subgraph Frontend["Frontend - Next.js 15 App Router (TypeScript + Tailwind)"]
        UI["Role-Based Screens + Full-Screen Hindi/English Toggle"]
        PUB["Public No-Login /confirm/token Page + 1-Tap UPI QR"]
        FB_CLIENT["Firebase Web SDK (ID Token Auth)"]
        PROXY["Next.js /api/v1 Reverse Proxy"]
    end

    subgraph External["External Cloud Services"]
        META["Meta WhatsApp Cloud API (Webhooks + Outbound Hindi Alerts)"]
        FIREBASE["Firebase Authentication (ID Token Verification + Revocation)"]
        GEMINI["Google Gemini 3.5 Flash Lite (Hindi Conversational Tool Calling)"]
        GROQ["Groq Whisper large-v3-turbo (Hindi Voice Transcription)"]
    end

    subgraph Backend["Backend - FastAPI (Python 3.13 + SQLAlchemy 2 + Alembic)"]
        AUTH["Server-Side Auth Middleware (Firebase Token + DB Role Check)"]
        BOOK["Booking & Best-Fit Fleet Allocation Engine"]
        LOCK["Service-Hour Lockout & Auto-Backup Dispatch"]
        JOBS["Field Jobs, GPS Check-In & HMAC Signed Confirm Tokens"]
        BILL["Billing, Immutable Ledger & Partner Revenue-Split Engine"]
        CHAT["WhatsApp Webhook & Farmer-Isolated AI Tool Router"]
    end

    subgraph Database["PostgreSQL 17 (dharti)"]
        GIST["booking_resources (GiST Exclusion: Zero Double-Bookings)"]
        LEDGER["payments (DB Trigger: Immutable Ledger, Reversals Only)"]
        FLEET["resources (Engine Hours, Service Lockout, GPS, Partner Split)"]
        CORE["villages, farmers, fields, bookings, job_records, bills, audit_log"]
    end

    F --> META
    F --> PUB
    O --> UI
    S --> UI
    W --> UI

    UI --> FB_CLIENT
    FB_CLIENT --> FIREBASE
    UI --> PROXY
    PUB --> PROXY
    PROXY --> AUTH

    META --> CHAT
    CHAT --> GROQ
    CHAT --> GEMINI
    CHAT --> BOOK
    CHAT --> BILL

    AUTH --> FIREBASE
    AUTH --> BOOK
    AUTH --> LOCK
    AUTH --> JOBS
    AUTH --> BILL

    BOOK --> GIST
    BOOK --> FLEET
    LOCK --> FLEET
    LOCK --> GIST
    JOBS --> CORE
    JOBS --> FLEET
    JOBS --> META
    BILL --> LEDGER
    BILL --> CORE
```

---

## 2. End-to-End Operational Lifecycle

```mermaid
sequenceDiagram
    actor Farmer
    participant WA as Meta WhatsApp API
    participant AI as Gemini AI + Groq Whisper
    participant API as FastAPI Backend
    participant DB as PostgreSQL 17
    actor Operator
    actor Staff as Staff / Manager
    actor Owner

    Note over Farmer,AI: 1. WhatsApp Booking (Text or Hindi Voice)
    Farmer->>WA: Hindi voice/text ("Kal subah 10 baje seed drill chahiye")
    WA->>API: POST /webhook/whatsapp (HMAC verified)
    API->>AI: Transcribe voice (Groq) + parse intent (Gemini)
    AI->>API: check_availability() -> deterministic slots
    API-->>Farmer: Replies in Hindi with slot + exact backend price
    Farmer->>WA: "Haan book kar do"
    API->>DB: Best-Fit Allocation (service headroom, load balance, village cluster, GPS)
    DB-->>API: Atomic GiST reservation (no_overlap)
    API-->>Farmer: Hindi Booking Confirmation (#ID, time, estimate)

    Note over Operator,Farmer: 2. Field Execution, GPS & Tamper-Proof Handover
    Operator->>API: POST /jobs/{id}/location (Pre-start GPS check-in)
    Operator->>API: POST /jobs/{id}/start (Start Hour Meter + GPS + Photo)
    Note right of Operator: If machine breaks down -> Auto-dispatch free backup tractor!
    Operator->>API: POST /jobs/{id}/complete (End Meter, Acres, Stuck Min, Photo)
    API->>WA: Auto-send signed /confirm/bk-{id}-{hmac} link to Farmer

    Note over Farmer,DB: 3. Farmer Self-Confirmation & 1-Tap UPI
    Farmer->>API: Opens /confirm/{token} (No login required)
    Farmer->>API: Taps Confirm Work (or Dispute -> Manager Inbox)
    API->>DB: Locks Bill (No GST) + Updates tractor engine_hours
    API-->>Farmer: Displays Pre-filled UPI QR + PhonePe/GPay/Paytm Button

    Note over Staff,Owner: 4. Immutable Payment Ledger & Partner Settlement
    Staff->>API: POST /payments (Cash/UPI)
    API->>DB: INSERT into payments (Trigger blocks UPDATE/DELETE)
    Owner->>API: GET /dashboard?range=today|week|season
    API->>DB: Compute Income, Dues, Operator GPS, Full-Service & Dry-Lease Partner Payouts
    API-->>Owner: Live Operations & Auditable Settlement Summary
```

---

## 3. Fleet-Partner & Operational Safeguards

| Layer | Mechanism | Enforcement Point |
| :--- | :--- | :--- |
| **Zero Double-Bookings** | `EXCLUDE USING gist (resource_id WITH =, period WITH &&) WHERE (active)` | PostgreSQL `booking_resources` table |
| **Best-Fit Fleet Allocation** | Scores free machines by service headroom, daily load balance, 90-min same-village clustering, and 3-hour operator GPS proximity | `backend/app/services/availability.py` |
| **Automatic Service Lockout** | Hard-blocks any machine where `engine_hours >= next_service_hours` until manager logs completed service (`+250h` reset + audit log) | `availability.py` + `POST /maintenance/{id}/service-complete` |
| **Guaranteed Backup Dispatch** | Breakdown report automatically finds a free backup machine, swaps the reservation atomically, and notifies the farmer in Hindi | `backend/app/services/jobs.py` (`report_breakdown`) |
| **Tamper-Proof Handover** | Pre-start & at-start GPS, start/end hour meters, photos, and HMAC-SHA256 signed farmer confirmation link (`/confirm/bk-{id}-{sig}`) | `backend/app/services/jobs.py` + `src/app/confirm/[token]/page.tsx` |
| **Immutable Financial Ledger** | PostgreSQL trigger `trg_payments_immutable` blocks `UPDATE`/`DELETE` on `payments`; corrections use audited reversals only | Migration `0002_payments_and_deposits.py` |
| **Asset-Light Partner Split** | Supports **Full-Service (80/20)** and **Dry-Lease (65/35, deducting diesel + ₹150/hr operator pay first)** directly from the immutable ledger | `backend/app/services/dashboard.py` |

---

## 4. Tech Stack Summary

- **Frontend:** Next.js 15 (App Router), React, TypeScript, Tailwind CSS, Lucide Icons, Firebase Web Auth SDK, bilingual English/Hindi (`Asia/Kolkata` IST).
- **Backend:** FastAPI, Python 3.13, SQLAlchemy 2.x, Pydantic v2, Alembic migrations (`0001`–`0004`), Firebase Admin SDK.
- **Database:** PostgreSQL 17 with `btree_gist` extension, integer paise money storage, `timestamptz` timestamps, and immutability triggers.
- **AI & Messaging:** Google Gemini (`gemini-3.5-flash-lite` via official `google-genai` Interactions API), Groq Whisper (`whisper-large-v3-turbo`), Meta WhatsApp Cloud API.
- **Verification:** 79 automated backend pytest tests + TypeScript strict type-checking (`tsc --noEmit`).
