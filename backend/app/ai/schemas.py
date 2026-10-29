from typing import Optional, Any
from pydantic import BaseModel, Field


class SentenceEvaluationAIResponse(BaseModel):
    """Structured evaluation output for a single translated sentence."""
    sentence_index: Optional[int] = None
    score: float = Field(..., description="Overall score out of 100")
    accuracy_score: float = Field(..., description="Accuracy score out of 100")
    grammar_score: float = Field(..., description="Grammar score out of 100")
    vocabulary_score: float = Field(..., description="Vocabulary score out of 100")
    naturalness_score: float = Field(..., description="Naturalness score out of 100")
    ai_suggestion: str = Field(..., description="Optimal native English translation suggested by AI")
    feedback: str = Field(..., description="Detailed constructive feedback in Vietnamese explaining strengths, errors, and fixes")


class PlayerCoEvaluationAIItem(BaseModel):
    """Evaluation output for a single player in comparative co-evaluation."""
    user_id: str = Field(..., description="Identifier or user ID of the player")
    ai_feedback_summary: str = Field(..., description="Overall pedagogical and comparative summary for this player")
    strengths: list[str] = Field(default_factory=list, description="Key strengths demonstrated in the match")
    areas_for_improvement: list[str] = Field(default_factory=list, description="Key areas to improve")
    sentence_evaluations: list[SentenceEvaluationAIResponse] = Field(
        default_factory=list, description="Sentence-level evaluations"
    )


class RoomCoEvaluationAIResponse(BaseModel):
    """Top-level comparative co-evaluation output for all room participants."""
    players: list[PlayerCoEvaluationAIItem] = Field(..., description="List of evaluated players")


class GeneratedSentenceSchema(BaseModel):
    """Schema for each sentence extracted from the generated context story."""
    order_index: int = Field(..., description="0-based sequence index")
    content_vi: str = Field(..., description="Vietnamese sentence from the context story")
    reference_translations: list[str] = Field(..., description="2-3 accurate natural English reference translations")
    key_vocabulary: list[str] = Field(default_factory=list, description="3-5 key vocabulary, collocations or idioms")
    hint: Optional[str] = Field(None, description="Grammar or vocabulary hint for translation")


class ExamGenerationAIResponse(BaseModel):
    """Structured output for complete exam generation."""
    title: str = Field(..., description="Engaging title of the reading/battle exam")
    topic: str = Field(..., description="Topic of the exam")
    difficulty: str = Field(..., description="Difficulty level, e.g., B1, B2, C1")
    context_text: str = Field(..., description="Complete cohesive story/article in Vietnamese")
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


# ------------------------------------------------------------------------------
# Gemini REST API responseSchema definitions for Structured Outputs
# ------------------------------------------------------------------------------

SENTENCE_EVALUATION_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "score": {
            "type": "NUMBER",
            "description": "Overall score out of 100",
        },
        "accuracy_score": {
            "type": "NUMBER",
            "description": "Accuracy score out of 100",
        },
        "grammar_score": {
            "type": "NUMBER",
            "description": "Grammar score out of 100",
        },
        "vocabulary_score": {
            "type": "NUMBER",
            "description": "Vocabulary score out of 100",
        },
        "naturalness_score": {
            "type": "NUMBER",
            "description": "Naturalness score out of 100",
        },
        "ai_suggestion": {
            "type": "STRING",
            "description": "Optimal native English translation",
        },
        "feedback": {
            "type": "STRING",
            "description": "Detailed pedagogical feedback in Vietnamese",
        },
    },
    "required": [
        "score",
        "accuracy_score",
        "grammar_score",
        "vocabulary_score",
        "naturalness_score",
        "ai_suggestion",
        "feedback",
    ],
}

CO_EVALUATION_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "players": {
            "type": "ARRAY",
            "description": "List of evaluated players participating in the match",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "user_id": {
                        "type": "STRING",
                        "description": "Unique identifier of the player",
                    },
                    "ai_feedback_summary": {
                        "type": "STRING",
                        "description": "Pedagogical comparative summary for this player in Vietnamese",
                    },
                    "strengths": {
                        "type": "ARRAY",
                        "description": "Key strengths demonstrated by the player",
                        "items": {"type": "STRING"},
                    },
                    "areas_for_improvement": {
                        "type": "ARRAY",
                        "description": "Key areas for improvement",
                        "items": {"type": "STRING"},
                    },
                    "sentence_evaluations": {
                        "type": "ARRAY",
                        "description": "Evaluations for each sentence translated by this player",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "sentence_index": {
                                    "type": "INTEGER",
                                    "description": "1-based index of the translated sentence",
                                },
                                "score": {
                                    "type": "NUMBER",
                                    "description": "Overall sentence score (0-100)",
                                },
                                "accuracy_score": {
                                    "type": "NUMBER",
                                    "description": "Accuracy score (0-100)",
                                },
                                "grammar_score": {
                                    "type": "NUMBER",
                                    "description": "Grammar score (0-100)",
                                },
                                "vocabulary_score": {
                                    "type": "NUMBER",
                                    "description": "Vocabulary score (0-100)",
                                },
                                "naturalness_score": {
                                    "type": "NUMBER",
                                    "description": "Naturalness score (0-100)",
                                },
                                "ai_suggestion": {
                                    "type": "STRING",
                                    "description": "Optimal native English translation",
                                },
                                "feedback": {
                                    "type": "STRING",
                                    "description": "Pedagogical feedback in Vietnamese",
                                },
                            },
                            "required": [
                                "sentence_index",
                                "score",
                                "accuracy_score",
                                "grammar_score",
                                "vocabulary_score",
                                "naturalness_score",
                                "ai_suggestion",
                                "feedback",
                            ],
                        },
                    },
                },
                "required": [
                    "user_id",
                    "ai_feedback_summary",
                    "strengths",
                    "areas_for_improvement",
                    "sentence_evaluations",
                ],
            },
        }
    },
    "required": ["players"],
}

BATCH_EVALUATION_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "ARRAY",
    "description": "List of sentence evaluations",
    "items": {
        "type": "OBJECT",
        "properties": {
            "sentence_index": {
                "type": "INTEGER",
                "description": "Index of the sentence",
            },
            "score": {
                "type": "NUMBER",
                "description": "Overall sentence score",
            },
            "accuracy_score": {
                "type": "NUMBER",
                "description": "Accuracy score",
            },
            "grammar_score": {
                "type": "NUMBER",
                "description": "Grammar score",
            },
            "vocabulary_score": {
                "type": "NUMBER",
                "description": "Vocabulary score",
            },
            "naturalness_score": {
                "type": "NUMBER",
                "description": "Naturalness score",
            },
            "ai_suggestion": {
                "type": "STRING",
                "description": "Optimal English translation",
            },
            "feedback": {
                "type": "STRING",
                "description": "Feedback in Vietnamese",
            },
        },
        "required": [
            "sentence_index",
            "score",
            "accuracy_score",
            "grammar_score",
            "vocabulary_score",
            "naturalness_score",
            "ai_suggestion",
            "feedback",
        ],
    },
}

EXAM_GENERATION_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "title": {
            "type": "STRING",
            "description": "Engaging title of the exam",
        },
        "topic": {
            "type": "STRING",
            "description": "Topic of the exam",
        },
        "difficulty": {
            "type": "STRING",
            "description": "Difficulty level (e.g. Easy, Medium, Hard, B1, B2)",
        },
        "context_text": {
            "type": "STRING",
            "description": "Complete Vietnamese context reading passage",
        },
        "sentences": {
            "type": "ARRAY",
            "description": "List of segmented sentences for translation",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "order_index": {
                        "type": "INTEGER",
                        "description": "1-based sentence sequence index",
                    },
                    "content_vi": {
                        "type": "STRING",
                        "description": "Vietnamese sentence from the context passage",
                    },
                    "reference_translations": {
                        "type": "ARRAY",
                        "description": "Accurate natural English reference translations",
                        "items": {"type": "STRING"},
                    },
                    "key_vocabulary": {
                        "type": "ARRAY",
                        "description": "Key vocabulary or phrases",
                        "items": {"type": "STRING"},
                    },
                    "hint": {
                        "type": "STRING",
                        "description": "Vocabulary or grammar hint",
                    },
                },
                "required": [
                    "order_index",
                    "content_vi",
                    "reference_translations",
                    "key_vocabulary",
                ],
            },
        },
    },
    "required": [
        "title",
        "topic",
        "difficulty",
        "context_text",
        "sentences",
    ],
}
