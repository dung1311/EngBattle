from typing import Any

from app.core.config import settings
from app.core.constants import WRITING_ATTEMPT_FAILED
from app.models.writing import WritingAnswer, WritingAttempt
from app.schemas.writing_attempt import WritingAnswerResult, WritingAttemptAnswer, WritingPromptSnapshot

GRADING_FAILED_MESSAGE = "AI chưa chấm được bài sau nhiều lần thử. Bạn có thể bấm \"Chấm lại\"."


def build_attempt_answer(answer: WritingAnswer) -> WritingAttemptAnswer:
    """
    Map an answer to the learner answer schema with its task timing and word requirements.

    Parameters:
        answer: Writing answer entity.

    Returns:
        WritingAttemptAnswer.
    """
    return WritingAttemptAnswer(
        order_index=answer.order_index,
        task_type=answer.task_type,
        prompt=WritingPromptSnapshot.model_validate(answer.prompt_snapshot),
        content=answer.content,
        word_count=answer.word_count,
        saved_at=answer.saved_at,
        recommended_minutes=settings.writing_task_recommended_minutes.get(answer.task_type),
        min_words=settings.writing_task_min_words.get(answer.task_type),
        score=float(answer.score) if answer.score is not None else None,
        max_score=float(answer.max_score) if answer.max_score is not None else None,
        result=WritingAnswerResult.model_validate(answer.ai_result) if answer.ai_result else None,
        hint_count=answer.hint_count,
    )


def attempt_detail_fields(attempt: WritingAttempt) -> dict[str, Any]:
    """
    Build the learner detail fields shared by practice and mock test attempts.

    Parameters:
        attempt: Writing attempt entity with answers loaded.

    Returns:
        Keyword arguments of WritingAttemptDetailBase; a failed grading exposes a generic learner message.
    """
    return {
        "id": attempt.id,
        "mode": attempt.mode,
        "exam_type": attempt.exam_type,
        "title": attempt.title,
        "status": attempt.status,
        "started_at": attempt.started_at,
        "submitted_at": attempt.submitted_at,
        "overall_score": float(attempt.overall_score) if attempt.overall_score is not None else None,
        "feedback_level": attempt.feedback_level,
        "evaluation_error": GRADING_FAILED_MESSAGE if attempt.status == WRITING_ATTEMPT_FAILED else None,
        "graded_at": attempt.graded_at,
        "answers": [build_attempt_answer(a) for a in attempt.answers],
    }


def attempt_item_fields(attempt: WritingAttempt) -> dict[str, Any]:
    """
    Build the history item fields shared by practice and mock test attempts.

    Parameters:
        attempt: Writing attempt entity with answers loaded.

    Returns:
        Keyword arguments of WritingAttemptItemBase with task types and total word count.
    """
    return {
        "id": attempt.id,
        "mode": attempt.mode,
        "exam_type": attempt.exam_type,
        "title": attempt.title,
        "task_types": [a.task_type for a in attempt.answers],
        "status": attempt.status,
        "started_at": attempt.started_at,
        "submitted_at": attempt.submitted_at,
        "updated_at": attempt.updated_at,
        "total_words": sum(a.word_count for a in attempt.answers),
        "overall_score": float(attempt.overall_score) if attempt.overall_score is not None else None,
    }
