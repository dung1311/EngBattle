from typing import Any, Type
from sqlalchemy import exists, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Base

async def is_field_exists(
    db: AsyncSession,
    model: Type[Base],
    field_name: str,
    value: Any,
) -> bool:
    """Check if a record with the given field value already exists in the database."""
    column = getattr(model, field_name, None)
    if column is None:
        raise ValueError(f"Model {model.__name__} does not have attribute '{field_name}'")

    stmt = select(exists().where(column == value))
    result = await db.scalar(stmt)
    return bool(result)
