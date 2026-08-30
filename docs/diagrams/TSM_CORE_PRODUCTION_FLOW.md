# TSM Core — Flujo de Producción

Documento de consulta rápida. Ver definición completa en
[TSM_CORE_OPERATING_MODEL.md](../TSM_CORE_OPERATING_MODEL.md).

## Flujo objetivo

```mermaid
flowchart TD
    OT[OT en preparación] --> PL[Crear Packing List]
    PL --> IC[Importación candidata]
    IC --> PV[Preview y validación]
    PV -->|rechazar| IC
    PV -->|confirmar| REV[Revisión PL vigente]
    REV --> CL{Clasificar línea}
    CL -->|FABRICACION| CMP[Componente de fabricación]
    CL -->|PERNERIA/SUMINISTRO| WH[Requerimiento de Almacén]
    CL -->|OTRO| REVIEW[Revisión obligatoria]
    CMP --> RV[Asignar versión de ruta publicada]
    RV --> ASG[Asignar personal]
    ASG --> READY[Paso listo]
    READY --> START[Iniciar sesión]
    START --> EVT[Eventos de avance/pausa/incidencia]
    EVT --> DONE[Completar paso]
    DONE --> NEXT{¿Siguiente paso aplicable?}
    NEXT -->|sí| READY
    NEXT -->|no| FC[Fabricación del componente completa]
```

## Separación de conceptos

```text
Persona ≠ Asignación ≠ Sesión ≠ Evento ≠ Avance agregado
```

| Concepto | Propósito |
|---|---|
| Persona | Directorio operativo |
| Asignación | Quién tiene responsabilidad sobre un paso |
| Sesión | Intervalo real de trabajo de una persona |
| Evento | Hecho ocurrido durante la ejecución |
| Avance agregado | Estado consultable derivado/reconciliado |

Varias personas pueden participar en el mismo paso como `RESPONSABLE` o
`APOYO`. Una asignación sin sesión no acredita trabajo realizado.

```mermaid
sequenceDiagram
    participant S as Supervisor
    participant M as TSM Core
    participant O as Operador
    S->>M: Asigna persona a componente/paso
    M-->>O: Trabajo disponible
    O->>M: Inicia sesión
    O->>M: Registra delta de cantidad
    O->>M: Pausa / reanuda
    O->>M: Reporta incidencia si corresponde
    O->>M: Finaliza paso
    M-->>S: Actualiza WIP, avance y alertas
```

## Progreso canónico

```text
ratio_paso = cantidad_completada / cantidad_requerida

avance_componente =
  Σ(ratio_paso × peso_paso) / Σ(pesos aplicables)

avance_PL/OT =
  Σ(kg_componente × avance_componente) / Σ(kg válidos)
```

- `avance_elemento_proceso` es la fuente futura.
- `Despacho` se excluye del avance físico de fabricación.
- procesos no aplicables se excluyen.
- componentes sin kg se reportan como excepción y no reciben peso inventado.
- Seguimiento, Dashboard y Reportes consumen el mismo servicio.

## Ruta productiva

```mermaid
flowchart LR
    R[Ruta] --> V1[Versión 1 PUBLICADA]
    R --> V2[Versión 2 BORRADOR]
    V1 --> S1[Paso 1: proceso + orden + peso]
    V1 --> S2[Paso 2: proceso + orden + peso]
    V1 --> S3[Paso N]
    C[Componente] --> V1
```

Una versión publicada es inmutable. Editar crea otra versión; los componentes
históricos continúan apuntando a la que ejecutaron.

## Responsabilidad

| Acción | Supervisor | Operador |
|---|---|---|
| Importar/clasificar PL | Responsable | Visualiza contexto |
| Asignar ruta | Responsable | No |
| Asignar personal | Responsable | No |
| Iniciar/pausar/reanudar | Supervisa/corrige | Ejecuta sobre asignación |
| Registrar cantidad | Ajuste excepcional | Evento operativo |
| Incidencia | Resuelve | Reporta |
| Completar paso | Supervisa | Ejecuta si cumple reglas |

## Brechas actuales

1. la reimportación reemplaza físicamente componentes y avances anteriores;
2. rutas carecen de versiones;
3. existen `*_real`, JSON y procesos hardcodeados en paralelo;
4. el operador de planta actual es principalmente de consulta;
5. no existen sesiones, pausas ni eventos de cantidad;
6. PL se presenta como lote aunque no existe entidad lote;
7. algunos desgloses aún ponderan por cantidad, no por kg.

Ninguna de estas brechas se resolverá dentro de la documentación mediante una
funcionalidad ficticia.
