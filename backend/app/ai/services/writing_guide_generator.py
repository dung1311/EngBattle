import base64
from typing import Optional

import httpx

from app.core.config import settings
from ..client import gemini_client
from ..gemini_types import InlineData
from ..prompts.writing_guide import SYSTEM_WRITING_GUIDE_INSTRUCTION, build_writing_guide_prompt
from ..schemas import WritingGuideAIResponse

WRITING_IMAGE_MIME_TYPES = frozenset({"image/jpeg", "image/png", "image/webp"})


class WritingImageFetchError(Exception):
    """Raised when a writing prompt image cannot be downloaded or is not a supported image."""


async def fetch_writing_image(image_url: str) -> InlineData:
    """
    Download a writing prompt image and encode it as inline Gemini data.

    Parameters:
        image_url: Validated Cloudinary URL of the image.

    Returns:
        Inline data with the image MIME type and base64 bytes.

    Raises:
        WritingImageFetchError: When the request fails, the response is not a supported image type,
            or the image exceeds the configured maximum size.
    """
    try:
        async with httpx.AsyncClient(timeout=settings.writing_image_fetch_timeout_seconds) as client:
            response = await client.get(image_url)
            response.raise_for_status()
    except httpx.HTTPError as exc:
        raise WritingImageFetchError(f"Image download failed: {exc}") from exc

    mime_type = response.headers.get("content-type", "").split(";")[0].strip().lower()
    if mime_type not in WRITING_IMAGE_MIME_TYPES:
        raise WritingImageFetchError(f"Unsupported image content type: {mime_type or 'missing'}")
    if len(response.content) > settings.writing_image_max_bytes:
        raise WritingImageFetchError(f"Image exceeds {settings.writing_image_max_bytes} bytes")
    return InlineData(mime_type=mime_type, data=base64.b64encode(response.content).decode("ascii"))


class AIWritingGuideGeneratorService:
    """Generation of writing prompt hints and sample answers per target level using Gemini."""

    @staticmethod
    async def generate_guide(
        exam_type: str,
        task_type: str,
        prompt_text: str,
        image_url: Optional[str],
        required_words: Optional[list[str]],
        target_level: str,
        model: Optional[str] = None,
        temperature: float = 0.7,
    ) -> WritingGuideAIResponse:
        """
        Generate outline, vocabulary, sentence structures and a sample answer for one target level.

        Parameters:
            exam_type: Exam type key.
            task_type: Task type key.
            prompt_text: Prompt text shown to learners.
            image_url: Validated Cloudinary image URL, or None for prompts without an image.
            required_words: Words the answer must use, or None.
            target_level: Target band or score label.
            model: Optional Gemini model override.
            temperature: Sampling temperature.

        Returns:
            Validated generated guide.

        Raises:
            WritingImageFetchError: When the prompt image cannot be downloaded.
            AINoKeyConfiguredException: When no Gemini API key is configured.
            AIQuotaExceededException: When every Gemini key is rate limited.
            AIServiceException: When Gemini fails or returns invalid output.
        """
        images = [await fetch_writing_image(image_url)] if image_url else []
        prompt = build_writing_guide_prompt(
            exam_type=exam_type,
            task_type=task_type,
            prompt_text=prompt_text,
            required_words=required_words,
            target_level=target_level,
            has_image=bool(images),
        )
        return await gemini_client.generate_structured(
            prompt=prompt,
            response_model=WritingGuideAIResponse,
            action_type="writing_guide_generation",
            system_instruction=SYSTEM_WRITING_GUIDE_INSTRUCTION,
            model=model,
            temperature=temperature,
            images=images,
        )
