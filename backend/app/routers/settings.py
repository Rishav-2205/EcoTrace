import json
from typing import Any
from fastapi import APIRouter, Body, Depends
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import WorkspaceSettingsModel

router = APIRouter(prefix="/api/v1/settings", tags=["Settings"])


@router.get("")
def get_settings(db: Session = Depends(get_db)) -> dict[str, Any]:
    record = db.get(WorkspaceSettingsModel, 1)
    if record is None:
        return {}
    return json.loads(record.payload_json)


@router.put("")
def update_settings(
    payload: dict[str, Any] = Body(...), db: Session = Depends(get_db)
) -> dict[str, Any]:
    record = db.get(WorkspaceSettingsModel, 1)
    if record is None:
        record = WorkspaceSettingsModel(id=1, payload_json=json.dumps(payload))
        db.add(record)
    else:
        record.payload_json = json.dumps(payload)
    db.commit()
    return payload
