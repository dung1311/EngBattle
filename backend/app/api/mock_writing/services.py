from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.writing.attempt_services import WritingAttemptService, build_prompt_snapshot
from app.api.writing.services import WritingTestService
from app.core.config import settings
from app.core.constants import (
    WRITING_ATTEMPT_GRADED,
    WRITING_ATTEMPT_IN_PROGRESS,
    WRITING_ATTEMPT_SUBMITTED_STATUSES,
    WRITING_EXAM_TYPES,
    WRITING_MODE_MOCK,
    WRITING_TEST_STRUCTURE,
)
from app.core.permissions import WRITING_MOCK_QUOTA_FEATURE, release_quota, reserve_writing_quota
from app.models.user import User
from app.models.writing import WritingAnswer, WritingAttempt, WritingPrompt, WritingTest, WritingTestItem
from app.schemas.mock_writing import StartMockAttemptPayload, MockWritingExamMeta, MockWritingMetaResponse

TEST_UNAVAILABLE_MESSAGE = "Đề thi thử không tồn tại hoặc chưa được mở cho người học."


class MockWritingService:
    """Mock test operations: browsing published tests and starting timed mock test attempts."""

    @staticmethod
    def get_meta() -> MockWritingMetaResponse:
        """
        Build the mock test configuration of every exam type.

        Returns:
            Mock test duration per exam type and the submission grace period.
        """
        return MockWritingMetaResponse(
            exams=[
                MockWritingExamMeta(
                    exam_type=exam_type,
                    duration_minutes=WritingTestService.get_duration_minutes(exam_type),
                )
                for exam_type in WRITING_EXAM_TYPES
            ],
            submit_grace_seconds=settings.writing_submit_grace_seconds,
        )

    @staticmethod
    async def list_tests(
        db: AsyncSession, user: User, exam_type: str
    ) -> list[tuple[WritingTest, int, Optional[float]]]:
        """
        List published mock tests of an exam type with the learner's submission statistics.

        Parameters:
            db: Database session.
            user: Learner.
            exam_type: Exam type key.

        Returns:
            List of (test, attempt_count, best_score) tuples, newest first; attempt_count counts the learner's
            submitted attempts of the test and best_score is the highest overall score of its graded attempts.
        """
        stmt = (
            select(WritingTest)
            .where(
                WritingTest.exam_type == exam_type,
                WritingTest.is_published.is_(True),
                WritingTest.deleted_at.is_(None),
            )
            .order_by(WritingTest.created_at.desc())
        )
        tests = list((await db.execute(stmt)).scalars().all())
        if not tests:
            return []
        stats_stmt = (
            select(
                WritingAttempt.test_id,
                func.count(WritingAttempt.id),
                func.max(case((WritingAttempt.status == WRITING_ATTEMPT_GRADED, WritingAttempt.overall_score))),
            )
            .where(
                WritingAttempt.user_id == user.id,
                WritingAttempt.status.in_(WRITING_ATTEMPT_SUBMITTED_STATUSES),
                WritingAttempt.test_id.in_([t.id for t in tests]),
            )
            .group_by(WritingAttempt.test_id)
        )
        stats = {row[0]: (int(row[1]), row[2]) for row in (await db.execute(stats_stmt)).all()}
        result: list[tuple[WritingTest, int, Optional[float]]] = []
        for test in tests:
            attempt_count, best_score = stats.get(test.id, (0, None))
            result.append((test, attempt_count, float(best_score) if best_score is not None else None))
        return result

    @staticmethod
    async def get_active_attempt(db: AsyncSession, user: User) -> Optional[WritingAttempt]:
        """
        Return the learner's in-progress mock test attempt after expiring overdue ones.

        Parameters:
            db: Database session.
            user: Learner.

        Returns:
            The in-progress mock test attempt with answers loaded, or None.
        """
        await WritingAttemptService.expire_overdue_attempts(db, user.id)
        return await WritingAttemptService.find_active_attempt(db, user, WRITING_MODE_MOCK)

    @staticmethod
    async def start_attempt(db: AsyncSession, user: User, payload: StartMockAttemptPayload) -> WritingAttempt:
        """
        Start a mock test attempt reserving one mock test quota, or return the learner's in-progress attempt of the
        same test.

        Parameters:
            db: Database session.
            user: Learner.
            payload: Test to start.

        Returns:
            The started or resumed attempt with answers loaded.

        Raises:
            HTTPException: 404 when the test is unavailable; 409 when another mock test is in progress;
                429 when the mock test quota is exhausted.
        """
        existing = await MockWritingService.get_active_attempt(db, user)
        if existing:
            if existing.test_id == payload.test_id:
                return existing
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f'Bạn đang làm đề thi thử "{existing.title}". Hãy nộp hoặc bỏ bài đó trước khi bắt đầu đề khác.',
            )

        stmt = (
            select(WritingTest)
            .options(
                selectinload(WritingTest.items)
                .selectinload(WritingTestItem.prompt)
                .selectinload(WritingPrompt.topic)
            )
            .where(
                WritingTest.id == payload.test_id,
                WritingTest.is_published.is_(True),
                WritingTest.deleted_at.is_(None),
            )
        )
        test = (await db.execute(stmt)).scalars().first()
        if not test or len(test.items) != len(WRITING_TEST_STRUCTURE[test.exam_type]):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=TEST_UNAVAILABLE_MESSAGE)

        quota_key = await reserve_writing_quota(user, WRITING_MOCK_QUOTA_FEATURE)
        try:
            now = datetime.now(timezone.utc)
            attempt = WritingAttempt(
                user_id=user.id,
                mode=WRITING_MODE_MOCK,
                exam_type=test.exam_type,
                test_id=test.id,
                title=test.title,
                status=WRITING_ATTEMPT_IN_PROGRESS,
                started_at=now,
                deadline_at=now + timedelta(minutes=WritingTestService.get_duration_minutes(test.exam_type)),
            )
            attempt.answers = [
                WritingAnswer(
                    order_index=item.order_index,
                    prompt_id=item.prompt_id,
                    task_type=item.prompt.task_type,
                    prompt_snapshot=build_prompt_snapshot(item.prompt),
                    content="",
                    word_count=0,
                )
                for item in test.items
            ]
            db.add(attempt)
            await db.commit()
        except IntegrityError:
            await db.rollback()
            await release_quota([quota_key])
            existing = await WritingAttemptService.find_active_attempt(db, user, WRITING_MODE_MOCK)
            if existing is None or existing.test_id != payload.test_id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Bạn đang có một đề thi thử khác chưa hoàn thành.",
                )
            return existing
        except Exception:
            await db.rollback()
            await release_quota([quota_key])
            raise
        return await WritingAttemptService.get_attempt(db, user, attempt.id, WRITING_MODE_MOCK)
