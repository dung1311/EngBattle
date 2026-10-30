from typing import Optional
from pydantic import BaseModel, Field


class SentenceEvaluationAIResponse(BaseModel):
    """Structured evaluation output for a single translated sentence."""
    score: float = Field(..., description="Overall score out of 100")
    accuracy_score: float = Field(..., description="Accuracy score out of 100")
    grammar_score: float = Field(..., description="Grammar score out of 100")
    vocabulary_score: float = Field(..., description="Vocabulary score out of 100")
    naturalness_score: float = Field(..., description="Naturalness score out of 100")
    feedback: str = Field(..., description="Detailed pedagogical feedback in Vietnamese")


class SentenceEvaluationAIItem(SentenceEvaluationAIResponse):
    """Structured evaluation output for a sentence identified by its 1-based index."""
    sentence_index: int = Field(..., description="1-based index of the translated sentence")


class PlayerCoEvaluationAIItem(BaseModel):
    """Evaluation output for a single player in comparative co-evaluation."""
    user_id: str = Field(..., description="Unique identifier of the player")
    ai_feedback_summary: str = Field(..., description="Pedagogical comparative summary for this player in Vietnamese")
    strengths: list[str] = Field(..., description="Key strengths demonstrated by the player")
    areas_for_improvement: list[str] = Field(..., description="Key areas for improvement")
    sentence_evaluations: list[SentenceEvaluationAIItem] = Field(
        ..., description="Evaluations for each sentence translated by this player"
    )


class RoomCoEvaluationAIResponse(BaseModel):
    """Top-level comparative co-evaluation output for all room participants."""
    players: list[PlayerCoEvaluationAIItem] = Field(
        ..., description="List of evaluated players participating in the match"
    )


class GeneratedSentenceSchema(BaseModel):
    """Schema for each sentence extracted from the generated context story, listed in passage order."""
    content_vi: str = Field(..., description="Vietnamese sentence from the context passage")
    reference_translations: list[str] = Field(..., description="Accurate natural English reference translations")
    key_vocabulary: list[str] = Field(..., description="Key vocabulary or phrases")
    hint: Optional[str] = Field(None, description="Vocabulary or grammar hint")


class ExamGenerationAIResponse(BaseModel):
    """Structured output for complete exam generation."""
    title: str = Field(..., description="Engaging title of the exam")
    topic: str = Field(..., description="Topic of the exam")
    difficulty: str = Field(..., description="Difficulty level (e.g. Easy, Medium, Hard, B1, B2)")
    context_text: str = Field(..., description="Complete Vietnamese context reading passage")
    sentences: list[GeneratedSentenceSchema] = Field(..., description="List of segmented sentences for translation")


class AdminAISettingsResponse(BaseModel):
    """Response model for Admin AI settings view."""
    model_name: str
    key_count: int
    api_keys_masked: list[str]
    temperature_eval: float
    temperature_gen: float
    cooldown_seconds: int = 60
    updated_at: Optional[str] = None


class UpdateAdminAISettingsPayload(BaseModel):
    """Payload model for updating Admin AI settings."""
    model_name: Optional[str] = None
    api_keys: Optional[list[str]] = None
    temperature_eval: Optional[float] = None
    temperature_gen: Optional[float] = None
    cooldown_seconds: Optional[int] = None
