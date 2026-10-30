import asyncio
import json
import unittest
from unittest.mock import AsyncMock, MagicMock, patch
import httpx
from pydantic import BaseModel

from app.ai.client import (
    GeminiClient,
    AIServiceException,
    repair_and_parse_ai_json,
)
from app.ai.key_pool import (
    GeminiKeyPool,
    AINoKeyConfiguredException,
    AIQuotaExceededException,
)
from app.ai.config import GEMINI_CONFIG_VERSION_KEY, GEMINI_API_BASE_URL
from app.ai.services.settings_service import AISettingsService
from app.ai.schemas import UpdateAdminAISettingsPayload
from app.core.crypto import encrypt_secret
from app.models.setting import SystemSetting


class ResultOutput(BaseModel):
    result: str


class SuccessOutput(BaseModel):
    success: bool


class TestGeminiHeaderAuth(unittest.IsolatedAsyncioTestCase):
    """Verifies that API keys are passed exclusively via headers and never in request URLs."""

    async def test_x_goog_api_key_header_present_and_query_param_absent(self):
        pool = GeminiKeyPool(["test-gemini-key-12345"])
        pool._local_version = 1
        client = GeminiClient(default_model="gemini-3.5-flash-lite")

        captured_requests = []

        async def mock_post(url, json=None, headers=None):
            captured_requests.append({"url": str(url), "json": json, "headers": headers})
            mock_resp = MagicMock()
            mock_resp.status_code = 200
            mock_resp.json.return_value = {
                "candidates": [
                    {
                        "content": {
                            "parts": [{"text": '{"result": "success"}'}]
                        }
                    }
                ]
            }
            return mock_resp

        with patch("app.ai.client.gemini_key_pool", pool):
            with patch("app.ai.key_pool.redis_client.get", new_callable=AsyncMock) as mock_redis_get:
                mock_redis_get.return_value = "1"
                with patch("app.ai.key_pool.redis_client.mget", new_callable=AsyncMock) as mock_mget:
                    mock_mget.return_value = [None]
                    with patch("httpx.AsyncClient.post", side_effect=mock_post):
                        result = await client.generate_structured(prompt="Analyze this text", response_model=ResultOutput)

        self.assertEqual(result, ResultOutput(result="success"))
        self.assertEqual(len(captured_requests), 1)

        request_url = captured_requests[0]["url"]
        request_headers = captured_requests[0]["headers"]

        # Ensure ?key= is NOT present in URL
        self.assertNotIn("?key=", request_url)
        self.assertNotIn("test-gemini-key-12345", request_url)
        self.assertTrue(request_url.startswith(GEMINI_API_BASE_URL))

        # Ensure x-goog-api-key header is present
        self.assertIn("x-goog-api-key", request_headers)
        self.assertEqual(request_headers["x-goog-api-key"], "test-gemini-key-12345")
        self.assertEqual(request_headers["Content-Type"], "application/json")


class TestDistributedCooldown(unittest.IsolatedAsyncioTestCase):
    """Verifies Redis-backed distributed cooldown tracking and key rotation."""

    async def test_mark_key_rate_limited_sets_redis_key(self):
        pool = GeminiKeyPool(["key-alpha"])
        test_key = "key-alpha"
        expected_hash = pool.hash_key(test_key)

        with patch("app.ai.key_pool.redis_client.set", new_callable=AsyncMock) as mock_set:
            await pool.mark_key_rate_limited(test_key, cooldown_seconds=60)
            mock_set.assert_called_once_with(
                f"gemini:key_cooldown:{expected_hash}",
                "1",
                ex=60,
            )

    async def test_get_active_key_skips_cooling_keys(self):
        pool = GeminiKeyPool(["key-1", "key-2", "key-3"])
        pool._local_version = 1

        with patch("app.ai.key_pool.redis_client.get", new_callable=AsyncMock) as mock_get:
            mock_get.return_value = "1"
            with patch("app.ai.key_pool.redis_client.mget", new_callable=AsyncMock) as mock_mget:
                # key-1 is cooling ("1"), key-2 is healthy (None), key-3 is healthy (None)
                mock_mget.return_value = ["1", None, None]
                selected = await pool.get_active_key()
                self.assertEqual(selected, "key-2")

                # Next round-robin call picks key-3
                mock_mget.return_value = ["1", None, None]
                selected_next = await pool.get_active_key()
                self.assertEqual(selected_next, "key-3")

    async def test_get_active_key_all_cooling_raises_quota_exceeded(self):
        pool = GeminiKeyPool(["key-1", "key-2"])
        pool._local_version = 1

        with patch("app.ai.key_pool.redis_client.get", new_callable=AsyncMock) as mock_get:
            mock_get.return_value = "1"
            with patch("app.ai.key_pool.redis_client.mget", new_callable=AsyncMock) as mock_mget:
                mock_mget.return_value = ["1", "1"]
                with patch("app.ai.key_pool.redis_client.ttl", new_callable=AsyncMock) as mock_ttl:
                    mock_ttl.return_value = 45
                    with self.assertRaises(AIQuotaExceededException) as ctx:
                        await pool.get_active_key()
                    self.assertIn("exhausted or cooling down", str(ctx.exception))
                    self.assertIn("45s", str(ctx.exception))

    async def test_get_active_key_no_keys_raises_no_key_configured(self):
        pool = GeminiKeyPool([])
        pool._local_version = 1

        with patch("app.ai.key_pool.redis_client.get", new_callable=AsyncMock) as mock_get:
            mock_get.return_value = "1"
            with patch("app.ai.services.settings_service.AISettingsService.sync_key_pool_from_db", new_callable=AsyncMock):
                with self.assertRaises(AINoKeyConfiguredException):
                    await pool.get_active_key()


class TestInterProcessSynchronization(unittest.IsolatedAsyncioTestCase):
    """Verifies that config modifications increment Redis version and other instances re-sync."""

    async def test_update_settings_increments_redis_config_version(self):
        mock_db = AsyncMock()
        mock_setting = MagicMock()
        mock_setting.value = {"model_name": "gemini-3.5-flash-lite", "api_keys": ["k1"]}
        mock_scalars = MagicMock()
        mock_scalars.first.return_value = mock_setting
        mock_db_res = MagicMock()
        mock_db_res.scalars.return_value = mock_scalars
        mock_db.execute.return_value = mock_db_res

        payload = UpdateAdminAISettingsPayload(
            model_name="gemini-2.5-flash",
            api_keys=["new-key-1", "new-key-2"],
            cooldown_seconds=45,
        )

        with patch("app.ai.services.settings_service.redis_client.incr", new_callable=AsyncMock) as mock_incr:
            mock_incr.return_value = 5
            response = await AISettingsService.update_settings(mock_db, payload)
            mock_incr.assert_called_once_with(GEMINI_CONFIG_VERSION_KEY)
            self.assertEqual(response.model_name, "gemini-2.5-flash")
            self.assertEqual(response.key_count, 2)

    async def test_delete_key_by_index_increments_redis_config_version(self):
        mock_db = AsyncMock()
        mock_setting = MagicMock()
        mock_setting.value = {
            "model_name": "gemini-3.5-flash-lite",
            "api_keys": [encrypt_secret("key-to-delete"), encrypt_secret("key-to-keep")],
        }
        mock_scalars = MagicMock()
        mock_scalars.first.return_value = mock_setting
        mock_db_res = MagicMock()
        mock_db_res.scalars.return_value = mock_scalars
        mock_db.execute.return_value = mock_db_res

        with patch("app.ai.services.settings_service.redis_client.incr", new_callable=AsyncMock) as mock_incr:
            mock_incr.return_value = 6
            response = await AISettingsService.delete_key_by_index(mock_db, 0)
            mock_incr.assert_called_once_with(GEMINI_CONFIG_VERSION_KEY)
            self.assertEqual(response.key_count, 1)

    async def test_ensure_synced_reloads_when_redis_version_differs(self):
        pool = GeminiKeyPool(["old-key"])
        pool._local_version = 1

        mock_db = AsyncMock()

        with patch("app.ai.key_pool.redis_client.get", new_callable=AsyncMock) as mock_get:
            mock_get.return_value = "2"
            with patch("app.ai.services.settings_service.AISettingsService.sync_key_pool_from_db", new_callable=AsyncMock) as mock_sync:
                await pool.ensure_synced(mock_db)
                mock_sync.assert_called_once_with(mock_db)

    async def test_ensure_synced_no_op_when_versions_match(self):
        pool = GeminiKeyPool(["current-key"])
        pool._local_version = 2

        mock_db = AsyncMock()

        with patch("app.ai.key_pool.redis_client.get", new_callable=AsyncMock) as mock_get:
            mock_get.return_value = "2"
            with patch("app.ai.services.settings_service.AISettingsService.sync_key_pool_from_db", new_callable=AsyncMock) as mock_sync:
                await pool.ensure_synced(mock_db)
                mock_sync.assert_not_called()


class TestRepairAndParseAIJson(unittest.TestCase):
    """Verifies that LLM JSON output discrepancies are correctly repaired."""

    def test_markdown_fence_stripping(self):
        raw = "```json\n{\"status\": \"passed\", \"score\": 95}\n```"
        self.assertEqual(repair_and_parse_ai_json(raw), {"status": "passed", "score": 95})

    def test_trailing_commas_removal(self):
        raw = '{"scores": [10, 20, ], "meta": {"done": true, }, }'
        self.assertEqual(repair_and_parse_ai_json(raw), {"scores": [10, 20], "meta": {"done": True}})

    def test_split_string_joining(self):
        raw = '{"text": "Hello "\n"world!"}'
        self.assertEqual(repair_and_parse_ai_json(raw), {"text": "Hello world!"})

    def test_missing_property_comma(self):
        raw = '{\n"field1": "val1"\n"field2": "val2"\n}'
        self.assertEqual(repair_and_parse_ai_json(raw), {"field1": "val1", "field2": "val2"})

    def test_unparseable_raises_decode_error(self):
        with self.assertRaises(json.JSONDecodeError):
            repair_and_parse_ai_json("No json here at all")


class TestGeminiClientErrorHandling(unittest.IsolatedAsyncioTestCase):
    """Verifies error handling and retry mechanics upon encountering 429, invalid keys, or timeouts."""

    async def test_client_rotates_keys_on_429(self):
        pool = GeminiKeyPool(["key-failing", "key-working"])
        pool._local_version = 1
        client = GeminiClient()

        attempts = 0

        async def mock_post(url, json=None, headers=None):
            nonlocal attempts
            attempts += 1
            mock_resp = MagicMock()
            if headers["x-goog-api-key"] == "key-failing":
                mock_resp.status_code = 429
                mock_resp.text = "RESOURCE_EXHAUSTED"
            else:
                mock_resp.status_code = 200
                mock_resp.json.return_value = {
                    "candidates": [{"content": {"parts": [{"text": '{"success": true}'}]}}]
                }
            return mock_resp

        with patch("app.ai.client.gemini_key_pool", pool):
            with patch("app.ai.key_pool.redis_client.get", new_callable=AsyncMock) as mock_get:
                mock_get.return_value = "1"
                with patch("app.ai.key_pool.redis_client.mget", new_callable=AsyncMock) as mock_mget:
                    # Initially both healthy
                    mock_mget.return_value = [None, None]
                    with patch("app.ai.key_pool.redis_client.set", new_callable=AsyncMock) as mock_set:
                        with patch("httpx.AsyncClient.post", side_effect=mock_post):
                            res = await client.generate_structured(prompt="Test", response_model=SuccessOutput)
                            self.assertEqual(res, SuccessOutput(success=True))
                            self.assertEqual(attempts, 2)
                            # Verify key-failing was put on cooldown
                            mock_set.assert_called()

    async def test_client_handles_invalid_key_3600s_cooldown(self):
        pool = GeminiKeyPool(["invalid-key", "valid-key"])
        pool._local_version = 1
        client = GeminiClient()

        async def mock_post(url, json=None, headers=None):
            mock_resp = MagicMock()
            if headers["x-goog-api-key"] == "invalid-key":
                mock_resp.status_code = 400
                mock_resp.text = '{"error": {"message": "API_KEY_INVALID"}}'
            else:
                mock_resp.status_code = 200
                mock_resp.json.return_value = {
                    "candidates": [{"content": {"parts": [{"text": '{"success": true}'}]}}]
                }
            return mock_resp

        with patch("app.ai.client.gemini_key_pool", pool):
            with patch("app.ai.key_pool.redis_client.get", new_callable=AsyncMock) as mock_get:
                mock_get.return_value = "1"
                with patch("app.ai.key_pool.redis_client.mget", new_callable=AsyncMock) as mock_mget:
                    mock_mget.return_value = [None, None]
                    with patch("app.ai.key_pool.redis_client.set", new_callable=AsyncMock) as mock_set:
                        with patch("httpx.AsyncClient.post", side_effect=mock_post):
                            res = await client.generate_structured(prompt="Test", response_model=SuccessOutput)
                            self.assertEqual(res, SuccessOutput(success=True))
                            mock_set.assert_called_with(
                                f"gemini:key_cooldown:{pool.hash_key('invalid-key')}",
                                "1",
                                ex=3600,
                            )

    async def test_client_raises_service_exception_on_empty_candidates(self):
        pool = GeminiKeyPool(["valid-key"])
        pool._local_version = 1
        client = GeminiClient()

        async def mock_post(url, json=None, headers=None):
            mock_resp = MagicMock()
            mock_resp.status_code = 200
            mock_resp.json.return_value = {"candidates": []}
            return mock_resp

        with patch("app.ai.client.gemini_key_pool", pool):
            with patch("app.ai.key_pool.redis_client.get", new_callable=AsyncMock) as mock_get:
                mock_get.return_value = "1"
                with patch("app.ai.key_pool.redis_client.mget", new_callable=AsyncMock) as mock_mget:
                    mock_mget.return_value = [None]
                    with patch("httpx.AsyncClient.post", side_effect=mock_post):
                        with self.assertRaises(AIServiceException) as ctx:
                            await client.generate_structured(prompt="Test", response_model=SuccessOutput)
                        self.assertIn("empty candidates", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
