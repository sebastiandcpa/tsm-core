# TSM Core — Responsabilidades, módulos y experiencias

Documento de consulta rápida. Ver definición completa en
[TSM_CORE_OPERATING_MODEL.md](../TSM_CORE_OPERATING_MODEL.md).

## Dominios

```mermaid
flowchart TD
    OT[Órdenes de trabajo: CORE] --> PL[Packing List y clasificación: CORE]
    PL --> PR[Producción: CORE]
    OT --> RM[Resumen y trazabilidad: CORE read model]
    PR --> RM
    PL --> WH[Almacén: OPTIONAL]
    WH --> RM
    Q[Calidad: OPTIONAL] --> RM
    PA[Planeamiento: OPTIONAL] --> RM
    L[Logística: OPTIONAL] --> RM
    RM --> RP[Reportes/exportación: OPTIONAL]
    ID[Identidad/RBAC/Auditoría: CORE] --> OT
    ID --> PR
    ID --> WH
```

### Clasificación

| Clasificación | Áreas |
|---|---|
| CORE | Identidad/RBAC/auditoría, OTs, PL/clasificación, Producción, progreso, resumen/trazabilidad, Dashboard |
| OPTIONAL | Almacén, documentos/fotos, mensajes/notificaciones, Reportes, Planeamiento, Calidad, Logística |
| FUTURE | Inventario/Kardex completo, ERP, portal cliente, IoT, mantenimiento |
| OUT OF SCOPE | Comercial como workflow del core MES actual |

## Enablement y autorización

```mermaid
flowchart LR
    E{Módulo habilitado} -->|no| H[Oculto y rutas no disponibles]
    E -->|sí| P{Usuario tiene capacidad}
    P -->|no| D[Oculto / 403 en backend]
    P -->|sí| C{Tiene acceso al contexto OT}
    C -->|no| D
    C -->|sí| V[Visible y accesible]
```

El sidebar es una proyección de estas reglas, nunca el control de seguridad.

## Roles iniciales

| Rol | Decisión principal |
|---|---|
| Administrador del sistema | Gestionar identidad, capacidades y módulos |
| Supervisor Producción | Preparar, liberar, asignar y controlar fabricación |
| Operador Producción | Ejecutar trabajo asignado y registrar hechos |
| Responsable Almacén | Atender requerimientos y entregas |
| Planeamiento | Priorizar/programar, si está habilitado |
| Calidad | Inspeccionar/liberar, si está habilitado |
| Logística | Confirmar despacho externo, si está habilitado |
| Consulta/Gerencia | Consumir read models autorizados |

## RACI/Light

R = ejecuta, A = responde por el resultado, C = consultado, V = visualiza.

| Área | Admin | Supervisor | Operador | Almacén | Plan. | Calidad | Logística | Consulta |
|---|---|---|---|---|---|---|---|---|
| Configuración OT | V | A/R | V | V | C | V | V | V |
| Packing List | V | A/R | V | V | C | C | V | V |
| Clasificación | V | A/R | V | C | V | C | V | V |
| Rutas | V | A/R | V | V | C | C | V | V |
| Personal | V | A/R | V | V | C | V | V | V |
| Ejecución | V | A | R | V | V | C | V | V |
| Requerimiento | V | C | V | A/R | C | V | V | V |
| Entrega interna | V | C | C | A/R | V | V | V | V |
| Inspección | V | C | V | V | V | A/R | V | V |
| Despacho externo | V | C | V | C | C | C | A/R | V |
| Cierre OT | V | A/R | V | C | C | C | C | V |
| Usuarios/permisos | A/R | — | — | — | — | — | — | — |

## Experiencias

### Operador

```text
Mi trabajo asignado
→ iniciar
→ registrar cantidad o incidencia
→ pausar/reanudar
→ finalizar
→ siguiente trabajo permitido
```

No necesita matriz completa, configuración de rutas ni KPIs administrativos.

### Supervisor

```text
OTs activas + WIP + retrasos + bloqueos
→ abrir OT/proceso
→ asignar o corregir
→ resolver excepción
→ controlar finalización
```

### Almacén

```text
Requerimientos pendientes/excepciones
→ gestionar
→ preparar/disponibilizar
→ entregar cantidad
→ cerrar saldo
```

### Consulta/Gerencia

Consume estado global, tendencias, excepciones e informes sin ejecutar cambios.

## Sidebar derivado

```text
Dashboard
Órdenes de trabajo
Producción
  Trabajo activo / Panel
  Mi trabajo (operador)
Almacén                  [módulo + permiso]
Planeamiento             [módulo + permiso]
Calidad                  [módulo + permiso]
Logística                [módulo + permiso]
Reportes                 [módulo + permiso]
Administración           [capacidad]
```

Seguimiento vive dentro del dominio o del resumen integral de OT; no es un
tercer motor ni un módulo superior independiente.

## Capacidades, no nombres de rol

Ejemplos:

```text
orders.create / orders.prepare / orders.close
packing_lists.import / packing_lists.confirm
production.assign / production.execute / production.adjust
warehouse.request / warehouse.manage / warehouse.deliver
quality.inspect / logistics.dispatch
reports.view / audit.view / modules.manage
```

Una persona puede combinar roles. El backend evalúa capacidades efectivas y
contexto; `usuarios.rol` y comparaciones directas con `admin` son compatibilidad
temporal.
