from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from app.extraction.provider import DocumentReadResult, ParsedLine, ParsedTableRow

COMPONENT_LEVEL_FIELDS = {
    "component_name",
    "material",
    "weight_grams",
    "material_composition",
    "recycled_content_pct",
    "pcr_content_pct",
    "recycled_material_type",
    "recyclability_claim",
}

EXPECTED_FIELDS = [
    ("component_name", "Component Name"),
    ("material", "Packaging Material"),
    ("weight_grams", "Component Weight"),
    ("material_composition", "Material Composition"),
    ("recycled_content_pct", "Recycled Content %"),
    ("pcr_content_pct", "Post-Consumer Recycled Content %"),
    ("recycled_material_type", "Recycled Material Type"),
    ("recyclability_claim", "Recyclability Declaration"),
    ("supplier_name", "Supplier Name"),
    ("manufacturer_name", "Manufacturer Name"),
    ("document_issuer", "Document Issuer"),
    ("declaration_date", "Declaration Date"),
    ("certificate_name", "Certificate Name"),
    ("certificate_reference", "Certificate Reference"),
    ("issuing_organization", "Issuing Organization"),
    ("issue_date", "Issue Date"),
    ("expiration_date", "Expiration Date"),
]

KNOWN_MATERIALS: dict[str, str] = {
    "pet": "PET",
    "polyethylene terephthalate": "PET",
    "pet resin": "PET",
    "virgin pet": "PET",
    "rpet": "rPET",
    "recycled pet": "rPET",
    "r-pet": "rPET",
    "hdpe": "HDPE",
    "high density polyethylene": "HDPE",
    "high-density polyethylene": "HDPE",
    "rhdpe": "rHDPE",
    "pp": "PP",
    "polypropylene": "PP",
    "bopp": "PP",
    "ldpe": "LDPE",
    "low density polyethylene": "LDPE",
    "lldpe": "LLDPE",
    "pvc": "PVC",
    "ps": "PS",
    "aluminium": "ALUMINIUM",
    "aluminum": "ALUMINIUM",
    "alu": "ALUMINIUM",
    "glass": "GLASS",
    "paper": "PAPER",
    "paperboard": "PAPERBOARD",
    "cardboard": "CARDBOARD",
    "corrugated cardboard": "CARDBOARD",
    "steel": "STEEL",
    "tinplate": "TINPLATE",
    "wood": "WOOD",
}

DATE_FORMATS = (
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%d-%m-%Y",
    "%d/%m/%Y",
    "%m/%d/%Y",
    "%d.%m.%Y",
    "%b %d, %Y",
    "%B %d, %Y",
    "%d %b %Y",
    "%d %B %Y",
)

UNASSIGNED_COMPONENT = "Unassigned (Requires Review)"
PRODUCT_LEVEL_COMPONENT = "Document / Product Level"


@dataclass
class ComponentDef:
    id: str
    name: str
    component_type: str
    material: str


@dataclass
class ValidationIssue:
    code: str
    severity: str
    message: str

    def to_dict(self) -> dict[str, str]:
        return {"code": self.code, "severity": self.severity, "message": self.message}


@dataclass
class ExtractedFactDraft:
    id: str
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
    validation_issues: list[ValidationIssue] = field(default_factory=list)
    line_index: tuple[int, int] | None = None  # (page_number, line_idx) for page highlighting

    @property
    def verification_status(self) -> str:
        return "FLAGGED" if self.validation_issues else "PENDING_REVIEW"


@dataclass
class ExtractionOutcome:
    facts: list[ExtractedFactDraft]
    pages_payload: list[dict[str, Any]]
    summary: dict[str, Any]


# Label matching patterns sorted longest/most specific first
KEY_PATTERNS: list[tuple[str, str, str, tuple[str, ...]]] = [
    (
        "pcr_content_pct",
        "Post-Consumer Recycled Content",
        "percentage",
        (
            "post-consumer recycled content",
            "post consumer recycled content",
            "post-consumer recycled",
            "pcr recycled content",
            "pcr content",
            "pcr %",
            "pcr",
        ),
    ),
    (
        "recycled_content_pct",
        "Recycled Content Percentage",
        "percentage",
        (
            "recycled content percentage",
            "recycled content %",
            "recycled content",
            "recycled pct",
            "rpet content",
            "recycled %",
        ),
    ),
    (
        "recycled_material_type",
        "Recycled Material Type",
        "string",
        (
            "recycled material type",
            "recycled resin type",
            "recycled polymer",
            "pcr material",
            "recycled grade",
        ),
    ),
    (
        "recyclability_claim",
        "Recyclability Declaration",
        "string",
        (
            "recyclability declaration",
            "recyclability claim",
            "recyclability status",
            "recyclability",
            "recyclable",
        ),
    ),
    (
        "material_composition",
        "Material Composition",
        "string",
        (
            "material composition",
            "polymer composition",
            "composition breakdown",
            "resin composition",
            "composition",
        ),
    ),
    (
        "weight_grams",
        "Component Weight",
        "number",
        (
            "component weight",
            "net weight",
            "unit weight",
            "part weight",
            "nominal weight",
            "weight (g)",
            "weight",
            "mass",
        ),
    ),
    (
        "material",
        "Packaging Material",
        "string",
        (
            "packaging material",
            "component material",
            "base material",
            "polymer type",
            "polymer",
            "resin",
            "material",
        ),
    ),
    (
        "component_name",
        "Component Name",
        "string",
        (
            "component name",
            "packaging component",
            "component",
            "part name",
            "part",
        ),
    ),
    (
        "supplier_name",
        "Supplier Name",
        "string",
        ("supplier name", "vendor name", "supplier"),
    ),
    (
        "manufacturer_name",
        "Manufacturer Name",
        "string",
        ("manufacturer name", "producer name", "manufacturer"),
    ),
    (
        "document_issuer",
        "Document Issuer",
        "string",
        ("document issuer", "issued by", "issuer"),
    ),
    (
        "declaration_date",
        "Declaration Date",
        "date",
        ("declaration date", "date of declaration"),
    ),
    (
        "certificate_name",
        "Certificate Name",
        "string",
        ("certificate name", "certificate title", "certification"),
    ),
    (
        "certificate_reference",
        "Certificate Reference",
        "string",
        (
            "certificate reference",
            "certificate ref",
            "certificate number",
            "certificate no",
            "certificate id",
            "cert ref",
            "cert no",
        ),
    ),
    (
        "issuing_organization",
        "Issuing Organization",
        "string",
        (
            "issuing organization",
            "issuing body",
            "certification body",
            "certifying body",
            "accredited body",
        ),
    ),
    (
        "expiration_date",
        "Expiration Date",
        "date",
        ("expiration date", "expiry date", "valid until", "valid through", "expires on"),
    ),
    (
        "issue_date",
        "Issue Date",
        "date",
        ("issue date", "date of issue", "issued on"),
    ),
]


def _normalize_date(raw: str) -> str | None:
    cleaned = raw.strip().rstrip(".")
    for fmt in DATE_FORMATS:
        try:
            dt = datetime.strptime(cleaned, fmt)
            return dt.strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def _normalize_material(raw: str) -> tuple[str | None, list[ValidationIssue]]:
    cleaned = raw.strip()
    lowered = re.sub(r"\s+", " ", cleaned.lower())
    # Match exact or known polymer token inside simple descriptors like "PET (Virgin)"
    if lowered in KNOWN_MATERIALS:
        return KNOWN_MATERIALS[lowered], []
    for key, canonical in KNOWN_MATERIALS.items():
        if re.search(rf"\b{re.escape(key)}\b", lowered):
            return canonical, []
    return None, [
        ValidationIssue(
            code="UNRECOGNIZED_MATERIAL",
            severity="WARNING",
            message=f"Material '{cleaned}' does not match standard packaging polymer classifications.",
        )
    ]


def _normalize_weight(raw: str) -> tuple[str | None, str | None, list[ValidationIssue]]:
    cleaned = raw.strip()
    issues: list[ValidationIssue] = []
    match = re.match(
        r"^\s*([+-]?\d+(?:[.,]\d+)?)\s*([a-zA-Z%]*)\s*$",
        cleaned,
    )
    if not match:
        # Also try extracting number + unit at start if annotated (e.g. "18.5 g (nominal)")
        match = re.match(r"^\s*([+-]?\d+(?:[.,]\d+)?)\s*(kg|mg|g|grams|gram|oz)\b", cleaned, re.I)

    if not match:
        issues.append(
            ValidationIssue(
                code="INVALID_NUMERIC",
                severity="ERROR",
                message=f"Component weight '{cleaned}' is not a valid numeric measurement.",
            )
        )
        return None, None, issues

    num_str = match.group(1).replace(",", ".")
    unit_raw = (match.group(2) or "").strip().lower()
    try:
        val = float(num_str)
    except ValueError:
        issues.append(
            ValidationIssue(
                code="INVALID_NUMERIC",
                severity="ERROR",
                message=f"Component weight '{cleaned}' could not be parsed as a number.",
            )
        )
        return None, None, issues

    if val <= 0:
        issues.append(
            ValidationIssue(
                code="INVALID_NUMERIC",
                severity="ERROR",
                message=f"Component weight must be positive (got {val}).",
            )
        )
        return str(val), unit_raw or None, issues

    if not unit_raw:
        issues.append(
            ValidationIssue(
                code="MISSING_UNIT",
                severity="WARNING",
                message=f"Numeric weight '{cleaned}' is missing a unit (e.g., g or kg).",
            )
        )
        return f"{val:g}", None, issues

    if unit_raw in ("g", "gram", "grams", "gm", "gms"):
        return f"{val:g}", "g", issues
    if unit_raw == "kg":
        return f"{val * 1000:g}", "g", issues
    if unit_raw == "mg":
        return f"{val / 1000:g}", "g", issues
    if unit_raw == "oz":
        return f"{val * 28.3495:.2f}".rstrip("0").rstrip("."), "g", issues

    issues.append(
        ValidationIssue(
            code="MISSING_UNIT",
            severity="WARNING",
            message=f"Unrecognized weight unit '{unit_raw}' for '{cleaned}'.",
        )
    )
    return f"{val:g}", unit_raw, issues


def _normalize_percentage(raw: str) -> tuple[str | None, str | None, list[ValidationIssue]]:
    cleaned = raw.strip()
    issues: list[ValidationIssue] = []
    match = re.match(r"^\s*([+-]?\d+(?:[.,]\d+)?)\s*(%|percent|pct)?\b", cleaned, re.I)
    if not match:
        issues.append(
            ValidationIssue(
                code="INVALID_NUMERIC",
                severity="ERROR",
                message=f"Percentage value '{cleaned}' is not a valid number.",
            )
        )
        return None, None, issues

    num_str = match.group(1).replace(",", ".")
    try:
        val = float(num_str)
    except ValueError:
        issues.append(
            ValidationIssue(
                code="INVALID_NUMERIC",
                severity="ERROR",
                message=f"Percentage value '{cleaned}' could not be parsed.",
            )
        )
        return None, None, issues

    if val < 0 or val > 100:
        issues.append(
            ValidationIssue(
                code="INVALID_PERCENTAGE",
                severity="ERROR",
                message=f"Percentage '{val:g}%' is outside the valid 0–100% range.",
            )
        )
    return f"{val:g}", "%", issues


def _match_component_mentions(text: str, components: list[ComponentDef]) -> list[str]:
    lowered = text.lower()
    matched: list[str] = []
    for comp in components:
        cname = comp.name.lower()
        ctype = comp.component_type.lower()
        tokens = {cname}
        if "body" in cname or ctype == "body":
            tokens.update({"bottle body", "main body", "preform", "body"})
        elif "cap" in cname or ctype == "closure":
            tokens.update({"bottle cap", "closure", "screw cap", "cap"})
        elif "label" in cname or ctype == "label":
            tokens.update({"bottle label", "sleeve label", "wrap label", "label"})

        for tok in tokens:
            if re.search(rf"\b{re.escape(tok)}\b", lowered):
                if comp.name not in matched:
                    matched.append(comp.name)
                break
    return matched


def _resolve_component(
    explicit_context: str | None,
    row_or_line_text: str,
    field_name: str,
    components: list[ComponentDef],
) -> tuple[str, str, list[ValidationIssue]]:
    if field_name not in COMPONENT_LEVEL_FIELDS:
        return PRODUCT_LEVEL_COMPONENT, "PRODUCT_LEVEL", []

    mentions = _match_component_mentions(row_or_line_text, components)
    if len(mentions) == 1:
        return mentions[0], "MAPPED", []
    if len(mentions) > 1:
        return (
            UNASSIGNED_COMPONENT,
            "AMBIGUOUS",
            [
                ValidationIssue(
                    code="AMBIGUOUS_COMPONENT",
                    severity="WARNING",
                    message=(
                        f"Text references multiple components ({', '.join(mentions)}); "
                        "manual component assignment required."
                    ),
                )
            ],
        )

    if explicit_context:
        return explicit_context, "MAPPED", []

    return (
        UNASSIGNED_COMPONENT,
        "AMBIGUOUS",
        [
            ValidationIssue(
                code="AMBIGUOUS_COMPONENT",
                severity="WARNING",
                message="Component reference is missing or ambiguous; cannot auto-assign to Bottle Body, Cap, or Label.",
            )
        ],
    )


def _match_field_key(raw_key: str) -> tuple[str, str, str, str | None] | None:
    """
    Returns (field_name, field_label, data_type, inline_component_hint) if raw_key maps to a tracked attribute.
    """
    cleaned = re.sub(r"[\s_\-]+", " ", raw_key.strip().lower())
    for field_name, field_label, data_type, aliases in KEY_PATTERNS:
        for alias in aliases:
            if cleaned == alias or cleaned.endswith(f" {alias}") or cleaned.startswith(f"{alias} "):
                return field_name, field_label, data_type, raw_key.strip()
            if alias in cleaned and len(cleaned) <= len(alias) + 22:
                return field_name, field_label, data_type, raw_key.strip()
    return None


def _build_fact(
    field_name: str,
    field_label: str,
    data_type: str,
    raw_value: str,
    component_name: str,
    mapping_status: str,
    mapping_issues: list[ValidationIssue],
    page_number: int,
    source_reference: str,
    source_snippet: str,
    confidence: float | None,
    line_index: tuple[int, int] | None = None,
) -> ExtractedFactDraft | None:
    cleaned_val = raw_value.strip()
    if not cleaned_val or cleaned_val.lower() in {"-", "—", "n/a", "na", "none", "null", "unknown"}:
        return None

    issues = list(mapping_issues)
    normalized: str | None = cleaned_val
    unit: str | None = None

    if field_name == "weight_grams":
        normalized, unit, val_issues = _normalize_weight(cleaned_val)
        issues.extend(val_issues)
        current_value = normalized if normalized is not None else cleaned_val
    elif field_name in ("recycled_content_pct", "pcr_content_pct"):
        normalized, unit, val_issues = _normalize_percentage(cleaned_val)
        issues.extend(val_issues)
        current_value = normalized if normalized is not None else cleaned_val
    elif field_name == "material":
        norm_mat, mat_issues = _normalize_material(cleaned_val)
        issues.extend(mat_issues)
        normalized = norm_mat
        current_value = norm_mat or cleaned_val
    elif field_name in ("declaration_date", "issue_date", "expiration_date"):
        norm_dt = _normalize_date(cleaned_val)
        normalized = norm_dt
        current_value = norm_dt or cleaned_val
    elif field_name == "recyclability_claim":
        lowered = cleaned_val.lower()
        if "non-recyclable" in lowered or "not recyclable" in lowered:
            normalized = "Non-Recyclable"
        elif "recyclable" in lowered:
            normalized = "Claimed Recyclable"
        else:
            normalized = cleaned_val
        current_value = cleaned_val
    else:
        current_value = cleaned_val

    return ExtractedFactDraft(
        id=f"fld-{uuid.uuid4().hex[:10]}",
        component_name=component_name,
        field_name=field_name,
        field_label=field_label,
        data_type=data_type,
        original_extracted_value=cleaned_val,
        normalized_value=normalized,
        current_value=current_value,
        unit=unit,
        confidence_score=confidence,
        page_number=page_number,
        source_reference=source_reference,
        source_snippet=source_snippet,
        component_mapping_status=mapping_status,
        validation_issues=issues,
        line_index=line_index,
    )


def _extract_from_table_rows(
    table_rows: list[ParsedTableRow], components: list[ComponentDef]
) -> list[ExtractedFactDraft]:
    facts: list[ExtractedFactDraft] = []
    current_context: str | None = None

    for row in table_rows:
        # First detect explicit component identifier cell in this row
        row_mentions = _match_component_mentions(row.raw_line, components)
        row_component_ctx: str | None = row_mentions[0] if len(row_mentions) == 1 else None
        if len(row_mentions) > 1:
            row_component_ctx = None

        # Track section context on 2-column key-value rows
        if len(row.entries) == 1:
            single = row.entries[0]
            matched_key = _match_field_key(single.header)
            if matched_key and matched_key[0] == "component_name":
                c_mentions = _match_component_mentions(single.value, components)
                current_context = c_mentions[0] if len(c_mentions) == 1 else None

        active_ctx = row_component_ctx if len(row.entries) > 1 else (row_component_ctx or current_context)

        for entry in row.entries:
            matched = _match_field_key(entry.header)
            if not matched:
                continue
            field_name, field_label, data_type, _hint = matched
            comp_name, map_status, map_issues = _resolve_component(
                explicit_context=active_ctx,
                row_or_line_text=f"{entry.header}: {entry.value} ({row.raw_line if len(row.entries) > 1 else ''})",
                field_name=field_name,
                components=components,
            )
            fact = _build_fact(
                field_name=field_name,
                field_label=field_label,
                data_type=data_type,
                raw_value=entry.value,
                component_name=comp_name,
                mapping_status=map_status,
                mapping_issues=map_issues,
                page_number=row.page_number,
                source_reference=entry.cell_ref,
                source_snippet=row.raw_line or f"{entry.header}: {entry.value}",
                confidence=1.0,
            )
            if fact:
                facts.append(fact)

    return facts


def _extract_from_lines(
    read_result: DocumentReadResult, components: list[ComponentDef]
) -> list[ExtractedFactDraft]:
    facts: list[ExtractedFactDraft] = []

    for page in read_result.pages:
        active_component: str | None = None
        seen_components_on_page = {
            m
            for line in page.lines
            for m in _match_component_mentions(line.text, components)
        }
        # Only infer page-level single component if there is no ambiguity across the page
        page_single_comp = (
            next(iter(seen_components_on_page)) if len(seen_components_on_page) == 1 else None
        )

        for l_idx, line in enumerate(page.lines):
            txt = line.text.strip()
            if not txt:
                continue

            # Update section context if line looks like a section header naming one component
            line_mentions = _match_component_mentions(txt, components)
            is_kv = ":" in txt or " - " in txt or "|" in txt
            if not is_kv and len(line_mentions) == 1 and len(txt) <= 80:
                active_component = line_mentions[0]
                continue
            if not is_kv and len(line_mentions) > 1:
                active_component = None

            # Split multi-pair lines separated by '|' or ';'
            segments = [seg.strip() for seg in re.split(r"\s*\|\s*|\s*;\s*", txt) if seg.strip()]
            for seg in segments:
                kv_match = re.match(r"^([^:=]{2,60})\s*[:=]\s*(.+)$", seg)
                if not kv_match:
                    kv_match = re.match(r"^([A-Za-z0-9 %/()_]{2,50})\s+[-—]\s+(.+)$", seg)
                if not kv_match:
                    continue
                raw_key, raw_val = kv_match.group(1).strip(), kv_match.group(2).strip()
                matched = _match_field_key(raw_key)
                if not matched:
                    continue
                field_name, field_label, data_type, key_hint = matched

                if field_name == "component_name":
                    val_mentions = _match_component_mentions(raw_val, components)
                    if len(val_mentions) == 1:
                        active_component = val_mentions[0]
                    else:
                        active_component = None

                ctx_to_use = active_component or page_single_comp
                # Never resolve from active_component if key itself names a different component
                key_mentions = _match_component_mentions(raw_key, components)
                hint_text = f"{key_hint} {raw_val}" if key_mentions else seg
                comp_name, map_status, map_issues = _resolve_component(
                    explicit_context=ctx_to_use,
                    row_or_line_text=hint_text,
                    field_name=field_name,
                    components=components,
                )
                fact = _build_fact(
                    field_name=field_name,
                    field_label=field_label,
                    data_type=data_type,
                    raw_value=raw_val,
                    component_name=comp_name,
                    mapping_status=map_status,
                    mapping_issues=map_issues,
                    page_number=page.page_number,
                    source_reference=line.source_reference,
                    source_snippet=txt,
                    confidence=line.confidence,
                    line_index=(page.page_number, l_idx),
                )
                if fact:
                    facts.append(fact)

    return facts


def _detect_conflicts(
    facts: list[ExtractedFactDraft],
    existing_product_facts: list[dict[str, str]],
) -> int:
    conflict_count = 0
    # 1. Within-document conflicts on same (component_name, field_name)
    groups: dict[tuple[str, str], list[ExtractedFactDraft]] = {}
    for fact in facts:
        if fact.component_name == UNASSIGNED_COMPONENT:
            continue
        groups.setdefault((fact.component_name, fact.field_name), []).append(fact)

    for (comp, _fname), grp in groups.items():
        distinct_vals = {
            (f.normalized_value or f.current_value).strip().lower() for f in grp
        }
        if len(distinct_vals) > 1:
            msg = (
                f"Conflicting values extracted within this document for {comp} ({grp[0].field_label}): "
                + ", ".join(sorted({f.current_value for f in grp}))
                + "."
            )
            for f in grp:
                if not any(i.code == "CONFLICTING_VALUE" for i in f.validation_issues):
                    f.validation_issues.append(
                        ValidationIssue(code="CONFLICTING_VALUE", severity="ERROR", message=msg)
                    )
                    conflict_count += 1

    # 2. Cross-document conflicts against previously extracted facts for the same product
    for fact in facts:
        if fact.component_name == UNASSIGNED_COMPONENT:
            continue
        my_val = (fact.normalized_value or fact.current_value).strip().lower()
        for prev in existing_product_facts:
            if (
                prev["component_name"] == fact.component_name
                and prev["field_name"] == fact.field_name
                and prev["verification_status"] != "REJECTED"
            ):
                prev_val = prev["value"].strip().lower()
                if prev_val and prev_val != my_val:
                    msg = (
                        f"Conflicts with previously extracted value '{prev['display_value']}' "
                        f"from '{prev['document_name']}'."
                    )
                    if not any(i.code == "CONFLICTING_VALUE" for i in fact.validation_issues):
                        fact.validation_issues.append(
                            ValidationIssue(
                                code="CONFLICTING_VALUE", severity="ERROR", message=msg
                            )
                        )
                        conflict_count += 1
                    break

    return conflict_count


def extract_packaging_facts(
    read_result: DocumentReadResult,
    components: list[ComponentDef],
    existing_product_facts: list[dict[str, str]] | None = None,
) -> ExtractionOutcome:
    """
    Converts parsed document text/tables/entities into verified-ready structured facts.
    Never invents missing values and never marks extracted facts as verified.
    """
    facts: list[ExtractedFactDraft] = []
    if read_result.table_rows:
        facts.extend(_extract_from_table_rows(read_result.table_rows, components))
    else:
        facts.extend(_extract_from_lines(read_result, components))

    # Also incorporate Google Cloud Document AI entities when present and not already duplicated
    existing_keys = {
        (f.component_name, f.field_name, (f.normalized_value or f.current_value).lower())
        for f in facts
    }
    for ent in read_result.entities:
        matched = _match_field_key(ent.entity_type)
        if not matched:
            continue
        field_name, field_label, data_type, _ = matched
        comp_name, map_status, map_issues = _resolve_component(
            explicit_context=None,
            row_or_line_text=ent.source_snippet,
            field_name=field_name,
            components=components,
        )
        draft = _build_fact(
            field_name=field_name,
            field_label=field_label,
            data_type=data_type,
            raw_value=ent.normalized_value or ent.mention_text,
            component_name=comp_name,
            mapping_status=map_status,
            mapping_issues=map_issues,
            page_number=ent.page_number,
            source_reference=ent.source_reference,
            source_snippet=ent.source_snippet,
            confidence=ent.confidence,
        )
        if draft:
            dedup_key = (
                draft.component_name,
                draft.field_name,
                (draft.normalized_value or draft.current_value).lower(),
            )
            if dedup_key not in existing_keys:
                existing_keys.add(dedup_key)
                facts.append(draft)

    conflicts = _detect_conflicts(facts, existing_product_facts or [])

    # Highlight lines on pages corresponding to extracted facts
    line_highlight_map: dict[tuple[int, int], str] = {}
    for fact in facts:
        if fact.line_index and fact.line_index not in line_highlight_map:
            line_highlight_map[fact.line_index] = fact.id

    pages_payload: list[dict[str, Any]] = []
    for page in read_result.pages:
        serialized_lines: list[dict[str, Any]] = []
        for idx, line in enumerate(page.lines):
            serialized_lines.append(
                {
                    "id": f"line-{page.page_number}-{idx + 1}",
                    "text": line.text,
                    "sourceReference": line.source_reference,
                    "highlightedFieldId": line_highlight_map.get((page.page_number, idx)),
                }
            )
        pages_payload.append(
            {
                "pageNumber": page.page_number,
                "title": page.title,
                "lines": serialized_lines,
            }
        )

    found_field_names = {f.field_name for f in facts}
    missing_fields = [
        {"fieldName": fname, "fieldLabel": flabel}
        for fname, flabel in EXPECTED_FIELDS
        if fname not in found_field_names
    ]
    validation_issue_count = sum(len(f.validation_issues) for f in facts)
    review_required_count = sum(
        1 for f in facts if f.verification_status in ("PENDING_REVIEW", "FLAGGED")
    )

    summary = {
        "totalFacts": len(facts),
        "reviewRequiredCount": review_required_count,
        "verifiedCount": 0,
        "conflictCount": conflicts,
        "validationIssueCount": validation_issue_count,
        "missingFields": missing_fields,
        "ocrUsed": read_result.ocr_used,
    }

    return ExtractionOutcome(facts=facts, pages_payload=pages_payload, summary=summary)
