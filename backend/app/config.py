from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "sqlite:///./ecotrace.db"
    storage_dir: Path = Path("./storage/documents")
    max_upload_bytes: int = 25 * 1024 * 1024  # 25 MB
    allowed_extensions: tuple[str, ...] = ("pdf", "xlsx", "csv", "png", "jpg", "jpeg")
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
    )

    # Server-only Google Cloud Document AI configuration
    google_application_credentials: str | None = None
    docai_project_id: str = ""
    docai_location: str = "us"
    docai_processor_id: str = ""
    docai_processor_version: str = ""
    docai_timeout_seconds: float = 45.0

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def docai_configured(self) -> bool:
        return bool(self.docai_project_id.strip() and self.docai_processor_id.strip())


settings = Settings()
