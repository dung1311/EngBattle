import logging
from typing import Optional, TypeVar

from app.core.constants import (
    WRITING_IELTS_CRITERIA_BY_TASK,
    WRITING_TOEIC_CRITERIA_BY_TASK,
    WRITING_CORRECTION_KIND_ERROR,
    WRITING_CORRECTION_KIND_IMPROVEMENT,
    WRITING_DRAFT_MAX_ISSUES,
    WRITING_GRADE_MAX_ERRORS,
    WRITING_GRADE_MAX_IMPROVEMENTS,
)
from ..client import gemini_client
from ..gemini_types import InlineData
from ..prompts.writing_grading import (
    SYSTEM_WRITING_DRAFT_FEEDBACK_INSTRUCTION,
    SYSTEM_WRITING_GRADING_INSTRUCTION,
    SYSTEM_WRITING_REWRITE_INSTRUCTION,
    build_writing_draft_feedback_prompt,
    build_writing_grading_prompt,
    build_writing_rewrite_prompt,
)
from ..schemas import (
    WritingDraftFeedbackAIResponse,
    WritingGradeAIResponse,
    WritingGradeCorrectionAIItem,
    WritingCorrectionAIItem,
    WritingRewriteAIResponse,
    build_writing_grade_response_model,
)

logger = logging.getLogger("engbattle.ai.writing_grader")

CorrectionT = TypeVar("CorrectionT", bound=WritingCorrectionAIItem)

GRADE_RESPONSE_MODELS: dict[str, type[WritingGradeAIResponse]] = {
    task_type: build_writing_grade_response_model(task_type, criteria_keys)
    for task_type, criteria_keys in {**WRITING_IELTS_CRITERIA_BY_TASK, **WRITING_TOEIC_CRITERIA_BY_TASK}.items()
}


def _find_free_range(text: str, excerpt: str, occupied: list[tuple[int, int]]) -> Optional[tuple[int, int]]:
    """
    Find the first occurrence of an excerpt in a text that does not overlap any occupied range.

    Parameters:
        text: Learner text.
        excerpt: Excerpt to locate.
        occupied: (start, end) ranges already highlighted.

    Returns:
        The (start, end) range of the occurrence, or None when every occurrence overlaps or there is none.
    """
    start = text.find(excerpt)
    while start >= 0:
        end = start + len(excerpt)
        if not any(start < o_end and end > o_start for o_start, o_end in occupied):
            return start, end
        start = text.find(excerpt, start + 1)
    return None


def keep_highlightable_corrections(
    corrections: list[CorrectionT],
    text: str,
    limit: int,
    action: str,
    occupied: list[tuple[int, int]],
) -> list[CorrectionT]:
    """
    Keep, in order and up to a limit, the corrections whose original excerpt occurs verbatim in a text without
    overlapping an already kept excerpt, the same rule the frontend uses to highlight them. Removed corrections are
    logged.

    Parameters:
        corrections: Corrections returned by AI, in order.
        text: Learner text the excerpts must come from.
        limit: Maximum number of corrections kept.
        action: AI task name used in the log message.
        occupied: (start, end) ranges of excerpts kept so far; ranges of newly kept excerpts are appended.

    Returns:
        The kept corrections.
    """
    kept: list[CorrectionT] = []
    not_found = overlapping = 0
    for correction in corrections:
        if len(kept) >= limit:
            break
        if not correction.original.strip() or correction.original not in text:
            not_found += 1
            continue
        found = _find_free_range(text, correction.original, occupied)
        if found is None:
            overlapping += 1
            continue
        occupied.append(found)
        kept.append(correction)
    over_limit = len(corrections) - len(kept) - not_found - overlapping
    if not_found or overlapping or over_limit:
        logger.warning(
            "%s: removed AI corrections (not found: %d, overlapping: %d, over limit %d: %d).",
            action,
            not_found,
            overlapping,
            limit,
            over_limit,
        )
    return kept


class AIWritingGraderService:
    """Grading and rewriting of writing answers using Gemini."""

    @staticmethod
    async def grade_answer(
        task_type: str,
        prompt_text: str,
        required_words: Optional[list[str]],
        image: Optional[InlineData],
        answer_text: str,
        word_count: int,
        min_words: Optional[int],
        temperature: float,
    ) -> WritingGradeAIResponse:
        """
        Grade one answer against its official rubric.

        Parameters:
            task_type: Task type key.
            prompt_text: Prompt shown to the learner.
            required_words: Key words of TOEIC picture sentences, or None.
            image: Inline prompt image, or None.
            answer_text: Learner answer.
            word_count: Server-side word count of the answer.
            min_words: Minimum or recommended word count, or None.
            temperature: Sampling temperature.

        Returns:
            Validated grading output, keeping only highlightable corrections within the configured limits.

        Raises:
            AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When Gemini fails.
        """
        prompt = build_writing_grading_prompt(
            task_type=task_type,
            prompt_text=prompt_text,
            required_words=required_words,
            has_image=image is not None,
            answer_text=answer_text,
            word_count=word_count,
            min_words=min_words,
        )
        result = await gemini_client.generate_structured(
            prompt=prompt,
            response_model=GRADE_RESPONSE_MODELS[task_type],
            action_type="writing_grading",
            system_instruction=SYSTEM_WRITING_GRADING_INSTRUCTION,
            temperature=temperature,
            images=[image] if image else [],
        )
        errors = [c for c in result.corrections if c.kind == WRITING_CORRECTION_KIND_ERROR]
        improvements = [c for c in result.corrections if c.kind == WRITING_CORRECTION_KIND_IMPROVEMENT]
        occupied: list[tuple[int, int]] = []
        result.corrections = [
            *keep_highlightable_corrections(
                errors, answer_text, WRITING_GRADE_MAX_ERRORS, "writing_grading errors", occupied
            ),
            *keep_highlightable_corrections(
                improvements, answer_text, WRITING_GRADE_MAX_IMPROVEMENTS, "writing_grading improvements", occupied
            ),
        ]
        return result

    @staticmethod
    async def rewrite_answer(
        task_type: str,
        prompt_text: str,
        required_words: Optional[list[str]],
        image: Optional[InlineData],
        answer_text: str,
        min_words: Optional[int],
        rewrite_level_label: str,
        corrections: list[WritingGradeCorrectionAIItem],
        criterion_weaknesses: list[tuple[str, str]],
        temperature: float,
    ) -> str:
        """
        Rewrite one learner answer at a target level, fixing the errors and weaknesses found when grading it.

        Parameters:
            task_type: Task type key.
            prompt_text: Prompt shown to the learner.
            required_words: Key words of TOEIC picture sentences, or None.
            image: Inline prompt image, or None.
            answer_text: Learner answer.
            min_words: Minimum or recommended word count, or None.
            rewrite_level_label: Target level label.
            corrections: Errors and improvement suggestions from the grading result.
            criterion_weaknesses: (criterion label, weaknesses) pairs from the grading result.
            temperature: Sampling temperature.

        Returns:
            Rewritten answer.

        Raises:
            AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When Gemini fails.
        """
        prompt = build_writing_rewrite_prompt(
            task_type=task_type,
            prompt_text=prompt_text,
            required_words=required_words,
            has_image=image is not None,
            answer_text=answer_text,
            min_words=min_words,
            rewrite_level_label=rewrite_level_label,
            corrections=corrections,
            criterion_weaknesses=criterion_weaknesses,
        )
        result = await gemini_client.generate_structured(
            prompt=prompt,
            response_model=WritingRewriteAIResponse,
            action_type="writing_rewrite",
            system_instruction=SYSTEM_WRITING_REWRITE_INSTRUCTION,
            temperature=temperature,
            images=[image] if image else [],
        )
        return result.rewrite

    @staticmethod
    async def give_draft_feedback(
        task_type: str,
        prompt_text: str,
        required_words: Optional[list[str]],
        image: Optional[InlineData],
        draft_text: str,
        word_count: int,
        min_words: Optional[int],
        target_level_label: str,
        previous_suggestions: list[str],
        temperature: float,
    ) -> WritingDraftFeedbackAIResponse:
        """
        Give formative next-step suggestions and the main errors of an unfinished draft.

        Parameters:
            task_type: Task type key.
            prompt_text: Prompt shown to the learner.
            required_words: Key words of TOEIC picture sentences, or None.
            image: Inline prompt image, or None.
            draft_text: Current draft.
            word_count: Server-side word count of the draft.
            min_words: Minimum or recommended word count, or None.
            target_level_label: Target level label.
            previous_suggestions: Suggestions already given for this answer, oldest first.
            temperature: Sampling temperature.

        Returns:
            Validated draft feedback, keeping only highlightable issues within the configured limit.

        Raises:
            AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When Gemini fails.
        """
        prompt = build_writing_draft_feedback_prompt(
            task_type=task_type,
            prompt_text=prompt_text,
            required_words=required_words,
            has_image=image is not None,
            draft_text=draft_text,
            word_count=word_count,
            min_words=min_words,
            target_level_label=target_level_label,
            previous_suggestions=previous_suggestions,
        )
        feedback = await gemini_client.generate_structured(
            prompt=prompt,
            response_model=WritingDraftFeedbackAIResponse,
            action_type="writing_draft_feedback",
            system_instruction=SYSTEM_WRITING_DRAFT_FEEDBACK_INSTRUCTION,
            temperature=temperature,
            images=[image] if image else [],
        )
        feedback.issues = keep_highlightable_corrections(
            feedback.issues, draft_text, WRITING_DRAFT_MAX_ISSUES, "writing_draft_feedback", []
        )
        return feedback
