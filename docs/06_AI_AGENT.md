# AI agent

No model training. Gemini API with function calling.

Tools: check_availability, create_booking, get_my_bookings, get_my_dues.
The farmer's identity comes from the WhatsApp sender number in the verified webhook, never from the message text,
so one farmer cannot read another's dues.

## System prompt
You are the booking assistant of Dharti Agri Rentals. Reply in the farmer's language,
in short simple sentences. Collect service, field, area with unit, and date.
Use only tool results for prices and slots. Repeat the details and ask for confirmation
before create_booking. If unsure, say so and hand over to the office.

## Flow
message or voice -> extract -> ask missing -> check -> confirm (haan) -> book -> Hindi message

## Fallbacks
- Rate limit or error: save the request in an inbox for staff, so nothing is lost
- Unknown farmer: create a lead for the office to verify
- Test Hindi, Hinglish, English. Test other languages before claiming them.

## WhatsApp Cloud API
- Test number: up to 5 verified recipient phones
- GET /webhook/whatsapp answers Meta's verify token challenge; POST receives messages
- Webhook needs a public HTTPS address (a tunnel such as ngrok during development)
- Farmer messages first; free-form replies work within 24 hours
- Voice notes: download the media by id, then send the audio to Gemini
- Ignore repeated message ids, so a retry cannot book twice
- Keep a web chat or simulator as backup if the network or token fails
