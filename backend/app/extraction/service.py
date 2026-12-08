from __future__ import annotations

import json
import uuid
from typing import Any

from fastapi import BackgroundTasks
from sqlalchemy import delete, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.database import SessionLocal
from app.extraction.extractor import ComponentDef, extract_packaging_facts
from app.extraction.provider import ProviderProcessingError, get_extraction_provider
from app.models import (
    EvidenceDocumentModel,
    ExtractedFieldModel,
    ExtractionRecordModel,
    ProductModel,
    utcnow_iso,
)
from app.storage import LocalFileStorage, storage as default_storage


def compute_extraction_summary(ext: ExtractionRecordModel) -> dict[str, Any]:
    existing_summary: dict[str, Any] = {}
    if ext.summary_json:
        try:
            existing_summary = json.loads(ext.summary_json)
        except json.JSONDecodeError:
            existing_summary = {}

    fields = ext.fields
    review_required = sum(
        1 for f in fields if f.verification_status in ("PENDING_REVIEW", "FLAGGED")
    )
    verified = sum(1 for f in fields if f.verification_status == "VERIFIED")
    edited = sum(1 for f in fields if f.verification_status == "EDITED")
    rejected = sum(1 for f in fields if f.verification_status == "REJECTED")

    validation_issues = 0
    conflicts = 0
    for f in fields:
        try:
            issues = json.loads(f.validation_issues_json or "[]")
        except json.JSONDecodeError:
            issues = []
        validation_issues += len(issues)
        conflicts += sum(1 for issue in issues if issue.get("code") == "CONFLICTING_VALUE")

    return {
        "totalFacts": len(fields),
        "reviewRequiredCount": review_required,
        "verifiedCount": verified,
        "editedCount": edited,
        "rejectedCount": rejected,
        "conflictCount": conflicts,
        "validationIssueCount": validation_issues,
        "missingFields": existing_summary.get("missingFields", []),
        "ocrUsed": existing_summary.get("ocrUsed", False),
    }


def derive_extraction_record_status(ext: ExtractionRecordModel, doc_processing_status: str) -> str:
    if doc_processing_status in ("QUEUED", "EXTRACTING"):
        return "QUEUED"
    if doc_processing_status == "FAILED":
        return "FAILED"
    fields = ext.fields
    if not fields:
        return "PENDING_REVIEW"
    statuses = {f.verification_status for f in fields}
    if "FLAGGED" in statuses:
        return "NEEDS_CORRECTION"
    if all(s in ("VERIFIED", "REJECTED") for s in statuses):
        return "VERIFIED"
    if any(s in ("VERIFIED", "EDITED", "REJECTED") for s in statuses):
        return "IN_REVIEW"
    return "PENDING_REVIEW"


def run_extraction_job(
    document_id: str,
    extraction_id: str,
    db_bind: Engine | None = None,
    file_storage: LocalFileStorage | None = None,
) -> None:
    """
    Background worker that reads the stored original document via the configured
    ExtractionProvider (Google Cloud Document AI when configured, or local OCR/tabular parser),
    maps facts strictly to product components, runs extraction-level validation,
    and saves traceable ExtractedFieldModel rows without fabricating any values.
    """
    active_storage = file_storage or default_storage
    session_factory = (
        sessionmaker(autocommit=False, autoflush=False, bind=db_bind, future=True)
        if db_bind is not None
        else SessionLocal
    )
    db = session_factory()
    try:
        doc = db.get(EvidenceDocumentModel, document_id)
        ext = db.get(ExtractionRecordModel, extraction_id)
        if doc is None or ext is None:
            return

        doc.processing_status = "EXTRACTING"
        ext.status = "QUEUED"
        ext.error_message = None
        db.commit()

        product = db.get(ProductModel, doc.product_id)
        components = [
            ComponentDef(
                id=c.id,
                name=c.name,
                component_type=c.component_type,
                material=c.material,
            )
            for c in (product.components if product else [])
        ]

        # Collect existing facts across OTHER documents for the same product to detect cross-doc conflicts
        other_rows = db.execute(
            select(ExtractedFieldModel, ExtractionRecordModel)
            .join(
                ExtractionRecordModel,
                ExtractedFieldModel.extraction_id == ExtractionRecordModel.id,
            )
            .where(
                ExtractionRecordModel.product_id == doc.product_id,
                ExtractionRecordModel.document_id != doc.id,
            )
        ).all()
        existing_product_facts = [
            {
                "component_name": f.component_name,
                "field_name": f.field_name,
                "value": f.normalized_value or f.current_value,
                "display_value": f.current_value,
                "document_name": parent_ext.document_name,
                "verification_status": f.verification_status,
            }
            for f, parent_ext in other_rows
        ]

        file_path = active_storage.read_path(doc.storage_key)
        provider = get_extraction_provider()
        if not provider.supports_format(doc.file_extension):
            raise ProviderProcessingError(
                f"Extraction provider does not support '.{doc.file_extension}' files."
            )

        read_result = provider.process_document(
            file_path=file_path,
            ext=doc.file_extension.lower(),
            mime_type=doc.mime_type,
            timeout_seconds=settings.docai_timeout_seconds,
        )

        outcome = extract_packaging_facts(
            read_result=read_result,
            components=components,
            existing_product_facts=existing_product_facts,
        )

        now_ts = utcnow_iso()
        # Prevent duplicate facts on retry by clearing prior rows for this extraction
        db.execute(
            delete(ExtractedFieldModel).where(ExtractedFieldModel.extraction_id == ext.id)
        )

        for draft in outcome.facts:
            db.add(
                ExtractedFieldModel(
                    id=draft.id,
                    extraction_id=ext.id,
                    component_name=draft.component_name,
                    field_name=draft.field_name,
                    field_label=draft.field_label,
                    data_type=draft.data_type,
                    original_extracted_value=draft.original_extracted_value,
                    normalized_value=draft.normalized_value,
                    current_value=draft.current_value,
                    unit=draft.unit,
                    confidence_score=draft.confidence_score,
                    page_number=draft.page_number,
                    source_reference=draft.source_reference,
                    source_snippet=draft.source_snippet,
                    provider=read_result.provider_name,
                    provider_version=read_result.provider_version,
                    extracted_at=now_ts,
                    component_mapping_status=draft.component_mapping_status,
                    validation_issues_json=json.dumps([i.to_dict() for i in draft.validation_issues]),
                    audit_history_json=json.dumps(
                        [
                            {
                                "action": "EXTRACTED",
                                "status": draft.verification_status,
                                "previousValue": None,
                                "newValue": draft.current_value,
                                "actor": f"{read_result.provider_name} ({read_result.provider_version})",
                                "note": None,
                                "timestamp": now_ts,
                            }
                        ]
                    ),
                    verification_status=draft.verification_status,
                )
            )

        ext.provider = read_result.provider_name
        ext.provider_version = read_result.provider_version
        ext.extracted_at = now_ts
        ext.page_count = read_result.page_count
        ext.file_hash_sha256 = doc.file_hash_sha256
        ext.error_message = None
        ext.pages_json = json.dumps(outcome.pages_payload)
        ext.summary_json = json.dumps(outcome.summary)

        doc.processing_status = "EXTRACTED"
        doc.page_count = read_result.page_count

        db.flush()
        db.refresh(ext)
        ext.status = derive_extraction_record_status(ext, doc.processing_status)
        db.commit()

    except Exception as exc:
        db.rollback()
        doc = db.get(EvidenceDocumentModel, document_id)
        ext = db.get(ExtractionRecordModel, extraction_id)
        if doc is not None and ext is not None:
            doc.processing_status = "FAILED"
            ext.status = "FAILED"
            ext.error_message = str(exc)
            db.commit()
    finally:
        db.close()


def initiate_extraction(
    db: Session,
    doc: EvidenceDocumentModel,
    background_tasks: BackgroundTasks,
    force_retry: bool = False,
    file_storage: LocalFileStorage | None = None,
) -> ExtractionRecordModel:
    """
    Reuses existing completed extraction for unchanged file content unless force_retry=True.
    Retries failed extractions cleanly without duplicating records or facts.
    """
    existing = (
        db.get(ExtractionRecordModel, doc.extraction_id) if doc.extraction_id else None
    )

    if existing is not None:
        # Avoid unnecessary repeated document processing for unchanged completed extractions
        if (
            not force_retry
            and doc.processing_status == "EXTRACTED"
            and existing.file_hash_sha256 == doc.file_hash_sha256
        ):
            return existing

        # Already queued or actively running
        if doc.processing_status in ("QUEUED", "EXTRACTING") and not force_retry:
            return existing

        existing.status = "QUEUED"
        existing.error_message = None
        doc.processing_status = "QUEUED"
        db.commit()
        db.refresh(existing)
        background_tasks.add_task(
            run_extraction_job, doc.id, existing.id, db.get_bind(), file_storage
        )
        return existing

    provider = get_extraction_provider()
    ext_id = f"ext-{uuid.uuid4().hex[:12]}"
    extraction = ExtractionRecordModel(
        id=ext_id,
        document_id=doc.id,
        document_name=doc.name,
        product_id=doc.product_id,
        provider=provider.provider_name,
        provider_version=provider.provider_version,
        status="QUEUED",
        extracted_at=utcnow_iso(),
        page_count=doc.page_count,
        file_hash_sha256=doc.file_hash_sha256,
        pages_json="[]",
        summary_json="{}",
    )
    doc.processing_status = "QUEUED"
    doc.extraction_id = ext_id
    db.add(extraction)
    db.commit()
    db.refresh(extraction)

    background_tasks.add_task(
        run_extraction_job, doc.id, extraction.id, db.get_bind(), file_storage
    )
    return extraction
