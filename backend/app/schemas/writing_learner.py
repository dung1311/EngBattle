import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field, model_validator

from app.core.constants import WRITING_MODE_MOCK, WRITING_MODE_PATTERN, WRITING_MODE_PRACTICE
from app.schemas.writing import WritingTopicRef

WRITING_ANSWER_MAX_LENGTH = 20000


class WritingTaskMeta(BaseModel):
    """Recommended time and minimum word count of one task type."""
    task_type: str
    recommended_minutes: Optional[int] = None
    min_words: Optional[int] = None


class WritingExamMeta(BaseModel):
    """Learner-facing configuration of one exam type."""
    exam_type: str
    target_levels: list[str]
    test_duration_minutes: int
    tasks: list[WritingTaskMeta]


class WritingLearnerMetaResponse(BaseModel):
    """Learner-facing configuration of every exam type."""
    exams: list[WritingExamMeta]
    submit_grace_seconds: int


class LearnerTopicItem(BaseModel):
    """Topic with its number of published prompts."""
    id: uuid.UUID
    slug: str
    name: str
    prompt_count: int


class LearnerPromptItem(BaseModel):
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


class LearnerPromptListResponse(BaseModel):
    """Paginated prompt bank."""
    total: int
    page: int
    limit: int
    items: list[LearnerPromptItem]


class LearnerTestItem(BaseModel):
    """Published mock test summary."""
    id: uuid.UUID
    exam_type: str
    title: str
    total_slots: int
    duration_minutes: int
    is_done: bool


class StartWritingAttemptPayload(BaseModel):
    """Payload to start or resume a practice or mock attempt."""
    mode: str = Field(..., pattern=WRITING_MODE_PATTERN)
    prompt_id: Optional[uuid.UUID] = None
    test_id: Optional[uuid.UUID] = None
    target_level: Optional[str] = Field(default=None, max_length=10)

    @model_validator(mode="after")
    def check_mode_fields(self) -> "StartWritingAttemptPayload":
        """
        Require prompt_id and target_level for practice, and test_id only for mock.

        Raises:
            ValueError: When the fields do not match the mode.
        """
        if self.mode == WRITING_MODE_PRACTICE:
            if self.prompt_id is None or self.target_level is None or self.test_id is not None:
                raise ValueError("Luyện tập cần chọn câu hỏi và band mục tiêu.")
        if self.mode == WRITING_MODE_MOCK:
            if self.test_id is None or self.prompt_id is not None or self.target_level is not None:
                raise ValueError("Thi thử chỉ cần chọn đề thi thử.")
        return self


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


class LearnerAnswer(BaseModel):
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


class LearnerAttemptDetail(BaseModel):
    """Attempt with its answers and server time for timer synchronisation."""
    id: uuid.UUID
    mode: str
    exam_type: str
    title: str
    target_level: Optional[str] = None
    status: str
    started_at: datetime
    deadline_at: Optional[datetime] = None
    submitted_at: Optional[datetime] = None
    server_now: datetime
    overall_score: Optional[float] = None
    feedback_level: Optional[str] = None
    evaluation_error: Optional[str] = None
    graded_at: Optional[datetime] = None
    draft_feedback_limit: int
    answers: list[LearnerAnswer]


class UpdateAttemptLevelPayload(BaseModel):
    """Payload to change the target level of a practice attempt."""
    target_level: str = Field(..., min_length=1, max_length=10)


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


class LearnerGuideResponse(BaseModel):
    """Practice hints of a prompt for one target level, without the sample answer."""
    target_level: str
    outline: list[str]
    vocabulary: list[str]
    structures: list[str]


class LearnerAttemptItem(BaseModel):
    """Attempt summary for the history list."""
    id: uuid.UUID
    mode: str
    exam_type: str
    title: str
    task_types: list[str]
    target_level: Optional[str] = None
    status: str
    started_at: datetime
    deadline_at: Optional[datetime] = None
    submitted_at: Optional[datetime] = None
    updated_at: datetime
    total_words: int
    overall_score: Optional[float] = None
    max_score: Optional[float] = None


class LearnerAttemptStats(BaseModel):
    """Attempt counts matching the history filters except the mode filter."""
    total: int
    practice: int
    mock: int


class LearnerAttemptListResponse(BaseModel):
    """Paginated attempt history with counts."""
    total: int
    page: int
    limit: int
    stats: LearnerAttemptStats
    items: list[LearnerAttemptItem]


class DraftFeedbackPayload(BaseModel):
    """Current draft sent for formative feedback."""
    content: str = Field(..., max_length=WRITING_ANSWER_MAX_LENGTH)


class DraftFeedbackResponse(BaseModel):
    """Formative feedback on a draft with the remaining request count."""
    suggestions: list[str]
    issues: list[WritingCorrectionResult]
    remaining: int
    limit: int
