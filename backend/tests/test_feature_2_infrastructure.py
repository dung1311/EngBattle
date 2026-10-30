import json
import logging
import unittest
from unittest.mock import AsyncMock, MagicMock, patch
from starlette.datastructures import Headers, Address
from starlette.requests import Request
from httpx import AsyncClient, ASGITransport

from app.core.config import Settings
from app.core.limiter import get_real_client_ip
from app.core.logging import JSONLogFormatter, RequestIDMiddleware, request_id_ctx_var, setup_logging
from app.api.health import healthcheck
from app.main import app

# Register a temporary test route on app to verify 500 exception handling
@app.get("/test-internal-error")
async def trigger_internal_error():
    raise RuntimeError("Simulated crash for 500 request_id test")

def make_mock_request(headers: dict | None = None, client_host: str | None = None) -> Request:
    """
    Constructs a lightweight mock Request object for testing.
    """
    raw_headers = []
    if headers:
        for k, v in headers.items():
            raw_headers.append((k.lower().encode("latin-1"), v.encode("latin-1")))
    scope = {
        "type": "http",
        "method": "GET",
        "path": "/test",
        "headers": raw_headers,
        "client": Address(client_host, 12345) if client_host else None,
    }
    return Request(scope)

class TestLimiterRealIP(unittest.TestCase):
    def test_x_real_ip_used_when_present(self):
        req = make_mock_request(
            headers={"X-Real-IP": "203.0.113.195", "X-Forwarded-For": "198.51.100.1"},
            client_host="172.18.0.1"
        )
        self.assertEqual(get_real_client_ip(req), "203.0.113.195")

    def test_x_real_ip_comma_separated_takes_first(self):
        req = make_mock_request(
            headers={"X-Real-IP": "203.0.113.195, 10.0.0.1"},
            client_host="172.18.0.1"
        )
        self.assertEqual(get_real_client_ip(req), "203.0.113.195")

    def test_fallback_to_client_host_and_ignore_x_forwarded_for(self):
        req = make_mock_request(
            headers={"X-Forwarded-For": "198.51.100.1"},
            client_host="172.18.0.1"
        )
        self.assertEqual(get_real_client_ip(req), "172.18.0.1")

    def test_fallback_when_no_client_and_no_real_ip(self):
        req = make_mock_request(headers={}, client_host=None)
        self.assertEqual(get_real_client_ip(req), "127.0.0.1")

class TestProductionSettingsValidation(unittest.TestCase):
    def test_development_mode_defaults_pass(self):
        s = Settings(app_environment="DEVELOPMENT", debug_mode=True)
        self.assertTrue(s.debug_mode)
        self.assertEqual(s.app_environment, "DEVELOPMENT")

    def test_production_rejects_debug_mode(self):
        with self.assertRaises(ValueError) as ctx:
            Settings(
                app_environment="PRODUCTION",
                debug_mode=True,
                postgres_password="StrongProdPassword!123",
                jwt_secret_key="a" * 32,
                cors_origins=["https://engbattle.site"]
            )
        self.assertIn("debug_mode must be False", str(ctx.exception))

    def test_production_rejects_default_postgres_password(self):
        with self.assertRaises(ValueError) as ctx:
            Settings(
                app_environment="PRODUCTION",
                debug_mode=False,
                postgres_password="engbattle@123",
                jwt_secret_key="a" * 32,
                cors_origins=["https://engbattle.site"]
            )
        self.assertIn("postgres_password", str(ctx.exception))

    def test_production_rejects_placeholder_postgres_password(self):
        with self.assertRaises(ValueError) as ctx:
            Settings(
                app_environment="PRODUCTION",
                debug_mode=False,
                postgres_password="replace_with_strong_production_password",
                jwt_secret_key="a" * 32,
                cors_origins=["https://engbattle.site"]
            )
        self.assertIn("postgres_password", str(ctx.exception))

    def test_production_rejects_default_jwt_secret_key(self):
        with self.assertRaises(ValueError) as ctx:
            Settings(
                app_environment="PRODUCTION",
                debug_mode=False,
                postgres_password="StrongProdPassword!123",
                jwt_secret_key="engbattle_jwt_secret_key_production_grade_secure_256bits!",
                cors_origins=["https://engbattle.site"]
            )
        self.assertIn("jwt_secret_key", str(ctx.exception))

    def test_production_rejects_placeholder_jwt_secret_key(self):
        with self.assertRaises(ValueError) as ctx:
            Settings(
                app_environment="PRODUCTION",
                debug_mode=False,
                postgres_password="StrongProdPassword!123",
                jwt_secret_key="replace_with_a_secure_random_256bit_hex_or_string",
                cors_origins=["https://engbattle.site"]
            )
        self.assertIn("jwt_secret_key", str(ctx.exception))

    def test_production_rejects_short_jwt_secret_key(self):
        with self.assertRaises(ValueError) as ctx:
            Settings(
                app_environment="PRODUCTION",
                debug_mode=False,
                postgres_password="StrongProdPassword!123",
                jwt_secret_key="short_key",
                cors_origins=["https://engbattle.site"]
            )
        self.assertIn("jwt_secret_key", str(ctx.exception))

    def test_production_rejects_insecure_cors_origins(self):
        with self.assertRaises(ValueError) as ctx:
            Settings(
                app_environment="PRODUCTION",
                debug_mode=False,
                postgres_password="StrongProdPassword!123",
                jwt_secret_key="a" * 32,
                cors_origins=["https://engbattle.site", "http://localhost:5173"]
            )
        self.assertIn("Insecure CORS origin", str(ctx.exception))

    def test_production_accepts_valid_configuration(self):
        s = Settings(
            app_environment="PRODUCTION",
            debug_mode=False,
            postgres_password="StrongProdPassword!123",
            jwt_secret_key="a" * 32,
            cors_origins=["https://engbattle.site", "https://admin.engbattle.site"]
        )
        self.assertFalse(s.debug_mode)
        self.assertEqual(s.app_environment, "PRODUCTION")

class TestHealthcheckEndpoint(unittest.IsolatedAsyncioTestCase):
    @patch("app.api.health.redis_client.ping", new_callable=AsyncMock)
    @patch("app.api.health.engine")
    async def test_healthcheck_all_healthy(self, mock_engine, mock_ping):
        mock_conn = AsyncMock()
        mock_engine.connect.return_value.__aenter__.return_value = mock_conn
        mock_ping.return_value = True

        mock_response = MagicMock()
        mock_response.status_code = 200

        res = await healthcheck(response=mock_response)
        self.assertEqual(res["status"], "healthy")
        self.assertEqual(res["services"]["postgres"], "connected")
        self.assertEqual(res["services"]["redis"], "connected")
        self.assertEqual(mock_response.status_code, 200)

    @patch("app.api.health.redis_client.ping", new_callable=AsyncMock)
    @patch("app.api.health.engine")
    async def test_healthcheck_postgres_failure(self, mock_engine, mock_ping):
        mock_engine.connect.return_value.__aenter__.side_effect = Exception("DB Connection Refused: pg_hba failed")
        mock_ping.return_value = True

        mock_response = MagicMock()
        mock_response.status_code = 200

        res = await healthcheck(response=mock_response)
        self.assertEqual(res["status"], "unhealthy")
        self.assertEqual(res["services"]["postgres"], "unhealthy")
        self.assertEqual(res["services"]["redis"], "connected")
        self.assertEqual(mock_response.status_code, 503)
        self.assertNotIn("DB Connection Refused", str(res))

    @patch("app.api.health.redis_client.ping", new_callable=AsyncMock)
    @patch("app.api.health.engine")
    async def test_healthcheck_redis_failure(self, mock_engine, mock_ping):
        mock_conn = AsyncMock()
        mock_engine.connect.return_value.__aenter__.return_value = mock_conn
        mock_ping.side_effect = Exception("Redis connection timeout")

        mock_response = MagicMock()
        mock_response.status_code = 200

        res = await healthcheck(response=mock_response)
        self.assertEqual(res["status"], "unhealthy")
        self.assertEqual(res["services"]["postgres"], "connected")
        self.assertEqual(res["services"]["redis"], "unhealthy")
        self.assertEqual(mock_response.status_code, 503)
        self.assertNotIn("timeout", str(res))

class TestLoggingAndMiddleware(unittest.IsolatedAsyncioTestCase):
    def test_json_log_formatter(self):
        formatter = JSONLogFormatter()
        record = logging.LogRecord(
            name="test_logger",
            level=logging.INFO,
            pathname=__file__,
            lineno=10,
            msg="Hello %s",
            args=("World",),
            exc_info=None
        )
        token = request_id_ctx_var.set("req-12345")
        try:
            formatted = formatter.format(record)
            data = json.loads(formatted)
            self.assertEqual(data["level"], "INFO")
            self.assertEqual(data["logger"], "test_logger")
            self.assertEqual(data["message"], "Hello World")
            self.assertEqual(data["request_id"], "req-12345")
            self.assertIn("timestamp", data)
        finally:
            request_id_ctx_var.reset(token)

    def test_httpx_and_httpcore_log_suppression(self):
        setup_logging(debug_mode=False)
        self.assertGreaterEqual(logging.getLogger("httpx").level, logging.WARNING)
        self.assertGreaterEqual(logging.getLogger("httpcore").level, logging.WARNING)
        self.assertTrue(logging.getLogger("uvicorn.access").propagate)

    async def test_request_id_middleware_assigns_and_propagates(self):
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.get("/health", headers={"X-Request-ID": "custom-trace-999"})
            self.assertEqual(resp.headers.get("X-Request-ID"), "custom-trace-999")

            resp_auto = await client.get("/health")
            auto_id = resp_auto.headers.get("X-Request-ID")
            self.assertTrue(bool(auto_id))
            self.assertNotEqual(auto_id, "custom-trace-999")

    async def test_request_id_sanitization_for_invalid_input(self):
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # Contains invalid characters (spaces, special signs)
            resp = await client.get("/health", headers={"X-Request-ID": "bad id with spaces !@#$"})
            sanitized_id = resp.headers.get("X-Request-ID")
            self.assertNotEqual(sanitized_id, "bad id with spaces !@#$")
            self.assertTrue(len(sanitized_id) > 10)

            # Exceeds max length of 64 characters
            too_long_id = "a" * 100
            resp_long = await client.get("/health", headers={"X-Request-ID": too_long_id})
            sanitized_long = resp_long.headers.get("X-Request-ID")
            self.assertNotEqual(sanitized_long, too_long_id)
            self.assertTrue(len(sanitized_long) <= 64)

    async def test_500_error_retains_request_id_in_log_and_header(self):
        transport = ASGITransport(app=app)
        captured_logs = []

        class TestLogHandler(logging.Handler):
            def emit(self, record):
                captured_logs.append(record)

        handler = TestLogHandler()
        logger_target = logging.getLogger("engbattle")
        logger_target.addHandler(handler)

        try:
            async with AsyncClient(transport=transport, base_url="http://test") as client:
                resp = await client.get(
                    "/test-internal-error",
                    headers={"X-Request-ID": "crash-trace-12345"}
                )
                self.assertEqual(resp.status_code, 500)
                self.assertEqual(resp.headers.get("X-Request-ID"), "crash-trace-12345")

                # Verify captured log has the request_id context
                error_records = [r for r in captured_logs if "Unhandled exception" in r.getMessage()]
                self.assertTrue(len(error_records) >= 1)
                formatter = JSONLogFormatter()
                for rec in error_records:
                    formatted_json = formatter.format(rec)
                    data = json.loads(formatted_json)
                    self.assertEqual(data["request_id"], "crash-trace-12345")
        finally:
            logger_target.removeHandler(handler)

if __name__ == "__main__":
    unittest.main()
