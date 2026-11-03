import logging
from typing import Any
from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from redis.exceptions import RedisError
from slowapi.errors import RateLimitExceeded

logger = logging.getLogger("engbattle.exceptions")

INTERNAL_SERVER_ERROR_MESSAGE = "Hệ thống đang bận hoặc gặp sự cố gián đoạn. Vui lòng thử lại sau giây lát."
SERVICE_UNAVAILABLE_MESSAGE = "Hệ thống tạm thời gián đoạn. Vui lòng thử lại sau giây lát."
AI_GENERATION_FAILED_MESSAGE = "Sinh đề bằng AI thất bại. Vui lòng thử lại sau."
EXAM_TOPIC_REJECTED_MESSAGE = "Chủ đề không phù hợp để tạo đề. Vui lòng chọn chủ đề khác."


def format_exam_topic_rejected_message(reason: str) -> str:
    """
    Build the message shown when AI rejects an exam topic.

    Parameters:
        reason: Vietnamese rejection reason returned by AI; may be empty.

    Returns:
        The rejection message, followed by the reason when present.
    """
    return f"{EXAM_TOPIC_REJECTED_MESSAGE} {reason}" if reason else EXAM_TOPIC_REJECTED_MESSAGE
EMAIL_DELIVERY_FAILED_MESSAGE = "Không gửi được email chứa mã xác thực. Vui lòng thử lại sau."
RATE_LIMIT_EXCEEDED_MESSAGE = "Bạn đã gửi yêu cầu quá nhanh. Vui lòng đợi trong giây lát rồi thử lại."
SESSION_REVOKED_MESSAGE = "Phiên đăng nhập đã hết hiệu lực. Vui lòng đăng nhập lại."

# Dictionary mapping technical field names to friendly Vietnamese labels
FIELD_NAMES_VI: dict[str, str] = {
    "email": "Địa chỉ email",
    "password": "Mật khẩu",
    "new_password": "Mật khẩu mới",
    "confirm_password": "Xác nhận mật khẩu",
    "otp": "Mã xác thực OTP",
    "display_name": "Tên hiển thị",
    "gender": "Giới tính",
    "birth_date": "Ngày sinh",
    "avatar_url": "Ảnh đại diện",
    "days": "Số ngày",
    "reset_token": "Mã phiên đặt lại mật khẩu",
    "id_token": "Mã định danh Google",
    "refresh_token": "Mã phiên làm việc",
    "topic": "Chủ đề",
}

def format_single_pydantic_error(error: dict[str, Any]) -> dict[str, str]:
    """
    Transforms a single Pydantic v2 error dictionary into a clean, frontend-friendly structure.
    Strips raw code prefixes ('Value error, ', 'Assertion failed, ') and localizes standard errors.
    """
    loc = error.get("loc", ())
    # Strip parameter source location (e.g. 'body', 'query', 'path', 'header', 'cookie')
    if len(loc) > 1 and loc[0] in ("body", "query", "path", "header", "cookie"):
        field_path = ".".join(str(p) for p in loc[1:])
        raw_field = str(loc[-1])
    elif len(loc) == 1 and loc[0] in ("body", "query", "path", "header", "cookie"):
        field_path = "general"
        raw_field = "general"
    elif loc:
        field_path = ".".join(str(p) for p in loc)
        raw_field = str(loc[-1])
    else:
        field_path = "general"
        raw_field = "general"

    field_display = FIELD_NAMES_VI.get(raw_field, raw_field)
    err_type = str(error.get("type", ""))
    raw_msg = str(error.get("msg", ""))
    ctx = error.get("ctx", {})

    # 1. Strip validator error prefixes
    if "Value error," in raw_msg:
        message = raw_msg.split("Value error,", 1)[-1].strip()
    elif "Assertion failed," in raw_msg:
        message = raw_msg.split("Assertion failed,", 1)[-1].strip()
    # 2. Translate common built-in Pydantic v2 error types
    elif err_type == "missing":
        message = f"Vui lòng nhập {field_display}."
    elif err_type == "string_too_short":
        min_len = ctx.get("min_length", "")
        message = f"{field_display} phải có ít nhất {min_len} ký tự."
    elif err_type == "string_too_long":
        max_len = ctx.get("max_length", "")
        message = f"{field_display} không được vượt quá {max_len} ký tự."
    elif err_type == "string_pattern_mismatch":
        if raw_field == "otp":
            message = "Mã xác thực OTP phải gồm đúng 6 chữ số."
        else:
            message = f"{field_display} chứa ký tự không hợp lệ."
    elif "email" in err_type or "email" in raw_msg.lower():
        message = "Địa chỉ email không đúng định dạng."
    elif err_type in ("int_parsing", "int_type", "int_from_number"):
        message = f"{field_display} phải là một số nguyên hợp lệ."
    elif err_type == "greater_than_equal":
        ge = ctx.get("ge", "")
        message = f"{field_display} phải lớn hơn hoặc bằng {ge}."
    elif err_type == "less_than_equal":
        le = ctx.get("le", "")
        message = f"{field_display} phải nhỏ hơn hoặc bằng {le}."
    elif err_type in ("date_parsing", "date_from_datetime_parsing"):
        message = f"{field_display} không đúng định dạng ngày (dd/mm/yyyy)."
    elif err_type == "json_invalid":
        message = "Dữ liệu JSON gửi lên không đúng định dạng."
    else:
        message = raw_msg or f"{field_display} không hợp lệ."

    return {
        "field": field_path,
        "message": message,
        "type": err_type,
    }

def build_validation_error_response(raw_errors: list[dict[str, Any]]) -> JSONResponse:
    """
    Constructs an enterprise-grade 422 JSON response containing:
    - success: False
    - message: Summary message for toast/alerts
    - errors: Key-value map of { field: message } for form field highlighting
    - detail: List of structured error items
    """
    formatted_errors = [format_single_pydantic_error(err) for err in raw_errors]
    
    # Create field-to-message mapping for frontend forms
    field_errors_map: dict[str, str] = {}
    for item in formatted_errors:
        field = item["field"]
        if field not in field_errors_map:
            field_errors_map[field] = item["message"]

    # Generate helpful summary message
    if len(formatted_errors) == 1:
        summary_message = formatted_errors[0]["message"]
    elif len(formatted_errors) > 1:
        summary_message = f"Có {len(formatted_errors)} trường dữ liệu không hợp lệ. Vui lòng kiểm tra lại."
    else:
        summary_message = "Dữ liệu gửi lên không hợp lệ."

    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "success": False,
            "message": summary_message,
            "errors": field_errors_map,
            "detail": formatted_errors,
        },
    )

def setup_exception_handlers(app: FastAPI) -> None:
    """
    Registers custom, production-grade exception handlers for:
    - RequestValidationError (422 - FastAPI input validation)
    - ValidationError (422 - Pydantic internal model validation)
    - RateLimitExceeded (429 - SlowAPI rate limiting)
    - RedisError (503 - Redis unavailable)
    """

    # 1. Custom 422 Handler for RequestValidationError (FastAPI inputs)
    @app.exception_handler(RequestValidationError)
    async def request_validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        return build_validation_error_response(exc.errors())

    # 2. Custom 422 Handler for Pydantic ValidationError (Internal model parsing)
    @app.exception_handler(ValidationError)
    async def pydantic_validation_handler(request: Request, exc: ValidationError) -> JSONResponse:
        return build_validation_error_response(exc.errors())

    # 3. Custom 429 Handler for Rate Limiting
    @app.exception_handler(RateLimitExceeded)
    async def rate_limit_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            content={
                "success": False,
                "message": RATE_LIMIT_EXCEEDED_MESSAGE,
                "detail": RATE_LIMIT_EXCEEDED_MESSAGE,
            },
        )

    # 4. Custom 503 Handler for Redis failures
    @app.exception_handler(RedisError)
    async def redis_error_handler(request: Request, exc: RedisError) -> JSONResponse:
        logger.exception("Redis failure on %s %s: %s", request.method, request.url.path, exc)
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "success": False,
                "message": SERVICE_UNAVAILABLE_MESSAGE,
                "detail": SERVICE_UNAVAILABLE_MESSAGE,
            },
        )
