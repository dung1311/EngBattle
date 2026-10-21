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

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore"
    )

    # JWT
    jwt_algorithm: str = "HS256"
    jwt_secret_key: str = "Dungdepzai1!"
    jwt_access_token_expired_minutes: int = 1440

settings = Settings()
