from functools import lru_cache

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "PlateRoute"
    environment: str = "development"
    secret_key: str = "dev-secret-change-me"
    access_token_expire_minutes: int = 60 * 12
    refresh_token_expire_days: int = 14
    api_prefix: str = "/api/v1"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000,http://localhost:8081,http://127.0.0.1:8081"

    database_url: str = "postgresql+psycopg2://foodapp:foodapp@localhost:5432/foodapp"
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = "redis://localhost:6379/1"
    celery_result_backend: str = "redis://localhost:6379/2"

    upload_dir: str = "./uploads"
    public_base_url: str = "http://localhost:8000"
    frontend_url: str = "http://localhost:3000"

    # Razorpay — empty means labeled local/dev fallback
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""

    # Google
    google_client_id: str = ""
    google_maps_api_key: str = ""

    # Firebase Cloud Messaging
    fcm_credentials_json: str = ""
    fcm_project_id: str = ""

    # SMTP
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "noreply@example.com"
    smtp_tls: bool = True

    # OTP SMS (optional). Empty uses labeled local/dev fallback.
    sms_provider: str = ""
    sms_api_key: str = ""

    local_dev_fallback: bool = True
    seed_on_startup: bool = False
    inline_jobs: bool = False

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        if not isinstance(value, str):
            return value
        if value.startswith("postgres://"):
            value = "postgresql://" + value[len("postgres://") :]
        if value.startswith("postgresql://") and "+psycopg2" not in value.split("://", 1)[0]:
            value = "postgresql+psycopg2://" + value[len("postgresql://") :]
        return value

    @model_validator(mode="after")
    def reuse_redis_for_celery(self):
        remote_redis = bool(self.redis_url) and not self.redis_url.startswith("redis://localhost")
        if remote_redis and self.celery_broker_url.startswith("redis://localhost"):
            self.celery_broker_url = self.redis_url
        if remote_redis and self.celery_result_backend.startswith("redis://localhost"):
            self.celery_result_backend = self.redis_url
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def razorpay_enabled(self) -> bool:
        return bool(self.razorpay_key_id and self.razorpay_key_secret)

    @property
    def google_login_enabled(self) -> bool:
        return bool(self.google_client_id)

    @property
    def maps_enabled(self) -> bool:
        return bool(self.google_maps_api_key)

    @property
    def fcm_enabled(self) -> bool:
        return bool(self.fcm_credentials_json or self.fcm_project_id)

    @property
    def smtp_enabled(self) -> bool:
        return bool(self.smtp_host)

    @property
    def sms_enabled(self) -> bool:
        return bool(self.sms_provider and self.sms_api_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
