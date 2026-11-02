import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel

from app.schemas.writing_attempt import WritingAnswerFullResult, WritingPromptSnapshot


class AdminWritingAttemptUser(BaseModel):
    """Learner owning an attempt."""
    id: uuid.UUID
    email: str
    display_name: Optional[str] = None


class AdminWritingAttemptItem(BaseModel):
    """Attempt summary for the admin monitoring table."""
    id: uuid.UUID
    user: AdminWritingAttemptUser
    mode: str
    exam_type: str
    title: str
    status: str
    target_level: Optional[str] = None
    overall_score: Optional[float] = None
    max_score: Optional[float] = None
    evaluation_attempts: int
    evaluation_error: Optional[str] = None
    total_words: int
    started_at: datetime
    submitted_at: Optional[datetime] = None
    graded_at: Optional[datetime] = None
    updated_at: datetime


class AdminWritingAttemptCounters(BaseModel):
    """Grading counters of an exam type."""
    submitted: int
    grading: int
    failed: int
    graded_today: int


class AdminWritingAttemptListResponse(BaseModel):
    """Paginated admin attempt list with grading counters."""
    total: int
    page: int
    limit: int
    counters: AdminWritingAttemptCounters
    items: list[AdminWritingAttemptItem]


class AdminWritingAnswerDetail(BaseModel):
    """Answer of an attempt with its grading result."""
    order_index: int
    task_type: str
    prompt: WritingPromptSnapshot
    content: str
    word_count: int
    score: Optional[float] = None
    max_score: Optional[float] = None
    hint_count: int
    result: Optional[WritingAnswerFullResult] = None


class AdminWritingAttemptDetail(AdminWritingAttemptItem):
    """Attempt with every answer and its grading result."""
    feedback_level: Optional[str] = None
    answers: list[AdminWritingAnswerDetail]


class AdminRegradeFailedResponse(BaseModel):
    """Number of failed attempts queued for grading."""
    queued: int


class ToeicLevelRule(BaseModel):
    """Configured TOEIC proficiency level rule used for the estimated scaled score."""
    min_score: int
    max_score: int
    picture_min: int
    email_min: int
    opinion_min: int
    raw_min: int
