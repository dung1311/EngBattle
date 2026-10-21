from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.schemas.auth import UserRegisterRequest, UserResponse
from app.models.user import User
from app.utils.check_exist import is_field_exists
from app.core.security import hash_password
from app.core.limiter import limiter

auth_router = APIRouter(prefix="/auth", tags=["Authentication"])

@auth_router.post("/register")
@limiter.limit("5/minute")
async def register(
    request: Request, payload: UserRegisterRequest, db: AsyncSession = Depends(get_db)
) -> UserResponse:
    # Check if email is exists
    if await is_field_exists(db, User, "email", payload.email):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email is already registered."
        )

    # Check if username is exists
    if await is_field_exists(db, User, "username", payload.username):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username is already registered."
        )

    new_user = User(
        email=payload.email,
        username=payload.username,
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name
    )

    db.add(new_user)
    await db.commit()
    await db.refresh(new_user)

    return UserResponse.model_validate(new_user)
