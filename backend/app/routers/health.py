"""Health check (no login): is the API up and can it reach the database?"""
from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db import get_db
from app.timeutil import ist_iso, now_utc

router = APIRouter(tags=["health"])


@router.get("/health")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False
    body = {"status": "ok" if db_ok else "degraded", "db": "ok" if db_ok else "down", "time": ist_iso(now_utc())}
    return JSONResponse(body, status_code=200 if db_ok else 503)
