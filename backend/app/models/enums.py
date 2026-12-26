"""Allowed values for text columns (mirrored by CHECK constraints)."""

ROLES = ("owner", "manager", "staff", "operator")

SERVICE_CODES = ("rotavator", "seed_drill", "harvester", "straw_reaper", "small_tool")
SERVICE_UNITS = ("hour", "acre", "day")

AREA_UNITS = ("acre", "bigha")

RESOURCE_TYPES = ("tractor", "implement", "harvester", "tool", "operator")
RESOURCE_KINDS = (
    "tractor", "harvester", "operator",          # kind == type for these
    "rotavator", "seed_drill", "straw_reaper",   # implements
    "sprayer", "water_pump",                     # small tools
)
RESOURCE_STATUSES = ("available", "breakdown", "maintenance", "retired")
TOOL_KINDS = ("sprayer", "water_pump")

BOOKING_STATUSES = ("pending", "confirmed", "in_progress", "completed", "cancelled")
BOOKING_CHANNELS = ("web", "whatsapp", "phone")

BILL_STATUSES = ("unpaid", "part_paid", "paid")
PAYMENT_MODES = ("cash", "upi", "deposit")
DEPOSIT_MODES = ("cash", "upi")
DEPOSIT_STATUSES = ("held", "settled")

INBOX_KINDS = ("chat_handover", "ai_error", "missed_call", "lead")
INBOX_STATUSES = ("open", "done")
MESSAGE_DIRECTIONS = ("in", "out")
MESSAGE_KINDS = ("text", "audio")

NOTIFICATION_KINDS = ("booking_confirmed", "booking_changed", "breakdown_delay", "due_reminder", "straw_reaper_suggestion")
NOTIFICATION_STATUSES = ("queued", "sent", "failed", "skipped")

UPLOAD_TYPES = ("image/jpeg", "image/png", "image/webp")
