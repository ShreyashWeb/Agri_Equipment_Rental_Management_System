# Rules for the coding agent

1. Read all files in docs/ before writing code.
2. Build one module at a time, in the order in docs/08_TIMELINE.md. Write tests for each.
3. Do not change docs/04_API.md without saying so; the frontend depends on it.
4. Price, availability and bills are computed by backend code, never by an AI model.
5. Every protected endpoint verifies the Firebase ID token on the server.
6. Never trust a role, user id or price sent by the client.
7. No secrets in Git. Use .env; commit only .env.example.
8. Money is stored as integer paise. Times are timestamptz; show Asia/Kolkata.
9. Use dummy data only.
10. Commit after each working module.
