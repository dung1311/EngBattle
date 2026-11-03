import uuid
import logging
from datetime import datetime, timezone, timedelta
from typing import Any
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import ColumnElement, select, func, or_, and_
from sqlalchemy.orm import selectinload

from app.ai.call_log import ai_usage_scope
from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import format_exam_topic_rejected_message
from app.core.limiter import limiter
from app.core.queue import enqueue_evaluation
from app.core.permissions import require_admin
from app.ai.config import DEFAULT_TEMPERATURE_GEN
from app.schemas.ai_task import AITaskResponse
from app.services.ai_tasks import AI_TASK_KIND_ADMIN_EXAM_GENERATE, submit_ai_task
from app.models.ai_api_log import AIApiLog
from app.models.user import User
from app.models.room import Room, RoomParticipant
from app.models.exam import Exam
from app.schemas.exam import ExamSentenceAdmin
from app.api.exams.services import ExamService
from app.core.constants import (
    EXAM_DIFFICULTY_PATTERN,
    EXAM_DIFFICULTY_SENTENCE_COUNTS,
    EXAM_SOURCE_ADMIN,
    EXAM_SOURCES,
)
from app.ai.key_pool import gemini_key_pool
from app.ai.client import gemini_client
from app.ai.call_log import AI_STATS_WINDOW_DAYS, get_ai_call_stats, get_ai_usage_breakdown
from app.ai.schemas import (
    AdminAISettingsResponse,
    UpdateAdminAISettingsPayload,
)
from app.schemas.admin import (
    AdminAIStatsResponse,
    AdminAIUsageGroup,
    AdminExamDetailResponse,
    AdminExamItem,
    AdminExamListResponse,
    UpdateExamPublishPayload,
    AdminStatsResponse,
    AdminRecentRoomItem,
    AdminUserItem,
    AdminUserListResponse,
    AdminUserDetailResponse,
    UpdateUserStatusPayload,
    UpdateUserRolePayload,
    UpdateUserTierPayload,
    AdminRoomListResponse,
)
from app.models.payment import PaymentOrder
from app.services.plan_settings import get_plan_settings, update_plan_settings
from app.services.vietqr import VIETQR_DEFAULT_TEMPLATE, VietQRService
from app.schemas.plan_settings import PlanSettings
from app.schemas.payment import (
    AdminPaymentOrderItem,
    AdminPaymentOrderListResponse,
    AdminVietQRConfigPayload,
    AdminVietQRConfigResponse,
)
from app.ai.services import AISettingsService, AIExamGeneratorService, ExamTopicRejectedError
from app.ai.services.settings_service import resolve_model_pricing

logger = logging.getLogger("engbattle.api.admin")

admin_router = APIRouter(prefix="/v1/admin", tags=["Admin"])


@admin_router.get("/stats", response_model=AdminStatsResponse)
async def get_admin_stats(
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminStatsResponse:
    """Aggregate high-level overview metrics for the Admin Dashboard."""
    # 1. User metrics
    total_users_res = await db.execute(select(func.count(User.id)))
    total_users = total_users_res.scalar() or 0

    pro_users_res = await db.execute(
        select(func.count(User.id)).where(
            User.tier == "pro",
            or_(User.tier_expires_at.is_(None), User.tier_expires_at > func.now()),
        )
    )
    pro_users = pro_users_res.scalar() or 0
    free_users = max(0, total_users - pro_users)

    # 2. Exam metrics
    total_exams_res = await db.execute(select(func.count(Exam.id)))
    total_exams = total_exams_res.scalar() or 0

    # 3. Room metrics
    total_rooms_res = await db.execute(select(func.count(Room.id)))
    total_rooms = total_rooms_res.scalar() or 0

    active_rooms_res = await db.execute(
        select(func.count(Room.id)).where(Room.status.in_(["waiting", "in_progress", "evaluating"]))
    )
    active_rooms = active_rooms_res.scalar() or 0

    pending_rooms_res = await db.execute(
        select(func.count(Room.id)).where(Room.status == "pending_evaluation")
    )
    pending_rooms = pending_rooms_res.scalar() or 0

    # 4. Recent rooms
    recent_rooms_res = await db.execute(
        select(Room)
        .options(selectinload(Room.participants))
        .order_by(Room.created_at.desc())
        .limit(10)
    )
    recent_rooms_list = recent_rooms_res.scalars().all()

    recent_items = [
        AdminRecentRoomItem(
            id=str(r.id),
            room_code=r.room_code,
            name=r.name,
            status=r.status,
            sentence_count=r.sentence_count,
            participant_count=len(r.participants),
            created_at=r.created_at.isoformat() if r.created_at else None,
            evaluation_error=r.evaluation_error,
        )
        for r in recent_rooms_list
    ]

    # 5. AI Engine status
    await gemini_key_pool.ensure_synced(db)

    ai_status = {
        "model_names": sorted(set(gemini_client.models.values())),
        "key_count": gemini_key_pool.key_count,
        "has_keys": gemini_key_pool.key_count > 0,
        "pending_evaluations": pending_rooms,
    }

    return AdminStatsResponse(
        total_users=total_users,
        pro_users_count=pro_users,
        free_users_count=free_users,
        total_exams=total_exams,
        total_rooms=total_rooms,
        active_rooms_count=active_rooms,
        pending_rooms_count=pending_rooms,
        recent_rooms=recent_items,
        ai_status=ai_status,
    )


@admin_router.get("/ai-stats", response_model=AdminAIStatsResponse)
async def get_ai_stats(
    days: int | None = Query(
        default=None,
        description="Rolling window in days (1, 7 or 30); omit to count all recorded calls",
    ),
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminAIStatsResponse:
    """
    Return system-wide Gemini API call counts (total, success, failed), the estimated cost and the usage per user
    tier and per action.

    Raises:
        HTTPException: 422 when days is not one of the supported windows.
    """
    if days is not None and days not in AI_STATS_WINDOW_DAYS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Khoảng thời gian không hợp lệ. Chỉ chấp nhận 1, 7 hoặc 30 ngày.",
        )
    total_calls, success_calls, failed_calls = await get_ai_call_stats(db, days)
    pricing = resolve_model_pricing(await AISettingsService.get_raw_settings(db))
    by_tier, unpriced_models = await get_ai_usage_breakdown(db, days, AIApiLog.user_tier, pricing)
    by_action, _ = await get_ai_usage_breakdown(db, days, AIApiLog.action_type, pricing)
    return AdminAIStatsResponse(
        days=days,
        total_calls=total_calls,
        success_calls=success_calls,
        failed_calls=failed_calls,
        estimated_cost_usd=sum(group.estimated_cost_usd for group in by_action),
        pricing=pricing,
        unpriced_models=sorted(unpriced_models),
        by_tier=[AdminAIUsageGroup.model_validate(group, from_attributes=True) for group in by_tier],
        by_action=[AdminAIUsageGroup.model_validate(group, from_attributes=True) for group in by_action],
    )


@admin_router.get("/plan-settings", response_model=PlanSettings)
async def get_admin_plan_settings(
    admin: User = Depends(require_admin()),
) -> PlanSettings:
    """Return the Free/PRO usage limits and PRO plan prices. Requires Admin role."""
    return await get_plan_settings()


@admin_router.put("/plan-settings", response_model=PlanSettings)
async def update_admin_plan_settings(
    payload: PlanSettings,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> PlanSettings:
    """
    Replace the Free/PRO usage limits and PRO plan prices, applying them immediately. Requires Admin role.

    Raises:
        HTTPException: 422 when a value is out of range or a PRO limit is lower than its Free counterpart.
    """
    return await update_plan_settings(db, payload)


@admin_router.get("/ai-settings", response_model=AdminAISettingsResponse)
async def get_ai_settings(
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminAISettingsResponse:
    """Get current AI configuration with masked API keys. Requires Admin role."""
    await gemini_key_pool.ensure_synced(db)
    return await AISettingsService.get_admin_settings_view(db)


@admin_router.put("/ai-settings", response_model=AdminAISettingsResponse)
async def update_ai_settings(
    payload: UpdateAdminAISettingsPayload,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminAISettingsResponse:
    """Update AI model and API keys list. Requires Admin role."""
    updated = await AISettingsService.update_settings(db, payload)
    return updated


@admin_router.delete("/ai-settings/keys/{key_index}", response_model=AdminAISettingsResponse)
async def delete_ai_key(
    key_index: int,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminAISettingsResponse:
    """Remove a specific AI API key by index from the key pool."""
    return await AISettingsService.delete_key_by_index(db, key_index)


@admin_router.post(
    "/exams/generate", response_model=AITaskResponse, status_code=status.HTTP_202_ACCEPTED
)
@limiter.limit(settings.rate_limit_ai_generate_room)
async def generate_exam_with_ai(
    request: Request,
    topic: str = Query(..., min_length=2, max_length=200),
    difficulty: str = Query(default="medium", pattern=EXAM_DIFFICULTY_PATTERN),
    save_to_db: bool = True,
    admin: User = Depends(require_admin()),
) -> AITaskResponse:
    """Submit an AI task generating a complete exam, optionally persisted to DB; the task result holds the exam."""
    return await submit_ai_task(
        kind=AI_TASK_KIND_ADMIN_EXAM_GENERATE,
        owner=admin,
        params={"topic": topic.strip(), "difficulty": difficulty, "save_to_db": save_to_db},
    )


async def run_admin_exam_generation(db: AsyncSession, admin: User, params: dict[str, Any]) -> dict[str, Any]:
    """
    Generate an exam with AI and optionally persist it; runs in the worker as the admin exam generation task.

    Parameters:
        db: Database session.
        admin: Admin who submitted the task.
        params: Task parameters with topic, difficulty and save_to_db.

    Returns:
        Dictionary with success, the saved exam ID or None, the difficulty and the generated exam data.

    Raises:
        HTTPException: 422 when the topic is rejected by moderation.
        AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When AI generation fails.
    """
    await gemini_key_pool.ensure_synced(db)
    raw_settings = await AISettingsService.get_raw_settings(db)
    await db.commit()  # Release the pooled connection before the AI call
    difficulty = params["difficulty"]
    try:
        with ai_usage_scope(admin):
            generated = await AIExamGeneratorService.generate_exam(
                topic=params["topic"],
                difficulty=difficulty,
                sentence_count=EXAM_DIFFICULTY_SENTENCE_COUNTS[difficulty],
                temperature=float(raw_settings.get("temperature_gen", DEFAULT_TEMPERATURE_GEN)),
            )
    except ExamTopicRejectedError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=format_exam_topic_rejected_message(exc.reason),
        ) from exc

    exam_id = None
    if params["save_to_db"]:
        exam_obj = await AIExamGeneratorService.save_exam_to_db(
            db=db,
            generated=generated,
            difficulty=difficulty,
            source=EXAM_SOURCE_ADMIN,
            creator_id=admin.id,
        )
        exam_id = str(exam_obj.id)

    return {
        "success": True,
        "exam_id": exam_id,
        "difficulty": difficulty,
        "data": generated.model_dump(mode="json"),
    }


def _build_admin_exam_item(exam: Exam, room_count: int) -> AdminExamItem:
    """
    Map an exam and its room usage count to the admin table item schema.

    Parameters:
        exam: Exam entity.
        room_count: Number of rooms using the exam.

    Returns:
        AdminExamItem for the admin exam table.
    """
    return AdminExamItem(
        id=str(exam.id),
        title=exam.title,
        topic=exam.topic,
        difficulty=exam.difficulty,
        sentence_count=exam.sentence_count,
        is_published=exam.is_published,
        source=exam.source,
        room_count=room_count,
        created_at=exam.created_at.isoformat() if exam.created_at else None,
    )


@admin_router.get("/exams", response_model=AdminExamListResponse)
async def list_exams(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=settings.admin_max_page_size),
    search: str | None = None,
    difficulty: str | None = Query(default=None, pattern=EXAM_DIFFICULTY_PATTERN),
    topic: str | None = None,
    is_published: bool | None = None,
    source: list[str] | None = Query(default=None, description="Exam sources to include (material, admin, user)"),
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminExamListResponse:
    """
    List exams of every publish state with filters, pagination and room usage counts.

    Raises:
        HTTPException: 422 when a source value is not supported.
    """
    if source and any(s not in EXAM_SOURCES for s in source):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Nguồn đề không hợp lệ. Chỉ chấp nhận material, admin hoặc user.",
        )
    rows, total = await ExamService.list_admin_exams(
        db=db,
        page=page,
        limit=limit,
        search=search,
        difficulty=difficulty,
        topic=topic.strip().lower() if topic and topic.strip() else None,
        is_published=is_published,
        sources=source,
    )
    return AdminExamListResponse(
        total=total,
        page=page,
        limit=limit,
        items=[_build_admin_exam_item(exam, room_count) for exam, room_count in rows],
    )


@admin_router.get("/exams/{exam_id}", response_model=AdminExamDetailResponse)
async def get_exam_detail(
    exam_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminExamDetailResponse:
    """
    Return the full content of an exam of any publish state, including reference translations.

    Raises:
        HTTPException: 404 when the exam does not exist.
    """
    exam = await ExamService.get_exam_with_sentences(db, exam_id, published_only=False)
    room_count = await ExamService.count_exam_rooms(db, exam_id)
    item = _build_admin_exam_item(exam, room_count)
    return AdminExamDetailResponse(
        **item.model_dump(),
        context_text=exam.context_text,
        sentences=[ExamSentenceAdmin.model_validate(s) for s in exam.sentences],
    )


@admin_router.patch("/exams/{exam_id}", response_model=AdminExamItem)
async def update_exam_publish_state(
    exam_id: uuid.UUID,
    payload: UpdateExamPublishPayload,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminExamItem:
    """
    Publish or unpublish an exam.

    Raises:
        HTTPException: 404 when the exam does not exist.
    """
    exam = await ExamService.set_exam_published(db, exam_id, payload.is_published)
    room_count = await ExamService.count_exam_rooms(db, exam_id)
    return _build_admin_exam_item(exam, room_count)


@admin_router.delete("/exams/{exam_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_exam(
    exam_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> None:
    """
    Delete an unpublished exam that no room uses.

    Raises:
        HTTPException: 404 when the exam does not exist; 409 when the exam is published or used by a room.
    """
    await ExamService.delete_exam(db, exam_id)


def _retryable_evaluation_condition() -> ColumnElement[bool]:
    """
    Build the SQL condition matching rooms in pending_evaluation or stuck in evaluating.

    Returns:
        SQLAlchemy boolean expression; evaluating rooms match when idle longer than the evaluation lock TTL.
    """
    stuck_threshold = datetime.now(timezone.utc) - timedelta(seconds=settings.evaluation_lock_ttl_seconds)
    return or_(
        Room.status == "pending_evaluation",
        and_(
            Room.status == "evaluating",
            Room.updated_at < stuck_threshold,
        ),
    )


@admin_router.post("/battles/retry-pending", response_model=dict)
async def retry_pending_evaluations(
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> dict[str, Any]:
    """Reset attempts and enqueue evaluation for rooms in pending_evaluation or stuck evaluating status."""
    stmt = select(Room).where(_retryable_evaluation_condition())
    pending_rooms = (await db.execute(stmt)).scalars().all()

    for room in pending_rooms:
        room.evaluation_attempts = 0
        room.evaluation_error = None
    await db.commit()

    for room in pending_rooms:
        await enqueue_evaluation(room.id)

    return {
        "total_pending": len(pending_rooms),
        "success_count": len(pending_rooms),
        "failed_count": 0,
        "message": f"Đã đưa {len(pending_rooms)} phòng vào hàng đợi chấm lại.",
    }


@admin_router.post("/rooms/{room_id}/retry-eval", response_model=dict)
@admin_router.post("/battles/{room_id}/retry", response_model=dict)
async def retry_single_room_evaluation(
    room_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> dict[str, Any]:
    """Reset attempts and enqueue evaluation for a room in pending_evaluation or stuck evaluating status."""
    stmt = (
        select(Room)
        .where(Room.id == room_id, _retryable_evaluation_condition())
        .with_for_update()
    )
    room = (await db.execute(stmt)).scalars().first()

    if not room:
        room_exists = (await db.execute(select(Room.id).where(Room.id == room_id))).scalar_one_or_none()
        if not room_exists:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy phòng thi đấu.",
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Chỉ có thể chấm lại phòng đang chờ chấm bù hoặc bị kẹt ở trạng thái đang chấm.",
        )

    room.evaluation_attempts = 0
    room.evaluation_error = None
    await db.commit()
    await enqueue_evaluation(room.id)

    return {
        "success": True,
        "room_id": str(room.id),
        "room_code": room.room_code,
        "status": "queued",
        "message": "Đã đưa phòng vào hàng đợi chấm lại.",
    }



@admin_router.get("/users", response_model=AdminUserListResponse)
async def list_users(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=settings.admin_max_page_size),
    search: str | None = None,
    tier: str | None = None,
    role: str | None = None,
    is_active: bool | None = None,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminUserListResponse:
    """List and filter users for Admin dashboard with pagination."""
    query = select(User)
    count_query = select(func.count(User.id))

    filters = []
    if search and search.strip():
        term = f"%{search.strip()}%"
        filters.append(
            or_(
                User.email.ilike(term),
                User.display_name.ilike(term),
            )
        )

    if tier and tier in ("pro", "free"):
        filters.append(User.tier == tier)

    if role and role in ("admin", "user"):
        filters.append(User.role == role)

    if is_active is not None:
        filters.append(User.is_active == is_active)

    if filters:
        query = query.where(*filters)
        count_query = count_query.where(*filters)

    total_res = await db.execute(count_query)
    total = total_res.scalar() or 0

    offset = max(0, (page - 1) * limit)
    query = query.order_by(User.created_at.desc()).offset(offset).limit(limit)
    res = await db.execute(query)
    users = res.scalars().all()

    items = [
        AdminUserItem(
            id=str(u.id),
            email=u.email,
            display_name=u.display_name,
            avatar_url=u.avatar_url,
            role=u.role,
            tier=u.tier,
            is_pro=u.is_pro,
            is_active=u.is_active,
            is_verified=u.is_verified,
            created_at=u.created_at.isoformat() if u.created_at else None,
        )
        for u in users
    ]

    return AdminUserListResponse(
        total=total,
        page=page,
        limit=limit,
        items=items,
    )


@admin_router.get("/users/{user_id}", response_model=AdminUserDetailResponse)
async def get_user_detail(
    user_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminUserDetailResponse:
    """Retrieve full details of a specific user including battle activity stats."""
    stmt = select(User).where(User.id == user_id)
    res = await db.execute(stmt)
    u = res.scalar_one_or_none()
    if not u:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy người dùng.",
        )

    b_stmt = select(func.count(RoomParticipant.id)).where(RoomParticipant.user_id == user_id)
    b_res = await db.execute(b_stmt)
    battles_count = b_res.scalar() or 0

    return AdminUserDetailResponse(
        id=str(u.id),
        email=u.email,
        display_name=u.display_name,
        avatar_url=u.avatar_url,
        role=u.role,
        tier=u.tier,
        is_pro=u.is_pro,
        is_active=u.is_active,
        is_verified=u.is_verified,
        gender=u.gender,
        birth_date=u.birth_date.isoformat() if u.birth_date else None,
        tier_expires_at=u.tier_expires_at.isoformat() if u.tier_expires_at else None,
        is_google_linked=u.google_id is not None,
        has_password=u.hashed_password is not None,
        battles_count=battles_count,
        created_at=u.created_at.isoformat() if u.created_at else None,
        updated_at=u.updated_at.isoformat() if u.updated_at else None,
    )


@admin_router.patch("/users/{user_id}/status", response_model=dict)
async def update_user_status(
    user_id: uuid.UUID,
    payload: UpdateUserStatusPayload,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> dict[str, Any]:
    """Toggle or update active status (disable/enable) of a user account."""
    if user_id == admin.id and not payload.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Không thể tự vô hiệu hóa tài khoản của chính bạn.",
        )

    stmt = select(User).where(User.id == user_id)
    res = await db.execute(stmt)
    u = res.scalar_one_or_none()
    if not u:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy người dùng.",
        )

    u.is_active = payload.is_active
    await db.commit()

    return {
        "success": True,
        "user_id": str(u.id),
        "is_active": u.is_active,
        "message": "Đã kích hoạt tài khoản thành công." if u.is_active else "Đã vô hiệu hóa tài khoản thành công.",
    }


@admin_router.patch("/users/{user_id}/role", response_model=dict)
async def update_user_role(
    user_id: uuid.UUID,
    payload: UpdateUserRolePayload,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> dict[str, Any]:
    """Update system role of a user (user or admin)."""
    target_role = payload.role.strip().lower()
    if target_role not in ("user", "admin"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vai trò không hợp lệ. Chỉ chấp nhận 'user' hoặc 'admin'.",
        )

    if user_id == admin.id and target_role != "admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Không thể tự hạ quyền quản trị viên của chính bạn.",
        )

    stmt = select(User).where(User.id == user_id)
    res = await db.execute(stmt)
    u = res.scalar_one_or_none()
    if not u:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy người dùng.",
        )

    u.role = target_role
    await db.commit()

    return {
        "success": True,
        "user_id": str(u.id),
        "role": u.role,
        "message": f"Cập nhật vai trò thành công: {target_role.upper()}.",
    }


@admin_router.patch("/users/{user_id}/tier", response_model=dict)
async def update_user_tier(
    user_id: uuid.UUID,
    payload: UpdateUserTierPayload,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> dict[str, Any]:
    """Grant or revoke PRO membership tier for a user."""
    target_tier = payload.tier.strip().lower()
    if target_tier not in ("free", "pro"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Gói dịch vụ không hợp lệ. Chỉ chấp nhận 'free' hoặc 'pro'.",
        )

    stmt = select(User).where(User.id == user_id)
    res = await db.execute(stmt)
    u = res.scalar_one_or_none()
    if not u:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy người dùng.",
        )

    if target_tier == "pro":
        u.tier = "pro"
        if payload.days and payload.days > 0:
            now = datetime.now(timezone.utc)
            if u.tier_expires_at and u.tier_expires_at > now:
                u.tier_expires_at = u.tier_expires_at + timedelta(days=payload.days)
            else:
                u.tier_expires_at = now + timedelta(days=payload.days)
        else:
            u.tier_expires_at = None  # Permanent
    else:
        u.tier = "free"
        u.tier_expires_at = None

    await db.commit()
    await db.refresh(u)

    tier_expires_at: datetime | None = getattr(u, "tier_expires_at", None)
    expires_str = (
        tier_expires_at.strftime("%d/%m/%Y")
        if isinstance(tier_expires_at, datetime)
        else "Vĩnh viễn"
    )
    detail_msg = f"PRO ({expires_str})" if target_tier == "pro" else "FREE"

    return {
        "success": True,
        "user_id": str(u.id),
        "tier": u.tier,
        "tier_expires_at": tier_expires_at.isoformat() if isinstance(tier_expires_at, datetime) else None,
        "is_pro": u.is_pro,
        "message": f"Cập nhật gói thành viên thành công: {detail_msg}.",
    }


@admin_router.get("/rooms", response_model=AdminRoomListResponse)
async def list_rooms(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=settings.admin_max_page_size),
    status: str | None = None,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminRoomListResponse:
    """Paginated list of battle rooms for Admin monitor."""
    query = select(Room).options(selectinload(Room.participants))
    count_query = select(func.count(Room.id))

    if status and status.strip():
        query = query.where(Room.status == status.strip())
        count_query = count_query.where(Room.status == status.strip())

    total_res = await db.execute(count_query)
    total = total_res.scalar() or 0

    offset = max(0, (page - 1) * limit)
    query = query.order_by(Room.created_at.desc()).offset(offset).limit(limit)
    res = await db.execute(query)
    rooms = res.scalars().all()

    items = [
        AdminRecentRoomItem(
            id=str(r.id),
            room_code=r.room_code,
            name=r.name,
            status=r.status,
            sentence_count=r.sentence_count,
            participant_count=len(r.participants),
            created_at=r.created_at.isoformat() if r.created_at else None,
            evaluation_error=r.evaluation_error,
        )
        for r in rooms
    ]

    return AdminRoomListResponse(
        total=total,
        page=page,
        limit=limit,
        items=items,
    )


# ------------------------------------------------------------------------------
# Payment Orders Management
# ------------------------------------------------------------------------------
@admin_router.get("/payments/orders", response_model=AdminPaymentOrderListResponse)
async def list_payment_orders(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=settings.admin_max_page_size),
    search: str | None = None,
    status: str | None = None,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminPaymentOrderListResponse:
    """Retrieve paginated and filtered list of customer payment orders for admin monitoring."""
    query = select(PaymentOrder).options(selectinload(PaymentOrder.user))
    count_query = select(func.count(PaymentOrder.id))

    if status and status.strip():
        query = query.where(PaymentOrder.status == status.strip())
        count_query = count_query.where(PaymentOrder.status == status.strip())

    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        query = query.join(PaymentOrder.user).where(
            or_(
                func.lower(PaymentOrder.order_code).like(term),
                func.lower(User.email).like(term),
                func.lower(User.display_name).like(term),
            )
        )
        count_query = count_query.join(PaymentOrder.user).where(
            or_(
                func.lower(PaymentOrder.order_code).like(term),
                func.lower(User.email).like(term),
                func.lower(User.display_name).like(term),
            )
        )

    total_res = await db.execute(count_query)
    total = total_res.scalar() or 0

    offset = max(0, (page - 1) * limit)
    query = query.order_by(PaymentOrder.created_at.desc()).offset(offset).limit(limit)
    res = await db.execute(query)
    orders = res.scalars().all()

    items = [
        AdminPaymentOrderItem(
            id=str(o.id),
            order_code=o.order_code,
            user_id=str(o.user_id),
            user_email=o.user.email if o.user else "",
            user_display_name=o.user.display_name if o.user else None,
            plan_id=o.plan_id,
            plan_name=o.plan_name,
            duration_days=o.duration_days,
            amount=o.amount,
            bank_account_no=o.bank_account_no,
            transfer_content=o.transfer_content,
            status=o.status,
            expires_at=o.expires_at.isoformat(),
            completed_at=o.completed_at.isoformat() if o.completed_at else None,
            created_at=o.created_at.isoformat(),
        )
        for o in orders
    ]

    return AdminPaymentOrderListResponse(
        total=total,
        page=page,
        limit=limit,
        items=items,
    )


MODIFIABLE_ORDER_STATUSES = ("pending", "waiting_approval", "expired")


async def _get_locked_payment_order(db: AsyncSession, order_id: uuid.UUID) -> PaymentOrder:
    """
    Fetch a payment order with a row-level lock on the order table only.

    Parameters:
        db: Active database session.
        order_id: Payment order identifier.

    Returns:
        The locked PaymentOrder instance.

    Raises:
        HTTPException: 404 when the order does not exist.
    """
    stmt = (
        select(PaymentOrder)
        .where(PaymentOrder.id == order_id)
        .with_for_update(of=PaymentOrder)
        .execution_options(populate_existing=True)
    )
    order = (await db.execute(stmt)).scalar_one_or_none()
    if not order:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy đơn hàng.",
        )
    return order


@admin_router.post("/payments/orders/{order_id}/approve", response_model=dict)
async def approve_payment_order(
    order_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> dict[str, Any]:
    """Approve a payment order, marking it completed and activating the user's PRO subscription tier."""
    order = await _get_locked_payment_order(db, order_id)

    if order.status == "completed":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Đơn hàng này đã được phê duyệt trước đó.",
        )
    if order.status not in MODIFIABLE_ORDER_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Không thể phê duyệt đơn hàng ở trạng thái '{order.status}'.",
        )

    now = datetime.now(timezone.utc)
    order.status = "completed"
    order.completed_at = now

    user_stmt = (
        select(User)
        .where(User.id == order.user_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    user = (await db.execute(user_stmt)).scalar_one_or_none()
    if user and not user.has_permanent_pro:
        user.tier = "pro"
        if user.tier_expires_at and user.tier_expires_at > now:
            user.tier_expires_at = user.tier_expires_at + timedelta(days=order.duration_days)
        else:
            user.tier_expires_at = now + timedelta(days=order.duration_days)

    await db.commit()

    return {
        "success": True,
        "order_code": order.order_code,
        "status": order.status,
        "plan_name": order.plan_name,
        "user_email": user.email if user else None,
        "tier_expires_at": user.tier_expires_at.isoformat() if user and user.tier_expires_at else None,
        "message": f"Đã duyệt đơn {order.order_code} và kích hoạt gói {order.plan_name} thành công!",
    }


@admin_router.post("/payments/orders/{order_id}/cancel", response_model=dict)
async def cancel_payment_order(
    order_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> dict[str, Any]:
    """Cancel or reject a pending, waiting-approval, or expired payment order."""
    order = await _get_locked_payment_order(db, order_id)

    if order.status not in MODIFIABLE_ORDER_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Không thể hủy đơn hàng ở trạng thái '{order.status}'.",
        )

    order.status = "cancelled"
    await db.commit()

    return {
        "success": True,
        "order_code": order.order_code,
        "status": order.status,
        "message": f"Đã hủy đơn hàng {order.order_code}.",
    }


@admin_router.get("/payments/vietqr-settings", response_model=AdminVietQRConfigResponse)
async def get_vietqr_settings(
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminVietQRConfigResponse:
    """Retrieve masked VietQR integration credentials and receiving bank destination account."""
    cfg = await VietQRService.get_config(db)
    client_id = cfg.get("client_id", "")
    api_key = cfg.get("api_key", "")

    client_id_masked = f"{client_id[:4]}***{client_id[-4:]}" if len(client_id) > 8 else ("***" if client_id else "")
    api_key_masked = f"{api_key[:4]}***{api_key[-4:]}" if len(api_key) > 8 else ("***" if api_key else "")

    return AdminVietQRConfigResponse(
        client_id_masked=client_id_masked,
        api_key_masked=api_key_masked,
        bank_bin=cfg["bank_bin"],
        bank_name=cfg["bank_name"],
        account_no=cfg["account_no"],
        account_name=cfg["account_name"],
        template=cfg["template"],
    )


@admin_router.put("/payments/vietqr-settings", response_model=AdminVietQRConfigResponse)
async def update_vietqr_settings(
    payload: AdminVietQRConfigPayload,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminVietQRConfigResponse:
    """Update VietQR integration credentials and destination bank account information."""
    current_cfg = await VietQRService.get_config(db)
    if payload.clear_client_id:
        client_id_val = ""
    elif payload.client_id is not None:
        client_id_val = payload.client_id.strip()
    else:
        client_id_val = current_cfg.get("client_id", "")

    if payload.clear_api_key:
        api_key_val = ""
    elif payload.api_key is not None:
        api_key_val = payload.api_key.strip()
    else:
        api_key_val = current_cfg.get("api_key", "")

    new_cfg = {
        "bank_bin": payload.bank_bin.strip(),
        "bank_name": payload.bank_name.strip(),
        "account_no": payload.account_no.strip(),
        "account_name": payload.account_name.strip().upper(),
        "template": payload.template or VIETQR_DEFAULT_TEMPLATE,
        "client_id": client_id_val,
        "api_key": api_key_val,
    }
    await VietQRService.save_config(db, new_cfg)
    return await get_vietqr_settings(db, admin)


