import uuid
import datetime
from pydantic import BaseModel, Field
from app.schemas.exam import ExamSentencePublic


class BattleExamResponse(BaseModel):
    room_code: str
    room_name: str
    context_text: str
    total_sentences: int
    match_duration_minutes: int
    started_at: datetime.datetime | None = None
    remaining_seconds: int | None = None
    is_submitted: bool = False
    user_submissions: dict[int, str] = Field(default_factory=dict)
    sentences: list[ExamSentencePublic]

class SubmitSentenceRequest(BaseModel):
    sentence_index: int = Field(ge=1, description="1-based index of the translated sentence")
    sentence_id: uuid.UUID = Field(description="Unique ID of the sentence in the exam")
    translated_text: str = Field(default="", max_length=2000, description="Player English translation text")
    time_spent_seconds: int = Field(default=0, ge=0, description="Time spent on this sentence in seconds")
    is_completed: bool = Field(default=False, description="Flag indicating if the player submitted the full exam")

class ParticipantProgress(BaseModel):
    user_id: uuid.UUID
    display_name: str
    avatar_url: str | None = None
    avatar_initials: str
    current_sentence_index: int
    total_sentences: int
    is_completed: bool
    status: str

class BattleProgressResponse(BaseModel):
    room_code: str
    status: str # in_progress, evaluating, finished
    participants: list[ParticipantProgress]
    remaining_seconds: int | None = None

class SentenceEvaluationItem(BaseModel):
    sentence_index: int
    content_vi: str
    user_translation: str
    reference_translation: str
    ai_suggestion: str
    score: float
    feedback: str

class PlayerResultItem(BaseModel):
    user_id: uuid.UUID
    display_name: str
    avatar_url: str | None = None
    avatar_initials: str
    tier: str
    rank: int # 1, 2, 3...
    total_score: float # 0 - 100
    accuracy_score: float  # Accuracy criterion (weight: 35%)
    grammar_score: float   # Grammar criterion (weight: 25%)
    vocabulary_score: float  # Vocabulary criterion (weight: 20%)
    naturalness_score: float  # Naturalness criterion (weight: 20%)
    ai_feedback_summary: str
    strengths: list[str] = Field(default_factory=list)
    areas_for_improvement: list[str] = Field(default_factory=list)
    sentence_evaluations: list[SentenceEvaluationItem] = Field(default_factory=list)

class BattleResultResponse(BaseModel):
    room_code: str
    room_name: str
    status: str # evaluating, finished
    winner_name: str | None = None
    is_tie: bool = False
    context_text: str | None = None
    results: list[PlayerResultItem]
    evaluated_at: datetime.datetime | None = None

class BattleHistoryOpponentSummary(BaseModel):
    user_id: uuid.UUID
    display_name: str
    avatar_url: str | None = None
    avatar_initials: str
    score: float | None = None
    rank: int | None = None

class BattleHistoryItemResponse(BaseModel):
    room_code: str
    room_name: str
    topic: str | None = None
    difficulty: str | None = None
    sentence_count: int
    match_duration_minutes: int
    status: str
    played_at: datetime.datetime
    user_score: float | None = None
    user_rank: int | None = None
    outcome: str | None = None
    opponents: list[BattleHistoryOpponentSummary] = Field(default_factory=list)

class BattleHistoryListResponse(BaseModel):
    total: int
    page: int
    limit: int
    items: list[BattleHistoryItemResponse]
