# TSM Core — Secuencia: importar y publicar Packing List

## Propósito

Separar el archivo candidato de la revisión inmutable confirmada.

## Alcance

CORE objetivo. V5.2–V5.3 implementa estructuras y backfill; la integración completa de UI/import service con publicación normalizada debe respetar esta secuencia.

```mermaid
sequenceDiagram
    actor S as Supervisor
    participant UI as UI
    participant I as Import Service
    participant V as Validator
    participant C as Classifier
    participant DB as PostgreSQL

    S->>UI: Seleccionar archivo
    UI->>I: Crear import candidate
    I->>I: Parsear y normalizar
    I->>DB: Guardar importación CANDIDATA
    I-->>UI: Preview + advertencias
    S->>UI: Solicitar validación
    UI->>V: Validar estructura y cantidades
    V-->>UI: Errores o candidato VALIDADO
    S->>UI: Clasificar líneas y confirmar
    UI->>C: Clasificar FABRICACION / PERNERIA / SUMINISTRO / OTRO
    C->>DB: BEGIN
    C->>DB: Crear PackingListRevision ACTIVA
    C->>DB: Crear RevisionItems inmutables
    C->>DB: Marcar revisión anterior SUPERADA
    C->>DB: Marcar importación CONFIRMADA
    C->>DB: Generar o actualizar ProductionComponents para FABRICACION
    C->>DB: COMMIT
    DB-->>UI: Revisión publicada
    Note over I,DB: Archivo importado != PackingListRevision
    Note over C,DB: OTRO exige revisión; Warehouse solo usa líneas gestionables aprobadas
```

## Atomicidad

La publicación, el snapshot de ítems y la materialización productiva deben compartir una frontera transaccional; no se debe editar una revisión publicada.
