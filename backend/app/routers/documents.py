import uuid
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.extraction.service import initiate_extraction
from app.models import (
    EvidenceDocumentModel,
    ProductModel,
    utcnow_iso,
)
from app.schemas import DocumentPreviewSchema, EvidenceDocumentSchema, ExtractionRecordSchema
from app.storage import (
    extract_extension,
    resolve_mime_type,
    storage,
    validate_and_hash_bytes,
)

router = APIRouter(prefix="/api/v1/documents", tags=["Documents"])


def serialize_document(doc: EvidenceDocumentModel) -> EvidenceDocumentSchema:
    return EvidenceDocumentSchema(
        id=doc.id,
        name=doc.name,
        category=doc.category,
        supplier=doc.supplier,
        uploadDate=doc.upload_date,
        fileSizeBytes=doc.file_size_bytes,
        mimeType=doc.mime_type,
        fileExtension=doc.file_extension,
        productId=doc.product_id,
        processingStatus=doc.processing_status,
        pageCount=doc.page_count,
        extractionId=doc.extraction_id,
        expiresAt=doc.expires_at,
        fileHash=doc.file_hash_sha256,
        previewUrl=f"/api/v1/documents/{doc.id}/file?disposition=inline",
        downloadUrl=f"/api/v1/documents/{doc.id}/file?disposition=attachment",
    )


@router.get("", response_model=list[EvidenceDocumentSchema])
def list_documents(
    product_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[EvidenceDocumentSchema]:
    stmt = select(EvidenceDocumentModel).order_by(EvidenceDocumentModel.created_at_dt.desc())
    if product_id:
        stmt = stmt.where(EvidenceDocumentModel.product_id == product_id)
    docs = db.scalars(stmt).all()
    return [serialize_document(d) for d in docs]


@router.post(
    "/upload",
    response_model=EvidenceDocumentSchema,
    status_code=status.HTTP_201_CREATED,
)
async def upload_document(
    file: UploadFile = File(...),
    category: str = Form("TECHNICAL_SPECIFICATION"),
    supplier: str = Form(""),
    product_id: str = Form("prod-aquapure-500"),
    expires_at: str | None = Form(None),
    allow_duplicate: bool = Form(False),
    db: Session = Depends(get_db),
) -> EvidenceDocumentSchema:
    product = db.get(ProductModel, product_id)
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Product '{product_id}' not found.",
        )

    original_name = (file.filename or "").strip()
    if not original_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file must include a filename.",
        )

    ext = extract_extension(original_name)
    content = await file.read()
    file_hash = validate_and_hash_bytes(content, ext)
    mime_type = resolve_mime_type(ext, file.content_type)

    if not allow_duplicate:
        existing_dup = db.scalar(
            select(EvidenceDocumentModel).where(
                EvidenceDocumentModel.product_id == product_id,
                EvidenceDocumentModel.file_hash_sha256 == file_hash,
            )
        )
        if existing_dup is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Duplicate document detected: '{existing_dup.name}' with identical "
                    f"content was already uploaded on {existing_dup.upload_date[:10]}."
                ),
            )

    storage_key = storage.save(original_name, content)
    doc_id = f"doc-{uuid.uuid4().hex[:12]}"
    doc = EvidenceDocumentModel(
        id=doc_id,
        name=original_name,
        category=category,
        supplier=supplier.strip(),
        upload_date=utcnow_iso(),
        file_size_bytes=len(content),
        mime_type=mime_type,
        file_extension=ext.upper(),
        product_id=product_id,
        processing_status="UPLOADED",
        page_count=1,
        extraction_id=None,
        expires_at=expires_at,
        storage_key=storage_key,
        file_hash_sha256=file_hash,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return serialize_document(doc)


@router.get("/{document_id}", response_model=EvidenceDocumentSchema)
def get_document(document_id: str, db: Session = Depends(get_db)) -> EvidenceDocumentSchema:
    doc = db.get(EvidenceDocumentModel, document_id)
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    return serialize_document(doc)


@router.get("/{document_id}/file")
def get_document_file(
    document_id: str,
    disposition: str = Query("inline", pattern="^(inline|attachment)$"),
    db: Session = Depends(get_db),
) -> FileResponse:
    doc = db.get(EvidenceDocumentModel, document_id)
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    file_path = storage.read_path(doc.storage_key)
    return FileResponse(
        path=file_path,
        media_type=doc.mime_type,
        filename=doc.name,
        content_disposition_type=disposition,
    )


@router.get("/{document_id}/preview", response_model=DocumentPreviewSchema)
def get_document_preview(
    document_id: str, db: Session = Depends(get_db)
) -> DocumentPreviewSchema:
    doc = db.get(EvidenceDocumentModel, document_id)
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

    ext = doc.file_extension.lower()
    file_url = f"/api/v1/documents/{doc.id}/file?disposition=inline"

    if ext == "pdf":
        return DocumentPreviewSchema(
            documentId=doc.id,
            name=doc.name,
            fileExtension=doc.file_extension,
            mimeType=doc.mime_type,
            previewType="pdf",
            fileUrl=file_url,
        )
    if ext in ("png", "jpg", "jpeg"):
        return DocumentPreviewSchema(
            documentId=doc.id,
            name=doc.name,
            fileExtension=doc.file_extension,
            mimeType=doc.mime_type,
            previewType="image",
            fileUrl=file_url,
        )
    if ext == "csv":
        file_path = storage.read_path(doc.storage_key)
        raw = file_path.read_text(encoding="utf-8", errors="replace")
        lines = raw.splitlines()[:200]
        return DocumentPreviewSchema(
            documentId=doc.id,
            name=doc.name,
            fileExtension=doc.file_extension,
            mimeType=doc.mime_type,
            previewType="text",
            fileUrl=file_url,
            lines=lines,
        )

    return DocumentPreviewSchema(
        documentId=doc.id,
        name=doc.name,
        fileExtension=doc.file_extension,
        mimeType=doc.mime_type,
        previewType="unsupported",
        fileUrl=file_url,
    )


@router.post("/{document_id}/extract", response_model=ExtractionRecordSchema)
def initiate_document_extraction(
    document_id: str,
    background_tasks: BackgroundTasks,
    force: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> ExtractionRecordSchema:
    """
    Queues AI extraction in the background via Google Cloud Document AI (when configured)
    or the local OCR + structured tabular parser. Never fabricates missing values or marks facts verified.
    """
    from app.routers.extractions import serialize_extraction

    doc = db.get(EvidenceDocumentModel, document_id)
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

    extraction = initiate_extraction(
        db=db,
        doc=doc,
        background_tasks=background_tasks,
        force_retry=force,
        file_storage=storage,
    )
    return serialize_extraction(extraction)


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(document_id: str, db: Session = Depends(get_db)) -> None:
    doc = db.get(EvidenceDocumentModel, document_id)
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    storage_key = doc.storage_key
    db.delete(doc)
    db.commit()
    storage.delete(storage_key)
