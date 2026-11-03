import uuid
import datetime
from pydantic import BaseModel, ConfigDict, Field, model_validator
from app.core.constants import EXAM_DIFFICULTY_PATTERN, EXAM_TOPIC_MAX_LENGTH

class ExamSentencePublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    order_index: int
    content_vi: str
    hint: str | None = None
    key_vocabulary: list[str] | None = None

class ExamSentenceAdmin(ExamSentencePublic):
    reference_translations: list[str] = Field(default_factory=list)

class ExamSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str | None = None
    title: str
    topic: str
    difficulty: str
    sentence_count: int
    context_text: str
    is_published: bool
    source: str
    created_at: datetime.datetime

class ExamDetail(ExamSummary):
    sentences: list[ExamSentencePublic] = Field(default_factory=list)

class ExamTopicSummary(BaseModel):
    topic: str
    name_vi: str
    name_en: str
    exam_count: int

class CreateExamSentenceRequest(BaseModel):
    order_index: int = Field(ge=1)
    content_vi: str = Field(min_length=3)
    reference_translations: list[str] = Field(min_length=1)
    hint: str | None = None
    key_vocabulary: list[str] = Field(default_factory=list)

class CreateExamRequest(BaseModel):
    title: str = Field(min_length=3, max_length=255)
    topic: str = Field(min_length=2, max_length=EXAM_TOPIC_MAX_LENGTH)
    difficulty: str = Field(default="medium", pattern=EXAM_DIFFICULTY_PATTERN)
    context_text: str = Field(min_length=10)
    sentences: list[CreateExamSentenceRequest] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_sentence_order(self) -> "CreateExamRequest":
        """
        Ensure sentence order_index values are exactly 1..N.

        Raises:
            ValueError: When order_index values are not a contiguous 1-based sequence.
        """
        if sorted(s.order_index for s in self.sentences) != list(range(1, len(self.sentences) + 1)):
            raise ValueError("order_index của các câu phải liên tục từ 1 đến số lượng câu.")
        return self
