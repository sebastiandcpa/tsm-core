# TSM Core — Casos de uso generales

## Propósito

Relacionar actores con capacidades CORE, administrativas y Warehouse planificado.

## Alcance y leyenda

Las líneas discontinuas indican **PLANNED V5.7**. “Gestionar OT” agrupa creación, actualización, cancelación y bloqueo; no concede automáticamente todas esas acciones a un mismo rol.

```mermaid
flowchart LR
    ADMIN((Administrador))
    SUP((Supervisor Producción))
    OP((Operador))
    WH((Warehouse))
    VIEW((Consulta / Gerencia))

    subgraph SYS[TSM Core]
      subgraph ORD[Órdenes y Packing List - CORE]
        UC1[Crear y actualizar OT]
        UC2[Cancelar OT]
        UC3[Bloquear o desbloquear OT]
        UC4[Importar y validar Packing List]
        UC5[Clasificar líneas y publicar revisión]
      end
      subgraph PROD[Producción - CORE]
        UC6[Definir, versionar y publicar ruta]
        UC7[Asignar personal]
        UC8[Iniciar, pausar y reanudar trabajo]
        UC9[Registrar avance y finalizar proceso]
        UC10[Reportar y resolver incidencia]
      end
      subgraph READ[Lectura - CORE]
        UC11[Consultar seguimiento OT]
        UC12[Consultar Dashboard]
        UC13[Consultar trazabilidad]
      end
      subgraph W[Warehouse - PLANNED V5.7]
        UC14[Crear requerimiento]
        UC15[Gestionar compra o preparación]
        UC16[Registrar entrega interna]
      end
      subgraph ADM[Administración]
        UC17[Gestionar usuarios]
        UC18[Gestionar roles y permisos]
        UC19[Gestionar módulos]
      end
    end

    ADMIN --> UC17
    ADMIN --> UC18
    ADMIN --> UC19
    SUP --> UC1
    SUP --> UC2
    SUP --> UC3
    SUP --> UC4
    SUP --> UC5
    SUP --> UC6
    SUP --> UC7
    SUP --> UC10
    SUP --> UC11
    SUP --> UC12
    SUP --> UC13
    OP --> UC8
    OP --> UC9
    OP --> UC10
    OP --> UC11
    WH -.-> UC14
    WH -.-> UC15
    WH -.-> UC16
    WH -.-> UC11
    VIEW --> UC11
    VIEW --> UC12
    VIEW --> UC13
```

## Nota de autorización

Los casos reflejan responsabilidad funcional, no una matriz de permisos definitiva. Cancelar, bloquear, ajustar o cerrar requieren autoridad explícita en RBAC.
