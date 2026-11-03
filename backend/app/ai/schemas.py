from typing import Literal, Optional
from pydantic import BaseModel, Field, create_model

from app.core.constants import EXAM_TOPIC_MAX_LENGTH

from .call_log import AIActionType

AIThinkingLevel = Literal["minimal", "low", "medium", "high"]


class SentenceEvaluationAIResponse(BaseModel):
    """Structured evaluation output for a single translated sentence."""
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
    player_label: str = Field(..., description="Anonymous player label such as P1")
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
    """Structured AI output of exam generation, including the topic moderation decision."""
    topic_allowed: bool = Field(..., description="Whether the requested topic is acceptable")
    rejection_reason: Optional[str] = Field(None, description="Short Vietnamese reason when the topic is rejected")
    title: str = Field(..., description="Engaging title of the exam")
    topic: str = Field(..., max_length=EXAM_TOPIC_MAX_LENGTH, description="Short topic label of the exam")
    sentences: list[GeneratedSentenceSchema] = Field(
        ..., description="Sentences of the Vietnamese context passage, in passage order"
    )


class GeneratedExam(BaseModel):
    """Generated exam with its context passage assembled from the sentences."""
    title: str
    topic: str
    context_text: str
    sentences: list[GeneratedSentenceSchema]


class AIModelPrice(BaseModel):
    """USD price per million tokens of one Gemini model."""
    input_per_1m_usd: float = Field(..., ge=0)
    cached_input_per_1m_usd: float = Field(..., ge=0)
    output_per_1m_usd: float = Field(..., ge=0, description="Output price, also applied to thinking tokens")


class AdminAISettingsResponse(BaseModel):
    """Response model for Admin AI settings view."""
    models: dict[AIActionType, str]
    model_pricing: dict[str, AIModelPrice]
    key_count: int
    api_keys_masked: list[str]
    temperature_eval: float
    temperature_gen: float
    cooldown_seconds: int = 60
    thinking_levels: dict[AIActionType, AIThinkingLevel]
    updated_at: Optional[str] = None


class UpdateAdminAISettingsPayload(BaseModel):
    """Payload model for updating Admin AI settings."""
    models: Optional[dict[AIActionType, str]] = None
    model_pricing: Optional[dict[str, AIModelPrice]] = None
    api_keys: Optional[list[str]] = None
    temperature_eval: Optional[float] = None
    temperature_gen: Optional[float] = None
    cooldown_seconds: Optional[int] = None
    thinking_levels: Optional[dict[AIActionType, AIThinkingLevel]] = None


class WritingGuideAIResponse(BaseModel):
    """Generated hints and sample answer of a writing prompt for one target level."""
    outline: list[str] = Field(..., description="Outline steps in Vietnamese, one item per paragraph or move")
    vocabulary: list[str] = Field(
        ..., description="English words or phrases formatted as 'word (part of speech): Vietnamese meaning'"
    )
    structures: list[str] = Field(
        ..., description="English example sentence patterns, each followed by ' — ' and a short Vietnamese usage note"
    )
    sample_answer: str = Field(..., description="Complete English sample answer written at the target level")


class WritingCriterionAIItem(BaseModel):
    """Assessment of one scoring criterion of a writing answer."""
    key: str = Field(..., description="Criterion key exactly as listed in the rubric")
    score: Optional[int] = Field(
        default=None, description="Whole-band score for IELTS criteria; null for TOEIC criteria"
    )
    strengths: str = Field(..., description="Strengths for this criterion, in Vietnamese")
    weaknesses: str = Field(..., description="Weaknesses for this criterion, in Vietnamese")


class WritingCorrectionAIItem(BaseModel):
    """One error found in the learner answer."""
    original: str = Field(..., description="Exact excerpt copied from the learner answer")
    corrected: str = Field(..., description="Corrected English excerpt")
    explanation: str = Field(..., description="Short explanation of the error, in Vietnamese")


class WritingGradeCorrectionAIItem(WritingCorrectionAIItem):
    """One error or improvement suggestion found in a graded learner answer."""
    kind: Literal["error", "improvement"] = Field(
        ...,
        description='"error" for a real grammar, vocabulary, spelling or meaning mistake; '
        '"improvement" for a correct excerpt that can be more natural, precise or higher-band',
    )


class WritingGradeAIResponse(BaseModel):
    """Structured grading output of one writing answer."""
    criteria: list[WritingCriterionAIItem] = Field(..., description="One item per rubric criterion")
    score: Optional[int] = Field(
        default=None, description="TOEIC question rating on the ETS scale; null for IELTS tasks"
    )
    summary: str = Field(..., description="Overall comment and the most important next step, in Vietnamese")
    corrections: list[WritingGradeCorrectionAIItem] = Field(
        ..., description="Up to 15 most important errors followed by up to 8 improvement suggestions"
    )


def build_writing_grade_response_model(task_type: str, criteria_keys: tuple[str, ...]) -> type[WritingGradeAIResponse]:
    """
    Build the grading output model of one task type, restricting criterion keys to the rubric keys and the criteria
    list to exactly one item per key.

    Parameters:
        task_type: Task type key, used in the model names.
        criteria_keys: Rubric criterion keys of the task type, in rubric order.

    Returns:
        A WritingGradeAIResponse subclass for the task type.
    """
    criterion_model = create_model(
        f"WritingCriterionAIItem_{task_type}",
        __base__=WritingCriterionAIItem,
        key=(Literal[criteria_keys], Field(..., description="Criterion key exactly as listed in the rubric")),
    )
    return create_model(
        f"WritingGradeAIResponse_{task_type}",
        __base__=WritingGradeAIResponse,
        criteria=(
            list[criterion_model],
            Field(
                ...,
                min_length=len(criteria_keys),
                max_length=len(criteria_keys),
                description="One item per rubric criterion, in rubric order",
            ),
        ),
    )


class WritingRewriteAIResponse(BaseModel):
    """Improved version of a learner answer at a target level."""
    rewrite: str = Field(..., description="Improved English version keeping the learner's ideas")


class WritingDraftFeedbackAIResponse(BaseModel):
    """Formative feedback on an unfinished writing draft."""
    suggestions: list[str] = Field(..., description="2 to 3 concrete next steps in Vietnamese")
    issues: list[WritingCorrectionAIItem] = Field(..., description="Up to 3 most important errors in the draft")
