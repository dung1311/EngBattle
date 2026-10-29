import uuid
import logging
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.models.exam import Exam, ExamSentence
from ..client import gemini_client
from ..prompts.exam_generation import SYSTEM_EXAM_GEN_INSTRUCTION, build_exam_generation_prompt
from ..schemas import ExamGenerationAIResponse, EXAM_GENERATION_RESPONSE_SCHEMA

logger = logging.getLogger("engbattle.ai.exam_generator")


class AIExamGeneratorService:
    """Service for automated generation of context reading and translation exams using Google Gemini."""

    @staticmethod
    async def generate_exam(
        topic: str,
        difficulty: str = "B2",
        sentence_count: int = 5,
        language_level: str = "IELTS 6.5",
        model: Optional[str] = None,
        temperature: float = 0.7,
    ) -> ExamGenerationAIResponse:
        """Generate a complete exam using Gemini."""
        prompt = build_exam_generation_prompt(
            topic=topic,
            difficulty=difficulty,
            sentence_count=sentence_count,
            language_level=language_level,
        )

        data = await gemini_client.generate_json(
            prompt=prompt,
            system_instruction=SYSTEM_EXAM_GEN_INSTRUCTION,
            model=model,
            temperature=temperature,
            response_schema=EXAM_GENERATION_RESPONSE_SCHEMA,
        )

        return ExamGenerationAIResponse.model_validate(data)

    @staticmethod
    async def save_exam_to_db(
        db: AsyncSession,
        generated: ExamGenerationAIResponse,
        creator_id: Optional[uuid.UUID] = None,
    ) -> Exam:
        """Persist a generated exam and its sentences into the database."""
        exam = Exam(
            title=generated.title.strip(),
            topic=generated.topic.strip().lower(),
            difficulty=generated.difficulty.strip(),
            context_text=generated.context_text.strip(),
            sentence_count=len(generated.sentences),
            is_active=True,
            created_by_id=creator_id,
        )
        db.add(exam)
        await db.flush()

        for s in generated.sentences:
            sent_obj = ExamSentence(
                exam_id=exam.id,
                order_index=s.order_index,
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
