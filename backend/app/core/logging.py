import json
import logging
import re
import sys
import uuid
from contextvars import ContextVar
from datetime import datetime, timezone
from starlette.datastructures import Headers
from starlette.responses import JSONResponse

from app.core.exceptions import INTERNAL_SERVER_ERROR_MESSAGE

logger = logging.getLogger("engbattle")

request_id_ctx_var: ContextVar[str] = ContextVar("request_id", default="")
REQUEST_ID_REGEX = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")

class JSONLogFormatter(logging.Formatter):
    """
    Formats log records into JSON strings containing metadata and request context.
    """
    def format(self, record: logging.LogRecord) -> str:
        log_payload = {
            "timestamp": datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "request_id": getattr(record, "request_id", "") or request_id_ctx_var.get(""),
        }
        if record.exc_info:
            log_payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(log_payload, ensure_ascii=False)

_factory_installed = False

def setup_logging(debug_mode: bool = False) -> None:
    """
    Configures root and application loggers with JSON formatting and stdout streaming.
    Suppresses third-party HTTP client logs that expose URL query credentials.
    Installs LogRecord factory to stamp request_id on all log records at creation time.
    """
    global _factory_installed
    if not _factory_installed:
        old_factory = logging.getLogRecordFactory()

        def record_factory(*args, **kwargs):
            record = old_factory(*args, **kwargs)
            record.request_id = request_id_ctx_var.get("")
            return record

        logging.setLogRecordFactory(record_factory)
        _factory_installed = True

    log_level = logging.DEBUG if debug_mode else logging.INFO
    root_logger = logging.getLogger()
    root_logger.setLevel(log_level)

    for handler in list(root_logger.handlers):
        root_logger.removeHandler(handler)

    stream_handler = logging.StreamHandler(sys.stdout)
    stream_handler.setLevel(log_level)
    stream_handler.setFormatter(JSONLogFormatter())
    root_logger.addHandler(stream_handler)

    # Suppress client request URLs from leaking secrets or API keys
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)

    # Route uvicorn loggers to root handler for uniform JSON formatting
    for uvicorn_logger_name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        u_logger = logging.getLogger(uvicorn_logger_name)
        u_logger.handlers.clear()
        u_logger.propagate = True

class UnhandledExceptionMiddleware:
    """
    Pure ASGI middleware that logs unhandled exceptions and returns a generic 500 JSON response.

    Must be registered inside CORSMiddleware so the 500 response carries CORS headers.
    Exceptions raised after the response has started are re-raised.
    """
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        response_started = False

        async def send_wrapper(message):
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        except Exception as exc:
            logger.exception("Unhandled exception on %s %s: %s", scope.get("method"), scope.get("path"), exc)
            if response_started:
                raise
            error_response = JSONResponse(
                status_code=500,
                content={
                    "success": False,
                    "message": INTERNAL_SERVER_ERROR_MESSAGE,
                    "detail": INTERNAL_SERVER_ERROR_MESSAGE,
                },
            )
            await error_response(scope, receive, send)


class RequestIDMiddleware:
    """
    Pure ASGI middleware that assigns, validates, and propagates X-Request-ID headers.
    Keeps the request ID context variable populated for the whole request lifecycle.
    """
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        incoming_id = headers.get("X-Request-ID")
        if incoming_id and REQUEST_ID_REGEX.match(incoming_id):
            req_id = incoming_id
        else:
            req_id = str(uuid.uuid4())

        if "state" not in scope:
            scope["state"] = {}
        scope["state"]["request_id"] = req_id

        token = request_id_ctx_var.set(req_id)

        async def send_wrapper(message):
            if message["type"] == "http.response.start":
                raw_headers = list(message.get("headers", []))
                cleaned_headers = [h for h in raw_headers if h[0].lower() != b"x-request-id"]
                cleaned_headers.append((b"x-request-id", req_id.encode("latin-1")))
                message["headers"] = cleaned_headers
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        finally:
            request_id_ctx_var.reset(token)
