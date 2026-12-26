"""Hindi confirmation & reminder message builders + notification outbox."""
from sqlalchemy.orm import Session

from app.models.activity import Notification
from app.models.booking import Booking
from app.models.core import Farmer, Service
from app.timeutil import to_ist


def _format_rupees(paise: int) -> str:
    rupees = paise / 100
    if paise % 100 == 0:
        return f"₹{int(rupees):,}"
    return f"₹{rupees:,.2f}"


def booking_confirmation_hindi(farmer: Farmer, booking: Booking, service: Service) -> str:
    start_ist = to_ist(booking.start_at).strftime("%d-%m-%Y %H:%M")
    amount = _format_rupees(booking.estimate_paise)
    if booking.status == "pending":
        return (
            f"नमस्ते {farmer.name} जी, आपकी {service.name_hi} बुकिंग #{booking.id} प्रतीक्षा सूची में जुड़ गई है। "
            f"स्लॉट खाली होते ही ऑफिस से संपर्क किया जाएगा।"
        )
    return (
        f"नमस्ते {farmer.name} जी, आपकी {service.name_hi} बुकिंग #{booking.id} पक्की हो गई है। "
        f"तारीख: {start_ist}, अनुमानित राशि: {amount}।"
    )


def queue_notification(
    db: Session,
    *,
    kind: str,
    farmer: Farmer,
    body: str,
    booking_id: int | None = None,
    bill_id: int | None = None,
    template: str | None = None,
) -> Notification:
    notif = Notification(
        kind=kind,
        farmer_id=farmer.id,
        booking_id=booking_id,
        bill_id=bill_id,
        phone=farmer.whatsapp_number or farmer.phone,
        body=body,
        template=template,
        status="queued",
    )
    db.add(notif)
    db.flush()
    return notif
