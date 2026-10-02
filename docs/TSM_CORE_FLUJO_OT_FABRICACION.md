# TSM Core — flujo de una OT hasta el cierre de fabricación

Este documento describe el recorrido operativo de una Orden de Trabajo (OT) en
TSM Core: creación, Packing List, fabricación, tareo, fotografías, avance y
cierre. El flujo separa dos hechos que suelen confundirse:

- **Fecha de fabricación:** el día en que se trabajó el elemento o proceso.
- **Horas de fabricación:** los intervalos registrados en el tareo, por persona,
  OT y proceso.

Una fecha no crea horas y unas horas no cambian por sí solas la fecha declarada.
El sistema las cruza para dar contexto y evidencia.

## Actores y responsabilidad

| Actor | Responsabilidad dentro del flujo |
|---|---|
| Responsable MES / Administración | Configuración, permisos, creación o corrección controlada de OT, cierre administrativo |
| Producción Oficina | Preparar PL y rutas, registrar tareo, revisar fotos, asignar personas, registrar avance e incidencias |
| Producción Planta / capturista autorizado | Apoyar la captura de horas y evidencia cuando la política de permisos lo habilite |
| Personal de producción | Persona identificada en el tareo, en una foto o en una asignación de trabajo; no se infiere su identidad por nombre |
| Comercial | Activar o consultar una OT según sus permisos; puede consultar el detalle por OT que tenga autorizado, pero no el tareo global |
| Ingeniería | Fuente externa del Packing List y documentos técnicos; su rol documental se mantiene separado del registro de ejecución |
| Google Drive | Almacenamiento de fotos y documentos de la OT; TSM Core conserva la referencia y el estado operativo |

## Diagrama de casos de uso

```mermaid
flowchart LR
    MES(("Responsable MES<br/>/ Administración"))
    OFI(("Producción<br/>Oficina"))
    PLA(("Producción Planta<br/>/ capturista autorizado"))
    PER(("Personal de<br/>producción"))
    COM(("Comercial"))
    ING(("Ingeniería"))
    DRV(("Google Drive"))

    subgraph CORE["TSM CORE — ciclo operativo de fabricación"]
        direction TB
        UC1["Crear y editar OT"]
        UC2["Cargar y validar Packing List"]
        UC3["Definir ruta y procesos"]
        UC4["Declarar fechas reales<br/>de fabricación"]
        UC5["Registrar tareo por persona,<br/>OT, proceso y horario"]
        UC6["Subir fotos por mes y día"]
        UC7["Identificar participantes<br/>en varias fotos"]
        UC8["Cruzar foto + hora + OT<br/>+ proceso"]
        UC9["Revisar y enviar fotos<br/>a la OT"]
        UC10["Consultar personas sugeridas<br/>para un Packing List"]
        UC11["Elegir y asignar personas<br/>al elemento/proceso"]
        UC12["Iniciar, pausar y cerrar<br/>sesiones de trabajo"]
        UC13["Registrar avance e incidencias"]
        UC14["Completar fabricación<br/>cuando todo está al 100%"]
        UC15["Cerrar la OT<br/>administrativamente"]
        UC16["Consultar seguimiento,<br/>costos y trazabilidad"]
    end

    MES --- UC1
    MES --- UC2
    MES --- UC15
    OFI --- UC1
    OFI --- UC2
    OFI --- UC3
    OFI --- UC4
    OFI --- UC5
    OFI --- UC6
    OFI --- UC7
    OFI --- UC8
    OFI --- UC9
    OFI --- UC10
    OFI --- UC11
    OFI --- UC12
    OFI --- UC13
    OFI --- UC14
    PLA --- UC5
    PLA --- UC6
    PER --- UC5
    PER --- UC7
    COM --- UC16
    ING --- UC2
    UC6 -->|archivo y referencia| DRV
    UC9 -->|mueve el mismo archivo<br/>a la carpeta de la OT| DRV
    UC8 -.->|si hay conflicto| UC9
    UC10 -.->|recomendación, no asignación automática| UC11
    UC13 --> UC14
    UC14 --> UC15
```

**Reglas del diagrama:** identificar una persona no publica una foto; registrar
horas no completa un Packing List; completar fabricación no cierra la OT. Cada
acción conserva su propio actor, fecha, versión y auditoría.

## Flujo general de una OT

```mermaid
flowchart TD
    A([Necesidad de fabricar]) --> B[Crear OT<br/>cliente, proyecto, fechas y permisos]
    B --> C[Importar o registrar Packing List]
    C --> D{¿PL válido y publicado?}
    D -- No --> C1[Corregir datos o rechazar importación] --> C
    D -- Sí --> E[Seleccionar componente y proceso<br/>según la ruta de fabricación]
    E --> F[Marcar la OT en ejecución<br/>y preparar el elemento]

    F --> G[Declarar fecha real de fabricación<br/>inicio y término opcional]
    F --> H[Registrar tareo por persona<br/>fecha, hora inicial/final, OT y proceso]
    F --> I[Subir fotos del día<br/>se conserva fecha y hora de captura]

    I --> J[Seleccionar una o varias fotos]
    J --> K[Asignar uno o varios trabajadores<br/>por su ID de personal]
    H --> L[Consultar tramos de tareo]
    K --> M{¿Cada foto tiene<br/>un destino único?}
    L --> M
    M -- No --> N[Dejar pendiente y revisar<br/>persona, hora, OT o proceso]
    N --> K
    M -- Sí --> O[Mostrar OT/proceso propuestos<br/>y pedir confirmación]
    O --> P[Enviar lote de fotos]
    P --> Q[Mover el mismo archivo a Drive<br/>y registrar publicación en la OT]

    H --> R[Consultar personas sugeridas<br/>para el elemento/PL]
    Q --> R
    R --> S[Elegir explícitamente quién trabajó<br/>en ese elemento y proceso]
    S --> T[Asignar personal y abrir sesión]
    T --> U[Registrar avance, pausas,<br/>incidencias y correcciones justificadas]
    U --> V{¿Cantidad y procesos completos<br/>y no quedan sesiones abiertas?}
    V -- No --> T
    V -- Sí --> W[Completar fabricación de la OT<br/>acción explícita y auditada]
    W --> X{¿Se requiere cierre administrativo?}
    X -- Sí --> Y[Cerrar OT con permiso de Administración]
    X -- No --> Z([Producción completada,<br/>OT aún abierta])
    Y --> Z2([OT cerrada])
```

## Flujo de fotos y tareo

```mermaid
sequenceDiagram
    actor Oficina as Producción Oficina
    actor Planta as Capturista de planta
    participant Bandeja as Bandeja diaria de fotos
    participant Tareo as Tareo de producción
    participant Cruce as Motor de cruce
    participant OT as OT / Packing List
    participant Drive as Google Drive

    Planta->>Bandeja: Sube foto del día
    Bandeja->>Bandeja: Guarda captura, día de carpeta y archivo original
    Oficina->>Bandeja: Selecciona varias fotos
    Oficina->>Bandeja: Asigna IDs de participantes
    Oficina->>Tareo: Registra fecha, hora, OT y proceso por persona
    Tareo-->>Cruce: Expone intervalos autorizados
    Bandeja-->>Cruce: Entrega captura y participantes
    Cruce-->>Oficina: Propone OT/proceso o marca conflicto
    Oficina->>OT: Confirma el destino del lote
    OT->>Drive: Mueve el mismo archivo a la carpeta de la OT
    OT-->>Bandeja: Conserva referencia, historial y estado publicado
```

La regla de destino es estricta: la hora de captura debe coincidir con un tramo
de tareo de la persona en la misma OT y proceso. Si una persona trabajó en dos
OT a la misma hora, la foto queda pendiente; el sistema no elige por mayoría,
proximidad ni cargo habitual.

## Casos de uso principales

### UC-01 — Crear una OT

**Actor:** Responsable MES o Producción Oficina. El actor registra la identidad
de la OT, cliente/proyecto, fechas y datos mínimos. La OT nace disponible para
preparación; su estado no se deduce del porcentaje de avance.

**Excepciones:** número repetido, datos inválidos, usuario sin permiso o OT
archivada. El sistema rechaza la operación y conserva la versión anterior.

### UC-02 — Preparar el Packing List y la ruta

**Actor:** Producción Oficina; Ingeniería entrega la fuente cuando corresponda.
Se importa o corrige el PL, se selecciona el componente que se fabricará y se
relaciona con el proceso de la ruta. Una OT puede tener varios PL y lotes.

**Regla:** preparar un PL no significa que todos sus elementos estén fabricados.
Una revisión o componente con conflicto se corrige antes de usarlo en ejecución.

### UC-03 — Declarar la fecha real de fabricación

**Actor:** Producción Oficina. Se registra el día real de inicio del elemento y
el término cuando finaliza. Se permiten correcciones retrospectivas justificadas
y no se permite declarar una fecha futura de planta.

**Regla:** esta fecha sirve para producción y planificación; no reemplaza las
horas del tareo.

### UC-04 — Registrar el tareo

**Actor:** Producción Oficina o capturista con permiso. Cada intervalo contiene
persona, fecha de trabajo, hora inicial, hora final, OT y proceso. El sistema
calcula las horas, evita solapes y conserva cambios/anulaciones.

**Resultado:** el intervalo puede alimentar el cruce de fotos y la recomendación
de personas, pero no asigna automáticamente un elemento de un PL.

### UC-05 — Identificar y enviar fotos

**Actor:** Producción Oficina. Se cargan fotos en la bandeja del mes y día,
se asignan IDs de participantes en bloque y se revisan los destinos propuestos.
Las fotos con datos incompletos o destinos incompatibles permanecen pendientes.

**Resultado:** al confirmar el lote, se publica la evidencia en la OT y Drive
mueve el mismo archivo a la carpeta de fotografías correspondiente. La vista
diaria conserva su historial.

### UC-06 — Recomendar personas para un Packing List

**Actor:** Producción Oficina. Al abrir un componente/proceso, TSM Core consulta
trabajadores que aparecen en el tareo de esa OT/proceso y las fotos asociadas.

**Regla crítica:** la lista es una recomendación. El usuario debe elegir y
asignar las personas al elemento porque una OT puede tener varios PL, lotes o
componentes trabajados por equipos distintos.

### UC-07 — Ejecutar y registrar fabricación

**Actor:** Producción Oficina, o planta si se habilita el permiso de ejecución.
Se asigna personal, se inicia una sesión, se pausa/reanuda cuando corresponde,
se registra cantidad, se reportan incidencias y se corrige con motivo cuando
es necesario.

**Invariante:** asignación, sesión, avance, foto y tareo son hechos distintos.
Ninguno debe inventar o completar los otros.

### UC-08 — Completar producción y cerrar la OT

**Actor:** Administración o usuario con el permiso correspondiente. La
fabricación se completa sólo cuando el alcance fabricable está al 100% y no hay
sesiones abiertas o pausadas. El cierre administrativo es posterior y separado.

```mermaid
stateDiagram-v2
    [*] --> Preparacion: OT creada y PL disponible
    Preparacion --> En_ejecucion: iniciar fabricación
    En_ejecucion --> En_ejecucion: tareo, fotos, sesiones y avance
    En_ejecucion --> Completada: 100% + sesiones cerradas
    Completada --> Cerrada: cierre administrativo autorizado
    Completada --> Completada: consultar o corregir según permiso
    Cerrada --> [*]
```

## Permisos y visibilidad

| Capacidad | Producción Oficina | Producción Planta | Comercial | Administración |
|---|---:|---:|---:|---:|
| Crear/editar OT y PL | Sí | No | Según alcance | Sí |
| Tareo global | Sí | Sólo si se habilita | No | Sí |
| Ver horas dentro de una OT | Sí | Según permiso | Consulta autorizada | Sí |
| Gestionar fotos de producción | Sí | Según permiso | No | Sí |
| Asignar personal y registrar avance | Sí | Actualmente restringido por permiso | No | Sí |
| Completar fabricación / cerrar OT | Según permiso | No | No | Sí |

Comercial conserva la consulta por OT autorizada y costos; el módulo global de
Tareo de producción permanece fuera de su menú y sus endpoints.

## Límites del flujo

- Calidad, no conformidades, retrabajo, inventario ERP, contabilidad, tesorería y
  facturación no se infieren desde este flujo.
- Drive almacena archivos; TSM Core gobierna el vínculo con la OT, el proceso,
  el estado y la auditoría.
- El cierre de fabricación no significa automáticamente que la OT esté cerrada.
- La hora del tareo no cambia la fecha real declarada del elemento.
- El vínculo Usuario–Personal requiere una identidad estable; no se resuelve por
  coincidencia de nombres.

## Referencias de implementación

- [Alcance del MES](product/MES_SCOPE.md)
- [Modelo de dominio](architecture/DOMAIN_MODEL.md)
- [Bandeja de fotos](PHOTO_INBOX.md)
- [Intervalos de tareo](PRODUCTION_LABOR_INTERVALS.md)
- [Evidencia de fabricación](PRODUCTION_WORK_EVIDENCE.md)
- [API de producción](api/API_OVERVIEW.md)

## Láminas para impresión

- [Casos de uso — SVG](diagrams/print/tsm-core-casos-de-uso.svg) · [PNG](diagrams/print/tsm-core-casos-de-uso.png)
- [Flujo general — SVG](diagrams/print/tsm-core-flujo-general.svg) · [PNG](diagrams/print/tsm-core-flujo-general.png)
- [Fotografías + tareo — SVG](diagrams/print/tsm-core-fotos-tareo.svg) · [PNG](diagrams/print/tsm-core-fotos-tareo.png)
