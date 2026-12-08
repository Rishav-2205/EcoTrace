import hashlib
import mimetypes
import re
import uuid
from pathlib import Path
from fastapi import HTTPException, status
from app.config import settings

MIME_MAP = {
    "pdf": "application/pdf",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "csv": "text/csv",
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
}


def sanitize_filename(raw_name: str) -> str:
    base = Path(raw_name).name.strip()
    if not base:
        return "document"
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", base)
    return cleaned[:180] or "document"


def extract_extension(filename: str) -> str:
    ext = Path(filename).suffix.lower().lstrip(".")
    if ext not in settings.allowed_extensions:
        allowed = ", ".join(e.upper() for e in settings.allowed_extensions)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file format '.{ext or 'unknown'}'. Allowed formats: {allowed}.",
        )
    return ext


def resolve_mime_type(ext: str, provided_mime: str | None) -> str:
    if ext in MIME_MAP:
        return MIME_MAP[ext]
    if provided_mime:
        return provided_mime
    guessed, _ = mimetypes.guess_type(f"file.{ext}")
    return guessed or "application/octet-stream"


def validate_and_hash_bytes(content: bytes, ext: str) -> str:
    size = len(content)
    if size == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty (0 bytes).",
        )
    if size > settings.max_upload_bytes:
        max_mb = settings.max_upload_bytes // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the maximum allowed size of {max_mb} MB.",
        )

    # Lightweight signature check to reject obvious spoofing of binary image/PDF formats
    if ext == "pdf" and not content.lstrip()[:5].startswith(b"%PDF-"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid PDF file header.",
        )
    if ext == "png" and not content.startswith(b"\x89PNG\r\n\x1a\n"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid PNG file header.",
        )
    if ext in ("jpg", "jpeg") and not content.startswith(b"\xff\xd8\xff"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid JPEG file header.",
        )

    return hashlib.sha256(content).hexdigest()


class LocalFileStorage:
    def __init__(self, base_dir: Path) -> None:
        self.base_dir = base_dir.resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def _safe_path(self, storage_key: str) -> Path:
        target = (self.base_dir / storage_key).resolve()
        try:
            target.relative_to(self.base_dir)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid storage key path.",
            ) from exc
        return target

    def save(self, original_filename: str, content: bytes) -> str:
        safe_name = sanitize_filename(original_filename)
        storage_key = f"{uuid.uuid4().hex}_{safe_name}"
        target = self._safe_path(storage_key)
        target.write_bytes(content)
        return storage_key

    def read_path(self, storage_key: str) -> Path:
        target = self._safe_path(storage_key)
        if not target.exists() or not target.is_file():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Stored document file not found on disk.",
            )
        return target

    def delete(self, storage_key: str) -> None:
        target = self._safe_path(storage_key)
        if target.exists() and target.is_file():
            target.unlink()


storage = LocalFileStorage(settings.storage_dir)
