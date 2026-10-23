import logging
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded

from app.core.config import settings
from app.core.limiter import limiter
from app.api import health_router, auth_router

logger = logging.getLogger("engbattle")

app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    docs_url="/docs" if settings.debug_mode else None,
    redoc_url="/redoc" if settings.debug_mode else None,
    openapi_url="/openapi.json" if settings.debug_mode else None,
)

app.state.limiter = limiter

# 1. User-friendly Rate Limit Exceeded Handler (429)
@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    return JSONResponse(
        status_code=429,
        content={"detail": "Bạn đã gửi yêu cầu quá nhanh. Vui lòng đợi trong giây lát rồi thử lại."},
    )

# 2. User-friendly Request Validation Error Handler (422)
FIELD_NAMES_VI = {
    "username": "Tên đăng nhập",
    "email": "Địa chỉ email",
    "password": "Mật khẩu",
    "new_password": "Mật khẩu mới",
    "otp": "Mã OTP",
    "display_name": "Tên hiển thị",
    "gender": "Giới tính",
    "birth_date": "Ngày sinh",
    "avatar_url": "Ảnh đại diện",
}

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    errors = exc.errors()
    if not errors:
        return JSONResponse(status_code=422, content={"detail": "Dữ liệu nhập vào không hợp lệ."})

    first = errors[0]
    loc = first.get("loc", [])
    raw_field = str(loc[-1]) if loc else ""
    field_display = FIELD_NAMES_VI.get(raw_field, raw_field)
    msg = str(first.get("msg", ""))

    # Strip custom validator prefixes
    if "Value error," in msg:
        clean_msg = msg.split("Value error,", 1)[-1].strip()
    elif "Assertion failed," in msg:
        clean_msg = msg.split("Assertion failed,", 1)[-1].strip()
    else:
        err_type = str(first.get("type", ""))
        if err_type == "missing":
            clean_msg = f"Vui lòng nhập {field_display}."
        elif err_type == "string_too_short":
            min_len = first.get("ctx", {}).get("min_length", "")
            clean_msg = f"{field_display} phải có ít nhất {min_len} ký tự."
        elif err_type == "string_too_long":
            max_len = first.get("ctx", {}).get("max_length", "")
            clean_msg = f"{field_display} không được vượt quá {max_len} ký tự."
        elif "email" in err_type or "email" in msg.lower():
            clean_msg = "Địa chỉ email không đúng định dạng."
        else:
            clean_msg = msg or "Dữ liệu nhập vào không hợp lệ."

    return JSONResponse(status_code=422, content={"detail": clean_msg})

# 3. Safe Global Exception Handler for Unhandled Exceptions (500)
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception(f"Unhandled exception on {request.method} {request.url.path}: {exc}")
    return JSONResponse(
        status_code=500,
        content={"detail": "Hệ thống đang bận hoặc gặp sự cố gián đoạn. Vui lòng thử lại sau giây lát."},
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(auth_router, prefix="/api")
