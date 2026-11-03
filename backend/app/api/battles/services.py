import asyncio
import datetime
import logging
import traceback
from typing import Any
import uuid
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, exists, not_, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import selectinload, aliased
from fastapi import HTTPException, status
from redis.exceptions import RedisError

from app.core.config import settings
from app.core.queue import enqueue_evaluation
from app.core.redis import get_redis
from app.models.room import PARTICIPANT_BATTLE_STATUSES, Room, RoomParticipant
from app.models.exam import Exam
from app.models.battle import BattleSubmission, BattleResult

from app.models.user import User
from app.schemas.battle import (
    BattleExamResponse,
    SubmitSentenceRequest,
    BattleProgressResponse,
    ParticipantProgress,
    BattleResultResponse,
    PlayerResultItem,
    SentenceEvaluationItem,
    BattleHistoryOpponentSummary,
    BattleHistoryItemResponse,
    BattleHistoryListResponse,
)
from app.schemas.exam import ExamSentencePublic
from app.ai.services import AIEvaluationService
from app.ai.key_pool import gemini_key_pool

logger = logging.getLogger("engbattle.battles")
DEFAULT_PLAYER_NAME = "Player"
MAX_EVALUATION_ERROR_LENGTH = 500
EVALUATION_TIMEOUT_MESSAGE = "Job chấm điểm AI bị dừng do vượt quá thời gian cho phép."


def ensure_battle_viewer(room: Room, user: User) -> None:
    """
    Verify that a user may view battle progress and results of a room.

    Admins, battle participants, and users with a stored result in the room are allowed.

    Parameters:
        room: Room with participants loaded.
        user: Requesting user.

    Raises:
        HTTPException: 403 when the user did not take part in the battle.
    """
    if user.role == "admin":
        return
    if any(p.user_id == user.id and p.status in PARTICIPANT_BATTLE_STATUSES for p in room.participants):
        return
    if any(r.user_id == user.id for r in room.results):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Bạn không phải là thành viên của phòng đấu này.",
    )


def get_evaluation_lock_key(room_id: uuid.UUID) -> str:
    """
    Build the Redis key of the distributed evaluation lock of a room.

    Parameters:
        room_id: Room identifier.

    Returns:
        The Redis lock key string.
    """
    return f"lock:battle_eval:{room_id}"


class BattleService:
    @staticmethod
    async def get_battle_exam(
        db: AsyncSession,
        user: User,
        room_code: str,
    ) -> BattleExamResponse:
        code = room_code.strip().upper()
        stmt = (
            select(Room)
            .where(Room.room_code == code)
            .options(
                selectinload(Room.participants),
                selectinload(Room.exam).selectinload(Exam.sentences),
                selectinload(Room.submissions),
            )
        )
        res = await db.execute(stmt)
        room = res.scalars().first()

        if not room:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy phòng đấu.")

        # Check user is participant
        my_participant = next(
            (p for p in room.participants if p.user_id == user.id and p.status in PARTICIPANT_BATTLE_STATUSES),
            None,
        )
        if not my_participant:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bạn không phải là thành viên của phòng đấu này.",
            )

        if room.status == "waiting":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Trận đấu chưa bắt đầu. Vui lòng chờ trong phòng chờ.",
            )

        if not room.exam:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Không tìm thấy đề thi cho phòng đấu này.",
            )

        sentences = [
            ExamSentencePublic(
                id=s.id,
                order_index=s.order_index,
                content_vi=s.content_vi,
                hint=s.hint,
                key_vocabulary=s.key_vocabulary or [],
            )
            for s in room.exam.sentences
        ]

        user_submissions = {
            (s.sentence_index - 1): s.translated_text
            for s in (room.submissions or [])
            if s.user_id == user.id and s.sentence_index >= 1
        }

        is_submitted = (
            my_participant.status == "submitted"
            or room.status in ("evaluating", "finished")
            or (len(user_submissions) >= len(sentences) and len(sentences) > 0)
        )

        now = datetime.datetime.now(datetime.timezone.utc)
        remaining_seconds = None
        if room.started_at:
            elapsed = (now - room.started_at).total_seconds()
            total_sec = room.match_duration_minutes * 60
            remaining_seconds = max(0, int(total_sec - elapsed))
        else:
            remaining_seconds = room.match_duration_minutes * 60

        return BattleExamResponse(
            room_code=room.room_code,
            room_name=room.name,
            context_text=room.exam.context_text,
            total_sentences=len(sentences),
            match_duration_minutes=room.match_duration_minutes,
            started_at=room.started_at,
            remaining_seconds=remaining_seconds,
            is_submitted=is_submitted,
            user_submissions=user_submissions,
            sentences=sentences,
        )

    @staticmethod
    async def submit_sentence(
        db: AsyncSession,
        user: User,
        room_code: str,
        payload: SubmitSentenceRequest,
    ) -> dict[str, Any]:
        code = room_code.strip().upper()
        stmt = (
            select(Room)
            .where(Room.room_code == code)
            .with_for_update(of=Room)
            .execution_options(populate_existing=True)
            .options(
                selectinload(Room.participants),
                selectinload(Room.exam).selectinload(Exam.sentences),
            )
        )
        res = await db.execute(stmt)
        room = res.scalars().first()

        if not room:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Phòng đấu không tồn tại.",
            )

        if room.status in ("evaluating", "finished"):
            return {
                "success": True,
                "sentence_index": payload.sentence_index,
                "is_all_completed": True,
                "user_completed": True,
                "message": "Trận đấu đã kết thúc hoặc đang chấm điểm AI.",
            }

        if room.status != "in_progress":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Phòng đấu không ở trạng thái thi đấu.",
            )

        participant = next(
            (p for p in room.participants if p.user_id == user.id and p.status in PARTICIPANT_BATTLE_STATUSES),
            None,
        )
        if not participant:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bạn không ở trong phòng đấu này.",
            )

        now = datetime.datetime.now(datetime.timezone.utc)
        match_duration_seconds = room.match_duration_minutes * 60
        elapsed_seconds = (now - room.started_at).total_seconds() if room.started_at else 0.0
        if elapsed_seconds > match_duration_seconds + settings.battle_grace_period_seconds:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Đã hết thời gian làm bài. Không thể nộp thêm câu trả lời.",
            )

        sentences = room.exam.sentences if room.exam else []
        if not 1 <= payload.sentence_index <= len(sentences):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Chỉ số câu không hợp lệ.",
            )
        if payload.sentence_id != sentences[payload.sentence_index - 1].id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Câu trả lời không khớp với câu hỏi của đề thi.",
            )

        # 1. Upsert submission for this sentence
        translated_text = payload.translated_text.strip()
        upsert_stmt = pg_insert(BattleSubmission).values(
            room_id=room.id,
            user_id=user.id,
            sentence_id=payload.sentence_id,
            sentence_index=payload.sentence_index,
            translated_text=translated_text,
            time_spent_seconds=payload.time_spent_seconds,
            submitted_at=now,
        )
        upsert_stmt = upsert_stmt.on_conflict_do_update(
            constraint="uq_user_room_sentence",
            set_={
                "translated_text": upsert_stmt.excluded.translated_text,
                "time_spent_seconds": upsert_stmt.excluded.time_spent_seconds,
                "submitted_at": upsert_stmt.excluded.submitted_at,
            },
        )
        await db.execute(upsert_stmt)
        # 2. Update participant progress based on total answered sentences
        answered_stmt = select(func.count(BattleSubmission.id)).where(
            BattleSubmission.room_id == room.id,
            BattleSubmission.user_id == user.id,
        )
        res_count = await db.execute(answered_stmt)
        answered_count = res_count.scalar() or 0
        participant.current_sentence_index = answered_count
        total_sents = room.sentence_count
        time_is_up = elapsed_seconds >= match_duration_seconds

        if payload.is_completed or answered_count >= total_sents or time_is_up:
            participant.status = "submitted"
            participant.submitted_at = now

        await db.commit()

        # 3. Check if ALL active participants have submitted all sentences OR time is up
        active_participants = [p for p in room.participants if p.status in ("in_battle", "submitted")]
        all_completed = (len(active_participants) > 0 and all(
            p.status == "submitted" or p.current_sentence_index >= total_sents
            for p in active_participants
        )) or time_is_up

        if all_completed:
            room.status = "evaluating"
            room.finished_at = now
            for p in active_participants:
                if p.status != "submitted":
                    p.status = "submitted"
                    p.submitted_at = now
            await db.commit()
            await enqueue_evaluation(room.id)

        return {
            "success": True,
            "sentence_index": payload.sentence_index,
            "is_all_completed": all_completed,
            "user_completed": participant.status == "submitted",
            "message": "Nộp câu thành công.",
        }

    @staticmethod
    async def get_progress(
        db: AsyncSession,
        user: User,
        room_code: str,
    ) -> BattleProgressResponse:
        code = room_code.strip().upper()
        stmt = (
            select(Room)
            .where(Room.room_code == code)
            .options(
                selectinload(Room.participants).selectinload(RoomParticipant.user),
                selectinload(Room.results),
            )
        )
        res = await db.execute(stmt)
        room = res.scalars().first()

        if not room:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy phòng đấu.")
        ensure_battle_viewer(room, user)

        now = datetime.datetime.now(datetime.timezone.utc)
        remaining_seconds: int | None = None
        if room.started_at:
            elapsed = (now - room.started_at).total_seconds()
            total_duration = room.match_duration_minutes * 60
            remaining_seconds = max(0, int(total_duration - elapsed))

            if room.status == "in_progress" and elapsed >= total_duration:
                closed = await db.execute(
                    update(Room)
                    .where(Room.id == room.id, Room.status == "in_progress")
                    .values(status="evaluating", finished_at=now)
                )
                if closed.rowcount == 1:
                    await db.execute(
                        update(RoomParticipant)
                        .where(
                            RoomParticipant.room_id == room.id,
                            RoomParticipant.status.in_(("in_battle", "joined", "ready")),
                        )
                        .values(status="submitted", submitted_at=now)
                    )
                await db.commit()
                if closed.rowcount == 1:
                    await enqueue_evaluation(room.id)
                room = (
                    await db.execute(stmt.execution_options(populate_existing=True))
                ).scalars().first()

        progress_items = []
        for p in room.participants:
            if p.status not in PARTICIPANT_BATTLE_STATUSES:
                continue
            u = p.user
            progress_items.append(
                ParticipantProgress(
                    user_id=p.user_id,
                    display_name=u.display_name or (u.email.split('@')[0] if u and u.email else DEFAULT_PLAYER_NAME),
                    avatar_url=u.avatar_url,
                    avatar_initials=u.avatar_initials,
                    current_sentence_index=p.current_sentence_index,
                    total_sentences=room.sentence_count,
                    is_completed=p.status == "submitted" or p.current_sentence_index >= room.sentence_count,
                    status=p.status,
                )
            )

        return BattleProgressResponse(
            room_code=room.room_code,
            status=room.status,
            participants=progress_items,
            remaining_seconds=remaining_seconds,
        )

    @staticmethod
    async def _persist_evaluation_failure(db: AsyncSession, room_id: uuid.UUID, error_text: str) -> None:
        """
        Roll back the session and move a room to pending_evaluation with an evaluation error.

        Parameters:
            db: Database session used by the failed evaluation.
            room_id: Identifier of the room whose evaluation failed.
            error_text: Error stored on the room.
        """
        await db.rollback()
        try:
            await db.execute(
                update(Room)
                .where(Room.id == room_id)
                .values(status="pending_evaluation", evaluation_error=error_text)
            )
            await db.commit()
        except Exception:
            logger.exception("Could not persist evaluation failure for room %s.", room_id)
            await db.rollback()

    @staticmethod
    async def run_evaluation(db: AsyncSession, room_or_id: Room | uuid.UUID) -> None:
        """Runs the 4-criteria AI evaluation for active participants in the finished room."""
        room_id = room_or_id.id if isinstance(room_or_id, Room) else room_or_id

        # Acquire distributed lock to ensure single evaluation execution per room
        lock_key = get_evaluation_lock_key(room_id)
        redis = await get_redis()
        lock_acquired = bool(
            await redis.set(lock_key, "1", nx=True, ex=settings.evaluation_lock_ttl_seconds)
        )

        if not lock_acquired:
            logger.info("Evaluation for room %s is already running in another process.", room_id)
            return

        try:
            await db.execute(
                update(Room)
                .where(Room.id == room_id)
                .values(evaluation_attempts=Room.evaluation_attempts + 1)
            )
            await db.commit()

            # Query room with participants, exam, sentences, and submissions
            stmt = (
                select(Room)
                .where(Room.id == room_id)
                .options(
                    selectinload(Room.participants).selectinload(RoomParticipant.user),
                    selectinload(Room.exam).selectinload(Exam.sentences),
                    selectinload(Room.submissions),
                )
            )
            res = await db.execute(stmt)
            full_room = res.scalars().first()
            if not full_room or not full_room.exam:
                return

            exam_sentences = full_room.exam.sentences
            context_text = full_room.exam.context_text or ""
            active_participants = [p for p in full_room.participants if p.status in ("submitted", "in_battle")]

            # Query existing results directly from database to avoid identity map cache stale data
            stmt_existing = select(BattleResult.user_id).where(BattleResult.room_id == room_id)
            existing_result_user_ids = set((await db.execute(stmt_existing)).scalars().all())

            participants_to_evaluate = [
                p for p in active_participants if p.user_id not in existing_result_user_ids
            ]

            # Synchronize key pool from database if outdated
            await gemini_key_pool.ensure_synced(db)

            if participants_to_evaluate:
                await db.commit()  # Release the pooled connection before the AI call
                eval_results_map = await AIEvaluationService.evaluate_room_submission(
                    participants=participants_to_evaluate,
                    submissions=full_room.submissions,
                    sentences=exam_sentences,
                    context_text=context_text,
                )

                for p in participants_to_evaluate:
                    eval_data = eval_results_map.get(p.user_id)
                    if not eval_data:
                        continue
                    insert_stmt = (
                        pg_insert(BattleResult)
                        .values(
                            room_id=full_room.id,
                            user_id=p.user_id,
                            total_score=eval_data["total_score"],
                            accuracy_score=eval_data["accuracy_score"],
                            grammar_score=eval_data["grammar_score"],
                            vocabulary_score=eval_data["vocabulary_score"],
                            naturalness_score=eval_data["naturalness_score"],
                            ai_feedback=eval_data["ai_feedback"],
                            sentence_evaluations=eval_data["sentence_evaluations"],
                        )
                        .on_conflict_do_update(
                            constraint="uq_room_user_result",
                            set_={
                                "total_score": eval_data["total_score"],
                                "accuracy_score": eval_data["accuracy_score"],
                                "grammar_score": eval_data["grammar_score"],
                                "vocabulary_score": eval_data["vocabulary_score"],
                                "naturalness_score": eval_data["naturalness_score"],
                                "ai_feedback": eval_data["ai_feedback"],
                                "sentence_evaluations": eval_data["sentence_evaluations"],
                            },
                        )
                    )
                    await db.execute(insert_stmt)
                await db.flush()

            # Retrieve all evaluated results and update competition ranks
            stmt_all_results = (
                select(BattleResult)
                .where(BattleResult.room_id == room_id)
                .order_by(BattleResult.total_score.desc())
            )
            all_results = (await db.execute(stmt_all_results)).scalars().all()
            current_rank = 1
            for idx, r in enumerate(all_results):
                if idx > 0 and r.total_score < all_results[idx - 1].total_score:
                    current_rank = idx + 1
                r.rank = current_rank

            full_room.status = "finished"
            full_room.evaluation_error = None
            await db.commit()

        except asyncio.CancelledError:
            await BattleService._persist_evaluation_failure(db, room_id, EVALUATION_TIMEOUT_MESSAGE)
            raise

        except Exception:
            await BattleService._persist_evaluation_failure(db, room_id, traceback.format_exc())
            raise

        finally:
            try:
                await redis.delete(lock_key)
            except RedisError as release_err:
                logger.warning(
                    "Could not release evaluation lock for room %s; it expires after %ds: %s",
                    room_id,
                    settings.evaluation_lock_ttl_seconds,
                    release_err,
                )

    @staticmethod
    async def get_results(
        db: AsyncSession,
        user: User,
        room_code: str,
    ) -> BattleResultResponse:
        code = room_code.strip().upper()
        stmt = (
            select(Room)
            .where(Room.room_code == code)
            .options(
                selectinload(Room.participants).selectinload(RoomParticipant.user),
                selectinload(Room.exam).selectinload(Exam.sentences),
                selectinload(Room.submissions),
                selectinload(Room.results).selectinload(BattleResult.user),
            )
        )
        res = await db.execute(stmt)
        room = res.scalars().first()

        if not room:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy phòng đấu.")
        ensure_battle_viewer(room, user)

        # If evaluating, return response with evaluating status so frontend polls smoothly
        if room.status == "evaluating":
            return BattleResultResponse(
                room_code=room.room_code,
                room_name=room.name,
                status="evaluating",
                winner_name=None,
                is_tie=False,
                context_text=room.exam.context_text if room.exam else None,
                results=[],
                evaluated_at=None,
            )

        if room.status == "pending_evaluation":
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Hệ thống AI hiện đang quá tải. Bài làm của bạn đã được ghi nhận an toàn và sẽ được tự động chấm điểm ngay khi hệ thống ổn định.",
            )

        if room.status == "waiting":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Trận đấu chưa bắt đầu, chưa có kết quả.",
            )

        if room.status == "finished" and not room.results:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Đang xử lý kết quả thi đấu. Vui lòng tải lại trang sau giây lát.",
            )

        results_by_score = sorted(room.results, key=lambda r: r.total_score, reverse=True)
        player_items = []
        winner_name = None
        is_tie = False

        if len(results_by_score) >= 2 and results_by_score[0].total_score == results_by_score[1].total_score:
            is_tie = True

        for idx, r in enumerate(results_by_score):
            u = r.user
            d_name = u.display_name or (u.email.split('@')[0] if u and u.email else DEFAULT_PLAYER_NAME)
            if idx == 0 and not is_tie:
                winner_name = d_name

            # Map sentence evaluations
            sentence_items = []
            for s in (r.sentence_evaluations or []):
                if not isinstance(s, dict):
                    continue
                sentence_items.append(
                    SentenceEvaluationItem(
                        sentence_index=s.get("sentence_index", 1),
                        content_vi=s.get("content_vi", ""),
                        user_translation=s.get("user_translation", ""),
                        reference_translation=s.get("reference_translation", ""),
                        score=s.get("score", 0.0),
                        feedback=s.get("feedback", ""),
                    )
                )

            # Safely extract ai_feedback whether stored as a JSON dict or plain text string
            ai_fb = r.ai_feedback
            if isinstance(ai_fb, dict):
                ai_fb_summary = ai_fb.get("summary") or ai_fb.get("ai_feedback_summary") or ""
                strengths = ai_fb.get("strengths") or []
                areas = ai_fb.get("areas_for_improvement") or []
            elif isinstance(ai_fb, str):
                ai_fb_summary = ai_fb
                strengths = []
                areas = []
            else:
                ai_fb_summary = ""
                strengths = []
                areas = []

            player_items.append(
                PlayerResultItem(
                    user_id=r.user_id,
                    display_name=d_name,
                    avatar_url=u.avatar_url,
                    avatar_initials=u.avatar_initials,
                    tier=u.tier,
                    rank=r.rank,
                    total_score=r.total_score,
                    accuracy_score=r.accuracy_score,
                    grammar_score=r.grammar_score,
                    vocabulary_score=r.vocabulary_score,
                    naturalness_score=r.naturalness_score,
                    ai_feedback_summary=ai_fb_summary,
                    strengths=strengths,
                    areas_for_improvement=areas,
                    sentence_evaluations=sentence_items,
                )
            )

        return BattleResultResponse(
            room_code=room.room_code,
            room_name=room.name,
            status=room.status,
            winner_name=winner_name,
            is_tie=is_tie,
            context_text=room.exam.context_text if room.exam else None,
            results=player_items,
            evaluated_at=room.finished_at,
        )

    @staticmethod
    async def get_battle_history(
        db: AsyncSession,
        user: User,
        page: int = 1,
        limit: int = 10,
        result_filter: str | None = None,
    ) -> BattleHistoryListResponse:
        """
        Retrieves paginated battle history for the given user with optional status/outcome filtering.

        :param db: Asynchronous database session.
        :param user: Authenticated user model.
        :param page: 1-based page number.
        :param limit: Number of items per page.
        :param result_filter: Filter key ('all', 'win', 'loss', 'pending_evaluation').
        :return: BattleHistoryListResponse containing paginated match items and total count.
        """
        page = max(1, page)
        limit = min(50, max(1, limit))
        norm_filter = (result_filter or "all").strip().lower()

        base_filter = [
            RoomParticipant.user_id == user.id,
            RoomParticipant.status != "left",
            Room.status.in_(["finished", "pending_evaluation"]),
        ]

        query = (
            select(Room)
            .join(RoomParticipant, RoomParticipant.room_id == Room.id)
            .where(*base_filter)
        )
        count_query = (
            select(func.count(func.distinct(Room.id)))
            .join(RoomParticipant, RoomParticipant.room_id == Room.id)
            .where(*base_filter)
        )

        user_res_alias = aliased(BattleResult)
        other_res_alias = aliased(BattleResult)

        if norm_filter == "pending_evaluation":
            query = query.where(Room.status == "pending_evaluation")
            count_query = count_query.where(Room.status == "pending_evaluation")
        elif norm_filter == "tie":
            tie_subq = (
                select(1)
                .where(
                    other_res_alias.room_id == Room.id,
                    other_res_alias.user_id != user.id,
                    other_res_alias.total_score == user_res_alias.total_score,
                )
            )
            max_score_subq = (
                select(func.max(BattleResult.total_score))
                .where(BattleResult.room_id == Room.id)
                .scalar_subquery()
            )
            query = (
                query.join(user_res_alias, (user_res_alias.room_id == Room.id) & (user_res_alias.user_id == user.id))
                .where(
                    Room.status == "finished",
                    user_res_alias.total_score == max_score_subq,
                    exists(tie_subq),
                )
            )
            count_query = (
                count_query.join(user_res_alias, (user_res_alias.room_id == Room.id) & (user_res_alias.user_id == user.id))
                .where(
                    Room.status == "finished",
                    user_res_alias.total_score == max_score_subq,
                    exists(tie_subq),
                )
            )
        elif norm_filter == "win":
            tie_subq = (
                select(1)
                .where(
                    other_res_alias.room_id == Room.id,
                    other_res_alias.user_id != user.id,
                    other_res_alias.total_score == user_res_alias.total_score,
                )
            )
            max_score_subq = (
                select(func.max(BattleResult.total_score))
                .where(BattleResult.room_id == Room.id)
                .scalar_subquery()
            )
            query = (
                query.join(user_res_alias, (user_res_alias.room_id == Room.id) & (user_res_alias.user_id == user.id))
                .where(
                    Room.status == "finished",
                    user_res_alias.total_score == max_score_subq,
                    not_(exists(tie_subq)),
                )
            )
            count_query = (
                count_query.join(user_res_alias, (user_res_alias.room_id == Room.id) & (user_res_alias.user_id == user.id))
                .where(
                    Room.status == "finished",
                    user_res_alias.total_score == max_score_subq,
                    not_(exists(tie_subq)),
                )
            )
        elif norm_filter == "loss":
            max_score_subq = (
                select(func.max(BattleResult.total_score))
                .where(BattleResult.room_id == Room.id)
                .scalar_subquery()
            )
            query = (
                query.join(user_res_alias, (user_res_alias.room_id == Room.id) & (user_res_alias.user_id == user.id))
                .where(
                    Room.status == "finished",
                    user_res_alias.total_score < max_score_subq,
                )
            )
            count_query = (
                count_query.join(user_res_alias, (user_res_alias.room_id == Room.id) & (user_res_alias.user_id == user.id))
                .where(
                    Room.status == "finished",
                    user_res_alias.total_score < max_score_subq,
                )
            )

        total_res = await db.execute(count_query)
        total = total_res.scalar() or 0

        query = (
            query.options(
                selectinload(Room.exam),
                selectinload(Room.participants).selectinload(RoomParticipant.user),
                selectinload(Room.results).selectinload(BattleResult.user),
            )
            .order_by(Room.finished_at.desc().nullslast(), Room.created_at.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        )

        rooms_res = await db.execute(query)
        rooms = rooms_res.scalars().all()

        items: list[BattleHistoryItemResponse] = []
        for r in rooms:
            user_result = next((res for res in r.results if res.user_id == user.id), None)
            user_score = user_result.total_score if user_result else None
            user_rank = user_result.rank if user_result else None

            outcome: str | None = None
            if r.status == "finished" and user_result:
                sorted_results = sorted(r.results, key=lambda res: res.total_score, reverse=True)
                is_top_tie = (
                    len(sorted_results) >= 2
                    and sorted_results[0].total_score == sorted_results[1].total_score
                )
                if is_top_tie and user_result.total_score == sorted_results[0].total_score:
                    outcome = "tie"
                    user_rank = 1
                elif user_result.rank == 1:
                    outcome = "win"
                else:
                    outcome = "loss"

            opponents: list[BattleHistoryOpponentSummary] = []
            for p in r.participants:
                if p.user_id == user.id or p.status == "left":
                    continue
                opp_user = p.user
                if not opp_user:
                    continue
                opp_name = opp_user.display_name or (
                    opp_user.email.split("@")[0] if opp_user.email else DEFAULT_PLAYER_NAME
                )
                opp_res = next((res for res in r.results if res.user_id == p.user_id), None)
                opponents.append(
                    BattleHistoryOpponentSummary(
                        user_id=p.user_id,
                        display_name=opp_name,
                        avatar_url=opp_user.avatar_url,
                        avatar_initials=opp_user.avatar_initials,
                        score=opp_res.total_score if opp_res else None,
                        rank=opp_res.rank if opp_res else None,
                    )
                )

            played_at = r.finished_at or r.started_at or r.created_at

            items.append(
                BattleHistoryItemResponse(
                    room_code=r.room_code,
                    room_name=r.name,
                    topic=r.exam.topic if r.exam else None,
                    difficulty=r.exam.difficulty if r.exam else None,
                    sentence_count=r.sentence_count,
                    match_duration_minutes=r.match_duration_minutes,
                    status=r.status,
                    played_at=played_at,
                    user_score=user_score,
                    user_rank=user_rank,
                    outcome=outcome,
                    opponents=opponents,
                )
            )

        return BattleHistoryListResponse(
            total=total,
            page=page,
            limit=limit,
            items=items,
        )
