import os
import sys

# Ensure backend root directory is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import argparse
import asyncio
import logging
from sqlalchemy import select
from app.core.database import AsyncSessionLocal
from app.core.security import hash_password
from app.models.user import User

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("seed_admin")

async def seed_admin(email: str, password: str, display_name: str | None = None) -> None:
    email_clean = email.strip().lower()
    if not email_clean or not password:
        logger.error("Email and password cannot be empty.")
        sys.exit(1)

    derived_display_name = display_name.strip() if display_name else email_clean.split("@")[0]

    hashed = hash_password(password)

    async with AsyncSessionLocal() as db:
        try:
            # Check if user already exists with this email
            stmt = select(User).where(User.email == email_clean)
            res = await db.execute(stmt)
            existing_user = res.scalar_one_or_none()

            if existing_user:
                logger.info(f"User with email '{email_clean}' already exists (ID: {existing_user.id}). Updating to ADMIN...")
                existing_user.role = "admin"
                existing_user.tier = "pro"
                existing_user.is_active = True
                existing_user.is_verified = True
                existing_user.hashed_password = hashed
                if not existing_user.display_name:
                    existing_user.display_name = derived_display_name

                await db.commit()
                await db.refresh(existing_user)
                logger.info(f"Successfully updated user '{email_clean}' to role=ADMIN, tier=PRO, is_active=True with updated password.")
            else:
                logger.info(f"Creating brand-new ADMIN user for '{email_clean}'...")
                new_user = User(
                    email=email_clean,
                    display_name=derived_display_name,
                    hashed_password=hashed,
                    role="admin",
                    tier="pro",
                    is_active=True,
                    is_verified=True,
                )
                db.add(new_user)
                await db.commit()
                await db.refresh(new_user)
                logger.info(f"Successfully created new ADMIN user (ID: {new_user.id}, Email: '{new_user.email}', Role: '{new_user.role}', Tier: '{new_user.tier}').")

        except Exception as e:
            await db.rollback()
            logger.error(f"Error seeding admin: {e}", exc_info=True)
            sys.exit(1)

def main():
    parser = argparse.ArgumentParser(description="Seed or update an administrator account for EngBattle.")
    parser.add_argument("--email", required=True, help="Email address of the admin account")
    parser.add_argument("--password", required=True, help="Password for the admin account")
    parser.add_argument("--display-name", required=False, default=None, help="Optional display name")

    args = parser.parse_args()
    asyncio.run(seed_admin(
        email=args.email,
        password=args.password,
        display_name=args.display_name
    ))

if __name__ == "__main__":
    main()
