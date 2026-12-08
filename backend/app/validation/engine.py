from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from typing import Any

from app.extraction.extractor import KNOWN_MATERIALS, UNASSIGNED_COMPONENT


@dataclass
class ComponentInput:
    id: str
    name: str
    component_type: str
    material: str
    weight_grams: float | None
    recycled_content_pct: float | None
    recyclability_claim: str
    recyclability_claim_verified: bool
    supplier_name: str


@dataclass
class DocumentInput:
    id: str
    name: str
    category: str
    supplier: str
    upload_date: str
    processing_status: str
    expires_at: str | None


@dataclass
class ExtractedFactInput:
    id: str
    extraction_id: str
    document_id: str
    document_name: str
    component_name: str
    field_name: str
    field_label: str
    data_type: str
    original_extracted_value: str
    normalized_value: str | None
    current_value: str
    unit: str | None
    confidence_score: float | None
    page_number: int
    source_reference: str
    source_snippet: str
    component_mapping_status: str
    validation_issues: list[dict[str, str]]
    verification_status: str


@dataclass
class ValidationFindingDraft:
    rule_key: str
    product_id: str
    component_name: str
    category: str
    finding_type: str
    field_name: str
    validation_status: str  # VALID | MISSING | INVALID | CONFLICT | EXPIRED | NEEDS_REVIEW
    severity: str  # ERROR | WARNING | INFO
    title: str
    explanation: str
    current_value: str | None = None
    competing_values: list[dict[str, Any]] = field(default_factory=list)
    evidence_refs: list[dict[str, Any]] = field(default_factory=list)

    @property
    def fingerprint(self) -> str:
        payload = json.dumps(
            {
                "status": self.validation_status,
                "current": self.current_value,
                "competing": [
                    (c.get("documentId"), c.get("fieldId"), c.get("normalizedValue") or c.get("value"))
                    for c in self.competing_values
                ],
                "evidence": [
                    (e.get("documentId"), e.get("fieldId"), e.get("verificationStatus"))
                    for e in self.evidence_refs
                ],
            },
            sort_keys=True,
        )
        return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:24]


def _fact_ref(f: ExtractedFactInput) -> dict[str, Any]:
    return {
        "documentId": f.document_id,
        "documentName": f.document_name,
        "pageNumber": f.page_number,
        "sourceReference": f.source_reference or f"Page {f.page_number}",
        "sourceSnippet": f.source_snippet,
        "fieldId": f.id,
        "originalExtractedValue": f.original_extracted_value,
        "verificationStatus": f.verification_status,
    }


def _competing_entry(f: ExtractedFactInput) -> dict[str, Any]:
    return {
        "value": f"{f.current_value}{f' {f.unit}' if f.unit and f.unit not in f.current_value else ''}",
        "normalizedValue": f.normalized_value,
        "unit": f.unit,
        "documentId": f.document_id,
        "documentName": f.document_name,
        "pageNumber": f.page_number,
        "sourceReference": f.source_reference or f"Page {f.page_number}",
        "sourceSnippet": f.source_snippet,
        "fieldId": f.id,
        "verificationStatus": f.verification_status,
    }


def _try_parse_float(raw: str | None) -> float | None:
    if raw is None:
        return None
    cleaned = str(raw).strip().replace("%", "").replace(",", ".")
    # Strip trailing unit characters cleanly if purely numeric + unit
    token = cleaned.split()[0] if cleaned else ""
    try:
        return float(token)
    except ValueError:
        return None


def _try_parse_iso_date(raw: str | None) -> date | None:
    if not raw:
        return None
    cleaned = raw.strip()[:10]
    try:
        return datetime.strptime(cleaned, "%Y-%m-%d").date()
    except ValueError:
        return None


def _normalize_comparable_value(field_name: str, fact: ExtractedFactInput) -> str:
    raw = (fact.normalized_value or fact.current_value or "").strip()
    if field_name in ("weight_grams", "recycled_content_pct", "pcr_content_pct"):
        num = _try_parse_float(raw)
        if num is not None:
            return f"{num:g}"
    return raw.lower()


def compute_validation_findings(
    product_id: str,
    components: list[ComponentInput],
    documents: list[DocumentInput],
    facts: list[ExtractedFactInput],
    reference_date: date | None = None,
) -> list[ValidationFindingDraft]:
    """
    Pure validation and cross-document conflict detection across four categories:
    MISSING_INFORMATION, INVALID_INFORMATION, CONFLICTING_INFORMATION, EVIDENCE_QUALITY.
    Never modifies extracted values or auto-selects winning conflicting facts.
    """
    today = reference_date or datetime.now(timezone.utc).date()
    active_facts = [f for f in facts if f.verification_status != "REJECTED"]
    drafts: list[ValidationFindingDraft] = []

    # Helper to find active facts for (component_name, field_name)
    def facts_for(component_name: str, field_name: str) -> list[ExtractedFactInput]:
        return [
            f
            for f in active_facts
            if f.component_name == component_name and f.field_name == field_name
        ]

    # ------------------------------------------------------------------
    # B. INVALID INFORMATION (Component & Extracted Fact Checks)
    # ------------------------------------------------------------------
    for comp in components:
        if comp.weight_grams is not None and comp.weight_grams <= 0:
            drafts.append(
                ValidationFindingDraft(
                    rule_key=f"{product_id}:{comp.name}:weight_grams:INVALID_COMPONENT",
                    product_id=product_id,
                    component_name=comp.name,
                    category="INVALID_INFORMATION",
                    finding_type="Invalid component weight",
                    field_name="weight_grams",
                    validation_status="INVALID",
                    severity="ERROR",
                    title=f"{comp.name} — Invalid negative or zero weight.",
                    explanation=(
                        f"Component weight is recorded as {comp.weight_grams:g} g. "
                        "Packaging weights must be strictly positive."
                    ),
                    current_value=f"{comp.weight_grams:g} g",
                )
            )
        if comp.recycled_content_pct is not None and (
            comp.recycled_content_pct < 0 or comp.recycled_content_pct > 100
        ):
            drafts.append(
                ValidationFindingDraft(
                    rule_key=f"{product_id}:{comp.name}:recycled_content_pct:INVALID_COMPONENT",
                    product_id=product_id,
                    component_name=comp.name,
                    category="INVALID_INFORMATION",
                    finding_type="Invalid recycled content percentage",
                    field_name="recycled_content_pct",
                    validation_status="INVALID",
                    severity="ERROR",
                    title=f"{comp.name} — Recycled content outside 0–100%.",
                    explanation=(
                        f"Recycled content is {comp.recycled_content_pct:g}%, which is outside "
                        "the valid 0–100% range."
                    ),
                    current_value=f"{comp.recycled_content_pct:g}%",
                )
            )
        if comp.material.strip() and comp.material.strip().lower() not in KNOWN_MATERIALS:
            drafts.append(
                ValidationFindingDraft(
                    rule_key=f"{product_id}:{comp.name}:material:INVALID_COMPONENT",
                    product_id=product_id,
                    component_name=comp.name,
                    category="INVALID_INFORMATION",
                    finding_type="Unrecognized material",
                    field_name="material",
                    validation_status="INVALID",
                    severity="WARNING",
                    title=f"{comp.name} — Unrecognized material '{comp.material}'.",
                    explanation=f"Material '{comp.material}' does not match supported packaging classifications.",
                    current_value=comp.material,
                )
            )

    invalid_facts_by_key: dict[tuple[str, str], list[ExtractedFactInput]] = {}
    for f in active_facts:
        has_invalid_flag = False
        reasons: list[str] = []

        for issue in f.validation_issues:
            code = issue.get("code", "")
            if code in (
                "INVALID_NUMERIC",
                "INVALID_PERCENTAGE",
                "MISSING_UNIT",
                "UNRECOGNIZED_MATERIAL",
            ):
                has_invalid_flag = True
                reasons.append(issue.get("message", code))

        if f.field_name == "weight_grams":
            num = _try_parse_float(f.normalized_value or f.current_value)
            if num is None or num <= 0:
                has_invalid_flag = True
                if not reasons:
                    reasons.append(
                        f"Extracted weight '{f.original_extracted_value}' is negative, zero, or non-numeric."
                    )
            elif not f.unit:
                has_invalid_flag = True
                if not reasons:
                    reasons.append(
                        f"Extracted weight '{f.original_extracted_value}' is missing a valid unit."
                    )

        elif f.field_name in ("recycled_content_pct", "pcr_content_pct"):
            num = _try_parse_float(f.normalized_value or f.current_value)
            if num is None or num < 0 or num > 100:
                has_invalid_flag = True
                if not reasons:
                    reasons.append(
                        f"Extracted percentage '{f.original_extracted_value}' is outside 0–100%."
                    )

        elif f.field_name in ("declaration_date", "issue_date", "expiration_date"):
            parsed_dt = _try_parse_iso_date(f.normalized_value or f.current_value)
            if parsed_dt is None:
                has_invalid_flag = True
                reasons.append(
                    f"Extracted date '{f.original_extracted_value}' could not be parsed as a valid calendar date."
                )

        if has_invalid_flag:
            key = (f.component_name, f.field_name)
            invalid_facts_by_key.setdefault(key, []).append(f)

    for (comp_name, fname), bad_facts in invalid_facts_by_key.items():
        first = bad_facts[0]
        reasons_text = "; ".join(
            {
                iss.get("message", "")
                for bf in bad_facts
                for iss in bf.validation_issues
                if iss.get("code")
                in ("INVALID_NUMERIC", "INVALID_PERCENTAGE", "MISSING_UNIT", "UNRECOGNIZED_MATERIAL")
                and iss.get("message")
            }
        ) or f"Value '{first.original_extracted_value}' fails format or range validation."

        label = first.field_label
        drafts.append(
            ValidationFindingDraft(
                rule_key=f"{product_id}:{comp_name}:{fname}:INVALID",
                product_id=product_id,
                component_name=comp_name,
                category="INVALID_INFORMATION",
                finding_type=f"Invalid {label.lower()}",
                field_name=fname,
                validation_status="INVALID",
                severity="ERROR",
                title=f"{comp_name} — Invalid {label.lower()}.",
                explanation=reasons_text,
                current_value=", ".join(
                    f"{bf.original_extracted_value} ({bf.document_name})" for bf in bad_facts
                ),
                evidence_refs=[_fact_ref(bf) for bf in bad_facts],
            )
        )

    # Cross-field date sanity: expiration_date < issue_date within same document
    docs_by_id = {d.id: d for d in documents}
    for doc_id in {f.document_id for f in active_facts}:
        doc_issues = [
            f
            for f in active_facts
            if f.document_id == doc_id and f.field_name == "issue_date"
        ]
        doc_expiries = [
            f
            for f in active_facts
            if f.document_id == doc_id and f.field_name == "expiration_date"
        ]
        if doc_issues and doc_expiries:
            i_dt = _try_parse_iso_date(doc_issues[0].normalized_value or doc_issues[0].current_value)
            e_dt = _try_parse_iso_date(doc_expiries[0].normalized_value or doc_expiries[0].current_value)
            if i_dt and e_dt and e_dt < i_dt:
                drafts.append(
                    ValidationFindingDraft(
                        rule_key=f"{product_id}:{doc_id}:date_order:INVALID",
                        product_id=product_id,
                        component_name="Product Level",
                        category="INVALID_INFORMATION",
                        finding_type="Invalid certificate date range",
                        field_name="expiration_date",
                        validation_status="INVALID",
                        severity="ERROR",
                        title=f"Product Level — Certificate expiration predates issue date.",
                        explanation=(
                            f"In '{docs_by_id[doc_id].name}', expiration date ({e_dt.isoformat()}) "
                            f"is earlier than issue date ({i_dt.isoformat()})."
                        ),
                        current_value=f"Issued {i_dt.isoformat()}, Expires {e_dt.isoformat()}",
                        evidence_refs=[_fact_ref(doc_issues[0]), _fact_ref(doc_expiries[0])],
                    )
                )

    # ------------------------------------------------------------------
    # C. CONFLICTING INFORMATION (Across Documents / Within / Component vs Doc)
    # ------------------------------------------------------------------
    comp_map = {c.name: c for c in components}
    grouped: dict[tuple[str, str], list[ExtractedFactInput]] = {}
    for f in active_facts:
        if f.component_name == UNASSIGNED_COMPONENT:
            continue
        grouped.setdefault((f.component_name, f.field_name), []).append(f)

    conflict_keys_seen: set[tuple[str, str]] = set()
    for (comp_name, fname), grp in grouped.items():
        # Group distinct normalized values
        distinct_values: dict[str, list[ExtractedFactInput]] = {}
        for f in grp:
            comp_val = _normalize_comparable_value(fname, f)
            if not comp_val:
                continue
            distinct_values.setdefault(comp_val, []).append(f)

        # Also compare against explicitly entered component field if populated on product component
        comp_obj = comp_map.get(comp_name)
        component_declared_entry: dict[str, Any] | None = None
        if comp_obj:
            if fname == "weight_grams" and comp_obj.weight_grams is not None and comp_obj.weight_grams > 0:
                c_val = f"{comp_obj.weight_grams:g}"
                if c_val not in distinct_values and distinct_values:
                    component_declared_entry = {
                        "value": f"{comp_obj.weight_grams:g} g",
                        "normalizedValue": c_val,
                        "unit": "g",
                        "documentId": f"product:{product_id}",
                        "documentName": "Product Component Record",
                        "pageNumber": 1,
                        "sourceReference": f"Component: {comp_obj.name}",
                        "sourceSnippet": f"Recorded component weight: {comp_obj.weight_grams:g} g",
                        "fieldId": None,
                        "verificationStatus": "RECORDED",
                    }
            elif (
                fname == "recycled_content_pct"
                and comp_obj.recycled_content_pct is not None
                and 0 <= comp_obj.recycled_content_pct <= 100
            ):
                c_val = f"{comp_obj.recycled_content_pct:g}"
                if c_val not in distinct_values and distinct_values:
                    component_declared_entry = {
                        "value": f"{comp_obj.recycled_content_pct:g}%",
                        "normalizedValue": c_val,
                        "unit": "%",
                        "documentId": f"product:{product_id}",
                        "documentName": "Product Component Record",
                        "pageNumber": 1,
                        "sourceReference": f"Component: {comp_obj.name}",
                        "sourceSnippet": f"Recorded recycled content: {comp_obj.recycled_content_pct:g}%",
                        "fieldId": None,
                        "verificationStatus": "RECORDED",
                    }

        has_conflict = len(distinct_values) > 1 or component_declared_entry is not None
        if not has_conflict:
            continue

        conflict_keys_seen.add((comp_name, fname))
        competing = [_competing_entry(f) for f in grp]
        if component_declared_entry:
            competing.append(component_declared_entry)

        label_map = {
            "weight_grams": "Weight conflict",
            "recycled_content_pct": "Recycled content conflict",
            "pcr_content_pct": "PCR content conflict",
            "material": "Material conflict",
            "material_composition": "Material composition conflict",
            "expiration_date": "Certificate validity conflict",
            "issue_date": "Issue date conflict",
            "supplier_name": "Supplier declaration conflict",
            "certificate_reference": "Certificate reference conflict",
        }
        finding_type = label_map.get(fname, f"{grp[0].field_label} conflict")
        display_comp = "Product Level" if comp_name == "Document / Product Level" else comp_name
        val_summary = " vs ".join(sorted({c["value"] for c in competing}))
        doc_summary = ", ".join(sorted({c["documentName"] for c in competing}))

        drafts.append(
            ValidationFindingDraft(
                rule_key=f"{product_id}:{comp_name}:{fname}:CONFLICT",
                product_id=product_id,
                component_name=display_comp,
                category="CONFLICTING_INFORMATION",
                finding_type=finding_type,
                field_name=fname,
                validation_status="CONFLICT",
                severity="ERROR",
                title=f"{display_comp} — {finding_type}.",
                explanation=(
                    f"Conflicting values ({val_summary}) were found across: {doc_summary}. "
                    "Review supporting evidence and select or enter the correct value."
                ),
                current_value=val_summary,
                competing_values=competing,
                evidence_refs=[_fact_ref(f) for f in grp],
            )
        )

    # ------------------------------------------------------------------
    # D. EVIDENCE QUALITY (Expired Certificates, Unverified, Ambiguous)
    # ------------------------------------------------------------------
    for doc in documents:
        if doc.expires_at:
            exp_dt = _try_parse_iso_date(doc.expires_at)
            if exp_dt and exp_dt < today:
                drafts.append(
                    ValidationFindingDraft(
                        rule_key=f"{product_id}:{doc.id}:doc_expiry:EXPIRED",
                        product_id=product_id,
                        component_name="Product Level",
                        category="EVIDENCE_QUALITY",
                        finding_type="Expired document",
                        field_name="expiration_date",
                        validation_status="EXPIRED",
                        severity="ERROR",
                        title=f"Product Level — '{doc.name}' expired on {exp_dt.isoformat()}.",
                        explanation=(
                            f"Uploaded document '{doc.name}' has expiration date {exp_dt.isoformat()}, "
                            f"which is before today ({today.isoformat()})."
                        ),
                        current_value=exp_dt.isoformat(),
                        evidence_refs=[
                            {
                                "documentId": doc.id,
                                "documentName": doc.name,
                                "pageNumber": 1,
                                "sourceReference": "Document Metadata",
                                "sourceSnippet": f"Expiration date: {doc.expires_at}",
                            }
                        ],
                    )
                )

    for f in active_facts:
        if f.field_name == "expiration_date":
            exp_dt = _try_parse_iso_date(f.normalized_value or f.current_value)
            if exp_dt and exp_dt < today:
                drafts.append(
                    ValidationFindingDraft(
                        rule_key=f"{product_id}:{f.document_id}:cert_expiry:EXPIRED",
                        product_id=product_id,
                        component_name="Product Level",
                        category="EVIDENCE_QUALITY",
                        finding_type="Expired certificate",
                        field_name="expiration_date",
                        validation_status="EXPIRED",
                        severity="ERROR",
                        title=f"Product Level — Certificate expired ({exp_dt.isoformat()}).",
                        explanation=(
                            f"'{f.document_name}' states certificate expiration date {exp_dt.isoformat()}, "
                            f"which is prior to {today.isoformat()}."
                        ),
                        current_value=f.original_extracted_value,
                        evidence_refs=[_fact_ref(f)],
                    )
                )

    # Ambiguous component mappings (cannot auto-assign)
    ambiguous_facts = [
        f for f in active_facts if f.component_mapping_status == "AMBIGUOUS" or f.component_name == UNASSIGNED_COMPONENT
    ]
    if ambiguous_facts:
        drafts.append(
            ValidationFindingDraft(
                rule_key=f"{product_id}:ambiguous_components:NEEDS_REVIEW",
                product_id=product_id,
                component_name="Unassigned",
                category="EVIDENCE_QUALITY",
                finding_type="Ambiguous component reference",
                field_name="component_name",
                validation_status="NEEDS_REVIEW",
                severity="WARNING",
                title=f"Unassigned — {len(ambiguous_facts)} extracted value(s) lack clear component mapping.",
                explanation=(
                    "Some extracted facts could not be unambiguously matched to Bottle Body, Bottle Cap, "
                    "or Bottle Label. Assign components in Document Review before assessment."
                ),
                current_value=f"{len(ambiguous_facts)} unassigned fact(s)",
                evidence_refs=[_fact_ref(f) for f in ambiguous_facts],
            )
        )

    # Unverified extracted facts
    unverified = [
        f
        for f in active_facts
        if f.verification_status in ("PENDING_REVIEW", "EDITED", "FLAGGED")
    ]
    if unverified:
        drafts.append(
            ValidationFindingDraft(
                rule_key=f"{product_id}:unverified_extractions:NEEDS_REVIEW",
                product_id=product_id,
                component_name="Product Level",
                category="EVIDENCE_QUALITY",
                finding_type="Unverified declarations",
                field_name="verification_status",
                validation_status="NEEDS_REVIEW",
                severity="WARNING",
                title=f"Product Level — {len(unverified)} extracted fact(s) awaiting human verification.",
                explanation=(
                    "AI-extracted values cannot be treated as verified evidence until approved by a reviewer."
                ),
                current_value=f"{len(unverified)} unverified",
                evidence_refs=[_fact_ref(f) for f in unverified[:10]],
            )
        )

    # Insufficient source evidence (missing snippet or low OCR confidence < 0.65)
    weak_evidence = [
        f
        for f in active_facts
        if not f.source_snippet.strip()
        or (f.confidence_score is not None and f.confidence_score < 0.65)
    ]
    if weak_evidence:
        drafts.append(
            ValidationFindingDraft(
                rule_key=f"{product_id}:weak_evidence:NEEDS_REVIEW",
                product_id=product_id,
                component_name="Product Level",
                category="EVIDENCE_QUALITY",
                finding_type="Insufficient source quality",
                field_name="source_snippet",
                validation_status="NEEDS_REVIEW",
                severity="WARNING",
                title=f"Product Level — {len(weak_evidence)} fact(s) have low OCR confidence or sparse source context.",
                explanation="Verify low-confidence OCR values directly against the original uploaded file.",
                current_value=f"{len(weak_evidence)} low-confidence fact(s)",
                evidence_refs=[_fact_ref(f) for f in weak_evidence],
            )
        )

    # ------------------------------------------------------------------
    # A. MISSING INFORMATION (Component & Product Level) + VALID Checks
    # ------------------------------------------------------------------
    if not documents:
        drafts.append(
            ValidationFindingDraft(
                rule_key=f"{product_id}:Product Level:supporting_evidence:MISSING",
                product_id=product_id,
                component_name="Product Level",
                category="MISSING_INFORMATION",
                finding_type="Required supporting evidence missing",
                field_name="supporting_evidence",
                validation_status="MISSING",
                severity="WARNING",
                title="Product Level — Supporting packaging documents missing.",
                explanation="No packaging specifications, declarations, or certificates have been uploaded for this product.",
            )
        )

    has_supplier = (
        any(c.supplier_name.strip() for c in components)
        or any(d.supplier.strip() for d in documents)
        or any(
            f.field_name in ("supplier_name", "manufacturer_name", "document_issuer")
            for f in active_facts
        )
    )
    if not has_supplier:
        drafts.append(
            ValidationFindingDraft(
                rule_key=f"{product_id}:Product Level:supplier_name:MISSING",
                product_id=product_id,
                component_name="Product Level",
                category="MISSING_INFORMATION",
                finding_type="Supplier details missing",
                field_name="supplier_name",
                validation_status="MISSING",
                severity="WARNING",
                title="Product Level — Supplier details missing.",
                explanation="No supplier or manufacturer name has been declared or extracted across uploaded documents.",
            )
        )

    for comp in components:
        weight_facts = facts_for(comp.name, "weight_grams")
        has_valid_weight = (
            (comp.weight_grams is not None and comp.weight_grams > 0)
            or any(
                _try_parse_float(wf.normalized_value or wf.current_value) is not None
                and (_try_parse_float(wf.normalized_value or wf.current_value) or 0) > 0
                and bool(wf.unit)
                for wf in weight_facts
            )
        )
        if not weight_facts and (comp.weight_grams is None):
            drafts.append(
                ValidationFindingDraft(
                    rule_key=f"{product_id}:{comp.name}:weight_grams:MISSING",
                    product_id=product_id,
                    component_name=comp.name,
                    category="MISSING_INFORMATION",
                    finding_type="Component weight missing",
                    field_name="weight_grams",
                    validation_status="MISSING",
                    severity="WARNING",
                    title=f"{comp.name} — Component weight missing.",
                    explanation=f"No component weight has been recorded or extracted for {comp.name} ({comp.material}).",
                )
            )
        elif (
            has_valid_weight
            and (comp.name, "weight_grams") not in conflict_keys_seen
            and (comp.name, "weight_grams") not in invalid_facts_by_key
        ):
            verified_weight = any(wf.verification_status == "VERIFIED" for wf in weight_facts)
            if verified_weight:
                drafts.append(
                    ValidationFindingDraft(
                        rule_key=f"{product_id}:{comp.name}:weight_grams:VALID",
                        product_id=product_id,
                        component_name=comp.name,
                        category="EVIDENCE_QUALITY",
                        finding_type="Component weight verified",
                        field_name="weight_grams",
                        validation_status="VALID",
                        severity="INFO",
                        title=f"{comp.name} — Component weight verified.",
                        explanation=f"Verified weight declaration present for {comp.name}.",
                        current_value=f"{weight_facts[0].current_value} {weight_facts[0].unit or ''}".strip(),
                        evidence_refs=[_fact_ref(wf) for wf in weight_facts],
                    )
                )

        # Material composition check (either material_composition or extracted material fact)
        comp_facts = facts_for(comp.name, "material_composition")
        mat_facts = facts_for(comp.name, "material")
        has_material_doc = bool(comp_facts or mat_facts)
        if not has_material_doc and not comp.material.strip():
            drafts.append(
                ValidationFindingDraft(
                    rule_key=f"{product_id}:{comp.name}:material_composition:MISSING",
                    product_id=product_id,
                    component_name=comp.name,
                    category="MISSING_INFORMATION",
                    finding_type="Material composition missing",
                    field_name="material_composition",
                    validation_status="MISSING",
                    severity="WARNING",
                    title=f"{comp.name} — Material composition missing.",
                    explanation=f"No material or polymer composition evidence has been extracted for {comp.name}.",
                )
            )
        elif (
            has_material_doc
            and (comp.name, "material_composition") not in conflict_keys_seen
            and (comp.name, "material") not in conflict_keys_seen
            and (comp.name, "material") not in invalid_facts_by_key
            and any(mf.verification_status == "VERIFIED" for mf in (comp_facts + mat_facts))
        ):
            combined_mf = comp_facts + mat_facts
            drafts.append(
                ValidationFindingDraft(
                    rule_key=f"{product_id}:{comp.name}:material_composition:VALID",
                    product_id=product_id,
                    component_name=comp.name,
                    category="EVIDENCE_QUALITY",
                    finding_type="Material declaration verified",
                    field_name="material_composition",
                    validation_status="VALID",
                    severity="INFO",
                    title=f"{comp.name} — Material declaration verified.",
                    explanation=f"Verified material declaration present for {comp.name}.",
                    current_value=combined_mf[0].current_value,
                    evidence_refs=[_fact_ref(mf) for mf in combined_mf],
                )
            )

        # Recycled content check
        r_facts = facts_for(comp.name, "recycled_content_pct") + facts_for(comp.name, "pcr_content_pct")
        if not r_facts and comp.recycled_content_pct is None:
            drafts.append(
                ValidationFindingDraft(
                    rule_key=f"{product_id}:{comp.name}:recycled_content_pct:MISSING",
                    product_id=product_id,
                    component_name=comp.name,
                    category="MISSING_INFORMATION",
                    finding_type="Recycled content missing",
                    field_name="recycled_content_pct",
                    validation_status="MISSING",
                    severity="WARNING",
                    title=f"{comp.name} — Recycled content missing.",
                    explanation=f"No recycled content percentage has been declared or extracted for {comp.name}.",
                )
            )
        else:
            # Recycled content claimed > 0 without any certificate reference or recycled-content certificate
            claimed_pct = comp.recycled_content_pct
            if claimed_pct is None and r_facts:
                claimed_pct = _try_parse_float(r_facts[0].normalized_value or r_facts[0].current_value)
            has_cert = any(
                d.category == "RECYCLED_CONTENT_CERTIFICATE" for d in documents
            ) or any(f.field_name in ("certificate_name", "certificate_reference") for f in active_facts)
            if claimed_pct is not None and 0 < claimed_pct <= 100 and not has_cert:
                drafts.append(
                    ValidationFindingDraft(
                        rule_key=f"{product_id}:{comp.name}:recycled_cert:MISSING",
                        product_id=product_id,
                        component_name=comp.name,
                        category="EVIDENCE_QUALITY",
                        finding_type="Missing recycled-content certificate",
                        field_name="certificate_reference",
                        validation_status="MISSING",
                        severity="WARNING",
                        title=f"{comp.name} — Recycled content certificate missing.",
                        explanation=(
                            f"Recycled content of {claimed_pct:g}% is declared for {comp.name}, "
                            "but no supporting certificate reference or recycled-content certificate is uploaded."
                        ),
                        current_value=f"{claimed_pct:g}%",
                        evidence_refs=[_fact_ref(rf) for rf in r_facts],
                    )
                )
            elif (
                claimed_pct is not None
                and 0 <= claimed_pct <= 100
                and (comp.name, "recycled_content_pct") not in conflict_keys_seen
                and (comp.name, "pcr_content_pct") not in conflict_keys_seen
                and (comp.name, "recycled_content_pct") not in invalid_facts_by_key
                and (comp.name, "pcr_content_pct") not in invalid_facts_by_key
                and any(rf.verification_status == "VERIFIED" for rf in r_facts)
            ):
                drafts.append(
                    ValidationFindingDraft(
                        rule_key=f"{product_id}:{comp.name}:recycled_content_pct:VALID",
                        product_id=product_id,
                        component_name=comp.name,
                        category="EVIDENCE_QUALITY",
                        finding_type="Recycled content verified",
                        field_name="recycled_content_pct",
                        validation_status="VALID",
                        severity="INFO",
                        title=f"{comp.name} — Recycled content verified ({claimed_pct:g}%).",
                        explanation=f"Verified recycled content declaration for {comp.name}.",
                        current_value=f"{claimed_pct:g}%",
                        evidence_refs=[_fact_ref(rf) for rf in r_facts],
                    )
                )

    return drafts
