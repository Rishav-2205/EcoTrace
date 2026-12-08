import json
from typing import Any
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import (
    ComplianceAssessmentModel,
    EvidenceDocumentModel,
    ExtractedFieldModel,
    ProductModel,
    RiskFindingModel,
)
from app.routers.documents import serialize_document

router = APIRouter(prefix="/api/v1/dashboard", tags=["Dashboard"])


@router.get("/overview")
def get_dashboard_overview(
    product_id: str | None = Query(default=None),
    region: str = Query(default="EU"),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    products = db.scalars(select(ProductModel)).all()
    active_product = next((p for p in products if p.id == product_id), None) or (
        products[0] if products else None
    )
    active_pid = active_product.id if active_product else None

    docs = db.scalars(
        select(EvidenceDocumentModel).order_by(EvidenceDocumentModel.created_at_dt.desc())
    ).all()
    assessments = db.scalars(
        select(ComplianceAssessmentModel).where(
            ComplianceAssessmentModel.product_id == active_pid
        )
    ).all() if active_pid else []
    latest_assessment = assessments[-1] if assessments else None

    pending_reviews = db.scalars(
        select(ExtractedFieldModel).where(
            ExtractedFieldModel.verification_status.in_(["PENDING_REVIEW", "FLAGGED"])
        )
    ).all()

    findings = db.scalars(select(RiskFindingModel)).all()

    breakdown = []
    if latest_assessment:
        counts = json.loads(latest_assessment.summary_counts_json)
        breakdown = [{"status": k, "count": v} for k, v in counts.items()]

    return {
        "kpis": {
            "totalProducts": len(products),
            "totalDocuments": len(docs),
            "complianceStatus": active_product.assessment_status if active_product else "NOT_ASSESSED",
            "productsAssessed": sum(1 for p in products if p.last_assessment_date is not None),
            "compliancePassRate": None,
            "potentialComplianceGaps": sum(1 for f in findings if f.status != "RESOLVED"),
            "dataCompletenessPct": 0,
            "documentsProcessed": sum(1 for d in docs if d.processing_status == "EXTRACTED"),
            "pendingReviews": len(pending_reviews),
            "hasHistoricalBaseline": False,
            "previousCompliancePassRate": None,
        },
        "hasAssessment": latest_assessment is not None,
        "assessmentBreakdown": breakdown,
        "regionalSummaries": [],
        "recentDocuments": [serialize_document(d).model_dump() for d in docs[:5]],
        "recentActivities": [],
        "recentFindings": [],
    }
