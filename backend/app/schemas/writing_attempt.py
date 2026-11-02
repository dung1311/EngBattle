import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field

WRITING_ANSWER_MAX_LENGTH = 20000


class WritingPromptSnapshot(BaseModel):
    """Prompt content frozen when the attempt started."""
    title: str
    topic_name: str
    prompt_text: str
    image_url: Optional[str] = None
    required_words: Optional[list[str]] = None


class WritingCriterionResult(BaseModel):
    """Assessment of one scoring criterion."""
    key: str
    label: str
    score: Optional[float] = None
    strengths: str
    weaknesses: str


class WritingCorrectionResult(BaseModel):
    """One correction of the learner answer."""
    original: str
    corrected: str
    explanation: str


class WritingAnswerResult(BaseModel):
    """AI feedback of one graded answer."""
    criteria: list[WritingCriterionResult] = Field(default_factory=list)
    summary: str
    corrections: list[WritingCorrectionResult] = Field(default_factory=list)
    rewrite: Optional[str] = None
    rewrite_level: Optional[str] = None
    sample_answer: Optional[str] = None


class WritingAttemptAnswer(BaseModel):
    """Answer of one prompt in an attempt."""
    order_index: int
    task_type: str
    prompt: WritingPromptSnapshot
    content: str
    word_count: int
    saved_at: Optional[datetime] = None
    recommended_minutes: Optional[int] = None
    min_words: Optional[int] = None
    score: Optional[float] = None
    max_score: Optional[float] = None
    result: Optional[WritingAnswerResult] = None
    hint_count: int


class WritingAttemptDetailBase(BaseModel):
    """Attempt fields shared by practice and mock test attempts."""
    id: uuid.UUID
    mode: str
    exam_type: str
    title: str
    status: str
    started_at: datetime
    submitted_at: Optional[datetime] = None
    overall_score: Optional[float] = None
    feedback_level: Optional[str] = None
    evaluation_error: Optional[str] = None
    graded_at: Optional[datetime] = None
    answers: list[WritingAttemptAnswer]


class WritingAttemptItemBase(BaseModel):
    """Attempt summary fields shared by practice and mock test history lists."""
    id: uuid.UUID
    mode: str
    exam_type: str
    title: str
    task_types: list[str]
    status: str
    started_at: datetime
    submitted_at: Optional[datetime] = None
    updated_at: datetime
    total_words: int
    overall_score: Optional[float] = None


class SaveAnswerPayload(BaseModel):
    """Payload to save the draft of one answer to the server."""
    content: str = Field(..., max_length=WRITING_ANSWER_MAX_LENGTH)


class SubmitAnswerItem(BaseModel):
    """Final content of one answer at submission."""
    order_index: int = Field(..., ge=1)
    content: str = Field(..., max_length=WRITING_ANSWER_MAX_LENGTH)


class SubmitAttemptPayload(BaseModel):
    """Payload to submit an attempt with the final content of its answers."""
    answers: list[SubmitAnswerItem] = Field(..., min_length=1, max_length=20)
