import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import HTTPException, status
from sqlalchemy import case, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.constants import (
    WRITING_ATTEMPT_FAILED,
    WRITING_ATTEMPT_GRADED,
    WRITING_ATTEMPT_GRADING,
    WRITING_ATTEMPT_SUBMITTED,
)
from app.core.queue import enqueue_writing_evaluation
from app.models.user import User
from app.models.writing import WritingAttempt
from app.utils.date import get_vietnam_today_start

ATTEMPT_NOT_FOUND_MESSAGE = "Không tìm thấy bài làm."


class WritingAdminAttemptService:
    """Admin monitoring and regrading of learner writing attempts."""

    @staticmethod
    def _filters(
        exam_type: Optional[str],
        mode: Optional[str],
        attempt_status: Optional[str],
        search: Optional[str],
    ) -> list[Any]:
        """
        Build attempt list filters.

        Parameters:
            exam_type: Exam type filter.
            mode: Mode filter.
            attempt_status: Status filter.
            search: Case-insensitive substring of the learner email or the attempt title.

        Returns:
            SQLAlchemy filter expressions; the search filter requires a join with users.
        """
        filters: list[Any] = []
        if exam_type:
            filters.append(WritingAttempt.exam_type == exam_type)
        if mode:
            filters.append(WritingAttempt.mode == mode)
        if attempt_status:
            filters.append(WritingAttempt.status == attempt_status)
        if search and search.strip():
            pattern = f"%{search.strip()}%"
            filters.append(or_(User.email.ilike(pattern), WritingAttempt.title.ilike(pattern)))
        return filters

    @staticmethod
    async def list_attempts(
        db: AsyncSession,
        exam_type: Optional[str],
        mode: Optional[str],
        attempt_status: Optional[str],
        search: Optional[str],
        page: int,
        limit: int,
    ) -> tuple[list[tuple[WritingAttempt, User]], int, dict[str, int]]:
        """
        List attempts of every learner with their users, plus grading counters of the exam type.

        Parameters:
            db: Database session.
            exam_type: Exam type filter, also applied to the counters.
            mode: Mode filter.
            attempt_status: Status filter.
            search: Case-insensitive substring of the learner email or the attempt title.
            page: 1-based page number.
            limit: Page size.

        Returns:
            A tuple of (list of (attempt with answers, user) pairs, most recently updated first; total matching
            attempts; counters {"submitted", "grading", "failed", "graded_today"}).
        """
        filters = WritingAdminAttemptService._filters(exam_type, mode, attempt_status, search)
        base = select(WritingAttempt, User).join(User, User.id == WritingAttempt.user_id).where(*filters)
        total = (
            await db.execute(
                select(func.count(WritingAttempt.id))
                .join(User, User.id == WritingAttempt.user_id)
                .where(*filters)
            )
        ).scalar_one()
        rows = (
            await db.execute(
                base.options(selectinload(WritingAttempt.answers))
                .order_by(WritingAttempt.updated_at.desc())
                .offset((page - 1) * limit)
                .limit(limit)
            )
        ).all()

        counter_filters = [WritingAttempt.exam_type == exam_type] if exam_type else []
        today_start = get_vietnam_today_start()
        counters_row = (
            await db.execute(
                select(
                    func.count(case((WritingAttempt.status == WRITING_ATTEMPT_SUBMITTED, 1))),
                    func.count(case((WritingAttempt.status == WRITING_ATTEMPT_GRADING, 1))),
                    func.count(case((WritingAttempt.status == WRITING_ATTEMPT_FAILED, 1))),
                    func.count(
                        case(
                            (
                                (WritingAttempt.status == WRITING_ATTEMPT_GRADED)
                                & (WritingAttempt.graded_at >= today_start),
                                1,
                            )
                        )
                    ),
                ).where(*counter_filters)
            )
        ).one()
        counters = {
            "submitted": int(counters_row[0]),
            "grading": int(counters_row[1]),
            "failed": int(counters_row[2]),
            "graded_today": int(counters_row[3]),
        }
        return [(attempt, user) for attempt, user in rows], total, counters

    @staticmethod
    async def get_attempt(db: AsyncSession, attempt_id: uuid.UUID) -> tuple[WritingAttempt, User]:
        """
        Load an attempt with its answers and learner.

        Parameters:
            db: Database session.
            attempt_id: Attempt identifier.

        Returns:
            A tuple of (attempt with answers, user).

        Raises:
            HTTPException: 404 when the attempt does not exist.
        """
        stmt = (
            select(WritingAttempt, User)
            .join(User, User.id == WritingAttempt.user_id)
            .options(selectinload(WritingAttempt.answers))
            .where(WritingAttempt.id == attempt_id)
            .execution_options(populate_existing=True)
        )
        row = (await db.execute(stmt)).first()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=ATTEMPT_NOT_FOUND_MESSAGE)
        return row[0], row[1]

    @staticmethod
    async def regrade_attempt(db: AsyncSession, attempt_id: uuid.UUID) -> tuple[WritingAttempt, User]:
        """
        Reset a failed attempt to submitted with a fresh retry budget and enqueue its grading.

        Parameters:
            db: Database session.
            attempt_id: Attempt identifier.

        Returns:
            A tuple of (attempt with answers, user).

        Raises:
            HTTPException: 404 when the attempt does not exist; 409 when its grading has not failed.
            RuntimeError: When the grading queue is not initialized.
        """
        updated = await db.execute(
            update(WritingAttempt)
            .where(WritingAttempt.id == attempt_id, WritingAttempt.status == WRITING_ATTEMPT_FAILED)
            .values(
                status=WRITING_ATTEMPT_SUBMITTED,
                evaluation_attempts=0,
                evaluation_error=None,
                updated_at=datetime.now(timezone.utc),
            )
        )
        await db.commit()
        if updated.rowcount == 0:
            await WritingAdminAttemptService.get_attempt(db, attempt_id)
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Chỉ chấm lại được bài chấm lỗi.")
        await enqueue_writing_evaluation(attempt_id)
        return await WritingAdminAttemptService.get_attempt(db, attempt_id)

    @staticmethod
    async def regrade_failed_attempts(db: AsyncSession, exam_type: Optional[str]) -> int:
        """
        Reset every failed attempt, optionally of one exam type, and enqueue their grading.

        Parameters:
            db: Database session.
            exam_type: Exam type filter, or None for every exam type.

        Returns:
            Number of attempts queued.

        Raises:
            RuntimeError: When the grading queue is not initialized.
        """
        filters: list[Any] = [WritingAttempt.status == WRITING_ATTEMPT_FAILED]
        if exam_type:
            filters.append(WritingAttempt.exam_type == exam_type)
        result = await db.execute(
            update(WritingAttempt)
            .where(*filters)
            .values(
                status=WRITING_ATTEMPT_SUBMITTED,
                evaluation_attempts=0,
                evaluation_error=None,
                updated_at=datetime.now(timezone.utc),
            )
            .returning(WritingAttempt.id)
        )
        attempt_ids = list(result.scalars().all())
        await db.commit()
        for attempt_id in attempt_ids:
            await enqueue_writing_evaluation(attempt_id)
        return len(attempt_ids)
