import uuid
import random
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from sqlalchemy.orm import selectinload
from fastapi import HTTPException, status
from app.models.exam import Exam, ExamSentence
from app.models.user import User
from app.schemas.exam import CreateExamRequest, ExamTopicSummary

TOPIC_METADATA = {
    "education": ("Giáo dục", "Education"),
    "technology": ("Công nghệ", "Technology"),
    "environment": ("Môi trường", "Environment"),
    "health": ("Sức khỏe", "Health"),
    "government_society": ("Chính phủ & Xã hội", "Government & Society"),
    "crime_law": ("Tội phạm & Luật pháp", "Crime & Law"),
    "family_children": ("Gia đình & Trẻ em", "Family & Children"),
    "economy_business": ("Kinh tế & Kinh doanh", "Economy & Business"),
    "culture_history": ("Văn hóa & Lịch sử", "Culture & History"),
    "tourism_transport": ("Du lịch & Giao thông", "Tourism & Transport"),
}

class ExamService:
    @staticmethod
    async def get_exams(
        db: AsyncSession,
        topic: str | None = None,
        difficulty: str | None = None,
        search: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Exam]:
        stmt = select(Exam).where(Exam.is_active.is_(True))
        if topic:
            stmt = stmt.where(Exam.topic == topic)
        if difficulty:
            stmt = stmt.where(Exam.difficulty == difficulty)
        if search:
            search_pattern = f"%{search.strip()}%"
            stmt = stmt.where(Exam.title.ilike(search_pattern))

        stmt = stmt.order_by(Exam.created_at.asc()).offset(offset).limit(limit)
        result = await db.execute(stmt)
        return list(result.scalars().all())

    @staticmethod
    async def get_exam_by_id(db: AsyncSession, exam_id: uuid.UUID) -> Exam:
        stmt = (
            select(Exam)
            .where(Exam.id == exam_id, Exam.is_active.is_(True))
            .options(selectinload(Exam.sentences))
        )
        result = await db.execute(stmt)
        exam = result.scalars().first()
        if not exam:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy bài thi hoặc bài thi đã bị vô hiệu hóa.",
            )
        return exam

    @staticmethod
    async def get_random_exam(
        db: AsyncSession,
        topic: str | None = None,
        difficulty: str | None = None,
        target_sentences: int | None = None,
    ) -> Exam:
        stmt = select(Exam).where(Exam.is_active.is_(True))
        if topic and topic.strip():
            stmt = stmt.where(Exam.topic == topic.strip().lower())
        if difficulty and difficulty.strip():
            stmt = stmt.where(Exam.difficulty == difficulty.strip().lower())
        if target_sentences:
            stmt = stmt.where(Exam.sentence_count == target_sentences)

        stmt = stmt.options(selectinload(Exam.sentences))
        result = await db.execute(stmt)
        exams = list(result.scalars().all())

        if not exams:
            if topic or difficulty or target_sentences:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Không tìm thấy bài thi phù hợp với tiêu chí đã chọn. Vui lòng chọn chủ đề khác hoặc tạo đề bằng AI.",
                )
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Ngân hàng đề thi hiện chưa có bài thi nào khả dụng.",
            )

        return random.choice(exams)

    @staticmethod
    async def get_topics_summary(db: AsyncSession) -> list[ExamTopicSummary]:
        stmt = (
            select(Exam.topic, func.count(Exam.id))
            .where(Exam.is_active.is_(True))
            .group_by(Exam.topic)
        )
        result = await db.execute(stmt)
        rows = result.all()
        counts = {topic: count for topic, count in rows}

        summaries = []
        # Include all standard topics from metadata
        for topic_key, (name_vi, name_en) in TOPIC_METADATA.items():
            summaries.append(
                ExamTopicSummary(
                    topic=topic_key,
                    name_vi=name_vi,
                    name_en=name_en,
                    exam_count=counts.get(topic_key, 0),
                )
            )

        # Include custom topics from DB if not already in metadata
        for topic_key, count in counts.items():
            if topic_key not in TOPIC_METADATA:
                summaries.append(
                    ExamTopicSummary(
                        topic=topic_key,
                        name_vi=topic_key.capitalize(),
                        name_en=topic_key.capitalize(),
                        exam_count=count,
                    )
                )

        return summaries

    @staticmethod
    async def create_exam(
        db: AsyncSession,
        payload: CreateExamRequest,
        creator: User,
    ) -> Exam:
        exam = Exam(
            title=payload.title,
            topic=payload.topic,
            difficulty=payload.difficulty,
            context_text=payload.context_text,
            sentence_count=len(payload.sentences),
            created_by_id=creator.id,
            is_active=True,
        )
        db.add(exam)
        await db.flush()

        for s in payload.sentences:
            sentence = ExamSentence(
                exam_id=exam.id,
                order_index=s.order_index,
                content_vi=s.content_vi,
                reference_translations=s.reference_translations,
                hint=s.hint,
                key_vocabulary=s.key_vocabulary,
            )
            db.add(sentence)

        await db.commit()
        return await ExamService.get_exam_by_id(db, exam.id)
