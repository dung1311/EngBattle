import uuid
import secrets
import datetime
from typing import Any
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_

from sqlalchemy.orm import selectinload
from fastapi import HTTPException, status

import logging
from app.ai.call_log import ai_usage_scope
from app.ai.config import DEFAULT_TEMPERATURE_GEN
from app.services.plan_settings import get_plan_settings
from app.core.config import settings
from app.core.constants import EXAM_DIFFICULTY_SENTENCE_COUNTS
from app.core.exceptions import format_exam_topic_rejected_message
from app.core.queue import enqueue_evaluation
from app.core.redis import get_redis
from app.core.security import async_hash_password, async_verify_password
from app.core.permissions import (
    check_user_match_quota,
    reserve_match_quota,
    release_quota,
    reserve_ai_exam_quota,
)
from app.models.room import PARTICIPANT_BATTLE_STATUSES, Room, RoomParticipant
from app.models.user import User
from app.models.exam import Exam
from app.schemas.room import (
    CreateRoomRequest,
    JoinRoomRequest,
    UpdateRoomPrivacyRequest,
    UpdateRoomSettingsRequest,
    ParticipantInfo,
    RoomSummaryResponse,
    RoomDetailResponse,
)
from app.schemas.exam import ExamSummary
from app.schemas.ai_task import AITaskResponse
from app.services.ai_tasks import AI_TASK_KIND_ROOM_CREATE, AITaskChargedError, submit_ai_task
from app.api.exams.services import ExamService, exam_source_for_creator
from app.ai.key_pool import gemini_key_pool
from app.ai.services.settings_service import AISettingsService
from app.ai.services.exam_generator import AIExamGeneratorService, ExamTopicRejectedError

logger = logging.getLogger("engbattle.rooms")

ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" # Excludes O, 0, I, 1
LOBBY_PARTICIPANT_STATUSES = ("joined", "ready")
ACTIVE_PARTICIPANT_STATUSES = LOBBY_PARTICIPANT_STATUSES + PARTICIPANT_BATTLE_STATUSES
ROOM_ENDED_STATUSES = ("evaluating", "pending_evaluation", "finished")


def get_room_heartbeat_key(room_code: str, user_id: uuid.UUID) -> str:
    """
    Build the Redis key holding the presence heartbeat of a participant in a room.

    Parameters:
        room_code: 6-character room code.
        user_id: Participant user identifier.

    Returns:
        The Redis key string.
    """
    return f"room:heartbeat:{room_code}:{user_id}"


async def touch_room_heartbeat(room_code: str, user_id: uuid.UUID) -> None:
    """
    Refresh the presence heartbeat of a participant for the configured TTL.

    Parameters:
        room_code: 6-character room code.
        user_id: Participant user identifier.
    """
    redis = await get_redis()
    await redis.setex(get_room_heartbeat_key(room_code, user_id), settings.room_heartbeat_ttl_seconds, "alive")


async def clear_room_heartbeat(room_code: str, user_id: uuid.UUID) -> None:
    """
    Delete the presence heartbeat of a participant.

    Parameters:
        room_code: 6-character room code.
        user_id: Participant user identifier.
    """
    redis = await get_redis()
    await redis.delete(get_room_heartbeat_key(room_code, user_id))


class RoomService:
    @staticmethod
    async def generate_unique_room_code(db: AsyncSession) -> str:
        """Generate a random 6-character room code unique across all rooms."""
        for _ in range(30):
            code = "".join(secrets.choice(ROOM_CODE_ALPHABET) for _ in range(6))
            stmt = select(Room.id).where(Room.room_code == code)
            res = await db.execute(stmt)
            if not res.scalar_one_or_none():
                return code
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Không thể tạo mã phòng duy nhất. Vui lòng thử lại.",
        )

    @staticmethod
    async def cleanup_stale_rooms(db: AsyncSession) -> int:
        """
        Remove disconnected lobby participants, and close timed-out in-progress rooms.

        In waiting rooms, lobby participants without a presence heartbeat are marked as left and host
        ownership moves to the earliest-joined remaining participant; rooms with no remaining
        participant are deleted. Timed-out in-progress rooms with submissions move to evaluating and get
        an evaluation job enqueued; those without submissions are cancelled after the abandon grace period.

        Parameters:
            db: Active database session.

        Returns:
            Number of rooms updated, deleted, cancelled, or moved to evaluating.
        """
        now = datetime.datetime.now(datetime.timezone.utc)
        presence_threshold = now - datetime.timedelta(seconds=settings.room_heartbeat_ttl_seconds)

        waiting_stmt = (
            select(Room)
            .where(Room.status == "waiting")
            .options(selectinload(Room.participants))
            .with_for_update(of=Room, skip_locked=True)
        )
        waiting_rooms = (await db.execute(waiting_stmt)).scalars().all()
        redis = await get_redis()

        cancelled_count = 0
        for r in waiting_rooms:
            lobby = [p for p in r.participants if p.status in LOBBY_PARTICIPANT_STATUSES]
            heartbeats = (
                await redis.mget([get_room_heartbeat_key(r.room_code, p.user_id) for p in lobby]) if lobby else []
            )
            stale = [
                p for p, heartbeat in zip(lobby, heartbeats)
                if heartbeat is None and p.joined_at < presence_threshold
            ]
            live = [p for p in lobby if p not in stale]
            if not live:
                await db.delete(r)
                cancelled_count += 1
                continue
            if not stale:
                continue

            for p in stale:
                p.status = "left"
                p.is_ready = False
            if any(p.user_id == r.host_id for p in stale):
                for p in stale:
                    p.role = "player"
                new_host = min(live, key=lambda p: p.joined_at)
                new_host.role = "host"
                new_host.is_ready = True
                new_host.status = "ready"
                r.host_id = new_host.user_id
            cancelled_count += 1

        # Delete legacy cancelled rooms
        legacy_cancelled_stmt = select(Room).where(
            Room.status == "cancelled",
            Room.started_at.is_(None),
        )
        legacy_res = await db.execute(legacy_cancelled_stmt)
        for r in legacy_res.scalars().all():
            await db.delete(r)
            cancelled_count += 1

        # Handle timed-out in_progress rooms
        in_progress_stmt = (
            select(Room)
            .where(
                Room.status == "in_progress",
                Room.started_at.is_not(None),
            )
            .options(
                selectinload(Room.participants),
                selectinload(Room.submissions),
            )
        )
        in_progress_res = await db.execute(in_progress_stmt)
        active_rooms = in_progress_res.scalars().all()

        rooms_to_evaluate: list[uuid.UUID] = []
        for r in active_rooms:
            match_seconds = r.match_duration_minutes * 60
            elapsed = (now - r.started_at).total_seconds()
            if elapsed >= match_seconds:
                has_submissions = len(r.submissions or []) > 0 or any(
                    p.status == "submitted" for p in (r.participants or [])
                )
                if has_submissions:
                    r.status = "evaluating"
                    r.finished_at = now
                    for p in r.participants:
                        if p.status in ("in_battle", "joined", "ready"):
                            p.status = "submitted"
                            p.submitted_at = now
                    cancelled_count += 1
                    rooms_to_evaluate.append(r.id)
                elif elapsed > match_seconds + settings.battle_abandon_grace_seconds:
                    r.status = "cancelled"
                    cancelled_count += 1

        await db.commit()
        for room_id in rooms_to_evaluate:
            await enqueue_evaluation(room_id)
        return cancelled_count

    @staticmethod
    async def validate_room_request(user: User, payload: CreateRoomRequest) -> None:
        """
        Check the room size against the host tier and the host's daily match quota.

        Parameters:
            user: Host creating the room.
            payload: Room creation request.

        Raises:
            HTTPException: 403 when a multi-player room requires Pro; 422 when the room exceeds the maximum size;
                429 when the daily match quota is reached.
        """
        plan = await get_plan_settings()
        if payload.max_players > plan.room_free_max_players and not user.is_pro:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Chỉ tài khoản Pro mới có quyền tạo phòng thi đấu nhiều người chơi.",
            )
        if payload.max_players > plan.room_pro_max_players:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Phòng thi đấu tối đa {plan.room_pro_max_players} người chơi.",
            )
        await check_user_match_quota(user)

    @staticmethod
    async def insert_room(
        db: AsyncSession,
        user: User,
        exam: Exam,
        name: str,
        max_players: int,
        match_duration_minutes: int,
        password_hash: str | None,
    ) -> Room:
        """
        Create a waiting room for an exam with the host as its first ready participant.

        Parameters:
            db: Database session.
            user: Host.
            exam: Exam of the room.
            name: Room name.
            max_players: Maximum number of participants.
            match_duration_minutes: Match duration in minutes.
            password_hash: Hash of the room password, or None for a public room.

        Returns:
            The created room with participants loaded.
        """
        room_code = await RoomService.generate_unique_room_code(db)
        room = Room(
            room_code=room_code,
            name=name.strip(),
            host_id=user.id,
            exam_id=exam.id,
            sentence_count=exam.sentence_count,
            max_players=max_players,
            has_password=password_hash is not None,
            password_hash=password_hash,
            status="waiting",
            match_duration_minutes=match_duration_minutes,
        )
        db.add(room)
        await db.flush()

        host_participant = RoomParticipant(
            room_id=room.id,
            user_id=user.id,
            role="host",
            is_ready=True,
            status="ready",
        )
        host_participant.user = user
        db.add(host_participant)
        await db.commit()

        await touch_room_heartbeat(room_code, user.id)

        return await RoomService.get_room_by_code(db, room_code)

    @staticmethod
    async def hash_room_password(password: str | None) -> str | None:
        """
        Hash a normalized room password.

        Parameters:
            password: Room password, or None for a public room.

        Returns:
            The password hash, or None when no password is given.
        """
        return await async_hash_password(password) if password else None

    @staticmethod
    async def create_room(
        db: AsyncSession,
        user: User,
        payload: CreateRoomRequest,
    ) -> Room:
        """
        Create a room from a chosen exam or a random published exam matching the topic and difficulty.

        Parameters:
            db: Database session.
            user: Host.
            payload: Room creation request without AI generation.

        Returns:
            The created room.

        Raises:
            HTTPException: 403, 422 or 429 from the room checks; 404 when no matching exam exists.
        """
        await RoomService.validate_room_request(user, payload)
        if payload.exam_id:
            exam = await ExamService.get_exam_with_sentences(db, payload.exam_id, published_only=True)
        else:
            exam = await ExamService.get_random_exam(
                db=db,
                topic=payload.topic,
                difficulty=payload.difficulty,
            )
        return await RoomService.insert_room(
            db=db,
            user=user,
            exam=exam,
            name=payload.name,
            max_players=payload.max_players,
            match_duration_minutes=payload.match_duration_minutes,
            password_hash=await RoomService.hash_room_password(payload.password),
        )

    @staticmethod
    async def submit_ai_room_creation(user: User, payload: CreateRoomRequest) -> AITaskResponse:
        """
        Check the room request, reserve one AI exam generation and submit the task creating the AI exam and the
        room.

        Parameters:
            user: Host.
            payload: Room creation request with AI generation.

        Returns:
            The queued task state; its result is the room detail.

        Raises:
            HTTPException: 400 when the topic is empty; 403, 422 or 429 from the room checks or the AI exam quota.
        """
        await RoomService.validate_room_request(user, payload)
        ai_topic = (payload.topic or "").strip()
        if not ai_topic:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Vui lòng nhập chủ đề để AI biên soạn đề thi.",
            )
        password_hash = await RoomService.hash_room_password(payload.password)
        quota_key = await reserve_ai_exam_quota(user)
        return await submit_ai_task(
            kind=AI_TASK_KIND_ROOM_CREATE,
            owner=user,
            params={
                "name": payload.name,
                "topic": ai_topic,
                "difficulty": payload.difficulty,
                "max_players": payload.max_players,
                "match_duration_minutes": payload.match_duration_minutes,
                "password_hash": password_hash,
            },
            quota_keys=[quota_key],
        )

    @staticmethod
    async def run_ai_room_creation(db: AsyncSession, user: User, params: dict[str, Any]) -> dict[str, Any]:
        """
        Generate an AI exam and create a room for it; runs in the worker as the room creation task.

        Parameters:
            db: Database session.
            user: Host.
            params: Task parameters stored by submit_ai_room_creation.

        Returns:
            The room detail as JSON-compatible data.

        Raises:
            HTTPException: 422 when the topic is rejected by moderation.
            AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When AI generation fails.
        """
        await gemini_key_pool.ensure_synced(db)
        raw_settings = await AISettingsService.get_raw_settings(db)
        await db.commit()  # Release the pooled connection before the AI call
        try:
            with ai_usage_scope(user):
                generated = await AIExamGeneratorService.generate_exam(
                    topic=params["topic"],
                    difficulty=params["difficulty"],
                    sentence_count=EXAM_DIFFICULTY_SENTENCE_COUNTS[params["difficulty"]],
                    temperature=float(raw_settings.get("temperature_gen", DEFAULT_TEMPERATURE_GEN)),
                )
        except ExamTopicRejectedError as exc:
            raise AITaskChargedError(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=format_exam_topic_rejected_message(exc.reason),
            ) from exc
        exam = await AIExamGeneratorService.save_exam_to_db(
            db=db,
            generated=generated,
            difficulty=params["difficulty"],
            source=exam_source_for_creator(user),
            creator_id=user.id,
        )
        room = await RoomService.insert_room(
            db=db,
            user=user,
            exam=exam,
            name=params["name"],
            max_players=params["max_players"],
            match_duration_minutes=params["match_duration_minutes"],
            password_hash=params["password_hash"],
        )
        return RoomService.build_room_detail_response(room).model_dump(mode="json")

    @staticmethod
    async def get_waiting_rooms(
        db: AsyncSession,
        limit: int = 20,
        offset: int = 0,
        difficulty: str | None = None,
        topic: str | None = None,
    ) -> list[RoomSummaryResponse]:
        """List open public waiting rooms with participant counts and optional difficulty/topic filters."""

        clean_diff = difficulty.strip().lower() if difficulty and difficulty.strip() else None
        clean_topic = topic.strip().lower() if topic and topic.strip() else None

        stmt = (
            select(
                Room,
                User.display_name,
                User.email,
                User.avatar_url,
                User.tier,
                User.tier_expires_at,
                User.role,
                Exam.topic,
                Exam.difficulty,
                Exam.title,
                func.count(RoomParticipant.id).label("participant_count"),
            )
            .join(User, Room.host_id == User.id)
            .outerjoin(Exam, Room.exam_id == Exam.id)
            .outerjoin(
                RoomParticipant,
                and_(
                    Room.id == RoomParticipant.room_id,
                    RoomParticipant.status.in_(["joined", "ready", "in_battle"]),
                ),
            )
            .where(Room.status == "waiting")
        )

        if clean_diff:
            stmt = stmt.where(Exam.difficulty == clean_diff)
        if clean_topic:
            stmt = stmt.where(Exam.topic == clean_topic)

        stmt = (
            stmt.group_by(Room.id, User.id, Exam.id)
            .order_by(Room.created_at.desc())
            .offset(offset)
            .limit(limit)
        )
        res = await db.execute(stmt)
        rows = res.all()

        now_utc = datetime.datetime.now(datetime.timezone.utc)
        summaries = []
        for room, d_name, email, av_url, tier, t_exp, role, topic, diff, e_title, p_count in rows:
            is_pro = (role == "admin") or (tier == "pro" and (t_exp is None or t_exp > now_utc))
            fallback_name = email.split("@")[0] if email else "Chủ phòng"
            summaries.append(
                RoomSummaryResponse(
                    id=room.id,
                    room_code=room.room_code,
                    name=room.name,
                    host_id=room.host_id,
                    host_name=d_name or fallback_name,
                    host_avatar_url=av_url,
                    host_is_pro=bool(is_pro),
                    topic=topic,
                    difficulty=diff,
                    exam_title=e_title,
                    sentence_count=room.sentence_count,
                    max_players=room.max_players,
                    current_players=p_count or 1,
                    has_password=room.has_password,
                    status=room.status,
                    match_duration_minutes=room.match_duration_minutes,
                    created_at=room.created_at,
                )
            )
        return summaries

    @staticmethod
    async def get_room_by_code(db: AsyncSession, room_code: str, lock: bool = False) -> Room:
        """
        Fetch full room with participants and exam.

        Parameters:
            db: Active database session.
            room_code: 6-character room code.
            lock: Acquire a row-level lock on the room row when True.

        Returns:
            The Room instance.

        Raises:
            HTTPException: 404 when the room does not exist, 410 when it is cancelled.
        """
        code = room_code.strip().upper()
        stmt = (
            select(Room)
            .where(Room.room_code == code)
            .execution_options(populate_existing=True)
            .options(
                selectinload(Room.participants).selectinload(RoomParticipant.user),
                selectinload(Room.exam),
            )
        )
        if lock:
            stmt = stmt.with_for_update(of=Room)
        res = await db.execute(stmt)
        room = res.scalars().first()

        if not room:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Không tìm thấy phòng đấu với mã '{code}'.",
            )
        if room.status == "cancelled":
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail="Phòng đấu này đã bị hủy hoặc không còn tồn tại.",
            )
        return room

    @staticmethod
    async def join_room(
        db: AsyncSession,
        user: User,
        payload: JoinRoomRequest,
    ) -> Room:
        code = payload.room_code.strip().upper()
        room = await RoomService.get_room_by_code(db, code, lock=True)

        if room.status != "waiting":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Phòng đấu này đã bắt đầu hoặc đã kết thúc.",
            )

        existing = next((p for p in room.participants if p.user_id == user.id), None)
        if existing and existing.status == "blocked":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bạn đã bị chủ phòng chặn tham gia phòng đấu này.",
            )

        # Check password if required
        if room.has_password:
            clean_join_password = payload.password.strip() if payload.password else ""
            is_valid_pwd = await async_verify_password(clean_join_password, room.password_hash)
            if not clean_join_password or not is_valid_pwd:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Mật khẩu phòng không chính xác.",
                )

        # Check active participants count
        active_participants = [
            p for p in room.participants if p.status in ("joined", "ready", "in_battle")
        ]

        if existing:
            if existing.status in ("left", "kicked"):
                if len(active_participants) >= room.max_players:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Phòng đấu đã đủ số lượng người chơi.",
                    )
                await check_user_match_quota(user)
                existing.status = "joined"
                existing.is_ready = False
                await db.commit()
                await touch_room_heartbeat(code, user.id)
            return await RoomService.get_room_by_code(db, code)

        # New participant: verify daily match quota
        await check_user_match_quota(user)

        if len(active_participants) >= room.max_players:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Phòng đấu đã đủ số lượng người chơi.",
            )

        new_participant = RoomParticipant(
            room_id=room.id,
            user_id=user.id,
            role="player",
            is_ready=False,
            status="joined",
        )
        new_participant.user = user
        db.add(new_participant)
        await db.commit()
        await touch_room_heartbeat(code, user.id)

        return await RoomService.get_room_by_code(db, code)

    @staticmethod
    async def toggle_ready(
        db: AsyncSession,
        user: User,
        room_code: str,
        is_ready: bool,
    ) -> Room:
        room = await RoomService.get_room_by_code(db, room_code, lock=True)
        if room.status != "waiting":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Chỉ có thể thay đổi trạng thái khi phòng đang chờ.",
            )

        participant = next((p for p in room.participants if p.user_id == user.id), None)
        if not participant or participant.status not in LOBBY_PARTICIPANT_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bạn chưa tham gia phòng đấu này.",
            )

        # Host is always ready
        if participant.role == "host":
            participant.is_ready = True
            participant.status = "ready"
        else:
            participant.is_ready = is_ready
            participant.status = "ready" if is_ready else "joined"

        await db.commit()
        return room

    @staticmethod
    async def start_battle(
        db: AsyncSession,
        user: User,
        room_code: str,
    ) -> Room:
        room = await RoomService.get_room_by_code(db, room_code, lock=True)
        if room.host_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Chỉ chủ phòng mới có quyền bắt đầu trận đấu.",
            )

        if room.status != "waiting":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Phòng này không ở trạng thái sẵn sàng bắt đầu.",
            )

        active_participants = [
            p for p in room.participants if p.status in ("joined", "ready")
        ]

        if len(active_participants) < 2:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cần ít nhất 2 người chơi để bắt đầu trận đấu.",
            )

        # Check if all non-host players are ready
        not_ready_players = [
            p for p in active_participants if p.role != "host" and not p.is_ready
        ]
        if not_ready_players:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Vẫn còn người chơi chưa bấm Sẵn sàng.",
            )

        # Reserve daily match quota for all non-PRO participants atomically
        free_user_ids = [p.user_id for p in active_participants if p.user and not p.user.is_pro]
        reserved_keys, exceeded_user_ids = await reserve_match_quota(free_user_ids)
        if exceeded_user_ids:
            exceeded_names = ", ".join(
                f"'{p.user.display_name or 'Người chơi'}'"
                for p in active_participants
                if p.user_id in exceeded_user_ids
            )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Người chơi {exceeded_names} đã sử dụng hết {(await get_plan_settings()).free_match_daily_limit} lượt thi đấu miễn phí hôm nay.",
            )

        # Start match
        room.status = "in_progress"
        room.started_at = datetime.datetime.now(datetime.timezone.utc)
        for p in active_participants:
            p.status = "in_battle"
            p.current_sentence_index = 0

        try:
            await db.commit()
        except Exception:
            await release_quota(reserved_keys)
            raise
        return room

    @staticmethod
    async def leave_room(
        db: AsyncSession,
        user: User,
        room_code: str,
    ) -> dict[str, str | bool]:
        """
        Process user exit from a locked room row.

        Waiting and in-progress rooms update participant and room statuses and trigger evaluation when all
        remaining players have submitted. Rooms that are evaluating, pending evaluation or finished only
        clear the presence heartbeat of the user.

        Parameters:
            db: Active database session.
            user: Leaving user.
            room_code: 6-character room code.

        Returns:
            Dictionary with success flag, room_cancelled flag and a message.

        Raises:
            HTTPException: 404 when the room does not exist, 410 when it is cancelled.
        """
        code = room_code.strip().upper()
        room = await RoomService.get_room_by_code(db, code, lock=True)

        participant = next((p for p in room.participants if p.user_id == user.id), None)
        if not participant or participant.status not in ACTIVE_PARTICIPANT_STATUSES:
            await db.commit()
            await clear_room_heartbeat(code, user.id)
            return {"success": True, "message": "Bạn không ở trong phòng này."}

        is_host = room.host_id == user.id
        if room.status in ROOM_ENDED_STATUSES:
            await db.commit()
            await clear_room_heartbeat(code, user.id)
            return {
                "success": True,
                "room_cancelled": False,
                "message": "Chủ phòng đã rời trận đấu." if is_host else "Bạn đã rời khỏi phòng đấu.",
            }

        now = datetime.datetime.now(datetime.timezone.utc)

        # Handle host departure
        if is_host:
            room_was_deleted = False

            if room.started_at is None:
                await db.delete(room)
                await db.commit()
                room_was_deleted = True
            elif room.status == "in_progress":
                participant.status = "submitted"
                participant.submitted_at = now

                other_active = [p for p in room.participants if p.user_id != user.id and p.status in ("in_battle", "submitted")]
                for p in other_active:
                    if p.status == "in_battle":
                        p.status = "submitted"
                        p.submitted_at = now

                room.status = "evaluating"
                room.finished_at = now
                await db.commit()
                await enqueue_evaluation(room.id)
            else:
                room.status = "cancelled"
                for p in room.participants:
                    p.status = "left"
                await db.commit()

            await clear_room_heartbeat(code, user.id)

            return {
                "success": True,
                "room_cancelled": room_was_deleted or (not room_was_deleted and room.status == "cancelled"),
                "message": "Chủ phòng đã rời phòng. Phòng đấu đã bị hủy bỏ." if room_was_deleted else "Chủ phòng đã rời trận đấu.",
            }

        # Normal player leaves
        remaining_with_submitted = [
            p for p in room.participants
            if p.status in ACTIVE_PARTICIPANT_STATUSES and p.user_id != user.id
        ]

        if room.status == "in_progress" and len(remaining_with_submitted) > 0:
            if participant.status != "submitted":
                participant.status = "submitted"
                participant.submitted_at = now

            all_now_submitted = all(
                p.status == "submitted" for p in remaining_with_submitted
            )
            if all_now_submitted:
                room.status = "evaluating"
                room.finished_at = now
                await db.commit()
                await enqueue_evaluation(room.id)
            else:
                await db.commit()
        else:
            participant.status = "left"
            participant.is_ready = False

            remaining_active = [
                p for p in room.participants
                if p.status in ACTIVE_PARTICIPANT_STATUSES and p.user_id != user.id
            ]
            if len(remaining_active) == 0:
                if room.started_at is None:
                    await db.delete(room)
                else:
                    room.status = "cancelled"
            await db.commit()

        await clear_room_heartbeat(code, user.id)

        return {
            "success": True,
            "room_cancelled": False,
            "message": "Bạn đã rời khỏi phòng đấu.",
        }

    @staticmethod
    async def kick_player(
        db: AsyncSession,
        user: User,
        room_code: str,
        target_user_id: uuid.UUID,
        block: bool = False,
    ) -> Room:
        """
        Remove a participant from a waiting room.

        Parameters:
            db: Active database session.
            user: Host performing the action.
            room_code: 6-character room code.
            target_user_id: Identifier of the participant to remove.
            block: Mark the participant as blocked so they cannot rejoin when True.

        Returns:
            The updated Room instance.

        Raises:
            HTTPException: 403 when the caller is not the host, 400 when the room is not waiting or
                the host targets themselves, 404 when the target is not removable.
        """
        code = room_code.strip().upper()
        room = await RoomService.get_room_by_code(db, code, lock=True)

        if room.host_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Chỉ chủ phòng mới có quyền mời người chơi khác ra khỏi phòng.",
            )

        if room.status != "waiting":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Chỉ có thể mời người chơi ra khi phòng đang ở trạng thái chờ.",
            )

        if target_user_id == user.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Chủ phòng không thể tự mời chính mình ra khỏi phòng.",
            )

        removable_statuses = ("joined", "ready", "kicked", "left") if block else ("joined", "ready")
        participant = next(
            (p for p in room.participants if p.user_id == target_user_id and p.status in removable_statuses),
            None,
        )
        if not participant:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy người chơi này trong phòng hoặc người chơi đã rời đi.",
            )

        participant.status = "blocked" if block else "kicked"
        participant.is_ready = False
        await db.commit()

        await clear_room_heartbeat(code, target_user_id)

        return room

    @staticmethod
    async def update_room_settings(
        db: AsyncSession,
        user: User,
        room_code: str,
        payload: UpdateRoomSettingsRequest,
    ) -> Room:
        code = room_code.strip().upper()
        room = await RoomService.get_room_by_code(db, code, lock=True)

        if room.host_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Chỉ chủ phòng mới có quyền thay đổi cài đặt phòng đấu.",
            )

        if room.status != "waiting":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Chỉ có thể thay đổi cài đặt khi phòng đang ở trạng thái chờ.",
            )

        # Update match duration if provided
        if payload.match_duration_minutes is not None:
            room.match_duration_minutes = payload.match_duration_minutes

        # Update password / privacy if provided
        if payload.has_password is not None:
            if payload.has_password:
                if not payload.password or not payload.password.strip():
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Vui lòng nhập mật khẩu cho phòng riêng tư.",
                    )
                room.has_password = True
                room.password_hash = await async_hash_password(payload.password.strip())
            else:
                room.has_password = False
                room.password_hash = None

        await db.commit()
        return room

    @staticmethod
    async def update_room_privacy(
        db: AsyncSession,
        user: User,
        room_code: str,
        payload: UpdateRoomPrivacyRequest,
    ) -> Room:
        settings_payload = UpdateRoomSettingsRequest(
            has_password=payload.has_password,
            password=payload.password,
            match_duration_minutes=payload.match_duration_minutes,
        )
        return await RoomService.update_room_settings(db, user, room_code, settings_payload)


    @staticmethod
    async def record_heartbeat(
        db: AsyncSession,
        user: User,
        room_code: str,
    ) -> None:
        """Records active presence in Redis."""
        await touch_room_heartbeat(room_code.strip().upper(), user.id)

    @staticmethod
    async def refresh_presence(room: Room, user: User) -> None:
        """
        Refresh the presence heartbeat of a user who is a lobby participant of a waiting room.

        Parameters:
            room: Room being viewed.
            user: Requesting user.
        """
        if room.status == "waiting" and any(
            p.user_id == user.id and p.status in LOBBY_PARTICIPANT_STATUSES for p in room.participants
        ):
            await touch_room_heartbeat(room.room_code, user.id)

    @staticmethod
    def ensure_room_viewer(room: Room, user: User) -> None:
        """
        Verify that a user may view room details.

        Admins, users with a participant record, and anyone viewing a public waiting room are allowed.

        Parameters:
            room: Room to view.
            user: Requesting user.

        Raises:
            HTTPException: 403 when the user may not view the room.
        """
        if user.role == "admin":
            return
        if any(p.user_id == user.id for p in room.participants):
            return
        if room.status == "waiting" and not room.has_password:
            return
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không phải là thành viên của phòng đấu này.",
        )

    @staticmethod
    def build_room_detail_response(room: Room) -> RoomDetailResponse:
        """Converts SQLAlchemy Room model into typed RoomDetailResponse."""
        participant_infos = []
        for p in room.participants:
            if p.status == "left":
                continue
            u = p.user
            participant_infos.append(
                ParticipantInfo(
                    id=p.id,
                    user_id=p.user_id,
                    display_name=u.display_name if u else None,
                    avatar_url=u.avatar_url if u else None,
                    avatar_initials=u.avatar_initials if u else "U",
                    tier=u.tier if u else "free",
                    is_pro=u.is_pro if u else False,
                    role=p.role,
                    is_ready=p.is_ready,
                    current_sentence_index=p.current_sentence_index,
                    status=p.status,
                    joined_at=p.joined_at,
                )
            )

        exam_summary = None
        if room.exam:
            exam_summary = ExamSummary.model_validate(room.exam)

        return RoomDetailResponse(
            id=room.id,
            room_code=room.room_code,
            name=room.name,
            host_id=room.host_id,
            exam_id=room.exam_id,
            sentence_count=room.sentence_count,
            max_players=room.max_players,
            has_password=room.has_password,
            status=room.status,
            match_duration_minutes=room.match_duration_minutes,
            started_at=room.started_at,
            finished_at=room.finished_at,
            created_at=room.created_at,
            participants=participant_infos,
            exam=exam_summary,
        )
