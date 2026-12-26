# Frontend

Mobile first. Large buttons, Hindi labels for operator screens.

| Screen | Contents |
|---|---|
| Login | Google and email |
| Inbox | Chat and missed-call requests |
| New booking | Farmer search, field, service, free slots |
| Schedule | Day view by machine and operator; queue order |
| Operator | Today's jobs, meter, area, photo, confirm, diesel, breakdown |
| Tools | Out / in, condition, who is late |
| Bills | Bill view, payment, dues by village |
| Dashboard | Income, cost, use per machine, money owed |

Use mock JSON matching docs/04_API.md until the API is ready.
Show the 409 message with the next free slot.

## Next.js setup
- App Router. FastAPI is the only backend; do not rebuild business logic in Next.js API routes.
- Firebase sign-in and authenticated calls run in client components ("use client").
- Get the token with `await auth.currentUser.getIdToken()` and send it as a Bearer header.
- Hiding a page is not security; the backend checks every role.
- Dev address: http://localhost:3000 (allow it in backend CORS).

`.env.local`
```
NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
```
Never put the service account key or Gemini key in a NEXT_PUBLIC_ variable.
