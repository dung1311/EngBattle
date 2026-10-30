import json
import logging
import re
from typing import Any, Optional
import httpx

from .config import DEFAULT_MODEL_NAME, API_REQUEST_TIMEOUT, GEMINI_API_BASE_URL
from .key_pool import gemini_key_pool, AINoKeyConfiguredException, AIQuotaExceededException

logger = logging.getLogger("engbattle.ai.client")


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
    High-performance async Google Gemini client supporting multi-key rotation,
    automatic retry on 429 quota exhaustion, and structured JSON generation.
    """

    def __init__(self, default_model: str = DEFAULT_MODEL_NAME):
        self.default_model = default_model

    async def generate_json(
        self,
        prompt: str,
        system_instruction: str = "",
        model: Optional[str] = None,
        temperature: float = 0.2,
        max_retries: Optional[int] = None,
        response_schema: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        """
        Generates structured content from Google Gemini API with responseMimeType="application/json".
        Enforces schema adherence via responseSchema when provided.
        Automatically rotates keys if 429 RateLimit/ResourceExhausted occurs.
        """
        await gemini_key_pool.ensure_synced()
        active_model = model or self.default_model
        total_keys = gemini_key_pool.key_count

        if total_keys == 0:
            raise AINoKeyConfiguredException(
                "No API key has been configured in the AI system."
            )

        attempts_limit = max_retries or max(total_keys * 2, 2)
        last_error = None

        for attempt in range(attempts_limit):
            try:
                api_key = await gemini_key_pool.get_active_key()
            except (AINoKeyConfiguredException, AIQuotaExceededException) as e:
                logger.error("Key pool error on attempt %d: %s", attempt + 1, str(e))
                raise e

            url = f"{GEMINI_API_BASE_URL}/{active_model}:generateContent"
            headers = {
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
            }

            generation_config: dict[str, Any] = {
                "responseMimeType": "application/json",
                "temperature": temperature,
            }
            if response_schema:
                generation_config["responseSchema"] = response_schema

            payload: dict[str, Any] = {
                "contents": [
                    {
                        "parts": [
                            {"text": prompt}
                        ]
                    }
                ],
                "generationConfig": generation_config,
            }

            if system_instruction:
                payload["systemInstruction"] = {
                    "parts": [
                        {"text": system_instruction}
                    ]
                }

            try:
                async with httpx.AsyncClient(timeout=API_REQUEST_TIMEOUT) as client:
                    response = await client.post(url, json=payload, headers=headers)

                # Case 1: Success (200 OK)
                if response.status_code == 200:
                    data = response.json()
                    candidates = data.get("candidates", [])
                    if not candidates:
                        raise AIServiceException("Gemini API returned empty candidates.")

                    parts = candidates[0].get("content", {}).get("parts", [])
                    if not parts or "text" not in parts[0]:
                        raise AIServiceException("Gemini response missing text content.")

                    raw_text = parts[0]["text"].strip()

                    try:
                        return repair_and_parse_ai_json(raw_text)
                    except json.JSONDecodeError as decode_err:
                        raise AIServiceException(f"Invalid JSON data from AI: {decode_err}")

                # Case 2: 429 Quota Exceeded / Resource Exhausted
                elif response.status_code in (429, 503):
                    err_msg = response.text
                    logger.warning(
                        "Gemini API returned status %d with key %s: %s",
                        response.status_code,
                        api_key[:6] + "..." if len(api_key) >= 6 else "***",
                        err_msg[:200],
                    )
                    await gemini_key_pool.mark_key_rate_limited(api_key)
                    last_error = f"Status {response.status_code}: {err_msg[:150]}"
                    continue

                # Case 3: 400 Bad Request / 403 Forbidden (Invalid Key)
                elif response.status_code in (400, 401, 403):
                    err_body = response.text
                    # Check if invalid API key
                    if "API_KEY_INVALID" in err_body or "API key not valid" in err_body:
                        logger.error("Gemini API key is invalid: %s", api_key[:6] + "...")
                        await gemini_key_pool.mark_key_rate_limited(api_key, cooldown_seconds=3600)
                        last_error = "Invalid API key."
                        continue
                    else:
                        logger.error("Gemini API client error %d: %s", response.status_code, err_body)
                        raise AIServiceException(f"Gemini API client error ({response.status_code}): {err_body[:200]}")

                # Other HTTP errors
                else:
                    logger.error("Unexpected Gemini response %d: %s", response.status_code, response.text)
                    last_error = f"HTTP {response.status_code}: {response.text[:200]}"
                    continue

            except httpx.TimeoutException:
                logger.warning("Gemini request timed out with key %s", api_key[:6] + "...")
                await gemini_key_pool.mark_key_rate_limited(api_key, cooldown_seconds=30)
                last_error = "AI request timed out."
                continue

            except httpx.RequestError as req_err:
                logger.error("Network error when connecting to Gemini: %s", req_err)
                last_error = f"Network error: {req_err}"
                continue

        # If exhausted all attempts
        raise AIQuotaExceededException(
            f"Unable to connect to AI after {attempts_limit} attempts. Last error: {last_error}"
        )


gemini_client = GeminiClient()
