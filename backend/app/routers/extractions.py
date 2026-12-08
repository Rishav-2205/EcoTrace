import json
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.extraction.service import (
    compute_extraction_summary,
    derive_extraction_record_status,
    initiate_extraction,
)
from app.models import (
    EvidenceDocumentModel,
    ExtractedFieldModel,
    ExtractionRecordModel,
    utcnow_iso,
)
from app.routers import documents as documents_router
from app.schemas import (
    AuditEntrySchema,
    ExtractedFieldSchema,
    ExtractionRecordSchema,
    ExtractionReviewPayload,
    ExtractionStatusSchema,
    ExtractionSummarySchema,
    FactEditPayload,
    FactRejectPayload,
    FactVerifyPayload,
    ValidationIssueSchema,
)

router = APIRouter(prefix="/api/v1/extractions", tags=["Extractions"])


def _safe_json_loads(raw: str | None, fallback: Any) -> Any:
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return fallback


def serialize_extraction(ext: ExtractionRecordModel) -> ExtractionRecordSchema:
    pages = _safe_json_loads(ext.pages_json, [])
    summary_raw = compute_extraction_summary(ext)

    serialized_fields: list[ExtractedFieldSchema] = []
    for f in ext.fields:
        issues_raw = _safe_json_loads(f.validation_issues_json, [])
        history_raw = _safe_json_loads(f.audit_history_json, [])
        serialized_fields.append(
            ExtractedFieldSchema(
                id=f.id,
                extractionId=f.extraction_id,
                documentId=ext.document_id,
                componentName=f.component_name,
                fieldName=f.field_name,
                fieldLabel=f.field_label,
                dataType=f.data_type,
                originalExtractedValue=f.original_extracted_value,
                normalizedValue=f.normalized_value,
                currentValue=f.current_value,
                unit=f.unit,
                confidenceScore=f.confidence_score,
                pageNumber=f.page_number,
                sourceReference=f.source_reference,
                sourceSnippet=f.source_snippet,
                provider=f.provider,
                providerVersion=f.provider_version,
                extractedAt=f.extracted_at or ext.extracted_at,
                componentMappingStatus=f.component_mapping_status,
                validationIssues=[ValidationIssueSchema(**i) for i in issues_raw],
                auditHistory=[AuditEntrySchema(**h) for h in history_raw],
                verificationStatus=f.verification_status,
                reviewedBy=f.reviewed_by,
                reviewedAt=f.reviewed_at,
                reviewNote=f.review_note,
            )
        )

    return ExtractionRecordSchema(
        id=ext.id,
        documentId=ext.document_id,
        documentName=ext.document_name,
        productId=ext.product_id,
        provider=ext.provider,
        providerVersion=ext.provider_version,
        status=ext.status,
        extractedAt=ext.extracted_at,
        pageCount=ext.page_count,
        errorMessage=ext.error_message,
        summary=ExtractionSummarySchema(**summary_raw),
        fields=serialized_fields,
        pages=pages,
    )


def _apply_field_review(
    db: Session,
    ext: ExtractionRecordModel,
    field: ExtractedFieldModel,
    action: str,
    new_status: str,
    edited_value: str | None = None,
    component_name: str | None = None,
    review_note: str | None = None,
    reviewed_by: str = "Workspace Reviewer",
) -> ExtractionRecordSchema:
    now_ts = utcnow_iso()
    previous_value = field.current_value

    if edited_value is not None:
        cleaned = edited_value.strip()
        if not cleaned:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Edited value cannot be empty.",
            )
        # Never overwrite original_extracted_value; update current & normalized value cleanly
        field.current_value = cleaned
        field.normalized_value = cleaned

    if component_name is not None and component_name.strip():
        field.component_name = component_name.strip()
        field.component_mapping_status = "MAPPED"
        # Clear AMBIGUOUS_COMPONENT validation issue once human assigns component
        issues = [
            i
            for i in _safe_json_loads(field.validation_issues_json, [])
            if i.get("code") != "AMBIGUOUS_COMPONENT"
        ]
        field.validation_issues_json = json.dumps(issues)

    field.verification_status = new_status
    field.reviewed_by = reviewed_by
    field.reviewed_at = now_ts
    if review_note is not None:
        field.review_note = review_note

    history = _safe_json_loads(field.audit_history_json, [])
    history.append(
        {
            "action": action,
            "status": new_status,
            "previousValue": previous_value,
            "newValue": field.current_value,
            "actor": reviewed_by,
            "note": review_note,
            "timestamp": now_ts,
        }
    )
    field.audit_history_json = json.dumps(history)

    db.flush()
    db.refresh(ext)
    doc = db.get(EvidenceDocumentModel, ext.document_id)
    ext.status = derive_extraction_record_status(
        ext, doc.processing_status if doc else "EXTRACTED"
    )
    ext.summary_json = json.dumps(compute_extraction_summary(ext))
    db.commit()
    db.refresh(ext)
    return serialize_extraction(ext)


@router.get("", response_model=list[ExtractionRecordSchema])
def list_extractions(db: Session = Depends(get_db)) -> list[ExtractionRecordSchema]:
    items = db.scalars(select(ExtractionRecordModel)).all()
    return [serialize_extraction(e) for e in items]


@router.get("/{extraction_id}", response_model=ExtractionRecordSchema)
def get_extraction(
    extraction_id: str, db: Session = Depends(get_db)
) -> ExtractionRecordSchema:
    ext = db.get(ExtractionRecordModel, extraction_id)
    if ext is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Extraction not found."
        )
    return serialize_extraction(ext)


@router.get("/{extraction_id}/status", response_model=ExtractionStatusSchema)
def get_extraction_status(
    extraction_id: str, db: Session = Depends(get_db)
) -> ExtractionStatusSchema:
    ext = db.get(ExtractionRecordModel, extraction_id)
    if ext is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Extraction not found."
        )
    doc = db.get(EvidenceDocumentModel, ext.document_id)
    summary = compute_extraction_summary(ext)
    return ExtractionStatusSchema(
        extractionId=ext.id,
        documentId=ext.document_id,
        processingStatus=doc.processing_status if doc else "UNKNOWN",
        extractionStatus=ext.status,
        provider=ext.provider,
        providerVersion=ext.provider_version,
        pageCount=ext.page_count,
        totalFacts=summary["totalFacts"],
        reviewRequiredCount=summary["reviewRequiredCount"],
        errorMessage=ext.error_message,
    )


@router.post("/{extraction_id}/retry", response_model=ExtractionRecordSchema)
def retry_extraction(
    extraction_id: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
) -> ExtractionRecordSchema:
    ext = db.get(ExtractionRecordModel, extraction_id)
    if ext is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Extraction not found."
        )
    doc = db.get(EvidenceDocumentModel, ext.document_id)
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Source document not found."
        )
    updated = initiate_extraction(
        db=db,
        doc=doc,
        background_tasks=background_tasks,
        force_retry=True,
        file_storage=documents_router.storage,
    )
    return serialize_extraction(updated)


@router.post("/{extraction_id}/review", response_model=ExtractionRecordSchema)
def review_extraction_field(
    extraction_id: str,
    payload: ExtractionReviewPayload,
    db: Session = Depends(get_db),
) -> ExtractionRecordSchema:
    ext = db.get(ExtractionRecordModel, extraction_id)
    if ext is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Extraction not found."
        )
    field = db.get(ExtractedFieldModel, payload.fieldId)
    if field is None or field.extraction_id != extraction_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Extracted field not found."
        )

    action_map = {
        "VERIFIED": "APPROVED",
        "EDITED": "EDITED",
        "REJECTED": "REJECTED",
        "PENDING_REVIEW": "RESET",
    }
    return _apply_field_review(
        db=db,
        ext=ext,
        field=field,
        action=action_map.get(payload.status, payload.status),
        new_status=payload.status,
        edited_value=payload.editedValue,
        component_name=payload.componentName,
        review_note=payload.reviewNote,
    )


@router.post(
    "/{extraction_id}/fields/{field_id}/verify",
    response_model=ExtractionRecordSchema,
)
def verify_extracted_fact(
    extraction_id: str,
    field_id: str,
    payload: FactVerifyPayload | None = None,
    db: Session = Depends(get_db),
) -> ExtractionRecordSchema:
    ext = db.get(ExtractionRecordModel, extraction_id)
    if ext is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Extraction not found."
        )
    field = db.get(ExtractedFieldModel, field_id)
    if field is None or field.extraction_id != extraction_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Extracted field not found."
        )
    body = payload or FactVerifyPayload()
    return _apply_field_review(
        db=db,
        ext=ext,
        field=field,
        action="APPROVED",
        new_status="VERIFIED",
        review_note=body.reviewNote,
        reviewed_by=body.reviewedBy,
    )


@router.post(
    "/{extraction_id}/fields/{field_id}/edit",
    response_model=ExtractionRecordSchema,
)
def edit_extracted_fact(
    extraction_id: str,
    field_id: str,
    payload: FactEditPayload,
    db: Session = Depends(get_db),
) -> ExtractionRecordSchema:
    ext = db.get(ExtractionRecordModel, extraction_id)
    if ext is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Extraction not found."
        )
    field = db.get(ExtractedFieldModel, field_id)
    if field is None or field.extraction_id != extraction_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Extracted field not found."
        )
    return _apply_field_review(
        db=db,
        ext=ext,
        field=field,
        action="EDITED",
        new_status="EDITED",
        edited_value=payload.editedValue,
        component_name=payload.componentName,
        review_note=payload.reviewNote,
        reviewed_by=payload.reviewedBy,
    )


@router.post(
    "/{extraction_id}/fields/{field_id}/reject",
    response_model=ExtractionRecordSchema,
)
def reject_extracted_fact(
    extraction_id: str,
    field_id: str,
    payload: FactRejectPayload | None = None,
    db: Session = Depends(get_db),
) -> ExtractionRecordSchema:
    ext = db.get(ExtractionRecordModel, extraction_id)
    if ext is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Extraction not found."
        )
    field = db.get(ExtractedFieldModel, field_id)
    if field is None or field.extraction_id != extraction_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Extracted field not found."
        )
    body = payload or FactRejectPayload()
    return _apply_field_review(
        db=db,
        ext=ext,
        field=field,
        action="REJECTED",
        new_status="REJECTED",
        review_note=body.reviewNote,
        reviewed_by=body.reviewedBy,
    )
