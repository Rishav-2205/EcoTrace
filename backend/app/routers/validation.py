from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas import (
    ValidationReportSchema,
    ValidationResolvePayload,
    ValidationResultSchema,
)
from app.validation.service import (
    get_validation_report,
    resolve_validation_finding,
    run_validation,
)

router = APIRouter(prefix="/api/v1/validation", tags=["Validation"])


@router.get("", response_model=ValidationReportSchema)
def list_validation_results(
    product_id: str = Query(default="prod-aquapure-500"),
    db: Session = Depends(get_db),
) -> ValidationReportSchema:
    return get_validation_report(db, product_id)


@router.post("/run", response_model=ValidationReportSchema)
def execute_validation(
    product_id: str = Query(default="prod-aquapure-500"),
    db: Session = Depends(get_db),
) -> ValidationReportSchema:
    return run_validation(db, product_id)


@router.post("/{finding_id}/resolve", response_model=ValidationResultSchema)
def resolve_finding(
    finding_id: str,
    payload: ValidationResolvePayload,
    db: Session = Depends(get_db),
) -> ValidationResultSchema:
    return resolve_validation_finding(db, finding_id, payload)


@router.patch("/{finding_id}", response_model=ValidationResultSchema)
def patch_finding(
    finding_id: str,
    payload: ValidationResolvePayload,
    db: Session = Depends(get_db),
) -> ValidationResultSchema:
    return resolve_validation_finding(db, finding_id, payload)
