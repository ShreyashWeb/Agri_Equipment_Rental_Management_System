"""Import every model so Base.metadata is complete (used by Alembic)."""
from app.models.activity import AuditLog, ChatMessage, ChatSession, InboxItem, Notification, Upload
from app.models.booking import Booking, BookingResource
from app.models.core import DistrictUnit, Farmer, FarmerGroup, Field, GroupRate, Resource, Service, User, Village
from app.models.money import Bill, BillLine, LoanEmi, Payment, SubsidyClaim
from app.models.work import Breakdown, DieselLog, JobRecord, ServiceLog, SparePart, ToolRental

__all__ = [
    "AuditLog", "Bill", "BillLine", "Booking", "BookingResource", "Breakdown", "ChatMessage", "ChatSession",
    "DieselLog", "DistrictUnit", "Farmer", "FarmerGroup", "Field", "GroupRate", "InboxItem", "JobRecord",
    "LoanEmi", "Notification", "Payment", "Resource", "Service", "ServiceLog", "SparePart", "SubsidyClaim",
    "ToolRental", "Upload", "User", "Village",
]
