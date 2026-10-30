import asyncio
import uuid
import secrets
import datetime
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_

from sqlalchemy.orm import selectinload
from fastapi import HTTPException, status

import logging
from app.core.redis import get_redis
from app.core.security import async_hash_password, async_verify_password
from app.core.permissions import (
    check_user_match_quota,
    deduct_user_match_quota,
    check_user_ai_exam_quota,
    deduct_user_ai_exam_quota,
)
from app.models.room import Room, RoomParticipant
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
from app.api.exams.services import ExamService
from app.ai.key_pool import gemini_key_pool
from app.ai.services.settings_service import AISettingsService
from app.ai.services.exam_generator import AIExamGeneratorService

logger = logging.getLogger("engbattle.rooms")

ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" # Excludes O, 0, I, 1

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
        """Inspect and cancel expired waiting and in-progress rooms with throttle."""
        try:
            redis = await get_redis()
            acquired = await redis.set("room:cleanup_throttle", "1", ex=300, nx=True)
            if not acquired:
                return 0
        except Exception:
            pass

        now = datetime.datetime.now(datetime.timezone.utc)
        stale_threshold_waiting = now - datetime.timedelta(minutes=15)

        # Delete stale waiting rooms
        waiting_stmt = select(Room).where(
            Room.status == "waiting",
            Room.created_at < stale_threshold_waiting,
        )
        waiting_res = await db.execute(waiting_stmt)
        stale_waiting = waiting_res.scalars().all()

        cancelled_count = 0
        for r in stale_waiting:
            await db.delete(r)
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

        # Handle timed-out in_progress rooms and recover stuck rooms
        from app.api.battles.services import BattleService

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

        for r in active_rooms:
            if r.started_at:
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
                        asyncio.create_task(BattleService.run_evaluation_background(r.id))
                    elif elapsed > match_seconds + 300:
                        r.status = "cancelled"
                        cancelled_count += 1

        # Recover stuck evaluating rooms
        evaluating_stmt = select(Room).where(
            Room.status == "evaluating",
            Room.finished_at.is_not(None),
        )
        evaluating_res = await db.execute(evaluating_stmt)
        for r in evaluating_res.scalars().all():
            if (now - r.finished_at).total_seconds() > 180:
                try:
                    redis = await get_redis()
                    await redis.delete(f"lock:battle_eval:{r.id}")
                except Exception:
                    pass
                asyncio.create_task(BattleService.run_evaluation_background(r.id))

        if cancelled_count > 0:
            await db.commit()
        return cancelled_count

    @staticmethod
    async def create_room(
        db: AsyncSession,
        user: User,
        payload: CreateRoomRequest,
    ) -> Room:
        # 1. Pro check for multiplayer
        if payload.max_players > 2 and not user.is_pro:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Chỉ tài khoản Pro mới có quyền tạo phòng thi đấu nhiều người chơi.",
            )

        # 2. Daily match quota check for host
        await check_user_match_quota(user)

        # 3. Cleanup stale rooms before proceeding
        await RoomService.cleanup_stale_rooms(db)

        # 3. Resolve Exam
        if payload.is_ai_generated:
            # 1. Check PRO tier and daily quota (5 successful/day)
            await check_user_ai_exam_quota(user)

            # 2. Validate topic
            ai_topic = (payload.topic or "").strip()
            if not ai_topic:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Vui lòng nhập chủ đề để AI biên soạn đề thi.",
                )

            # 3. Ensure API keys are synced
            if gemini_key_pool.key_count == 0:
                await AISettingsService.sync_key_pool_from_db(db)

            raw_settings = await AISettingsService.get_raw_settings(db)
            model_name = raw_settings.get("model_name") or None
            temp_gen = float(raw_settings.get("temperature_gen", 0.7))

            try:
                target_sentences = payload.sentence_count or 5
                generated = await AIExamGeneratorService.generate_exam(
                    topic=ai_topic,
                    difficulty=payload.difficulty or "B2",
                    sentence_count=target_sentences,
                    model=model_name,
                    temperature=temp_gen,
                )

                exam = await AIExamGeneratorService.save_exam_to_db(
                    db=db,
                    generated=generated,
                    creator_id=user.id,
                )

                # Deduct quota ONLY after generation & save succeeds
                await deduct_user_ai_exam_quota(user.id)
            except HTTPException:
                raise
            except Exception as e:
                logger.error("AI exam generation failed during room creation: %s", e)
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail=f"Sinh đề bằng AI thất bại: {str(e)}",
                )
        elif payload.exam_id:
            exam = await ExamService.get_exam_by_id(db, payload.exam_id)
        else:
            exam = await ExamService.get_random_exam(
                db=db,
                topic=payload.topic,
                difficulty=payload.difficulty,
                target_sentences=payload.sentence_count,
            )

        # 4. Generate Code & Password Hash
        room_code = await RoomService.generate_unique_room_code(db)
        clean_password = payload.password.strip() if payload.password else None
        pwd_hash = await async_hash_password(clean_password) if clean_password else None

        # 5. Create Room instance
        room = Room(
            room_code=room_code,
            name=payload.name.strip(),
            host_id=user.id,
            exam_id=exam.id,
            sentence_count=exam.sentence_count,
            max_players=payload.max_players,
            has_password=bool(payload.password),
            password_hash=pwd_hash,
            status="waiting",
            match_duration_minutes=payload.match_duration_minutes,
        )
        db.add(room)
        await db.flush()

        # Add Host as first participant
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

        # Set initial Redis heartbeat
        try:
            redis = await get_redis()
            await redis.setex(f"room:heartbeat:{room_code}:{user.id}", 30, "alive")
            await redis.setex(f"room:host:{room_code}", 45, str(user.id))
        except Exception:
            pass

        return await RoomService.get_room_by_code(db, room_code)

    @staticmethod
    async def get_waiting_rooms(
        db: AsyncSession,
        limit: int = 20,
        offset: int = 0,
    ) -> list[RoomSummaryResponse]:
        """List open public waiting rooms with participant counts."""
        await RoomService.cleanup_stale_rooms(db)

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
            .group_by(Room.id, User.id, Exam.id)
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
    async def get_room_by_code(db: AsyncSession, room_code: str) -> Room:
        """Fetch full room with participants and exam."""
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
        room = await RoomService.get_room_by_code(db, code)

        if room.status != "waiting":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Phòng đấu này đã bắt đầu hoặc đã kết thúc.",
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

        # Check if user is already in the room
        existing = next((p for p in room.participants if p.user_id == user.id), None)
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

                # Set Redis presence
                try:
                    redis = await get_redis()
                    await redis.setex(f"room:heartbeat:{code}:{user.id}", 30, "alive")
                except Exception:
                    pass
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

        # Set Redis presence
        try:
            redis = await get_redis()
            await redis.setex(f"room:heartbeat:{code}:{user.id}", 30, "alive")
        except Exception:
            pass

        return await RoomService.get_room_by_code(db, code)

    @staticmethod
    async def toggle_ready(
        db: AsyncSession,
        user: User,
        room_code: str,
        is_ready: bool,
    ) -> Room:
        room = await RoomService.get_room_by_code(db, room_code)
        if room.status != "waiting":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Chỉ có thể thay đổi trạng thái khi phòng đang chờ.",
            )

        participant = next((p for p in room.participants if p.user_id == user.id), None)
        if not participant:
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
        room = await RoomService.get_room_by_code(db, room_code)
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

        # Quota check: Verify all participants have remaining daily quota
        for p in active_participants:
            if p.user and not p.user.is_pro:
                try:
                    await check_user_match_quota(p.user)
                except HTTPException:
                    p_name = p.user.display_name or "Người chơi"
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Người chơi '{p_name}' đã sử dụng hết 5 lượt thi đấu miễn phí hôm nay.",
                    )

        # Start match
        room.status = "in_progress"
        room.started_at = datetime.datetime.now(datetime.timezone.utc)
        for p in active_participants:
            p.status = "in_battle"
            p.current_sentence_index = 0
            is_pro = p.user.is_pro if p.user else False
            await deduct_user_match_quota(p.user_id, is_pro)

        await db.commit()
        return room

    @staticmethod
    async def leave_room(
        db: AsyncSession,
        user: User,
        room_code: str,
    ) -> dict[str, str | bool]:
        """Process user exit from room. Triggers evaluation when all remaining players have submitted."""
        from app.api.battles.services import BattleService

        code = room_code.strip().upper()
        room = await RoomService.get_room_by_code(db, code)

        participant = next((p for p in room.participants if p.user_id == user.id), None)
        if not participant:
            return {"success": True, "message": "Bạn không ở trong phòng này."}

        now = datetime.datetime.now(datetime.timezone.utc)

        # Handle host departure
        if room.host_id == user.id:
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
                room_id = room.id
                asyncio.create_task(BattleService.run_evaluation_background(room_id))
            elif room.status in ("evaluating", "pending_evaluation", "finished"):
                participant.status = "left"
                await db.commit()
            else:
                room.status = "cancelled"
                for p in room.participants:
                    p.status = "left"
                await db.commit()

            # Clean Redis keys
            try:
                redis = await get_redis()
                await redis.delete(f"room:host:{code}")
                await redis.delete(f"room:heartbeat:{code}:{user.id}")
            except Exception:
                pass

            return {
                "success": True,
                "room_cancelled": room_was_deleted or (not room_was_deleted and room.status == "cancelled"),
                "message": "Chủ phòng đã rời phòng. Phòng đấu đã bị hủy bỏ." if room_was_deleted else "Chủ phòng đã rời trận đấu.",
            }

        # Normal player leaves
        remaining_with_submitted = [
            p for p in room.participants
            if p.status in ("joined", "ready", "in_battle", "submitted") and p.user_id != user.id
        ]

        if room.status == "in_progress" and len(remaining_with_submitted) > 0:
            participant.status = "submitted"
            participant.submitted_at = now

            all_now_submitted = all(
                p.status == "submitted" for p in remaining_with_submitted
            )
            if all_now_submitted:
                room.status = "evaluating"
                room.finished_at = now
                await db.commit()
                room_id = room.id
                asyncio.create_task(BattleService.run_evaluation_background(room_id))
            else:
                await db.commit()
        else:
            participant.status = "left"
            participant.is_ready = False

            remaining_active = [
                p for p in room.participants
                if p.status in ("joined", "ready", "in_battle", "submitted") and p.user_id != user.id
            ]
            if len(remaining_active) == 0:
                if room.started_at is None:
                    await db.delete(room)
                else:
                    room.status = "cancelled"
            await db.commit()

        try:
            redis = await get_redis()
            await redis.delete(f"room:heartbeat:{code}:{user.id}")
        except Exception:
            pass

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
    ) -> Room:
        code = room_code.strip().upper()
        room = await RoomService.get_room_by_code(db, code)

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

        participant = next(
            (p for p in room.participants if p.user_id == target_user_id and p.status in ("joined", "ready")),
            None,
        )
        if not participant:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy người chơi này trong phòng hoặc người chơi đã rời đi.",
            )

        participant.status = "kicked"
        participant.is_ready = False
        await db.commit()

        # Delete Redis heartbeat for kicked user
        try:
            redis = await get_redis()
            await redis.delete(f"room:heartbeat:{code}:{target_user_id}")
        except Exception:
            pass

        return room

    @staticmethod
    async def update_room_settings(
        db: AsyncSession,
        user: User,
        room_code: str,
        payload: UpdateRoomSettingsRequest,
    ) -> Room:
        code = room_code.strip().upper()
        room = await RoomService.get_room_by_code(db, code)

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
    ) -> bool:
        """Records active presence in Redis."""
        code = room_code.strip().upper()
        try:
            redis = await get_redis()
            await redis.setex(f"room:heartbeat:{code}:{user.id}", 30, "alive")
            return True
        except Exception:
            return False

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
