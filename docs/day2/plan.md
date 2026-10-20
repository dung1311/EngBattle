# KẾ HOẠCH CHI TIẾT NGÀY 2: POSTGRESQL ASYNC, ALEMBIC & SECURE AUTH BACKEND

> **Thời lượng:** 2 tiếng (120 phút)
> **Mục tiêu:** Xây dựng tầng cơ sở dữ liệu bất đồng bộ với SQLAlchemy 2.0 Async Engine + Alembic Migrations; hiện thực hóa module bảo mật chuẩn Production (Bcrypt password hashing, JWT Access Token); xây dựng nhóm REST API Xác thực (Register, Login, Me, WS-Ticket) kèm Rate Limiting chống tấn công Brute-force.

---

## 📅 BẢNG PHÂN BỔ THỜI GIAN (TIMELINE 120 PHÚT)

| Chặng | Thời gian | Nội dung công việc chính | Kết quả đầu ra (Deliverables) |
| :---: | :---: | :--- | :--- |
| **Chặng 1** | 00 – 35m | SQLAlchemy 2.0 Models & Alembic Async Migrations | `app/models/user.py`, `migrations/`, lệnh `alembic upgrade head` |
| **Chặng 2** | 35 – 70m | Module Bảo mật (Bcrypt, JWT Token, Dependency Injection) | `app/core/security.py`, `get_current_user` dependency |
| **Chặng 3** | 70 – 100m | Pydantic Schemas & Auth REST APIs kèm Rate Limiting | `app/schemas/auth.py`, `app/api/auth.py`, `POST /ws-ticket` |
| **Chặng 4** | 100 – 120m | Kiểm thử toàn diện & Tiêu chuẩn nghiệm thu (DoD) | Test Register, Login, Me, 429 Rate Limit, Redis WS Ticket |

---

## 🛠️ CHI TIẾT TỪNG CHẶNG VÀ HƯỚNG DẪN THỰC HIỆN

### CHẶNG 1: SQLALCHEMY 2.0 MODELS & ALEMBIC ASYNC MIGRATIONS (00 – 35 PHÚT)

#### 1.1. Cài đặt các thư viện bổ sung
Đứng tại thư mục `backend/` với môi trường ảo Python đã kích hoạt:
```bash
pip install alembic bcrypt pyjwt slowapi uuid6
```

#### 1.2. Khởi tạo Base Model SQLAlchemy 2.0 (`backend/app/models/base.py`)
Sử dụng cú pháp hiện đại `DeclarativeBase` và `Mapped` với Type Annotations của SQLAlchemy 2.0:
```python
from datetime import datetime
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy import DateTime, func

class Base(DeclarativeBase):
    pass

class TimestampMixin:
    """Mixin tự động thêm thời gian tạo và cập nhật bản ghi"""
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False
    )
```

#### 1.3. Định nghĩa Data Model `User` (`backend/app/models/user.py`)
Tối ưu với **UUIDv7** (RFC 9562) làm Khóa chính và sẵn sàng cho cả **Đăng nhập Mật khẩu + Google OAuth**:
```python
import uuid
from uuid6 import uuid7
from sqlalchemy import String, Boolean
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.dialects.postgresql import UUID
from app.models.base import Base, TimestampMixin

class User(Base, TimestampMixin):
    __tablename__ = "users"

    # UUIDv7: Vừa bảo mật ngẫu nhiên, vừa sắp xếp theo thời gian (Time-sortable) tối ưu B-Tree index
    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid7
    )
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    username: Mapped[str] = mapped_column(String(50), unique=True, index=True, nullable=False)
    # Nullable=True vì tài khoản đăng ký qua Google OAuth không có mật khẩu
    hashed_password: Mapped[str | None] = mapped_column(String(255), nullable=True)
    full_name: Mapped[str] = mapped_column(String(100), nullable=False)

    # Google OAuth fields (Sẵn sàng tích hợp)
    google_id: Mapped[str | None] = mapped_column(String(100), unique=True, index=True, nullable=True)
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)

    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    @property
    def avatar_initials(self) -> str:
        """Tự động tính 2 chữ cái đầu nếu không có ảnh avatar_url (ví dụ: 'Minh Anh' -> 'MA')"""
        parts = self.full_name.strip().split()
        if not parts:
            return "U"
        if len(parts) == 1:
            return parts[0][:2].upper()
        return (parts[0][0] + parts[-1][0]).upper()
```

#### 1.4. Thiết lập Dependency `get_db` (`backend/app/core/database.py`)
Cấp phát phiên làm việc cơ sở dữ liệu bất đồng bộ (`AsyncSession`) theo chuẩn Context Manager:
```python
from typing import AsyncGenerator
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from app.core.config import settings

engine = create_async_engine(
    settings.database_url,
    pool_size=10,
    max_overflow=5,
    echo=settings.debug_mode
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False
)

async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
```

#### 1.5. Khởi tạo & Cấu hình Alembic Async Migrations
1. Đứng tại thư mục `backend/`, khởi tạo template async:
   ```bash
   alembic init -t async migrations
   ```
2. Cấu hình file `backend/migrations/env.py`:
   - Import `settings` và `Base.metadata`:
     ```python
     from app.core.config import settings
     from app.models.base import Base
     from app.models.user import User  # Bắt buộc import để metadata nhận diện bảng

     target_metadata = Base.metadata
     ```
   - Ghi đè URL kết nối bằng `settings.database_url`:
     ```python
     config.set_main_option("sqlalchemy.url", settings.database_url)
     ```
3. Tạo và thực thi Migration đầu tiên:
   ```bash
   alembic revision --autogenerate -m "create_users_table"
   alembic upgrade head
   ```

---

### CHẶNG 2: MODULE BẢO MẬT & XÁC THỰC (35 – 70 PHÚT)

#### 2.1. Cấu hình bảo mật trong `backend/app/core/config.py`
Thêm các biến bảo mật JWT:
```python
    secret_key: str = "engbattle_super_secret_jwt_key_for_development_minimum_32_chars"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24  # 1 ngày
```

#### 2.2. Xây dựng tiện ích bảo mật `backend/app/core/security.py`
Sử dụng thư viện `bcrypt` trực tiếp (tránh lỗi phụ thuộc `passlib` cũ với Python 3.12+):
```python
from datetime import datetime, timedelta, timezone
import bcrypt
import jwt
from app.core.config import settings

def hash_password(password: str) -> str:
    """Băm mật khẩu bằng thuật toán Bcrypt với Salt ngẫu nhiên"""
    pwd_bytes = password.encode('utf-8')
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(pwd_bytes, salt).decode('utf-8')

def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Kiểm tra mật khẩu nhập vào khớp với bản băm Bcrypt"""
    return bcrypt.checkpw(
        plain_password.encode('utf-8'),
        hashed_password.encode('utf-8')
    )

def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    """Tạo JSON Web Token (JWT) có chữ ký số và thời hạn sử dụng"""
    to_encode = data.copy()
    now = datetime.now(timezone.utc)
    expire = now + (expires_delta or timedelta(minutes=settings.access_token_expire_minutes))
    to_encode.update({"exp": expire, "iat": now})
    return jwt.encode(to_encode, settings.secret_key, algorithm=settings.jwt_algorithm)

def decode_access_token(token: str) -> dict | None:
    """Giải mã và xác minh tính toàn vẹn của JWT Token"""
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.jwt_algorithm])
        return payload
    except jwt.PyJWTError:
        return None
```

#### 2.3. Dependency Injection `get_current_user` (`backend/app/core/deps.py`)
Bảo vệ các API yêu cầu đăng nhập bằng Bearer Token:
```python
import uuid
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.database import get_db
from app.core.security import decode_access_token
from app.models.user import User

security_scheme = HTTPBearer()

async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security_scheme),
    db: AsyncSession = Depends(get_db)
) -> User:
    token = credentials.credentials
    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token không hợp lệ hoặc đã hết hạn",
            headers={"WWW-Authenticate": "Bearer"}
        )

    try:
        user_uuid = uuid.UUID(str(payload["sub"]))
    except (ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Định dạng User ID trong token không hợp lệ",
            headers={"WWW-Authenticate": "Bearer"}
        )

    stmt = select(User).where(User.id == user_uuid)
    result = await db.execute(stmt)
    user = result.scalar_one_or_none()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Tài khoản không tồn tại trên hệ thống"
        )
    return user
```

---

### CHẶNG 3: PYDANTIC SCHEMAS & AUTH REST APIS KÈM RATE LIMITING (70 – 100 PHÚT)

#### 3.1. Schemas dữ liệu `backend/app/schemas/auth.py`
Xác thực chặt chẽ đầu vào bằng Pydantic v2:
```python
import uuid
from datetime import datetime
from pydantic import BaseModel, EmailStr, Field

class UserRegisterRequest(BaseModel):
    email: EmailStr
    username: str = Field(min_length=3, max_length=30, pattern=r"^[a-zA-Z0-9_]+$")
    password: str = Field(min_length=6, max_length=100)
    full_name: str = Field(min_length=2, max_length=50)

class UserLoginRequest(BaseModel):
    username: str
    password: str

class UserResponse(BaseModel):
    id: uuid.UUID
    email: str
    username: str
    full_name: str
    avatar_initials: str
    avatar_url: str | None = None
    created_at: datetime

    class Config:
        from_attributes = True

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse

class WSTicketResponse(BaseModel):
    ticket: str
```

#### 3.2. Cấu hình Rate Limiter (`backend/app/core/limiter.py`)
Ngăn chặn Brute-force mật khẩu bằng `slowapi`:
```python
from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)
```

#### 3.3. Xây dựng Router Xác thực `backend/app/api/auth.py`
Bao gồm 4 endpoints chuẩn:
1. `POST /api/auth/register` (Giới hạn: 5 lần/phút/IP)
   - Kiểm tra trùng lặp email và username.
   - Tự động sinh `avatar_initials` từ `full_name` (ví dụ: "Minh Anh" $\rightarrow$ "MA").
   - Băm mật khẩu và lưu vào database.
2. `POST /api/auth/login` (Giới hạn: 10 lần/phút/IP)
   - Kiểm tra username và so sánh mật khẩu Bcrypt.
   - Tạo Access Token và trả về thông tin user.
3. `GET /api/auth/me` (Protected Bearer Token)
   - Trả về hồ sơ người dùng đang đăng nhập.
4. `POST /api/auth/ws-ticket` (Protected Bearer Token)
   - Sinh token ngẫu nhiên bảo mật cao `secrets.token_urlsafe(32)`.
   - Lưu vào Redis key `ws_ticket:{ticket}` với TTL 30 giây:
     ```python
     await redis.setex(f"ws_ticket:{ticket}", 30, str(current_user.id))
     ```

#### 3.4. Đăng ký Router và Exception Handler trong `backend/app/main.py`
- Tích hợp `limiter` vào FastAPI application.
- Đăng ký exception handler cho `RateLimitExceeded` (trả về mã 429).
- Mount `auth_router` với tiền tố `/api/auth`.

---

### CHẶNG 4: KIỂM THỬ TOÀN DIỆN & TIÊU CHUẨN NGHIỆM THU (100 – 120 PHÚT)

#### 4.1. Kịch bản kiểm thử (Test Matrix)
1. **Kiểm tra Migration Cơ sở dữ liệu:**
   - Kết nối vào Postgres container:
     ```bash
     docker exec -it engbattle_postgres psql -U engbattle -d engbattle -c "\d users"
     ```
   - Xác nhận bảng `users` có đầy đủ các cột và index cho `email`, `username`.
2. **Kiểm tra API Đăng ký (`POST /api/auth/register`):**
   - Đăng ký tài khoản `minhanh` $\rightarrow$ Nhận mã `201 Created` và `avatar_initials = "MA"`.
   - Thử đăng ký lại cùng email hoặc username $\rightarrow$ Nhận mã `400 Bad Request` ("Username hoặc Email đã tồn tại").
3. **Kiểm tra API Đăng nhập (`POST /api/auth/login`):**
   - Đăng nhập đúng $\rightarrow$ Nhận `access_token` hợp lệ.
   - Đăng nhập sai mật khẩu $\rightarrow$ Nhận mã `401 Unauthorized`.
4. **Kiểm tra API Hồ sơ (`GET /api/auth/me`):**
   - Gửi header `Authorization: Bearer <token>` $\rightarrow$ Nhận thông tin user.
   - Gửi token giả hoặc bỏ header $\rightarrow$ Nhận mã `401 Unauthorized`.
5. **Kiểm tra Rate Limiting (Chống Brute-force):**
   - Gửi liên tiếp 15 request login trong vòng 10 giây $\rightarrow$ Từ request thứ 11 trả về mã lỗi `429 Too Many Requests`.
6. **Kiểm tra Redis WebSocket Ticket (`POST /api/auth/ws-ticket`):**
   - Gọi API lấy ticket $\rightarrow$ Nhận chuỗi ticket.
   - Kiểm tra trong Redis:
     ```bash
     docker exec -it engbattle_redis redis-cli keys "ws_ticket:*"
     ```
   - Đợi 30 giây sau kiểm tra lại $\rightarrow$ Key tự động biến mất hoàn toàn.

---

## 🧠 TỪ KHÓA CHUYÊN NGÀNH CẦN NẮM (KEY CONCEPTS)

1. **Alembic Database Migration:** Công cụ kiểm soát phiên bản cấu trúc cơ sở dữ liệu bằng mã nguồn (tương tự như Git cho code). Giúp dễ dàng nâng cấp (upgrade) hoặc hạ cấp (downgrade) schema cơ sở dữ liệu trên môi trường production mà không làm mất dữ liệu.
2. **Bcrypt Salted Hashing:** Thuật toán băm mật khẩu một chiều được thiết kế có độ trễ tính toán (`work factor/rounds=12`) kèm chuỗi muối (Salt) ngẫu nhiên để chống lại các cuộc tấn công Rainbow Table và phần cứng GPU chuyên dụng.
3. **JSON Web Token (JWT) Stateless Auth:** Phương thức xác thực không lưu trạng thái trên server. Mọi thông tin định danh người dùng được mã hóa và ký số bên trong token, giúp ứng dụng dễ dàng mở rộng nhiều máy chủ backend mà không cần đồng bộ session.
4. **Ticket-based WebSocket Authentication:** Giao thức WebSocket chuẩn không hỗ trợ gửi Custom Headers (như `Authorization: Bearer`) khi bắt đầu handshake từ trình duyệt. Thay vì truyền JWT trực tiếp trên URL gây rò rỉ log, ta sinh một "chiếc vé" dùng một lần (Ticket) lưu trong Redis có TTL cực ngắn (30s) để xác thực kết nối socket.
5. **SlowAPI & Rate Limiting (Token Bucket / Sliding Window):** Kỹ thuật giới hạn tần suất request từ một địa chỉ IP nhằm bảo vệ máy chủ khỏi các cuộc tấn công từ chối dịch vụ (DoS) và đoán mật khẩu hàng loạt (Brute-force).

---

## ✅ TIÊU CHÍ NGHIỆM THU NGÀY 2 (DEFINITION OF DONE)

Khi hết 2 tiếng, Ngày 2 chỉ được tính là hoàn thành khi:
1. Lệnh `alembic upgrade head` chạy thành công không có lỗi, tạo bảng `users` trong PostgreSQL.
2. Mở Swagger UI tại `http://localhost:8080/docs` hiển thị đủ nhóm API `Authentication` gồm:
   - `POST /api/auth/register`
   - `POST /api/auth/login`
   - `GET /api/auth/me`
   - `POST /api/auth/ws-ticket`
3. Thực hiện đăng ký tài khoản mới và đăng nhập lấy được JWT token thành công.
4. Gửi request thứ 11 trong 1 phút tới `/api/auth/login` bị chặn với HTTP `429 Too Many Requests`.
5. Tạo `ws-ticket` thành công, kiểm tra key tồn tại trong Redis và tự hủy sau 30 giây.
