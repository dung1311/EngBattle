import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.constants import (
    WRITING_EXAM_TYPE_PATTERN,
    WRITING_TASK_TYPE_PATTERN,
    WRITING_TOPIC_SLUG_PATTERN,
)
from app.services.cloudinary import is_writing_image_url


def _strip_required_text(value: str) -> str:
    """
    Trim a required text value.

    Parameters:
        value: Raw text.

    Returns:
        Trimmed text.

    Raises:
        ValueError: When the trimmed text is empty.
    """
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Nội dung không được để trống.")
    return cleaned


def _strip_optional_text(value: Optional[str]) -> Optional[str]:
    """
    Trim an optional text value and normalize blank text to None.

    Parameters:
        value: Raw text or None.

    Returns:
        Trimmed text, or None when the value is None or blank.
    """
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _clean_text_list(values: list[str]) -> list[str]:
    """
    Trim every item of a text list.

    Parameters:
        values: Raw text items.

    Returns:
        Trimmed items in the original order.

    Raises:
        ValueError: When an item is blank.
    """
    cleaned = [v.strip() for v in values]
    if any(not v for v in cleaned):
        raise ValueError("Danh sách không được chứa mục trống.")
    return cleaned


def _clean_writing_image_url(value: Optional[str]) -> Optional[str]:
    """
    Trim a writing image URL and require it to point to the writing image folder of the configured cloud.

    Parameters:
        value: Raw URL or None.

    Returns:
        Trimmed URL, or None when the value is None or blank.

    Raises:
        ValueError: When the URL is outside the writing image folder.
    """
    cleaned = _strip_optional_text(value)
    if cleaned is None:
        return None
    if not is_writing_image_url(cleaned):
        raise ValueError("Ảnh không hợp lệ. Vui lòng tải ảnh lên qua trang quản trị.")
    return cleaned


class WritingGuideContent(BaseModel):
    """Hints and sample answer of a prompt for one target level."""
    outline: list[str] = Field(default_factory=list, max_length=20)
    vocabulary: list[str] = Field(default_factory=list, max_length=50)
    structures: list[str] = Field(default_factory=list, max_length=20)
    sample_answer: Optional[str] = Field(default=None, max_length=10000)

    @field_validator("outline", "vocabulary", "structures")
    @classmethod
    def clean_items(cls, v: list[str]) -> list[str]:
        """Trim hint items and reject blank items."""
        return _clean_text_list(v)

    @field_validator("sample_answer")
    @classmethod
    def clean_sample_answer(cls, v: Optional[str]) -> Optional[str]:
        """Trim the sample answer and normalize blank text to None."""
        return _strip_optional_text(v)

    def is_complete(self) -> bool:
        """
        Check whether the guide is complete.

        Returns:
            True when outline, vocabulary and structures are non-empty and a sample answer exists.
        """
        return bool(self.outline and self.vocabulary and self.structures and self.sample_answer)


class WritingGuidePayload(WritingGuideContent):
    """Hints and sample answer of a prompt bound to one target level."""
    target_level: str = Field(..., min_length=1, max_length=10)


class CreateWritingTopicPayload(BaseModel):
    """Payload to create a writing topic."""
    exam_type: str = Field(..., pattern=WRITING_EXAM_TYPE_PATTERN)
    slug: str = Field(..., min_length=2, max_length=50, pattern=WRITING_TOPIC_SLUG_PATTERN)
    name: str = Field(..., min_length=2, max_length=100)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        """Trim the topic name and reject blank names."""
        return _strip_required_text(v)


class UpdateWritingTopicPayload(BaseModel):
    """Payload to rename a writing topic."""
    slug: str = Field(..., min_length=2, max_length=50, pattern=WRITING_TOPIC_SLUG_PATTERN)
    name: str = Field(..., min_length=2, max_length=100)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        """Trim the topic name and reject blank names."""
        return _strip_required_text(v)


class WritingTopicItem(BaseModel):
    """Writing topic with the number of non-deleted prompts using it."""
    id: uuid.UUID
    exam_type: str
    slug: str
    name: str
    prompt_count: int
    created_at: datetime


class WritingTopicRef(BaseModel):
    """Compact topic reference embedded in prompt responses."""
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str
    name: str


class WritingPromptContentPayload(BaseModel):
    """Editable content fields shared by prompt creation and update."""
    topic_id: uuid.UUID
    title: str = Field(..., min_length=3, max_length=255)
    prompt_text: str = Field(..., min_length=1, max_length=10000)
    image_url: Optional[str] = Field(default=None, max_length=500)
    required_words: Optional[list[str]] = None
    guides: list[WritingGuidePayload] = Field(default_factory=list, max_length=10)

    @field_validator("title", "prompt_text")
    @classmethod
    def clean_required_text(cls, v: str) -> str:
        """Trim required text fields and reject blank values."""
        return _strip_required_text(v)

    @field_validator("required_words")
    @classmethod
    def clean_required_words(cls, v: Optional[list[str]]) -> Optional[list[str]]:
        """Trim required words and reject blank items."""
        if v is None:
            return None
        return _clean_text_list(v)

    @field_validator("image_url")
    @classmethod
    def validate_image_url(cls, v: Optional[str]) -> Optional[str]:
        """Trim the image URL and require it to point to the writing image folder of the configured cloud."""
        return _clean_writing_image_url(v)


class CreateWritingPromptPayload(WritingPromptContentPayload):
    """Payload to create a writing prompt in draft state."""
    exam_type: str = Field(..., pattern=WRITING_EXAM_TYPE_PATTERN)
    task_type: str = Field(..., pattern=WRITING_TASK_TYPE_PATTERN)


class UpdateWritingPromptPayload(WritingPromptContentPayload):
    """Payload to replace the editable content of a writing prompt."""


class UpdateWritingPromptPublishPayload(BaseModel):
    """Payload to publish or unpublish a writing prompt."""
    is_published: bool


class AdminWritingPromptItem(BaseModel):
    """Writing prompt summary for the admin prompt table."""
    id: uuid.UUID
    exam_type: str
    task_type: str
    topic: WritingTopicRef
    title: str
    image_url: Optional[str] = None
    is_published: bool
    complete_levels: list[str]
    missing_publish_fields: list[str]
    test_count: int
    created_at: datetime
    updated_at: datetime


class AdminWritingPromptDetail(AdminWritingPromptItem):
    """Full writing prompt content for the admin editor."""
    prompt_text: str
    required_words: Optional[list[str]] = None
    guides: list[WritingGuidePayload]


class AdminWritingPromptListResponse(BaseModel):
    """Paginated writing prompt list for the admin prompt table."""
    total: int
    page: int
    limit: int
    task_type_counts: dict[str, int]
    items: list[AdminWritingPromptItem]


class WritingImageUploadSignatureResponse(BaseModel):
    """Signed parameters for a direct browser upload of a writing image to Cloudinary."""
    upload_url: str
    api_key: str
    timestamp: int
    signature: str
    folder: str
    allowed_formats: str
    max_file_bytes: int


class WritingTestItemPayload(BaseModel):
    """Prompt assignment of one mock test slot."""
    order_index: int = Field(..., ge=1)
    prompt_id: uuid.UUID


class UpdateWritingTestPayload(BaseModel):
    """Payload to replace the title and slot assignments of a mock test."""
    title: str = Field(..., min_length=3, max_length=255)
    items: list[WritingTestItemPayload] = Field(default_factory=list, max_length=20)

    @field_validator("title")
    @classmethod
    def clean_title(cls, v: str) -> str:
        """Trim the title and reject blank titles."""
        return _strip_required_text(v)


class CreateWritingTestPayload(UpdateWritingTestPayload):
    """Payload to create an unpublished mock test."""
    exam_type: str = Field(..., pattern=WRITING_EXAM_TYPE_PATTERN)


class UpdateWritingTestPublishPayload(BaseModel):
    """Payload to publish or unpublish a mock test."""
    is_published: bool


class AdminWritingTestItem(BaseModel):
    """Mock test summary for the admin test table."""
    id: uuid.UUID
    exam_type: str
    title: str
    is_published: bool
    filled_slots: int
    total_slots: int
    duration_minutes: int
    created_at: datetime
    updated_at: datetime


class AdminWritingTestSlot(BaseModel):
    """One slot of a mock test with its required task type and assigned prompt."""
    order_index: int
    task_type: str
    prompt: Optional[AdminWritingPromptItem] = None


class AdminWritingTestDetail(AdminWritingTestItem):
    """Mock test with every slot of its exam type structure."""
    slots: list[AdminWritingTestSlot]


class AdminWritingTestListResponse(BaseModel):
    """Paginated mock test list for the admin test table."""
    total: int
    page: int
    limit: int
    items: list[AdminWritingTestItem]


class WritingTargetLevelsResponse(BaseModel):
    """Configured target levels per exam type."""
    levels: dict[str, list[str]]


class GenerateWritingGuidePayload(BaseModel):
    """Prompt content used to generate hints and a sample answer for one target level."""
    exam_type: str = Field(..., pattern=WRITING_EXAM_TYPE_PATTERN)
    task_type: str = Field(..., pattern=WRITING_TASK_TYPE_PATTERN)
    prompt_text: str = Field(..., min_length=1, max_length=10000)
    image_url: Optional[str] = Field(default=None, max_length=500)
    required_words: Optional[list[str]] = None
    target_level: str = Field(..., min_length=1, max_length=10)

    @field_validator("prompt_text")
    @classmethod
    def clean_prompt_text(cls, v: str) -> str:
        """Trim the prompt text and reject blank values."""
        return _strip_required_text(v)

    @field_validator("required_words")
    @classmethod
    def clean_required_words(cls, v: Optional[list[str]]) -> Optional[list[str]]:
        """Trim required words and reject blank items."""
        if v is None:
            return None
        return _clean_text_list(v)

    @field_validator("image_url")
    @classmethod
    def validate_image_url(cls, v: Optional[str]) -> Optional[str]:
        """Trim the image URL and require it to point to the writing image folder of the configured cloud."""
        return _clean_writing_image_url(v)
