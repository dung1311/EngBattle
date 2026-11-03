from urllib.parse import quote_plus
from cryptography.fernet import Fernet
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
    settings_encryption_key: str = ""
    refresh_token_reuse_grace_seconds: int = 30

    # OTP
    otp_expired_minutes: int = 5
    otp_resend_cooldown_seconds: int = 60
    otp_max_failed_attempts: int = 5
    otp_max_issues_per_window: int = 5
    otp_issue_window_seconds: int = 3600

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
    cloudinary_upload_api_base_url: str = "https://api.cloudinary.com/v1_1"
    cloudinary_delivery_base_url: str = "https://res.cloudinary.com"

    # Writing
    writing_image_subfolder: str = "writing"
    writing_image_allowed_formats: str = "jpg,png,webp"
    writing_image_max_bytes: int = 5242880
    writing_ielts_test_duration_minutes: int = 60
    writing_toeic_test_duration_minutes: int = 60
    writing_ielts_target_levels: list[str] = ["5.5", "6.5", "7.5"]
    writing_toeic_target_levels: list[str] = ["140", "170", "200"]
    writing_image_fetch_timeout_seconds: float = 15.0
    writing_task_recommended_minutes: dict[str, int] = {
        "ielts_task1": 20,
        "ielts_task2": 40,
        "toeic_picture_sentence": 8,
        "toeic_email": 10,
        "toeic_opinion": 30,
    }
    writing_task_min_words: dict[str, int] = {
        "ielts_task1": 150,
        "ielts_task2": 250,
        "toeic_opinion": 300,
    }
    writing_sample_word_ranges: dict[str, tuple[int, int]] = {
        "ielts_task1": (170, 220),
        "ielts_task2": (270, 330),
        "toeic_picture_sentence": (6, 25),
        "toeic_email": (80, 150),
        "toeic_opinion": (300, 360),
    }
    writing_guide_max_attempts: int = 3
    writing_submit_grace_seconds: int = 30
    writing_learner_page_size_max: int = 50
    writing_evaluation_job_timeout_seconds: int = 900
    writing_evaluation_lock_ttl_seconds: int = 960
    writing_reveal_lock_ttl_seconds: int = 660
    writing_guide_lock_ttl_seconds: int = 660
    writing_guide_lock_wait_seconds: int = 100
    writing_guide_lock_poll_seconds: float = 2.0
    writing_evaluation_retry_delay_seconds: int = 30
    writing_grading_concurrency: int = 4
    writing_draft_feedback_min_words: int = 20
    writing_toeic_level_rules: list[dict[str, int]] = [
        {"min_score": 200, "max_score": 200, "picture_min": 15, "email_min": 8, "opinion_min": 5, "raw_min": 0},
        {"min_score": 170, "max_score": 190, "picture_min": 13, "email_min": 7, "opinion_min": 4, "raw_min": 0},
        {"min_score": 140, "max_score": 160, "picture_min": 12, "email_min": 6, "opinion_min": 3, "raw_min": 0},
        {"min_score": 110, "max_score": 130, "picture_min": 10, "email_min": 4, "opinion_min": 2, "raw_min": 0},
        {"min_score": 90, "max_score": 100, "picture_min": 9, "email_min": 4, "opinion_min": 0, "raw_min": 0},
        {"min_score": 70, "max_score": 80, "picture_min": 7, "email_min": 0, "opinion_min": 0, "raw_min": 0},
        {"min_score": 50, "max_score": 60, "picture_min": 4, "email_min": 0, "opinion_min": 0, "raw_min": 0},
        {"min_score": 40, "max_score": 40, "picture_min": 0, "email_min": 0, "opinion_min": 0, "raw_min": 3},
        {"min_score": 0, "max_score": 30, "picture_min": 0, "email_min": 0, "opinion_min": 0, "raw_min": 0},
    ]

    # Rate Limits
    rate_limit_create_order: str = "10/minute"
    rate_limit_ai_generate_room: str = "5/minute"
    rate_limit_ai_writing_guide: str = "10/minute"
    rate_limit_ai_task_poll: str = "120/minute"
    rate_limit_writing_learner_guide: str = "10/minute"
    rate_limit_writing_regrade: str = "3/minute"
    rate_limit_writing_draft_feedback: str = "10/minute"
    rate_limit_writing_reveal: str = "10/minute"
    rate_limit_join_room: str = "10/minute"
    rate_limit_login: str = "10/minute"
    rate_limit_register: str = "5/minute"
    rate_limit_resend_otp: str = "3/minute"
    rate_limit_refresh_token: str = "30/minute"
    rate_limit_password_reset: str = "5/minute"

    # Payments
    payment_order_expire_minutes: int = 15
    plan_settings_cache_ttl_seconds: int = 300

    # Rooms
    room_heartbeat_ttl_seconds: int = 120
    battle_abandon_grace_seconds: int = 300

    # Database Pool
    db_pool_size: int = 10
    db_max_overflow: int = 5
    db_pool_timeout_seconds: int = 30

    # Avatars
    avatar_url_prefix: str = "https://res.cloudinary.com/dxjwzkk8j/image/upload/"

    # Admin
    admin_max_page_size: int = 100

    # Battle & Evaluation Timing
    battle_grace_period_seconds: int = 5
    evaluation_max_attempts: int = 3
    evaluation_job_timeout_seconds: int = 600
    evaluation_lock_ttl_seconds: int = 660
    ai_task_ttl_seconds: int = 3600
    ai_task_job_timeout_seconds: int = 600
    worker_max_jobs: int = 20
    stale_room_cron_interval_seconds: int = 180

    # Gemini Transient Error Retry
    gemini_transient_max_retries: int = 3
    gemini_backoff_base_seconds: float = 1.0
    gemini_backoff_max_seconds: float = 8.0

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
            if not self.smtp_user or not self.smtp_password:
                raise ValueError("smtp_user and smtp_password are required in PRODUCTION environment.")
            if not self.settings_encryption_key:
                raise ValueError("settings_encryption_key is required in PRODUCTION environment.")
        if self.settings_encryption_key:
            try:
                Fernet(self.settings_encryption_key.encode("ascii"))
            except (ValueError, UnicodeEncodeError) as exc:
                raise ValueError("settings_encryption_key must be a urlsafe base64-encoded 32-byte Fernet key.") from exc
        return self

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore"
    )

settings = Settings()
