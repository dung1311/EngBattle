import logging
import uuid
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.call_log import ai_usage_scope
from app.ai.config import DEFAULT_TEMPERATURE_EVAL, DEFAULT_TEMPERATURE_GEN
from app.ai.key_pool import gemini_key_pool
from app.ai.prompts.writing_guide import format_target_level
from app.ai.schemas import WritingGradeCorrectionAIItem
from app.ai.services import AISettingsService, AIWritingGraderService, WritingImageFetchError, fetch_writing_image
from app.core.config import settings
from app.core.constants import WRITING_ATTEMPT_GRADED
from app.core.redis import get_redis
from app.models.user import User
from app.models.writing import WritingAnswer, WritingAttempt
from app.schemas.writing_attempt import WritingRewriteResponse, WritingSampleAnswerResponse
from .attempt_services import WritingAttemptService, ensure_prompt_guide

logger = logging.getLogger(__name__)

REVEAL_KIND_REWRITE = "rewrite"
REVEAL_KIND_SAMPLE_ANSWER = "sample_answer"

REWRITE_PRO_ONLY_MESSAGE = "Bài viết lại theo ý của bạn chỉ dành cho tài khoản PRO."
NOT_GRADED_MESSAGE = "Bài làm chưa được chấm xong."
EMPTY_ANSWER_MESSAGE = "Câu này chưa có bài làm được chấm."
REVEAL_IN_PROGRESS_MESSAGE = "Đang tạo nội dung, vui lòng chờ trong giây lát."
PROMPT_REMOVED_MESSAGE = "Đề bài gốc không còn tồn tại nên không thể xem bài mẫu."
IMAGE_FAILED_MESSAGE = "Không tải được ảnh của đề. Vui lòng thử lại sau."
REWRITE_FAILED_MESSAGE = "AI chưa viết lại được bài. Vui lòng thử lại sau."
SAMPLE_ANSWER_FAILED_MESSAGE = "AI chưa soạn được bài mẫu. Vui lòng thử lại sau."


def get_reveal_lock_key(attempt_id: uuid.UUID, order_index: int, kind: str) -> str:
    """
    Build the Redis lock key guarding one reveal generation.

    Parameters:
        attempt_id: Attempt identifier.
        order_index: 1-based answer index.
        kind: REVEAL_KIND_REWRITE or REVEAL_KIND_SAMPLE_ANSWER.

    Returns:
        The Redis lock key string.
    """
    return f"lock:writing_reveal:{attempt_id}:{order_index}:{kind}"


class WritingRevealService:
    """On-demand rewrite and sample answer of graded writing answers."""

    @staticmethod
    async def _load_graded_answer(
        db: AsyncSession, user: User, attempt_id: uuid.UUID, mode: str, order_index: int
    ) -> tuple[WritingAttempt, WritingAnswer, str]:
        """
        Load a graded non-empty answer of the learner with the attempt feedback level.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.
            mode: Attempt mode the attempt must have.
            order_index: 1-based answer index.

        Returns:
            Tuple of (attempt, answer, feedback level).

        Raises:
            HTTPException: 404 when the attempt or answer is not found; 409 when the attempt is not graded or the
                answer has no graded content.
        """
        attempt = await WritingAttemptService.get_attempt(db, user, attempt_id, mode)
        if attempt.status != WRITING_ATTEMPT_GRADED or attempt.feedback_level is None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=NOT_GRADED_MESSAGE)
        answer = WritingAttemptService.find_answer(attempt, order_index)
        if answer.word_count == 0 or answer.ai_result is None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=EMPTY_ANSWER_MESSAGE)
        return attempt, answer, attempt.feedback_level

    @staticmethod
    async def _acquire_lock(attempt_id: uuid.UUID, order_index: int, kind: str) -> str:
        """
        Acquire the reveal generation lock of one answer.

        Parameters:
            attempt_id: Attempt identifier.
            order_index: 1-based answer index.
            kind: REVEAL_KIND_REWRITE or REVEAL_KIND_SAMPLE_ANSWER.

        Returns:
            The acquired lock key.

        Raises:
            HTTPException: 409 when the same content is already being generated.
        """
        lock_key = get_reveal_lock_key(attempt_id, order_index, kind)
        redis = await get_redis()
        if not await redis.set(lock_key, "1", nx=True, ex=settings.writing_reveal_lock_ttl_seconds):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=REVEAL_IN_PROGRESS_MESSAGE)
        return lock_key

    @staticmethod
    async def reveal_rewrite(
        db: AsyncSession, user: User, attempt_id: uuid.UUID, mode: str, order_index: int
    ) -> WritingRewriteResponse:
        """
        Return the stored rewrite of a graded answer at the feedback level, generating and storing it with AI when
        missing; available to Pro learners only.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.
            mode: Attempt mode the attempt must have.
            order_index: 1-based answer index.

        Returns:
            The rewrite and its level.

        Raises:
            HTTPException: 403 for non-Pro learners; 404 when the attempt or answer is not found; 409 when the attempt
                is not graded, the answer is empty or a generation is running; 502 when the prompt image cannot be
                downloaded; 500 when AI fails.
        """
        if not user.is_pro:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=REWRITE_PRO_ONLY_MESSAGE)
        attempt, answer, level = await WritingRevealService._load_graded_answer(db, user, attempt_id, mode, order_index)
        stored: Optional[str] = answer.ai_result.get(REVEAL_KIND_REWRITE)
        if stored:
            return WritingRewriteResponse(rewrite=stored, level=level)

        lock_key = await WritingRevealService._acquire_lock(attempt_id, order_index, REVEAL_KIND_REWRITE)
        redis = await get_redis()
        try:
            await gemini_key_pool.ensure_synced(db)
            raw_settings = await AISettingsService.get_raw_settings(db)
            snapshot = answer.prompt_snapshot
            image_url = snapshot.get("image_url")
            with ai_usage_scope(user):
                rewrite = await AIWritingGraderService.rewrite_answer(
                    task_type=answer.task_type,
                    prompt_text=snapshot["prompt_text"],
                    required_words=snapshot.get("required_words"),
                    image=await fetch_writing_image(image_url) if image_url else None,
                    answer_text=answer.content,
                    min_words=settings.writing_task_min_words.get(answer.task_type),
                    rewrite_level_label=format_target_level(attempt.exam_type, level),
                    corrections=[
                        WritingGradeCorrectionAIItem.model_validate(item)
                        for item in answer.ai_result["corrections"]
                    ],
                    criterion_weaknesses=[
                        (item["label"], item["weaknesses"]) for item in answer.ai_result["criteria"]
                    ],
                    temperature=float(raw_settings.get("temperature_eval", DEFAULT_TEMPERATURE_EVAL)),
                )
            answer.ai_result = {**answer.ai_result, REVEAL_KIND_REWRITE: rewrite}
            await db.commit()
        except HTTPException:
            raise
        except WritingImageFetchError as exc:
            logger.warning("Writing prompt image download failed for rewrite: %s", exc)
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=IMAGE_FAILED_MESSAGE) from exc
        except Exception as exc:
            logger.exception("Writing rewrite generation failed for attempt %s.", attempt_id)
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=REWRITE_FAILED_MESSAGE) from exc
        finally:
            await redis.delete(lock_key)
        return WritingRewriteResponse(rewrite=rewrite, level=level)

    @staticmethod
    async def reveal_sample_answer(
        db: AsyncSession, user: User, attempt_id: uuid.UUID, mode: str, order_index: int
    ) -> WritingSampleAnswerResponse:
        """
        Return the stored sample answer of a graded answer at the feedback level, taking it from the prompt guide
        (generated and cached with AI when missing) and storing it on the answer.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.
            mode: Attempt mode the attempt must have.
            order_index: 1-based answer index.

        Returns:
            The sample answer and its level.

        Raises:
            HTTPException: 404 when the attempt or answer is not found; 409 when the attempt is not graded, the answer
                is empty, its prompt was deleted or a generation is running; 502 when the prompt image cannot be
                downloaded; 500 when AI fails.
        """
        attempt, answer, level = await WritingRevealService._load_graded_answer(db, user, attempt_id, mode, order_index)
        stored: Optional[str] = answer.ai_result.get(REVEAL_KIND_SAMPLE_ANSWER)
        if stored:
            return WritingSampleAnswerResponse(sample_answer=stored, level=level)
        if answer.prompt_id is None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=PROMPT_REMOVED_MESSAGE)

        lock_key = await WritingRevealService._acquire_lock(attempt_id, order_index, REVEAL_KIND_SAMPLE_ANSWER)
        redis = await get_redis()
        try:
            await gemini_key_pool.ensure_synced(db)
            raw_settings = await AISettingsService.get_raw_settings(db)
            with ai_usage_scope(user):
                guide = await ensure_prompt_guide(
                    db=db,
                    prompt_id=answer.prompt_id,
                    exam_type=attempt.exam_type,
                    task_type=answer.task_type,
                    snapshot=answer.prompt_snapshot,
                    target_level=level,
                    temperature=float(raw_settings.get("temperature_gen", DEFAULT_TEMPERATURE_GEN)),
                )
            sample_answer = guide.sample_answer
            await db.refresh(answer)
            answer.ai_result = {**answer.ai_result, REVEAL_KIND_SAMPLE_ANSWER: sample_answer}
            await db.commit()
        except HTTPException:
            raise
        except WritingImageFetchError as exc:
            logger.warning("Writing prompt image download failed for sample answer: %s", exc)
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=IMAGE_FAILED_MESSAGE) from exc
        except Exception as exc:
            logger.exception("Writing sample answer generation failed for attempt %s.", attempt_id)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=SAMPLE_ANSWER_FAILED_MESSAGE
            ) from exc
        finally:
            await redis.delete(lock_key)
        return WritingSampleAnswerResponse(sample_answer=sample_answer, level=level)
