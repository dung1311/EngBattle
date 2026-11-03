import asyncio
import json
import logging
import random
import re
from typing import Any, Optional, Sequence, TypeVar
import httpx
from pydantic import BaseModel, ValidationError

from app.core.config import settings
from .config import DEFAULT_MODEL_NAME, API_REQUEST_TIMEOUT, GEMINI_API_BASE_URL
from .gemini_types import (
    Content,
    GenerateContentRequest,
    GenerateContentResponse,
    GenerationConfig,
    InlineData,
    Part,
    ResponseFormat,
    TextResponseFormat,
    build_response_json_schema,
)
from .key_pool import gemini_key_pool, AINoKeyConfiguredException, AIQuotaExceededException
from .call_log import AI_CALL_FAILED, AI_CALL_SUCCESS, AIActionType, record_ai_call

logger = logging.getLogger("engbattle.ai.client")

ResponseModelT = TypeVar("ResponseModelT", bound=BaseModel)

GEMINI_TRANSIENT_STATUS_CODES = frozenset({500, 503, 504})
GEMINI_KEY_ERROR_STATUS_CODES = frozenset({400, 401, 403})
GEMINI_INVALID_KEY_MARKERS = ("API_KEY_INVALID", "API key not valid")
GEMINI_INVALID_KEY_COOLDOWN_SECONDS = 3600


class AIServiceException(Exception):
    """Raised when the AI service encounters an unrecoverable error."""
    pass


def repair_and_parse_ai_json(raw_text: str) -> dict[str, Any]:
    """
    JSON parser for AI outputs that repairs common formatting discrepancies:
    1. Markdown code block wrapping
    2. Consecutive broken string literals across lines
    3. Missing commas between object properties
    4. Trailing commas before closing braces/brackets
    5. Direct extraction of the outermost JSON object
    """
    clean_json = raw_text.strip()
    clean_json = re.sub(r"^```(?:json)?\s*", "", clean_json, flags=re.IGNORECASE)
    clean_json = re.sub(r"\s*```$", "", clean_json)

    # 1. Fast path: try standard loads with relaxed control character checking
    try:
        return json.loads(clean_json, strict=False)
    except json.JSONDecodeError:
        pass

    text = clean_json

    # 2. Join split string literals: "part 1 " \n "part 2" where next string is not a property key
    split_str_pattern = re.compile(r'"\s*[\r\n]+\s*"([^"]*)"(?!\s*:)')
    while True:
        text, count = split_str_pattern.subn(r'\1"', text)
        if count == 0:
            break

    # 3. Fix missing commas between properties: "value" \n "key":
    prop_pattern = re.compile(r'("(?:[^"\\]|\\.)*")\s*[\r\n]+\s*("(?:[^"\\]|\\.)*"\s*:)')
    text = prop_pattern.sub(r'\1,\n\2', text)

    # 4. Remove trailing commas before closing braces/brackets: [1, 2, ] or {"a": 1, }
    text = re.sub(r',\s*([\]}])', r'\1', text)

    try:
        return json.loads(text, strict=False)
    except json.JSONDecodeError:
        # 5. Last resort: extract substring between first { and last }
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end != -1 and end > start:
            try:
                return json.loads(text[start:end + 1], strict=False)
            except json.JSONDecodeError:
                pass

        logger.error("JSON decode error from Gemini response: %s", raw_text)
        raise


class GeminiClient:
    """
    Async Google Gemini client with multi-key rotation, exponential backoff on transient errors,
    and Pydantic-typed structured output.
    """

    def __init__(self, default_model: str = DEFAULT_MODEL_NAME):
        self.default_model = default_model
        self._http = httpx.AsyncClient(timeout=API_REQUEST_TIMEOUT)

    async def aclose(self) -> None:
        """Close the shared HTTP connection pool."""
        await self._http.aclose()

    @staticmethod
    def _build_request(
        prompt: str,
        system_instruction: str,
        temperature: float,
        response_model: type[BaseModel],
        images: Sequence[InlineData] = (),
    ) -> GenerateContentRequest:
        """
        Build a generateContent request asking for JSON output matching a Pydantic model.

        Parameters:
            prompt: User prompt text.
            system_instruction: System instruction text; omitted when empty.
            temperature: Sampling temperature.
            response_model: Pydantic model describing the expected JSON output.
            images: Inline images placed before the prompt text in the user content.

        Returns:
            The typed request body.
        """
        return GenerateContentRequest(
            contents=[Content(parts=[*(Part(inline_data=image) for image in images), Part(text=prompt)])],
            system_instruction=Content(parts=[Part(text=system_instruction)]) if system_instruction else None,
            generation_config=GenerationConfig(
                temperature=temperature,
                response_format=ResponseFormat(
                    text=TextResponseFormat(json_schema=build_response_json_schema(response_model)),
                ),
            ),
        )

    @staticmethod
    def _read_body(response: httpx.Response) -> GenerateContentResponse:
        """
        Parse the body of a successful generateContent response.

        Parameters:
            response: HTTP 200 response from Gemini.

        Returns:
            The parsed response body.

        Raises:
            AIServiceException: When the body is not a valid generateContent response.
        """
        try:
            return GenerateContentResponse.model_validate(response.json())
        except (ValueError, ValidationError) as exc:
            raise AIServiceException(f"Invalid Gemini response body: {exc}") from exc

    @staticmethod
    def _extract_output(body: GenerateContentResponse, response_model: type[ResponseModelT]) -> ResponseModelT:
        """
        Extract and validate the structured output of a generateContent response body.

        Parameters:
            body: Parsed response body.
            response_model: Pydantic model describing the expected JSON output.

        Returns:
            The validated output model.

        Raises:
            AIServiceException: When the response is blocked, empty, or does not match the model.
        """
        if body.prompt_feedback and body.prompt_feedback.block_reason:
            raise AIServiceException(f"Gemini blocked the prompt: {body.prompt_feedback.block_reason}")
        if not body.candidates:
            raise AIServiceException("Gemini API returned empty candidates.")

        candidate = body.candidates[0]
        parts = candidate.content.parts if candidate.content else []
        if not parts or parts[0].text is None:
            raise AIServiceException(
                f"Gemini response missing text content (finishReason={candidate.finish_reason})."
            )

        try:
            return response_model.model_validate(repair_and_parse_ai_json(parts[0].text.strip()))
        except json.JSONDecodeError as exc:
            raise AIServiceException(f"Invalid JSON data from AI: {exc}") from exc
        except ValidationError as exc:
            raise AIServiceException(f"AI output does not match {response_model.__name__}: {exc}") from exc

    @staticmethod
    async def _wait_before_transient_retry(transient_attempt: int, last_error: str) -> None:
        """
        Sleep with exponential backoff and jitter before retrying a transient Gemini failure.

        Parameters:
            transient_attempt: 1-based count of consecutive transient failures.
            last_error: Description of the latest failure.

        Raises:
            AIServiceException: When the transient retry budget is exhausted.
        """
        if transient_attempt > settings.gemini_transient_max_retries:
            raise AIServiceException(
                f"Gemini unavailable after {settings.gemini_transient_max_retries} retries. Last error: {last_error}"
            )
        delay = min(
            settings.gemini_backoff_max_seconds,
            settings.gemini_backoff_base_seconds * 2 ** (transient_attempt - 1),
        )
        sleep_seconds = delay / 2 + random.uniform(0, delay / 2)
        logger.warning(
            "Transient Gemini failure (%s); retry %d/%d in %.1fs.",
            last_error,
            transient_attempt,
            settings.gemini_transient_max_retries,
            sleep_seconds,
        )
        await asyncio.sleep(sleep_seconds)

    async def generate_structured(
        self,
        prompt: str,
        response_model: type[ResponseModelT],
        action_type: AIActionType,
        system_instruction: str = "",
        model: Optional[str] = None,
        temperature: float = 0.2,
        images: Sequence[InlineData] = (),
    ) -> ResponseModelT:
        """
        Generate structured JSON output from Gemini validated against a Pydantic model.

        Keys returning 429 or invalid-key errors are put on cooldown and the next key is used.
        Network errors and 500/503/504 responses are retried on the same key pool with exponential backoff.
        Every HTTP request, including retries, is recorded as one AI API call with its model, the owner of the
        current usage scope and the token usage reported by Gemini; a request counts as successful only when it
        returns HTTP 200 with a valid structured output.

        Parameters:
            prompt: User prompt text.
            response_model: Pydantic model describing the expected JSON output.
            action_type: AI task recorded in the AI API call log.
            system_instruction: System instruction text.
            model: Gemini model ID; defaults to the configured model.
            temperature: Sampling temperature.
            images: Inline images sent before the prompt text.

        Returns:
            The validated output model.

        Raises:
            AINoKeyConfiguredException: When no API key is configured.
            AIQuotaExceededException: When every key is cooling down or key rotation attempts are exhausted.
            AIServiceException: On non-retryable API errors, invalid output, or exhausted transient retries.
        """
        await gemini_key_pool.ensure_synced()
        total_keys = gemini_key_pool.key_count
        if total_keys == 0:
            raise AINoKeyConfiguredException("No API key has been configured in the AI system.")

        model_name = model or self.default_model
        url = f"{GEMINI_API_BASE_URL}/{model_name}:generateContent"
        payload = self._build_request(prompt, system_instruction, temperature, response_model, images).to_payload()
        key_attempts_limit = max(total_keys * 2, 2)
        key_attempts = 0
        transient_attempts = 0

        while True:
            api_key = await gemini_key_pool.get_active_key()
            masked_key = api_key[:6] + "..." if len(api_key) >= 6 else "***"
            headers = {"Content-Type": "application/json", "x-goog-api-key": api_key}

            try:
                response = await self._http.post(url, json=payload, headers=headers)
            except httpx.TransportError as exc:
                await record_ai_call(action_type, AI_CALL_FAILED, model_name, None)
                transient_attempts += 1
                await self._wait_before_transient_retry(transient_attempts, f"{type(exc).__name__}: {exc}")
                continue

            if response.status_code == 200:
                try:
                    body = self._read_body(response)
                except AIServiceException:
                    await record_ai_call(action_type, AI_CALL_FAILED, model_name, None)
                    raise
                try:
                    result = self._extract_output(body, response_model)
                except AIServiceException:
                    await record_ai_call(action_type, AI_CALL_FAILED, model_name, body.usage_metadata)
                    raise
                await record_ai_call(action_type, AI_CALL_SUCCESS, model_name, body.usage_metadata)
                return result

            await record_ai_call(action_type, AI_CALL_FAILED, model_name, None)
            error_text = response.text[:200]
            if response.status_code in GEMINI_TRANSIENT_STATUS_CODES:
                transient_attempts += 1
                await self._wait_before_transient_retry(
                    transient_attempts, f"HTTP {response.status_code}: {error_text}"
                )
                continue

            if response.status_code == 429:
                logger.warning("Gemini API returned 429 with key %s: %s", masked_key, error_text)
                await gemini_key_pool.mark_key_rate_limited(api_key)
            elif response.status_code in GEMINI_KEY_ERROR_STATUS_CODES and any(
                marker in response.text for marker in GEMINI_INVALID_KEY_MARKERS
            ):
                logger.error("Gemini API key is invalid: %s", masked_key)
                await gemini_key_pool.mark_key_rate_limited(
                    api_key, cooldown_seconds=GEMINI_INVALID_KEY_COOLDOWN_SECONDS
                )
            else:
                logger.error("Gemini API error %d: %s", response.status_code, response.text)
                raise AIServiceException(f"Gemini API error ({response.status_code}): {error_text}")

            key_attempts += 1
            if key_attempts >= key_attempts_limit:
                raise AIQuotaExceededException(
                    f"Unable to get a Gemini response after {key_attempts} key attempts. "
                    f"Last error: HTTP {response.status_code}: {error_text}"
                )


gemini_client = GeminiClient()
