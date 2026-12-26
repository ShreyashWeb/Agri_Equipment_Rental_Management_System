"""Reference dropdown routes: GET /villages, GET /resources, GET /services."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.deps import current_user
from app.db import get_db
from app.models.core import DistrictUnit, Resource, Service, User, Village
from app.schemas.reference import ResourceOut, ServiceOut, VillageOut

router = APIRouter(tags=["reference"])


@router.get("/villages", response_model=list[VillageOut])
def list_villages(
    _: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> list[VillageOut]:
    rows = db.execute(
        select(Village, DistrictUnit.acres_per_bigha)
        .join(DistrictUnit, DistrictUnit.district == Village.district)
        .order_by(Village.name)
    ).all()
    return [
        VillageOut(
            id=v.id,
            name=v.name,
            district=v.district,
            acres_per_bigha=float(factor),
            lat=float(v.lat) if v.lat is not None else None,
            lng=float(v.lng) if v.lng is not None else None,
            travel_minutes=v.travel_minutes,
        )
        for v, factor in rows
    ]


@router.get("/resources", response_model=list[ResourceOut])
def list_resources(
    type: str | None = Query(default=None),
    kind: str | None = Query(default=None),
    status: str | None = Query(default=None),
    _: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> list[ResourceOut]:
    stmt = select(Resource).order_by(Resource.type, Resource.name)
    if type:
        stmt = stmt.where(Resource.type == type)
    if kind:
        stmt = stmt.where(Resource.kind == kind)
    if status:
        stmt = stmt.where(Resource.status == status)
    resources = db.scalars(stmt).all()
    return [
        ResourceOut(
            id=r.id,
            type=r.type,
            kind=r.kind,
            name=r.name,
            status=r.status,
            engine_hours=float(r.engine_hours),
            next_service_hours=float(r.next_service_hours) if r.next_service_hours is not None else None,
        )
        for r in resources
    ]


@router.get("/services", response_model=list[ServiceOut])
def list_services(
    _: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> list[ServiceOut]:
    services = db.scalars(select(Service).where(Service.active.is_(True)).order_by(Service.code)).all()
    return [
        ServiceOut(
            code=s.code,
            name_en=s.name_en,
            name_hi=s.name_hi,
            unit=s.unit,
            rate_paise=s.rate_paise,
            deposit_paise=s.deposit_paise,
        )
        for s in services
    ]
