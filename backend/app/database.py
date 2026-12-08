from collections.abc import Generator
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from app.config import settings

connect_args = (
    {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
)

engine = create_engine(settings.database_url, connect_args=connect_args, future=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    pass


def ensure_schema_extensions(target_engine: Engine) -> None:
    """Safely add new extraction columns to existing databases without wiping data."""
    inspector = inspect(target_engine)
    migrations: dict[str, list[tuple[str, str]]] = {
        "extraction_records": [
            ("provider_version", "VARCHAR(120) NOT NULL DEFAULT '1.0.0'"),
            ("file_hash_sha256", "VARCHAR(64)"),
            ("error_message", "TEXT"),
            ("pages_json", "TEXT NOT NULL DEFAULT '[]'"),
            ("summary_json", "TEXT NOT NULL DEFAULT '{}'"),
        ],
        "extracted_fields": [
            ("data_type", "VARCHAR(32) NOT NULL DEFAULT 'string'"),
            ("normalized_value", "TEXT"),
            ("source_reference", "VARCHAR(120) NOT NULL DEFAULT 'Page 1'"),
            ("provider", "VARCHAR(120) NOT NULL DEFAULT 'Google Cloud Document AI'"),
            ("provider_version", "VARCHAR(120) NOT NULL DEFAULT '1.0.0'"),
            ("extracted_at", "VARCHAR(64) NOT NULL DEFAULT ''"),
            ("component_mapping_status", "VARCHAR(32) NOT NULL DEFAULT 'MAPPED'"),
            ("validation_issues_json", "TEXT NOT NULL DEFAULT '[]'"),
            ("audit_history_json", "TEXT NOT NULL DEFAULT '[]'"),
        ],
    }

    with target_engine.begin() as conn:
        for table_name, columns in migrations.items():
            if not inspector.has_table(table_name):
                continue
            existing = {col["name"] for col in inspector.get_columns(table_name)}
            for col_name, col_def in columns:
                if col_name not in existing:
                    conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}"))


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
