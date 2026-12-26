"""Auth endpoints: GET /me."""
from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.auth.deps import current_user
from app.models.core import User

router = APIRouter(tags=["auth"])


class MeResponse(BaseModel):
    id: int
    name: str
    role: str
    email: str | None = None


@router.get("/me", response_model=MeResponse)
def get_me(user: User = Depends(current_user)) -> MeResponse:
    return MeResponse(id=user.id, name=user.name, role=user.role, email=user.email)
