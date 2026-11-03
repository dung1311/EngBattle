import uuid
import datetime
from pydantic import BaseModel, ConfigDict, Field, field_validator
from app.core.constants import EXAM_DIFFICULTIES, ROOM_MAX_PLAYERS_CAP, ROOM_MIN_PLAYERS, ROOM_TOPIC_MAX_LENGTH
from app.schemas.exam import ExamSummary

def _validate_room_password_bytes(v: str | None) -> str | None:
    if v is not None:
        v = v.strip()
        if not v:
            return None
        if len(v.encode('utf-8')) > 72:
            raise ValueError("Mật khẩu phòng không được vượt quá 72 bytes.")
        return v
    return None

def _validate_room_difficulty(v: object) -> str:
    """
    Normalize and validate a required room difficulty value.

    Parameters:
        v: Raw difficulty input.

    Returns:
        The lowercased difficulty key (easy, medium, or hard).

    Raises:
        ValueError: When the value is missing, empty, or not a supported difficulty.
    """
    if not isinstance(v, str) or not v.strip():
        raise ValueError("Vui lòng chọn mức độ bài thi.")
    v = v.strip().lower()
    if v not in EXAM_DIFFICULTIES:
        raise ValueError("Độ khó không hợp lệ. Vui lòng chọn easy, medium, hoặc hard.")
    return v

def _validate_room_topic(v: str | None) -> str | None:
    if v is not None:
        v = v.strip().lower()
        if not v:
            return None
        return v
    return None

class CreateRoomRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100, description="Tên phòng đấu")
    exam_id: uuid.UUID | None = Field(default=None, description="Chọn bài văn cụ thể (nếu có)")
    topic: str | None = Field(default=None, max_length=ROOM_TOPIC_MAX_LENGTH, description="Chủ đề nếu random")
    difficulty: str = Field(description="Độ khó bài thi (easy, medium, hard); quyết định số câu khi AI tạo đề")
    password: str | None = Field(default=None, max_length=50, description="Mật khẩu phòng (tùy chọn)")
    max_players: int = Field(
        default=ROOM_MIN_PLAYERS,
        ge=ROOM_MIN_PLAYERS,
        le=ROOM_MAX_PLAYERS_CAP,
        description="Maximum participants allowed in room, bounded by the tier's configured room size",
    )
    match_duration_minutes: int = Field(default=15, ge=5, le=60, description="Thời gian làm bài thi đấu cả trận (phút, 5-60)")
    is_ai_generated: bool = Field(default=False, description="Tự tạo đề thi bằng AI theo chủ đề")

    @field_validator("password")
    @classmethod
    def validate_password_length(cls, v: str | None) -> str | None:
        return _validate_room_password_bytes(v)

    @field_validator("difficulty", mode="before")
    @classmethod
    def validate_difficulty(cls, v: object) -> str:
        return _validate_room_difficulty(v)

    @field_validator("topic", mode="before")
    @classmethod
    def validate_topic(cls, v: str | None) -> str | None:
        return _validate_room_topic(v)

class JoinRoomRequest(BaseModel):
    room_code: str = Field(min_length=6, max_length=6, description="Mã phòng 6 ký tự")
    password: str | None = Field(default=None, description="Mật khẩu nếu phòng yêu cầu")

    @field_validator("password")
    @classmethod
    def validate_password_length(cls, v: str | None) -> str | None:
        return _validate_room_password_bytes(v)

class ReadyRoomRequest(BaseModel):
    is_ready: bool = Field(description="Trạng thái sẵn sàng")

class KickPlayerRequest(BaseModel):
    target_user_id: uuid.UUID = Field(description="ID người chơi cần kick khỏi phòng")
    block: bool = Field(default=False, description="Chặn người chơi tham gia lại phòng này")

class UpdateRoomPrivacyRequest(BaseModel):
    has_password: bool = Field(description="Bật/tắt yêu cầu mật khẩu")
    password: str | None = Field(default=None, max_length=50, description="Mật khẩu mới nếu has_password=True")
    match_duration_minutes: int | None = Field(default=None, ge=5, le=60, description="Thời gian thi đấu mới (5-60 phút)")

    @field_validator("password")
    @classmethod
    def validate_password_length(cls, v: str | None) -> str | None:
        return _validate_room_password_bytes(v)

class UpdateRoomSettingsRequest(BaseModel):
    has_password: bool | None = Field(default=None, description="Bật/tắt yêu cầu mật khẩu")
    password: str | None = Field(default=None, max_length=50, description="Mật khẩu mới nếu has_password=True")
    match_duration_minutes: int | None = Field(default=None, ge=5, le=60, description="Thời gian thi đấu mới (5-60 phút)")

    @field_validator("password")
    @classmethod
    def validate_password_length(cls, v: str | None) -> str | None:
        return _validate_room_password_bytes(v)


class ParticipantInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    display_name: str | None = None
    avatar_url: str | None = None
    avatar_initials: str
    tier: str = "free"
    is_pro: bool = False
    role: str # host, player, spectator
    is_ready: bool
    current_sentence_index: int
    status: str
    joined_at: datetime.datetime

class RoomSummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    room_code: str
    name: str
    host_id: uuid.UUID
    host_name: str
    host_avatar_url: str | None = None
    host_is_pro: bool = False
    topic: str | None = None
    difficulty: str | None = None
    exam_title: str | None = None
    sentence_count: int
    max_players: int
    current_players: int
    has_password: bool
    status: str
    match_duration_minutes: int = 15
    created_at: datetime.datetime

class RoomDetailResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    room_code: str
    name: str
    host_id: uuid.UUID
    exam_id: uuid.UUID | None = None
    sentence_count: int
    max_players: int
    has_password: bool
    status: str
    match_duration_minutes: int
    started_at: datetime.datetime | None = None
    finished_at: datetime.datetime | None = None
    created_at: datetime.datetime
    participants: list[ParticipantInfo] = Field(default_factory=list)
    exam: ExamSummary | None = None
