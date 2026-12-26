"""Schemas for reference dropdowns: villages, resources, services."""
from pydantic import BaseModel


class VillageOut(BaseModel):
    id: int
    name: str
    district: str
    acres_per_bigha: float
    lat: float | None = None
    lng: float | None = None
    travel_minutes: int | None = None


class ResourceOut(BaseModel):
    id: int
    type: str
    kind: str
    name: str
    status: str
    engine_hours: float
    next_service_hours: float | None = None


class ServiceOut(BaseModel):
    code: str
    name_en: str
    name_hi: str
    unit: str
    rate_paise: int
    deposit_paise: int
