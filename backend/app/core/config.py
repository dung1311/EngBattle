from urllib.parse import quote_plus
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import computed_field

class Settings(BaseSettings):
    app_name: str = "EngBattle"
    app_port: int = 8080
    app_environment: str = "DEVELOPMENT"
    debug_mode: bool = True

    # Postgres
    postgres_host: str = "localhost"
    postgres_port: int = 5432
    postgres_user: str = "engbattle"
    postgres_password: str = "engbattle@123"
    postgres_db: str = "engbattle"

    # Redis
    redis_host: str = "localhost"
    redis_port: int = 6379
    redis_db: int = 0

    # URL
    @computed_field
    @property
    def database_url(self) -> str:
        pwd = quote_plus(self.postgres_password)
        return (
            f"postgresql+asyncpg://{self.postgres_user}:{pwd}"
            f"@{self.postgres_host}:{self.postgres_port}/{self.postgres_db}"
        )

    @computed_field
    @property
    def redis_url(self) -> str:
        return f"redis://{self.redis_host}:{self.redis_port}/{self.redis_db}"

    # CORS Whitelist
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://localhost:3000",
        "http://127.0.0.1:5173",
        "https://engbattle.site",
        "https://www.engbattle.site",
    ]

    # JWT
    jwt_algorithm: str = "HS256"
    jwt_secret_key: str = "engbattle_jwt_secret_key_production_grade_secure_256bits!"
    jwt_access_token_expired_minutes: int = 30
    jwt_refresh_token_expired_days: int = 7
    jwt_password_reset_token_expired_minutes: int = 15

    # OTP
    otp_expired_minutes: int = 5
    otp_resend_cooldown_seconds: int = 60

    # SMTP Email Settings
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from_email: str = "no-reply@engbattle"
    smtp_from_name: str = "EngBattle"
    smtp_use_tls: bool = True

    # Google OAuth
    google_client_id: str = ""

    # Cloudinary
    cloudinary_cloud_name: str = ""
    cloudinary_api_key: str = ""
    cloudinary_api_secret: str = ""
    cloudinary_folder: str = "EngBattle"

    # VietQR Payment
    vietqr_client_id: str = ""
    vietqr_api_key: str = ""
    vietqr_bank_bin: str = ""
    vietqr_bank_name: str = ""
    vietqr_account_no: str = ""
    vietqr_account_name: str = ""
    vietqr_template: str = "compact2"

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore"
    )

settings = Settings()
