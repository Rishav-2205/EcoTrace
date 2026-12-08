import json
import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import PackagingComponentModel, ProductModel, utcnow_iso
from app.schemas import (
    ComponentUpsertPayload,
    PackagingComponentSchema,
    ProductCreatePayload,
    ProductSchema,
    ProductUpdatePayload,
)

router = APIRouter(prefix="/api/v1/products", tags=["Products"])


def serialize_component(c: PackagingComponentModel) -> PackagingComponentSchema:
    return PackagingComponentSchema(
        id=c.id,
        productId=c.product_id,
        name=c.name,
        componentType=c.component_type,
        material=c.material,
        weightGrams=c.weight_grams,
        recycledContentPct=c.recycled_content_pct,
        recyclabilityClaim=c.recyclability_claim,
        recyclabilityClaimVerified=c.recyclability_claim_verified,
        supplierName=c.supplier_name,
        evidenceDocumentIds=[],
        notes=c.notes,
    )


def serialize_product(p: ProductModel) -> ProductSchema:
    return ProductSchema(
        id=p.id,
        name=p.name,
        sku=p.sku,
        category=p.category,
        volumeLabel=p.volume_label,
        description=p.description,
        targetMarkets=json.loads(p.target_markets_json),
        assessmentStatus=p.assessment_status,
        lastAssessmentDate=p.last_assessment_date,
        components=[serialize_component(c) for c in p.components],
        createdAt=p.created_at,
        updatedAt=p.updated_at,
    )


@router.get("", response_model=list[ProductSchema])
def list_products(db: Session = Depends(get_db)) -> list[ProductSchema]:
    products = db.scalars(select(ProductModel)).all()
    return [serialize_product(p) for p in products]


@router.get("/{product_id}", response_model=ProductSchema)
def get_product(product_id: str, db: Session = Depends(get_db)) -> ProductSchema:
    product = db.get(ProductModel, product_id)
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    return serialize_product(product)


@router.post("", response_model=ProductSchema, status_code=status.HTTP_201_CREATED)
def create_product(payload: ProductCreatePayload, db: Session = Depends(get_db)) -> ProductSchema:
    now = utcnow_iso()
    product = ProductModel(
        id=f"prod-{uuid.uuid4().hex[:10]}",
        name=payload.name,
        sku=payload.sku,
        category=payload.category,
        volume_label=payload.volumeLabel,
        description=payload.description,
        target_markets_json=json.dumps(payload.targetMarkets or ["EU"]),
        assessment_status="NOT_ASSESSED",
        last_assessment_date=None,
        created_at=now,
        updated_at=now,
    )
    db.add(product)
    db.commit()
    db.refresh(product)
    return serialize_product(product)


@router.patch("/{product_id}", response_model=ProductSchema)
def update_product(
    product_id: str, payload: ProductUpdatePayload, db: Session = Depends(get_db)
) -> ProductSchema:
    product = db.get(ProductModel, product_id)
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    if payload.name is not None:
        product.name = payload.name
    if payload.sku is not None:
        product.sku = payload.sku
    if payload.category is not None:
        product.category = payload.category
    if payload.volumeLabel is not None:
        product.volume_label = payload.volumeLabel
    if payload.description is not None:
        product.description = payload.description
    if payload.targetMarkets is not None:
        product.target_markets_json = json.dumps(payload.targetMarkets)
    product.updated_at = utcnow_iso()
    db.commit()
    db.refresh(product)
    return serialize_product(product)


@router.post("/{product_id}/components", response_model=PackagingComponentSchema)
def add_component(
    product_id: str, payload: ComponentUpsertPayload, db: Session = Depends(get_db)
) -> PackagingComponentSchema:
    product = db.get(ProductModel, product_id)
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    comp = PackagingComponentModel(
        id=f"comp-{uuid.uuid4().hex[:10]}",
        product_id=product_id,
        name=payload.name,
        component_type=payload.componentType,
        material=payload.material,
        weight_grams=payload.weightGrams,
        recycled_content_pct=payload.recycledContentPct,
        recyclability_claim=payload.recyclabilityClaim,
        recyclability_claim_verified=payload.recyclabilityClaimVerified,
        supplier_name=payload.supplierName,
        notes=payload.notes,
    )
    product.updated_at = utcnow_iso()
    db.add(comp)
    db.commit()
    db.refresh(comp)
    return serialize_component(comp)


@router.put("/{product_id}/components/{component_id}", response_model=PackagingComponentSchema)
def update_component(
    product_id: str,
    component_id: str,
    payload: ComponentUpsertPayload,
    db: Session = Depends(get_db),
) -> PackagingComponentSchema:
    comp = db.get(PackagingComponentModel, component_id)
    if comp is None or comp.product_id != product_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Component not found.")
    comp.name = payload.name
    comp.component_type = payload.componentType
    comp.material = payload.material
    comp.weight_grams = payload.weightGrams
    comp.recycled_content_pct = payload.recycledContentPct
    comp.recyclability_claim = payload.recyclabilityClaim
    comp.supplier_name = payload.supplierName
    comp.notes = payload.notes
    db.commit()
    db.refresh(comp)
    return serialize_component(comp)


@router.delete("/{product_id}/components/{component_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_component(
    product_id: str, component_id: str, db: Session = Depends(get_db)
) -> None:
    comp = db.get(PackagingComponentModel, component_id)
    if comp is None or comp.product_id != product_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Component not found.")
    db.delete(comp)
    db.commit()
