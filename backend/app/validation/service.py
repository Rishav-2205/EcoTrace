from __future__ import annotations

import json
import uuid
from datetime import date
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    EvidenceDocumentModel,
    ExtractedFieldModel,
    ExtractionRecordModel,
    ProductModel,
    ValidationResultModel,
    utcnow_iso,
)
from app.schemas import (
    ValidationAuditEntrySchema,
    ValidationCompetingValueSchema,
    ValidationEvidenceRefSchema,
    ValidationReportSchema,
    ValidationResolvePayload,
    ValidationResultSchema,
    ValidationSummarySchema,
)
from app.validation.engine import (
    ComponentInput,
    DocumentInput,
    ExtractedFactInput,
    ValidationFindingDraft,
    compute_validation_findings,
)

STATUS_PRIORITY = {
    "CONFLICT": 0,
    "INVALID": 1,
    "EXPIRED": 2,
    "NEEDS_REVIEW": 3,
    "MISSING": 4,
    "VALID": 5,
}


def _safe_json(raw: str | None, fallback: Any) -> Any:
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return fallback


def serialize_validation_finding(row: ValidationResultModel) -> ValidationResultSchema:
    competing = [ValidationCompetingValueSchema(**c) for c in _safe_json(row.competing_values_json, [])]
    refs = [ValidationEvidenceRefSchema(**r) for r in _safe_json(row.evidence_refs_json, [])]
    history = [ValidationAuditEntrySchema(**h) for h in _safe_json(row.audit_history_json, [])]

    return ValidationResultSchema(
        id=row.id,
        ruleKey=row.rule_key,
        productId=row.product_id,
        componentName=row.component_name,
        category=row.category,
        findingType=row.finding_type,
        fieldName=row.field_name,
        validationStatus=row.validation_status,
        severity=row.severity,
        title=row.title,
        explanation=row.explanation,
        currentValue=row.current_value,
        competingValues=competing,
        evidenceRefs=refs,
        resolutionStatus=row.resolution_status,
        resolvedValue=row.resolved_value,
        resolvedBy=row.resolved_by,
        resolvedAt=row.resolved_at,
        resolutionNote=row.resolution_note,
        auditHistory=history,
        createdAt=row.created_at,
        updatedAt=row.updated_at,
    )


def _build_report(product: ProductModel, rows: list[ValidationResultModel]) -> ValidationReportSchema:
    sorted_rows = sorted(
        rows,
        key=lambda r: (
            0 if r.resolution_status == "OPEN" else 1,
            STATUS_PRIORITY.get(r.validation_status, 9),
            r.component_name,
            r.title,
        ),
    )

    counts: dict[str, int] = {
        "VALID": 0,
        "MISSING": 0,
        "INVALID": 0,
        "CONFLICT": 0,
        "EXPIRED": 0,
        "NEEDS_REVIEW": 0,
    }
    open_count = 0
    resolved_count = 0
    latest_ts = utcnow_iso()

    for r in sorted_rows:
        counts[r.validation_status] = counts.get(r.validation_status, 0) + 1
        if r.resolution_status == "OPEN" and r.validation_status != "VALID":
            open_count += 1
        else:
            resolved_count += 1
        if r.updated_at > latest_ts:
            latest_ts = r.updated_at

    summary = ValidationSummarySchema(
        productId=product.id,
        productName=product.name,
        totalFindings=len(sorted_rows),
        openIssuesCount=open_count,
        resolvedCount=resolved_count,
        statusCounts=counts,
        lastValidatedAt=max((r.updated_at for r in sorted_rows), default=utcnow_iso()),
    )
    return ValidationReportSchema(
        summary=summary,
        findings=[serialize_validation_finding(r) for r in sorted_rows],
    )


def run_validation(
    db: Session,
    product_id: str,
    reference_date: date | None = None,
) -> ValidationReportSchema:
    """
    Runs full data validation & conflict detection for a product.
    Idempotent: updates/re-evaluates findings by canonical rule_key without creating duplicates.
    Preserves human conflict resolutions unless underlying evidence changed.
    """
    product = db.get(ProductModel, product_id)
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Product '{product_id}' not found."
        )

    docs = db.scalars(
        select(EvidenceDocumentModel).where(EvidenceDocumentModel.product_id == product_id)
    ).all()
    docs_by_id = {d.id: d for d in docs}

    ext_rows = db.execute(
        select(ExtractedFieldModel, ExtractionRecordModel)
        .join(
            ExtractionRecordModel,
            ExtractedFieldModel.extraction_id == ExtractionRecordModel.id,
        )
        .where(ExtractionRecordModel.product_id == product_id)
    ).all()

    comp_inputs = [
        ComponentInput(
            id=c.id,
            name=c.name,
            component_type=c.component_type,
            material=c.material,
            weight_grams=c.weight_grams,
            recycled_content_pct=c.recycled_content_pct,
            recyclability_claim=c.recyclability_claim,
            recyclability_claim_verified=c.recyclability_claim_verified,
            supplier_name=c.supplier_name,
        )
        for c in product.components
    ]
    doc_inputs = [
        DocumentInput(
            id=d.id,
            name=d.name,
            category=d.category,
            supplier=d.supplier,
            upload_date=d.upload_date,
            processing_status=d.processing_status,
            expires_at=d.expires_at,
        )
        for d in docs
    ]
    fact_inputs = [
        ExtractedFactInput(
            id=f.id,
            extraction_id=f.extraction_id,
            document_id=ext.document_id,
            document_name=docs_by_id[ext.document_id].name if ext.document_id in docs_by_id else ext.document_name,
            component_name=f.component_name,
            field_name=f.field_name,
            field_label=f.field_label,
            data_type=f.data_type,
            original_extracted_value=f.original_extracted_value,
            normalized_value=f.normalized_value,
            current_value=f.current_value,
            unit=f.unit,
            confidence_score=f.confidence_score,
            page_number=f.page_number,
            source_reference=f.source_reference,
            source_snippet=f.source_snippet,
            component_mapping_status=f.component_mapping_status,
            validation_issues=_safe_json(f.validation_issues_json, []),
            verification_status=f.verification_status,
        )
        for f, ext in ext_rows
    ]

    drafts: list[ValidationFindingDraft] = compute_validation_findings(
        product_id=product_id,
        components=comp_inputs,
        documents=doc_inputs,
        facts=fact_inputs,
        reference_date=reference_date,
    )
    draft_by_key = {d.rule_key: d for d in drafts}

    existing_rows = db.scalars(
        select(ValidationResultModel).where(ValidationResultModel.product_id == product_id)
    ).all()
    existing_by_key = {r.rule_key: r for r in existing_rows}

    now_ts = utcnow_iso()

    # Delete obsolete findings whose rule_key is no longer relevant (prevents stale/duplicate issues)
    for row in existing_rows:
        if row.rule_key not in draft_by_key:
            db.delete(row)

    result_rows: list[ValidationResultModel] = []
    for key, draft in draft_by_key.items():
        fp = draft.fingerprint
        existing = existing_by_key.get(key)
        is_valid_status = draft.validation_status == "VALID"

        if existing is None:
            new_row = ValidationResultModel(
                id=f"val-{uuid.uuid4().hex[:10]}",
                rule_key=draft.rule_key,
                product_id=draft.product_id,
                component_name=draft.component_name,
                category=draft.category,
                finding_type=draft.finding_type,
                field_name=draft.field_name,
                validation_status=draft.validation_status,
                severity=draft.severity,
                title=draft.title,
                explanation=draft.explanation,
                current_value=draft.current_value,
                competing_values_json=json.dumps(draft.competing_values),
                evidence_refs_json=json.dumps(draft.evidence_refs),
                resolution_status="RESOLVED" if is_valid_status else "OPEN",
                fingerprint=fp,
                audit_history_json=json.dumps(
                    [
                        {
                            "action": "DETECTED",
                            "status": draft.validation_status,
                            "resolvedValue": None,
                            "previousValue": None,
                            "note": None,
                            "actor": "EcoTrace Validation Engine",
                            "timestamp": now_ts,
                        }
                    ]
                ),
                created_at=now_ts,
                updated_at=now_ts,
            )
            db.add(new_row)
            result_rows.append(new_row)
        else:
            history = _safe_json(existing.audit_history_json, [])
            existing.component_name = draft.component_name
            existing.category = draft.category
            existing.finding_type = draft.finding_type
            existing.field_name = draft.field_name
            existing.validation_status = draft.validation_status
            existing.severity = draft.severity
            existing.title = draft.title
            existing.explanation = draft.explanation
            existing.current_value = draft.current_value
            existing.competing_values_json = json.dumps(draft.competing_values)
            existing.evidence_refs_json = json.dumps(draft.evidence_refs)
            existing.updated_at = now_ts

            if is_valid_status:
                existing.resolution_status = "RESOLVED"
                if existing.fingerprint != fp:
                    history.append(
                        {
                            "action": "AUTO_VALIDATED",
                            "status": "VALID",
                            "resolvedValue": draft.current_value,
                            "previousValue": None,
                            "note": "Validated on revalidation",
                            "actor": "EcoTrace Validation Engine",
                            "timestamp": now_ts,
                        }
                    )
            elif existing.resolution_status == "RESOLVED" and existing.fingerprint != fp:
                # Underlying documents/facts changed since human resolution -> reopen cleanly
                existing.resolution_status = "OPEN"
                history.append(
                    {
                        "action": "REOPENED_ON_REVALIDATION",
                        "status": draft.validation_status,
                        "resolvedValue": None,
                        "previousValue": existing.resolved_value,
                        "note": "Evidence changed since prior resolution",
                        "actor": "EcoTrace Validation Engine",
                        "timestamp": now_ts,
                    }
                )

            existing.fingerprint = fp
            existing.audit_history_json = json.dumps(history)
            result_rows.append(existing)

    db.commit()
    for r in result_rows:
        db.refresh(r)

    return _build_report(product, result_rows)


def get_validation_report(db: Session, product_id: str) -> ValidationReportSchema:
    product = db.get(ProductModel, product_id)
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Product '{product_id}' not found."
        )
    rows = db.scalars(
        select(ValidationResultModel).where(ValidationResultModel.product_id == product_id)
    ).all()
    if not rows:
        return run_validation(db, product_id)
    return _build_report(product, rows)


def resolve_validation_finding(
    db: Session, finding_id: str, payload: ValidationResolvePayload
) -> ValidationResultSchema:
    """
    Records human conflict resolution or issue resolution with justification and audit history.
    Never overwrites original ExtractedFieldModel records.
    """
    finding = db.get(ValidationResultModel, finding_id)
    if finding is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Validation finding not found."
        )

    now_ts = utcnow_iso()
    target_status = payload.status.upper() if payload.status else "RESOLVED"
    if target_status not in ("OPEN", "RESOLVED"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Resolution status must be OPEN or RESOLVED.",
        )

    chosen_value = payload.selectedValue.strip() if payload.selectedValue else None
    if payload.selectedFieldId and not chosen_value:
        competing = _safe_json(finding.competing_values_json, [])
        match = next((c for c in competing if c.get("fieldId") == payload.selectedFieldId), None)
        if match:
            chosen_value = str(match.get("value") or match.get("normalizedValue") or "")

    if (
        target_status == "RESOLVED"
        and finding.validation_status == "CONFLICT"
        and not chosen_value
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Resolving a conflict requires selecting one competing value or entering a corrected value.",
        )

    note = (payload.justification or "").strip() or None
    if target_status == "RESOLVED" and finding.validation_status == "CONFLICT" and not note:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide a short justification when resolving a conflict.",
        )

    prev_resolved = finding.resolved_value
    finding.resolution_status = target_status
    if target_status == "RESOLVED":
        finding.resolved_value = chosen_value or finding.resolved_value
        finding.resolved_by = payload.resolvedBy
        finding.resolved_at = now_ts
        finding.resolution_note = note
    else:
        finding.resolved_at = None

    finding.updated_at = now_ts

    history = _safe_json(finding.audit_history_json, [])
    history.append(
        {
            "action": "RESOLVED" if target_status == "RESOLVED" else "REOPENED",
            "status": finding.validation_status,
            "resolvedValue": chosen_value,
            "previousValue": prev_resolved,
            "note": note,
            "actor": payload.resolvedBy,
            "timestamp": now_ts,
        }
    )
    finding.audit_history_json = json.dumps(history)

    db.commit()
    db.refresh(finding)
    return serialize_validation_finding(finding)
