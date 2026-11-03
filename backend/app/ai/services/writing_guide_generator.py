import base64
import logging
from typing import Optional

import httpx

from app.core.config import settings
from app.utils.text import count_words
from ..client import AIServiceException, gemini_client
from ..gemini_types import InlineData
from ..prompts.writing_guide import SYSTEM_WRITING_GUIDE_INSTRUCTION, build_writing_guide_prompt
from ..prompts.writing_tasks import get_sample_word_range
from ..schemas import WritingGuideAIResponse

logger = logging.getLogger("engbattle.ai.writing_guide_generator")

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
        temperature: float = 0.7,
    ) -> WritingGuideAIResponse:
        """
        Generate outline, vocabulary, sentence structures and a sample answer for one target level, asking AI again
        with the previous word count while the sample answer falls outside the task's target word range, up to
        settings.writing_guide_max_attempts calls.

        Parameters:
            exam_type: Exam type key.
            task_type: Task type key.
            prompt_text: Prompt text shown to learners.
            image_url: Validated Cloudinary image URL, or None for prompts without an image.
            required_words: Words the answer must use, or None.
            target_level: Target band or score label.
            temperature: Sampling temperature.

        Returns:
            Validated generated guide whose sample answer is within the target word range.

        Raises:
            WritingImageFetchError: When the prompt image cannot be downloaded.
            AIServiceException: When the sample answer is still outside the target word range after the last attempt.
            AINoKeyConfiguredException: When no Gemini API key is configured.
            AIQuotaExceededException: When every Gemini key is rate limited.
            AIServiceException: When Gemini fails or returns invalid output.
        """
        images = [await fetch_writing_image(image_url)] if image_url else []
        min_words, max_words = get_sample_word_range(task_type)
        previous_word_count: Optional[int] = None
        for _ in range(settings.writing_guide_max_attempts):
            prompt = build_writing_guide_prompt(
                exam_type=exam_type,
                task_type=task_type,
                prompt_text=prompt_text,
                required_words=required_words,
                target_level=target_level,
                has_image=bool(images),
                previous_word_count=previous_word_count,
            )
            guide = await gemini_client.generate_structured(
                prompt=prompt,
                response_model=WritingGuideAIResponse,
                action_type="writing_guide_generation",
                system_instruction=SYSTEM_WRITING_GUIDE_INSTRUCTION,
                temperature=temperature,
                images=images,
            )
            previous_word_count = count_words(guide.sample_answer)
            if min_words <= previous_word_count <= max_words:
                return guide
            logger.warning(
                "Writing guide sample answer for %s has %d words, outside %d-%d.",
                task_type,
                previous_word_count,
                min_words,
                max_words,
            )
        raise AIServiceException(
            f"Sample answer has {previous_word_count} words after {settings.writing_guide_max_attempts} attempts, "
            f"outside {min_words}-{max_words}."
        )
