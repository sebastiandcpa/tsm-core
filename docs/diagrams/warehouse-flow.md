# Warehouse Flow — CURRENT

> Status: CURRENT · Verified: 2026-09-04. Narrative:
> [`../architecture/WAREHOUSE_ARCHITECTURE.md`](../architecture/WAREHOUSE_ARCHITECTURE.md).

```mermaid
flowchart LR
    PL[Packing List component\ncategoria = PERNERIA]
    STATE["ComponenteOT.estado_suministro\nPendiente → No comprado/En compra\n→ Comprado → En almacén → Despachado"]
    MOV["MovimientoAlmacen\naudit row per change"]
    KPI["warehouse_progress.py\nquantity-weighted % by state"]
    UI["React /warehouse\nGET .../orders, .../supplies\nPUT .../estado"]

    PL --> STATE
    STATE -- "PUT /api/mes/almacen/componentes/<id>/estado\n(warehouse.movements.create, optimistic lock)" --> STATE
    STATE --> MOV
    STATE --> KPI
    KPI --> UI
    UI -- state change --> STATE

    classDef current fill:#eaf2ff,stroke:#2563eb,color:#0f172a;
    class PL,STATE,MOV,KPI,UI current;
```

No requirement header, no purchase order, no delivery entity, no
procurement-system integration — none of that exists. This is the entire
real flow: a state field, an audit trail, and a formula over it. V5.7
(Requirement/Item/Delivery) is FUTURE — see
[TBD-05](../product/PRODUCT_DECISIONS_TBD.md).
