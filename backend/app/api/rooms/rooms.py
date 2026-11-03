from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.limiter import enforce_rate_limit, limiter
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.room import (
    CreateRoomRequest,
    JoinRoomRequest,
    ReadyRoomRequest,
    KickPlayerRequest,
    UpdateRoomPrivacyRequest,
    UpdateRoomSettingsRequest,
    RoomSummaryResponse,
    RoomDetailResponse,
)
from app.schemas.exam import ExamTopicSummary
from app.schemas.ai_task import AITaskResponse
from app.api.exams.services import ExamService
from .services import RoomService

room_router = APIRouter(prefix="/rooms", tags=["Rooms & Battles"])

@room_router.get("", response_model=list[RoomSummaryResponse])
@room_router.get("/", response_model=list[RoomSummaryResponse], include_in_schema=False)
async def list_waiting_rooms(
    limit: int = Query(default=20, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
    difficulty: str | None = Query(default=None, description="Lọc theo độ khó: easy, medium, hard"),
    topic: str | None = Query(default=None, description="Lọc theo chủ đề"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[RoomSummaryResponse]:
    """Get list of active public waiting rooms seeking opponents."""
    return await RoomService.get_waiting_rooms(
        db,
        limit=limit,
        offset=offset,
        difficulty=difficulty,
        topic=topic,
    )

@room_router.post(
    "",
    response_model=RoomDetailResponse | AITaskResponse,
    status_code=status.HTTP_201_CREATED,
    responses={status.HTTP_202_ACCEPTED: {"model": AITaskResponse}},
)
async def create_room(
    request: Request,
    response: Response,
    payload: CreateRoomRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> RoomDetailResponse | AITaskResponse:
    """
    Create a new battle room.
    Rules:
    - max_players > 2 requires PRO membership.
    - Host can choose specific exam_id or let system random by topic/difficulty.
    - Generates 6-character room code.
    - With is_ai_generated, returns 202 with an AI task whose result is the room detail.
    """
    if payload.is_ai_generated:
        enforce_rate_limit(request, settings.rate_limit_ai_generate_room, "ai_generate_room")
        response.status_code = status.HTTP_202_ACCEPTED
        return await RoomService.submit_ai_room_creation(current_user, payload)
    room = await RoomService.create_room(db, current_user, payload)
    return RoomService.build_room_detail_response(room)

@room_router.post("/join", response_model=RoomDetailResponse)
@limiter.limit(settings.rate_limit_join_room)
async def join_room(
    request: Request,
    payload: JoinRoomRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> RoomDetailResponse:
    """Join an open battle room using its 6-character code and optional password."""
    room = await RoomService.join_room(db, current_user, payload)
    return RoomService.build_room_detail_response(room)

@room_router.get("/topics", response_model=list[ExamTopicSummary])
async def list_room_topics(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ExamTopicSummary]:
    """Get all available topics with exam counts for room creation."""
    return await ExamService.get_topics_summary(db)

@room_router.get("/{room_code}", response_model=RoomDetailResponse)
async def get_room_detail(
    room_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> RoomDetailResponse:
    """Get room details, participant statuses, and selected exam information."""
    room = await RoomService.get_room_by_code(db, room_code)
    RoomService.ensure_room_viewer(room, current_user)
    await RoomService.refresh_presence(room, current_user)
    return RoomService.build_room_detail_response(room)

@room_router.post("/{room_code}/ready", response_model=RoomDetailResponse)
async def toggle_ready(
    room_code: str,
    payload: ReadyRoomRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> RoomDetailResponse:
    """Toggle participant ready status."""
    room = await RoomService.toggle_ready(db, current_user, room_code, payload.is_ready)
    return RoomService.build_room_detail_response(room)

@room_router.post("/{room_code}/start", response_model=RoomDetailResponse)
async def start_battle(
    room_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> RoomDetailResponse:
    """Host starts the match (all non-host players must be ready)."""
    room = await RoomService.start_battle(db, current_user, room_code)
    return RoomService.build_room_detail_response(room)

@room_router.post("/{room_code}/leave")
async def leave_room(
    room_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict[str, str | bool]:
    """
    Leave room.
    CRITICAL: If the host leaves, the room is CANCELLED immediately to prevent ghost rooms.
    """
    return await RoomService.leave_room(db, current_user, room_code)

@room_router.post("/{room_code}/kick", response_model=RoomDetailResponse)
async def kick_player(
    room_code: str,
    payload: KickPlayerRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> RoomDetailResponse:
    """Host kicks a participant from the waiting room, optionally blocking them from rejoining."""
    room = await RoomService.kick_player(
        db, current_user, room_code, payload.target_user_id, payload.block
    )
    return RoomService.build_room_detail_response(room)

@room_router.patch("/{room_code}/settings", response_model=RoomDetailResponse)
async def update_room_settings(
    room_code: str,
    payload: UpdateRoomSettingsRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> RoomDetailResponse:
    """Host updates room settings (match duration and/or privacy password)."""
    room = await RoomService.update_room_settings(db, current_user, room_code, payload)
    return RoomService.build_room_detail_response(room)

@room_router.patch("/{room_code}/privacy", response_model=RoomDetailResponse)
async def update_room_privacy(
    room_code: str,
    payload: UpdateRoomPrivacyRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> RoomDetailResponse:
    """Host updates room privacy (switch between Public and Private with password)."""
    room = await RoomService.update_room_privacy(db, current_user, room_code, payload)
    return RoomService.build_room_detail_response(room)

@room_router.post("/{room_code}/heartbeat")
async def room_heartbeat(
    room_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict[str, bool]:
    """Heartbeat ping to refresh presence and prevent ghost rooms."""
    await RoomService.record_heartbeat(db, current_user, room_code)
    return {"alive": True}

