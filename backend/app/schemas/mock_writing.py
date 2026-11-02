import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel

from app.schemas.writing_attempt import WritingAttemptDetailBase, WritingAttemptItemBase


class MockWritingExamMeta(BaseModel):
    """Mock test configuration of one exam type."""
    exam_type: str
    duration_minutes: int


class MockWritingMetaResponse(BaseModel):
    """Mock test configuration of every exam type."""
    exams: list[MockWritingExamMeta]
    submit_grace_seconds: int


class MockTestItem(BaseModel):
    """Published mock test summary with the learner's submission statistics."""
    id: uuid.UUID
    exam_type: str
    title: str
    total_slots: int
    duration_minutes: int
    attempt_count: int
    best_score: Optional[float] = None


class StartMockAttemptPayload(BaseModel):
    """Payload to start or resume a mock test attempt."""
    test_id: uuid.UUID


class MockAttemptDetail(WritingAttemptDetailBase):
    """Mock test attempt with its answers, deadline and server time for timer synchronisation."""
    deadline_at: Optional[datetime] = None
    server_now: datetime


class MockAttemptItem(WritingAttemptItemBase):
    """Mock test attempt summary for the history list."""
    deadline_at: Optional[datetime] = None


class MockAttemptListResponse(BaseModel):
    """Paginated mock test history."""
    total: int
    page: int
    limit: int
    items: list[MockAttemptItem]
