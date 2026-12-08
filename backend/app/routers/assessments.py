import json
import uuid
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import (
    ComplianceAssessmentModel,
    EvidenceDocumentModel,
    ProductModel,
    RecommendationModel,
    RegulatoryRequirementModel,
    RiskFindingModel,
    utcnow_iso,
)
from app.schemas import (
    AssessmentRunPayload,
    ComplianceAssessmentSchema,
    FindingUpdatePayload,
    RecommendationSchema,
    RecommendationUpdatePayload,
    RegulatoryRequirementSchema,
    RiskFindingSchema,
)

router = APIRouter(prefix="/api/v1", tags=["Assessment & Compliance"])


@router.get("/requirements", response_model=list[RegulatoryRequirementSchema])
def list_requirements(
    jurisdiction: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[RegulatoryRequirementSchema]:
    stmt = select(RegulatoryRequirementModel)
    if jurisdiction:
        stmt = stmt.where(RegulatoryRequirementModel.jurisdiction == jurisdiction)
    rows = db.scalars(stmt).all()
    return [
        RegulatoryRequirementSchema(
            id=r.id,
            code=r.code,
            name=r.name,
            jurisdiction=r.jurisdiction,
            legalSource=r.legal_source,
            effectiveDate=r.effective_date,
            applicableCategory=r.applicable_category,
            materialScope=r.material_scope,
            description=r.description,
            assessmentRuleSummary=r.assessment_rule_summary,
            ruleVersion=r.rule_version,
            verificationLevel=r.verification_level,
            bindingNature=r.binding_nature,
            lastVerificationDate=r.last_verification_date,
        )
        for r in rows
    ]


@router.get("/assessments", response_model=list[ComplianceAssessmentSchema])
def list_assessments(
    product_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[ComplianceAssessmentSchema]:
    stmt = select(ComplianceAssessmentModel)
    if product_id:
        stmt = stmt.where(ComplianceAssessmentModel.product_id == product_id)
    rows = list(reversed(db.scalars(stmt).all()))
    return [
        ComplianceAssessmentSchema(
            id=a.id,
            productId=a.product_id,
            productName=a.product_name,
            regions=json.loads(a.regions_json),
            createdAt=a.created_at,
            status=a.status,
            isDemonstrationRun=a.is_demonstration_run,
            summaryCounts=json.loads(a.summary_counts_json),
            results=json.loads(a.results_json),
        )
        for a in rows
    ]


@router.post("/assessments", response_model=ComplianceAssessmentSchema)
def run_assessment(
    payload: AssessmentRunPayload, db: Session = Depends(get_db)
) -> ComplianceAssessmentSchema:
    product = db.get(ProductModel, payload.productId)
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")

    reqs = db.scalars(
        select(RegulatoryRequirementModel).where(
            RegulatoryRequirementModel.jurisdiction.in_(payload.regions or ["EU"])
        )
    ).all()
    docs = db.scalars(
        select(EvidenceDocumentModel).where(EvidenceDocumentModel.product_id == product.id)
    ).all()

    results = []
    new_findings: list[RiskFindingModel] = []
    new_recs: list[RecommendationModel] = []

    for idx, req in enumerate(reqs):
        result_status = "UNKNOWN"
        observed = "Not provided"
        explanation = "Insufficient packaging attributes or supporting evidence to evaluate."

        if req.code == "EU-PPWR-INV-01":
            missing_weights = [
                c for c in product.components if c.weight_grams is None or c.weight_grams <= 0
            ]
            if not missing_weights and len(docs) > 0:
                result_status = "PASS"
                observed = ", ".join(
                    f"{c.name}: {c.material} ({c.weight_grams} g)" for c in product.components
                )
                explanation = "All packaging components have declared materials, weights, and linked documentation."
            else:
                observed = f"{len(product.components) - len(missing_weights)}/{len(product.components)} components with weights; {len(docs)} document(s)"
                explanation = "Component weights and/or supporting packaging specifications are incomplete."

        elif req.code == "EU-SUPD-CAP-02":
            if len(docs) > 0:
                observed = f"{len(docs)} document(s) uploaded — awaiting tethered-cap extraction verification"
            else:
                observed = "No closure technical specification uploaded"

        elif req.code == "EU-SUPD-RPET-03":
            body = next((c for c in product.components if c.component_type == "Body"), None)
            if body and body.recycled_content_pct is not None and any(
                d.category == "RECYCLED_CONTENT_CERTIFICATE" for d in docs
            ):
                result_status = "PASS"
                observed = f"{body.recycled_content_pct}% rPET supported by certificate"
                explanation = "Declared recycled content is backed by an uploaded certificate."
            else:
                observed = "Recycled content % and/or supporting certificate not provided"

        if result_status in ("UNKNOWN", "FAIL", "CONFLICT"):
            f_id = f"FND-{uuid.uuid4().hex[:6].upper()}"
            new_findings.append(
                RiskFindingModel(
                    id=f_id,
                    product_id=product.id,
                    product_name=product.name,
                    component_name=req.material_scope,
                    jurisdiction=req.jurisdiction,
                    finding_type="MISSING_INFORMATION",
                    severity="MEDIUM",
                    title=f"{req.name}: insufficient verified evidence",
                    description=explanation,
                    status="OPEN",
                    created_at=utcnow_iso(),
                    evidence_refs_json=json.dumps(
                        [{"documentId": d.id, "documentName": d.name, "pageNumber": 1} for d in docs[:2]]
                    ),
                    resolution_history_json="[]",
                )
            )
            new_recs.append(
                RecommendationModel(
                    id=f"rec-{uuid.uuid4().hex[:8]}",
                    title=f"Provide evidence for {req.name}",
                    product_id=product.id,
                    component_name=req.material_scope,
                    related_finding_id=f_id,
                    related_finding_title=f"{req.name}: insufficient verified evidence",
                    reasoning=explanation,
                    priority="MEDIUM",
                    expected_improvement=f"Enables evaluation of {req.code}.",
                    supporting_evidence_json="[]",
                    status="OPEN",
                    updated_at=utcnow_iso(),
                )
            )

        results.append(
            {
                "id": f"ar-{uuid.uuid4().hex[:8]}-{idx}",
                "assessmentId": "",
                "requirementId": req.id,
                "requirementCode": req.code,
                "requirementName": req.name,
                "jurisdiction": req.jurisdiction,
                "applicableComponent": req.material_scope,
                "observedValue": observed,
                "expectedValue": "Verified attribute & supporting evidence",
                "result": result_status,
                "explanation": explanation,
                "legalSourceReference": req.legal_source,
                "effectiveDate": req.effective_date,
                "verificationLevel": req.verification_level,
                "bindingNature": req.binding_nature,
                "supportingEvidence": [
                    {"documentId": d.id, "documentName": d.name, "pageNumber": 1}
                    for d in docs[:2]
                ],
            }
        )

    summary = {"PASS": 0, "FAIL": 0, "UNKNOWN": 0, "CONFLICT": 0, "NOT_APPLICABLE": 0}
    for r in results:
        summary[r["result"]] += 1

    asm_id = f"asm-{uuid.uuid4().hex[:10]}"
    for r in results:
        r["assessmentId"] = asm_id

    now = utcnow_iso()
    assessment = ComplianceAssessmentModel(
        id=asm_id,
        product_id=product.id,
        product_name=product.name,
        regions_json=json.dumps(payload.regions or ["EU"]),
        created_at=now,
        status="COMPLETED",
        is_demonstration_run=True,
        summary_counts_json=json.dumps(summary),
        results_json=json.dumps(results),
    )

    # Replace open findings/recs for this product with current assessment outputs
    for old_f in db.scalars(
        select(RiskFindingModel).where(RiskFindingModel.product_id == product.id)
    ).all():
        db.delete(old_f)
    for old_r in db.scalars(
        select(RecommendationModel).where(RecommendationModel.product_id == product.id)
    ).all():
        db.delete(old_r)

    db.add(assessment)
    db.add_all(new_findings)
    db.add_all(new_recs)
    product.last_assessment_date = now
    product.assessment_status = (
        "FAIL"
        if summary["FAIL"] > 0
        else "CONFLICT"
        if summary["CONFLICT"] > 0
        else "UNKNOWN"
        if summary["UNKNOWN"] > 0
        else "PASS"
    )
    db.commit()

    return ComplianceAssessmentSchema(
        id=assessment.id,
        productId=assessment.product_id,
        productName=assessment.product_name,
        regions=payload.regions or ["EU"],
        createdAt=assessment.created_at,
        status=assessment.status,
        isDemonstrationRun=assessment.is_demonstration_run,
        summaryCounts=summary,
        results=results,
    )


@router.get("/findings", response_model=list[RiskFindingSchema])
def list_findings(db: Session = Depends(get_db)) -> list[RiskFindingSchema]:
    rows = db.scalars(select(RiskFindingModel)).all()
    return [
        RiskFindingSchema(
            id=f.id,
            productId=f.product_id,
            productName=f.product_name,
            componentName=f.component_name,
            jurisdiction=f.jurisdiction,
            findingType=f.finding_type,
            severity=f.severity,
            title=f.title,
            description=f.description,
            status=f.status,
            createdAt=f.created_at,
            evidenceRefs=json.loads(f.evidence_refs_json),
            resolutionHistory=json.loads(f.resolution_history_json),
        )
        for f in rows
    ]


@router.patch("/findings/{finding_id}", response_model=RiskFindingSchema)
def update_finding(
    finding_id: str, payload: FindingUpdatePayload, db: Session = Depends(get_db)
) -> RiskFindingSchema:
    finding = db.get(RiskFindingModel, finding_id)
    if finding is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Finding not found.")
    finding.status = payload.status
    history = json.loads(finding.resolution_history_json)
    history.append(
        {
            "id": f"rh-{uuid.uuid4().hex[:6]}",
            "timestamp": utcnow_iso(),
            "actor": "Workspace Reviewer",
            "action": f"Status updated to {payload.status}",
            "note": payload.note,
        }
    )
    finding.resolution_history_json = json.dumps(history)
    db.commit()
    db.refresh(finding)
    return RiskFindingSchema(
        id=finding.id,
        productId=finding.product_id,
        productName=finding.product_name,
        componentName=finding.component_name,
        jurisdiction=finding.jurisdiction,
        findingType=finding.finding_type,
        severity=finding.severity,
        title=finding.title,
        description=finding.description,
        status=finding.status,
        createdAt=finding.created_at,
        evidenceRefs=json.loads(finding.evidence_refs_json),
        resolutionHistory=history,
    )


@router.get("/recommendations", response_model=list[RecommendationSchema])
def list_recommendations(db: Session = Depends(get_db)) -> list[RecommendationSchema]:
    rows = db.scalars(select(RecommendationModel)).all()
    return [
        RecommendationSchema(
            id=r.id,
            title=r.title,
            productId=r.product_id,
            componentName=r.component_name,
            relatedFindingId=r.related_finding_id,
            relatedFindingTitle=r.related_finding_title,
            reasoning=r.reasoning,
            priority=r.priority,
            expectedImprovement=r.expected_improvement,
            supportingEvidence=json.loads(r.supporting_evidence_json),
            status=r.status,
            correctiveActionNote=r.corrective_action_note,
            updatedAt=r.updated_at,
        )
        for r in rows
    ]


@router.patch("/recommendations/{rec_id}", response_model=RecommendationSchema)
def update_recommendation(
    rec_id: str, payload: RecommendationUpdatePayload, db: Session = Depends(get_db)
) -> RecommendationSchema:
    rec = db.get(RecommendationModel, rec_id)
    if rec is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Recommendation not found."
        )
    rec.status = payload.status
    if payload.correctiveActionNote is not None:
        rec.corrective_action_note = payload.correctiveActionNote
    rec.updated_at = utcnow_iso()
    db.commit()
    db.refresh(rec)
    return RecommendationSchema(
        id=rec.id,
        title=rec.title,
        productId=rec.product_id,
        componentName=rec.component_name,
        relatedFindingId=rec.related_finding_id,
        relatedFindingTitle=rec.related_finding_title,
        reasoning=rec.reasoning,
        priority=rec.priority,
        expectedImprovement=rec.expected_improvement,
        supportingEvidence=json.loads(rec.supporting_evidence_json),
        status=rec.status,
        correctiveActionNote=rec.corrective_action_note,
        updatedAt=rec.updated_at,
    )
