"""Schemas for the owner/manager dashboard."""
from pydantic import BaseModel, Field

from app.timeutil import IstDatetime


class MachineMetricOut(BaseModel):
    id: int
    name: str
    income_paise: int
    cost_paise: int
    busy_percent: int


class VillageDueOut(BaseModel):
    village_id: int
    village: str
    due_paise: int


class OperatorLocationOut(BaseModel):
    operator_id: int
    operator_name: str
    booking_id: int | None = None
    farmer_name: str | None = None
    village: str | None = None
    stage: str
    lat: float
    lng: float
    distance_km: float | None = None
    captured_at: IstDatetime
    map_url: str


class DashboardOut(BaseModel):
    range: str
    from_: IstDatetime = Field(serialization_alias="from")
    to: IstDatetime
    income_paise: int
    running_cost_paise: int
    held_deposits_paise: int
    machines: list[MachineMetricOut]
    dues_by_village: list[VillageDueOut]
    operator_locations: list[OperatorLocationOut] = []
