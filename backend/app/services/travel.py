"""Travel time from the depot to a village: cached -> OSRM demo -> Haversine at 25 km/h."""
import math

import httpx
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.core import Village

AVERAGE_TRACTOR_KMH = 25.0
MIN_TRAVEL_MINUTES = 5


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def osrm_drive_minutes(depot_lat: float, depot_lng: float, lat: float, lng: float) -> int | None:
    url = (
        f"https://router.project-osrm.org/route/v1/driving/"
        f"{depot_lng},{depot_lat};{lng},{lat}?overview=false"
    )
    try:
        resp = httpx.get(url, timeout=2.0)
        if resp.status_code == 200:
            routes = resp.json().get("routes") or []
            if routes and routes[0].get("duration") is not None:
                return max(MIN_TRAVEL_MINUTES, math.ceil(routes[0]["duration"] / 60.0))
    except Exception:
        return None
    return None


def get_travel_minutes(db: Session, village: Village | None) -> int:
    """Return travel time in minutes from the depot to the village, caching on the village row."""
    if village is None:
        return 0
    if village.travel_minutes is not None:
        return village.travel_minutes
    if village.lat is None or village.lng is None:
        return 0

    settings = get_settings()
    lat, lng = float(village.lat), float(village.lng)
    minutes = osrm_drive_minutes(settings.depot_lat, settings.depot_lng, lat, lng)
    if minutes is None:
        km = haversine_km(settings.depot_lat, settings.depot_lng, lat, lng)
        minutes = max(MIN_TRAVEL_MINUTES, math.ceil((km / AVERAGE_TRACTOR_KMH) * 60.0))

    village.travel_minutes = minutes
    db.flush()
    return minutes
