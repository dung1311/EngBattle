from urllib.parse import quote_plus
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import computed_field, model_validator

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
    otp_max_failed_attempts: int = 5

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

    # Rate Limits
    rate_limit_create_order: str = "10/minute"
    rate_limit_ai_generate_room: str = "5/minute"

    # Battle & Evaluation Timing
    battle_grace_period_seconds: int = 5
    evaluation_max_attempts: int = 3
    evaluation_job_timeout_seconds: int = 180
    evaluation_lock_ttl_seconds: int = 200
    stale_room_cron_interval_seconds: int = 180

    @model_validator(mode="after")
    def validate_production_settings(self) -> "Settings":
        """
        Validates security credentials and environment flags when running in production.
        """
        if self.app_environment.upper() == "PRODUCTION":
            if self.debug_mode:
                raise ValueError("debug_mode must be False in PRODUCTION environment.")
            if self.postgres_password in ("engbattle@123", "replace_with_strong_production_password", ""):
                raise ValueError("Default or placeholder postgres_password is not allowed in PRODUCTION environment.")
            if (
                self.jwt_secret_key in (
                    "engbattle_jwt_secret_key_production_grade_secure_256bits!",
                    "replace_with_a_secure_random_256bit_hex_or_string",
                )
                or len(self.jwt_secret_key) < 32
            ):
                raise ValueError("A secure jwt_secret_key of at least 32 characters is required in PRODUCTION environment.")
            for origin in self.cors_origins:
                if "localhost" in origin.lower() or "127.0.0.1" in origin:
                    raise ValueError(f"Insecure CORS origin '{origin}' is not permitted in PRODUCTION environment.")
        return self

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore"
    )

settings = Settings()
