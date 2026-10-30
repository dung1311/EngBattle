import uuid
import random
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import delete, select, func
from sqlalchemy.orm import selectinload
from fastapi import HTTPException, status
from app.models.exam import Exam, ExamSentence
from app.models.room import Room
from app.models.user import User
from app.core.constants import EXAM_SOURCE_ADMIN, EXAM_SOURCE_USER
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

def exam_source_for_creator(creator: User) -> str:
    """
    Resolve the exam source value from the role of the exam creator.

    Parameters:
        creator: User creating the exam.

    Returns:
        "admin" for administrators, otherwise "user".
    """
    return EXAM_SOURCE_ADMIN if creator.role == "admin" else EXAM_SOURCE_USER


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
        stmt = select(Exam).where(Exam.is_published.is_(True))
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
    async def get_exam_with_sentences(
        db: AsyncSession,
        exam_id: uuid.UUID,
        published_only: bool,
    ) -> Exam:
        """
        Load an exam with its ordered sentences.

        Parameters:
            db: Database session.
            exam_id: Exam identifier.
            published_only: When True, unpublished exams are treated as missing.

        Returns:
            The exam with sentences loaded.

        Raises:
            HTTPException: 404 when the exam does not exist or is unpublished while published_only is True.
        """
        stmt = select(Exam).where(Exam.id == exam_id).options(selectinload(Exam.sentences))
        if published_only:
            stmt = stmt.where(Exam.is_published.is_(True))
        result = await db.execute(stmt)
        exam = result.scalars().first()
        if not exam:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy bài thi hoặc bài thi chưa được publish.",
            )
        return exam

    @staticmethod
    async def get_random_exam(
        db: AsyncSession,
        topic: str | None = None,
        difficulty: str | None = None,
        target_sentences: int | None = None,
    ) -> Exam:
        stmt = select(Exam).where(Exam.is_published.is_(True))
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
        """
        List the distinct topics of published exams with their published exam counts.

        Parameters:
            db: Database session.

        Returns:
            Topic summaries; known topics first in TOPIC_METADATA order, then other topics alphabetically.
        """
        stmt = (
            select(Exam.topic, func.count(Exam.id))
            .where(Exam.is_published.is_(True))
            .group_by(Exam.topic)
        )
        result = await db.execute(stmt)
        counts = {topic: count for topic, count in result.all()}

        known_topics = [t for t in TOPIC_METADATA if t in counts]
        other_topics = sorted(t for t in counts if t not in TOPIC_METADATA)

        summaries = []
        for topic_key in known_topics + other_topics:
            name_vi, name_en = TOPIC_METADATA.get(
                topic_key, (topic_key.capitalize(), topic_key.capitalize())
            )
            summaries.append(
                ExamTopicSummary(
                    topic=topic_key,
                    name_vi=name_vi,
                    name_en=name_en,
                    exam_count=counts[topic_key],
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
            is_published=False,
            source=exam_source_for_creator(creator),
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
        return await ExamService.get_exam_with_sentences(db, exam.id, published_only=False)

    @staticmethod
    async def list_admin_exams(
        db: AsyncSession,
        page: int,
        limit: int,
        search: str | None,
        difficulty: str | None,
        topic: str | None,
        is_published: bool | None,
        sources: list[str] | None,
    ) -> tuple[list[tuple[Exam, int]], int]:
        """
        List exams of every publish state for the admin table, with the number of rooms using each exam.

        Parameters:
            db: Database session.
            page: 1-based page number.
            limit: Page size.
            search: Case-insensitive substring of the exam title.
            difficulty: Exact difficulty key.
            topic: Exact topic key.
            is_published: Publish state filter.
            sources: Exam source values to include; None includes all sources.

        Returns:
            A tuple of (list of (exam, room_count) pairs ordered newest first, total matching exams).
        """
        filters = []
        if search and search.strip():
            filters.append(Exam.title.ilike(f"%{search.strip()}%"))
        if difficulty:
            filters.append(Exam.difficulty == difficulty)
        if topic:
            filters.append(Exam.topic == topic)
        if is_published is not None:
            filters.append(Exam.is_published.is_(is_published))
        if sources:
            filters.append(Exam.source.in_(sources))

        total = (await db.execute(select(func.count(Exam.id)).where(*filters))).scalar_one()

        room_counts = (
            select(Room.exam_id, func.count(Room.id).label("room_count"))
            .group_by(Room.exam_id)
            .subquery()
        )
        stmt = (
            select(Exam, func.coalesce(room_counts.c.room_count, 0))
            .outerjoin(room_counts, room_counts.c.exam_id == Exam.id)
            .where(*filters)
            .order_by(Exam.created_at.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        )
        rows = (await db.execute(stmt)).all()
        return [(exam, room_count) for exam, room_count in rows], total

    @staticmethod
    async def count_exam_rooms(db: AsyncSession, exam_id: uuid.UUID) -> int:
        """
        Count rooms that reference an exam.

        Parameters:
            db: Database session.
            exam_id: Exam identifier.

        Returns:
            Number of rooms using the exam.
        """
        stmt = select(func.count(Room.id)).where(Room.exam_id == exam_id)
        return (await db.execute(stmt)).scalar_one()

    @staticmethod
    async def get_exam_for_update(db: AsyncSession, exam_id: uuid.UUID) -> Exam:
        """
        Load and row-lock an exam of any publish state.

        Parameters:
            db: Database session.
            exam_id: Exam identifier.

        Returns:
            The locked exam.

        Raises:
            HTTPException: 404 when the exam does not exist.
        """
        stmt = select(Exam).where(Exam.id == exam_id).with_for_update()
        exam = (await db.execute(stmt)).scalars().first()
        if not exam:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy bài thi.",
            )
        return exam

    @staticmethod
    async def set_exam_published(db: AsyncSession, exam_id: uuid.UUID, is_published: bool) -> Exam:
        """
        Publish or unpublish an exam.

        Parameters:
            db: Database session.
            exam_id: Exam identifier.
            is_published: Target publish state.

        Returns:
            The updated exam.

        Raises:
            HTTPException: 404 when the exam does not exist.
        """
        exam = await ExamService.get_exam_for_update(db, exam_id)
        exam.is_published = is_published
        await db.commit()
        await db.refresh(exam)
        return exam

    @staticmethod
    async def delete_exam(db: AsyncSession, exam_id: uuid.UUID) -> None:
        """
        Delete an unpublished exam that no room uses, together with its sentences.

        Parameters:
            db: Database session.
            exam_id: Exam identifier.

        Raises:
            HTTPException: 404 when the exam does not exist; 409 when the exam is published or used by a room.
        """
        exam = await ExamService.get_exam_for_update(db, exam_id)
        if exam.is_published:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Đề đang được publish. Vui lòng unpublish trước khi xóa.",
            )
        room_count = await ExamService.count_exam_rooms(db, exam_id)
        if room_count > 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Đề đã được dùng trong {room_count} phòng nên không thể xóa.",
            )
        await db.execute(delete(Exam).where(Exam.id == exam_id))
        await db.commit()
