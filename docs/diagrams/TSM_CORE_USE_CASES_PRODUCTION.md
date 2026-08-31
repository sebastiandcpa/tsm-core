# TSM Core — Casos de uso de Producción

## Propósito

Separar el gobierno del Supervisor de la ejecución directa del Operador y evidenciar que asignación, sesión y evento son conceptos distintos.

## Alcance

Producción CORE. Los permisos finos quedan sujetos a RBAC; esta vista documenta responsabilidad de negocio.

```mermaid
flowchart LR
    SUP((Supervisor))
    OP((Operador))

    subgraph GOVERN[Preparación y supervisión]
      R1[Configurar borrador de ruta]
      R2[Publicar versión de ruta]
      A1[Crear asignación]
      WIP[Consultar WIP]
      I1[Revisar o resolver incidencia]
      ADJ[Realizar ajuste autorizado]
      REV[Revisar y finalizar ejecución]
    end
    subgraph EXEC[Ejecución del operador]
      JOB[Consultar trabajo asignado]
      START[Iniciar]
      PAUSE[Pausar]
      RESUME[Reanudar]
      QTY[Registrar cantidad]
      ISSUE[Reportar incidencia]
      DONE[Finalizar paso]
    end
    subgraph EVID[Evidencia diferenciada]
      ASSIGN[Assignment: quién debe trabajar]
      SESSION[Work Session: cuándo trabajó]
      EVENT[Production Event: qué ocurrió]
    end

    SUP --> R1 --> R2
    SUP --> A1 --> ASSIGN
    SUP --> WIP
    SUP --> I1
    SUP --> ADJ
    SUP --> REV
    OP --> JOB --> START
    START --> SESSION
    OP --> PAUSE
    OP --> RESUME
    OP --> QTY
    OP --> ISSUE
    OP --> DONE
    SESSION --> EVENT
    PAUSE --> EVENT
    RESUME --> EVENT
    QTY --> EVENT
    ISSUE --> EVENT
    DONE --> EVENT
    ASSIGN -. autoriza .-> SESSION
```

## Regla esencial

Una asignación no demuestra trabajo real; una sesión no sustituye el evento operacional; un evento no reemplaza el estado agregado de `ProcessProgress`.
