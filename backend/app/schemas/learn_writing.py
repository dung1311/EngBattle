import uuid
from typing import Optional

from pydantic import BaseModel, Field

from app.schemas.writing import WritingTopicRef
from app.schemas.writing_attempt import (
    WRITING_ANSWER_MAX_LENGTH,
    WritingAttemptDetailBase,
    WritingAttemptItemBase,
    WritingCorrectionResult,
)


class LearnWritingTaskMeta(BaseModel):
    """Recommended time and minimum word count of one task type."""
    task_type: str
    recommended_minutes: Optional[int] = None
    min_words: Optional[int] = None


class LearnWritingExamMeta(BaseModel):
    """Practice configuration of one exam type."""
    exam_type: str
    target_levels: list[str]
    tasks: list[LearnWritingTaskMeta]


class LearnWritingMetaResponse(BaseModel):
    """Practice configuration of every exam type."""
    exams: list[LearnWritingExamMeta]


class LearnTopicItem(BaseModel):
    """Topic with its number of published prompts."""
    id: uuid.UUID
    slug: str
    name: str
    prompt_count: int


class LearnPromptItem(BaseModel):
    """Published prompt shown in suggestions and the prompt bank."""
    id: uuid.UUID
    exam_type: str
    task_type: str
    title: str
    topic: WritingTopicRef
    prompt_text: str
    image_url: Optional[str] = None
    required_words: Optional[list[str]] = None
    is_done: bool


class LearnPromptListResponse(BaseModel):
    """Paginated prompt bank."""
    total: int
    page: int
    limit: int
    items: list[LearnPromptItem]


class StartLearnAttemptPayload(BaseModel):
    """Payload to start or resume a practice attempt on one prompt."""
    prompt_id: uuid.UUID
    target_level: str = Field(..., min_length=1, max_length=10)


class LearnAttemptDetail(WritingAttemptDetailBase):
    """Practice attempt with its answers, target level, per-answer draft feedback limit and today's remaining draft
    feedback requests; both are null for admins, who are not limited."""
    target_level: Optional[str] = None
    draft_feedback_limit: Optional[int]
    draft_feedback_daily_remaining: Optional[int]


class LearnAttemptItem(WritingAttemptItemBase):
    """Practice attempt summary for the history list."""
    target_level: Optional[str] = None
    max_score: Optional[float] = None


class LearnAttemptListResponse(BaseModel):
    """Paginated practice history."""
    total: int
    page: int
    limit: int
    items: list[LearnAttemptItem]


class UpdateAttemptLevelPayload(BaseModel):
    """Payload to change the target level of a practice attempt."""
    target_level: str = Field(..., min_length=1, max_length=10)


class LearnGuideResponse(BaseModel):
    """Practice hints of a prompt for one target level, without the sample answer."""
    target_level: str
    outline: list[str]
    vocabulary: list[str]
    structures: list[str]


class DraftFeedbackPayload(BaseModel):
    """Current draft sent for formative feedback."""
    content: str = Field(..., max_length=WRITING_ANSWER_MAX_LENGTH)


class DraftFeedbackResponse(BaseModel):
    """Formative feedback on a draft with the answer's used request count and today's remaining requests (null for
    admins, who are not limited)."""
    suggestions: list[str]
    issues: list[WritingCorrectionResult]
    hint_count: int
    daily_remaining: Optional[int]
