"""Authenticated photo uploads: check magic bytes + max 5 MB, store with random names."""
from pathlib import Path
import secrets

from fastapi import APIRouter, Depends, File, Response, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.deps import current_user, require
from app.config import get_settings
from app.db import get_db
from app.errors import ApiError
from app.models.activity import Upload
from app.models.core import User
from app.schemas.work import UploadOut

router = APIRouter(tags=["uploads"])


def _detect_image_type(data: bytes) -> tuple[str, str] | None:
    if len(data) >= 3 and data[:3] == b"\xff\xd8\xff":
        return "image/jpeg", ".jpg"
    if len(data) >= 8 and data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png", ".png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp", ".webp"
    return None


@router.post("/uploads", response_model=UploadOut, status_code=201)
async def upload_photo(
    file: UploadFile = File(...),
    user: User = Depends(require("operator", "manager", "staff")),
    db: Session = Depends(get_db),
) -> UploadOut:
    settings = get_settings()
    data = await file.read(settings.max_upload_bytes + 1)
    if len(data) == 0:
        raise ApiError(400, "bad_request", "Uploaded file is empty")
    if len(data) > settings.max_upload_bytes:
        raise ApiError(413, "file_too_large", "File exceeds 5 MB limit")

    detected = _detect_image_type(data)
    if detected is None:
        raise ApiError(415, "unsupported_file", "Only JPEG, PNG, or WebP images are allowed")
    content_type, ext = detected

    upload_dir = Path(settings.upload_dir)
    upload_dir.mkdir(parents=True, exist_ok=True)
    name = f"{secrets.token_hex(16)}{ext}"
    (upload_dir / name).write_bytes(data)

    row = Upload(
        name=name,
        content_type=content_type,
        size_bytes=len(data),
        uploaded_by=user.id,
    )
    db.add(row)
    db.commit()

    return UploadOut(
        name=name,
        url=f"/api/v1/uploads/{name}",
        content_type=content_type,
        size_bytes=len(data),
    )


@router.get("/uploads/{name}")
def get_upload(
    name: str,
    _: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> Response:
    if "/" in name or "\\" in name or ".." in name:
        raise ApiError(404, "not_found", "File not found")

    row = db.scalar(select(Upload).where(Upload.name == name))
    if row is None:
        raise ApiError(404, "not_found", "File not found")

    path = Path(get_settings().upload_dir) / row.name
    if not path.is_file():
        raise ApiError(404, "not_found", "File not found")

    return Response(
        content=path.read_bytes(),
        media_type=row.content_type,
        headers={"Cache-Control": "private, max-age=300"},
    )
