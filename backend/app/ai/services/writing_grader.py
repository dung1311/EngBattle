from typing import Optional

from ..client import gemini_client
from ..gemini_types import InlineData
from ..prompts.writing_grading import (
    SYSTEM_WRITING_DRAFT_FEEDBACK_INSTRUCTION,
    SYSTEM_WRITING_GRADING_INSTRUCTION,
    build_writing_draft_feedback_prompt,
    build_writing_grading_prompt,
    build_writing_rewrite_prompt,
)
from ..schemas import WritingDraftFeedbackAIResponse, WritingGradeAIResponse, WritingRewriteAIResponse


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
        rewrite_level_label: Optional[str],
        model: Optional[str],
        temperature: float,
    ) -> WritingGradeAIResponse:
        """
        Grade one answer against its official rubric, optionally including a rewrite at a target level.

        Parameters:
            task_type: Task type key.
            prompt_text: Prompt shown to the learner.
            required_words: Key words of TOEIC picture sentences, or None.
            image: Inline prompt image, or None.
            answer_text: Learner answer.
            word_count: Server-side word count of the answer.
            min_words: Minimum or recommended word count, or None.
            rewrite_level_label: Rewrite target level label, or None to skip the rewrite.
            model: Gemini model override.
            temperature: Sampling temperature.

        Returns:
            Validated grading output.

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
            rewrite_level_label=rewrite_level_label,
        )
        return await gemini_client.generate_structured(
            prompt=prompt,
            response_model=WritingGradeAIResponse,
            action_type="writing_grading",
            system_instruction=SYSTEM_WRITING_GRADING_INSTRUCTION,
            model=model,
            temperature=temperature,
            images=[image] if image else [],
        )

    @staticmethod
    async def rewrite_answer(
        task_type: str,
        prompt_text: str,
        required_words: Optional[list[str]],
        image: Optional[InlineData],
        answer_text: str,
        rewrite_level_label: str,
        model: Optional[str],
        temperature: float,
    ) -> str:
        """
        Rewrite one learner answer at a target level.

        Parameters:
            task_type: Task type key.
            prompt_text: Prompt shown to the learner.
            required_words: Key words of TOEIC picture sentences, or None.
            image: Inline prompt image, or None.
            answer_text: Learner answer.
            rewrite_level_label: Target level label.
            model: Gemini model override.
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
            rewrite_level_label=rewrite_level_label,
        )
        result = await gemini_client.generate_structured(
            prompt=prompt,
            response_model=WritingRewriteAIResponse,
            action_type="writing_grading",
            system_instruction=SYSTEM_WRITING_GRADING_INSTRUCTION,
            model=model,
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
        model: Optional[str],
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
            model: Gemini model override.
            temperature: Sampling temperature.

        Returns:
            Validated draft feedback.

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
        )
        return await gemini_client.generate_structured(
            prompt=prompt,
            response_model=WritingDraftFeedbackAIResponse,
            action_type="writing_draft_feedback",
            system_instruction=SYSTEM_WRITING_DRAFT_FEEDBACK_INSTRUCTION,
            model=model,
            temperature=temperature,
            images=[image] if image else [],
        )
