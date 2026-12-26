# Architecture

```
Next.js web (office, operator, owner)   WhatsApp (farmer)
          |  Firebase ID token               |  webhook
          v                                  v
                 FastAPI backend  <---->  Gemini (tools only)
                        |
                   PostgreSQL          Open-Meteo, OSRM
```

Modules: auth, farmers, bookings, jobs, billing, tools, maintenance, reports, chat.
The chat module calls the same service functions as the web API, so rules live in one place.
