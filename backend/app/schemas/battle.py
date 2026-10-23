import uuid
import datetime
from pydantic import BaseModel, ConfigDict, Field
from app.schemas.exam import ExamSentencePublic

class BattleExamResponse(BaseModel):
    room_code: str
    room_name: str
    context_text: str
    total_sentences: int
    time_per_sentence_sec: int
    sentences: list[ExamSentencePublic]

class SubmitSentenceRequest(BaseModel):
    sentence_index: int = Field(ge=1, description="Thứ tự câu vừa dịch (1-based)")
    sentence_id: uuid.UUID = Field(description="ID của câu trong đề thi")
    translated_text: str = Field(min_length=1, max_length=2000, description="Bản dịch tiếng Anh của người chơi")
    time_spent_seconds: int = Field(default=0, ge=0, description="Thời gian thực hiện câu này (giây)")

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
    accuracy_score: float # Đúng ý
    grammar_score: float # Ngữ pháp
    vocabulary_score: float # Từ vựng
    naturalness_score: float # Tự nhiên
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
    results: list[PlayerResultItem]
    evaluated_at: datetime.datetime | None = None
