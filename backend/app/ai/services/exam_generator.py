import uuid
import logging
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.constants import EXAM_DIFFICULTY_LANGUAGE_LEVELS
from app.models.exam import Exam, ExamSentence
from ..client import gemini_client
from ..prompts.exam_generation import SYSTEM_EXAM_GEN_INSTRUCTION, build_exam_generation_prompt
from ..schemas import ExamGenerationAIResponse

logger = logging.getLogger("engbattle.ai.exam_generator")


class AIExamGeneratorService:
    """Service for automated generation of context reading and translation exams using Google Gemini."""

    @staticmethod
    async def generate_exam(
        topic: str,
        difficulty: str,
        sentence_count: int = 5,
        model: Optional[str] = None,
        temperature: float = 0.7,
    ) -> ExamGenerationAIResponse:
        """
        Generate a complete exam using Gemini.

        Args:
            topic: Exam topic.
            difficulty: Difficulty key (easy, medium, hard).
            sentence_count: Number of sentences to generate.
            model: Optional Gemini model override.
            temperature: Sampling temperature.

        Returns:
            Parsed exam generation response.

        Raises:
            KeyError: If difficulty is not a known difficulty key.
        """
        prompt = build_exam_generation_prompt(
            topic=topic,
            language_level=EXAM_DIFFICULTY_LANGUAGE_LEVELS[difficulty],
            sentence_count=sentence_count,
        )

        return await gemini_client.generate_structured(
            prompt=prompt,
            response_model=ExamGenerationAIResponse,
            action_type="exam_generation",
            system_instruction=SYSTEM_EXAM_GEN_INSTRUCTION,
            model=model,
            temperature=temperature,
        )

    @staticmethod
    async def save_exam_to_db(
        db: AsyncSession,
        generated: ExamGenerationAIResponse,
        difficulty: str,
        source: str,
        creator_id: Optional[uuid.UUID] = None,
    ) -> Exam:
        """
        Persist a generated exam and its sentences into the database as an unpublished draft.

        Parameters:
            db: Database session.
            generated: Validated AI exam output.
            difficulty: Difficulty key of the exam.
            source: Exam source value (material, admin or user).
            creator_id: Identifier of the creating user.

        Returns:
            The saved exam with sentences loaded.
        """
        exam = Exam(
            title=generated.title.strip(),
            topic=generated.topic.strip().lower(),
            difficulty=difficulty,
            context_text=generated.context_text.strip(),
            sentence_count=len(generated.sentences),
            is_published=False,
            source=source,
            created_by_id=creator_id,
        )
        db.add(exam)
        await db.flush()

        for position, s in enumerate(generated.sentences, start=1):
            sent_obj = ExamSentence(
                exam_id=exam.id,
                order_index=position,
                content_vi=s.content_vi.strip(),
                reference_translations=s.reference_translations,
                key_vocabulary=s.key_vocabulary,
                hint=s.hint.strip() if s.hint else None,
            )
            db.add(sent_obj)

        await db.commit()
        stmt = (
            select(Exam)
            .where(Exam.id == exam.id)
            .options(selectinload(Exam.sentences))
        )
        res = await db.execute(stmt)
        return res.scalars().first() or exam
