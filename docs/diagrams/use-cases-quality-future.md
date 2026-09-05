# Diagrama de casos de uso — Calidad FUTURE

> Status: FUTURE — **nada de este módulo existe**
> Verificado contra código: 2026-09-04
> Convención de notación: [`use-cases-current.md`](use-cases-current.md)
> Detalle: [`../product/USE_CASE_FUTURE.md`](../product/USE_CASE_FUTURE.md)
>
> **Propuesta de modelado, no diseño aprobado.** Su forma depende de una
> pregunta de negocio sin responder (TBD-11). **No implementar todavía.**

## 1. Qué existe hoy de Calidad

| Elemento | Estado |
|---|---|
| Rol `calidad` | **Existe**, 15 permisos |
| Permisos `quality.view`, `quality.inspect`, `quality.release`, `quality.documents.upload` | **Sembrados** |
| Endpoint de Calidad | **ninguno** |
| Servicio de Calidad | **ninguno** |
| Tabla de inspección o no conformidad | **ninguna** |
| Pantalla React | **ninguna** |

**Cuatro permisos concedidos hoy que no desbloquean nada** (INC-04).

### Corrección a la hipótesis inicial

La hipótesis de partida era «Calidad: CURRENT SYSTEM ACTOR = probablemente
NO». Es correcta para casos **de Calidad**, e incorrecta para el sistema en
general: el rol `calidad` tiene `production.view` y `production.progress.view`,
así que **hoy Calidad es actor CURRENT** de:

- Consultar el catálogo de OT
- Consultar el detalle de una OT
- Consultar la cola de ejecución de producción
- Consultar el workspace de producción de una OT
- Consultar el seguimiento de producción
- Consultar el catálogo de reportes

Calidad ya puede **mirar** toda la producción. Lo que no puede es
**inspeccionar**, porque ese módulo no existe.

Resumen exacto del actor:

```
BUSINESS ACTOR        = SÍ
CURRENT SYSTEM ACTOR  = SÍ, pero sólo para consultar producción
FUTURE MES ACTOR      = SÍ, y es uno de los dos actores futuros críticos
```

## 2. Propuesta de casos de uso

```mermaid
flowchart LR
    QA(("Inspector de Calidad"))
    RQ(("Responsable de Calidad"))

    subgraph TSM["TSM CORE — Calidad, NO CONSTRUIDA"]
        direction TB
        Q1("Consultar fabricación pendiente de inspección")
        Q2("Registrar una inspección de calidad")
        Q3("Registrar una no conformidad")
        Q4("Liberar fabricación")
        Q5("Devolver fabricación a producción")
    end

    QA --- Q1
    QA --- Q2
    RQ --- Q4
    RQ --- Q5

    Q3 -.->|"«extend»"| Q2
```

| Caso | Permiso previsto | ¿Sembrado ya? |
|---|---|---|
| Q1 Consultar fabricación pendiente de inspección | `quality.view` | Sí |
| Q2 Registrar una inspección de calidad | `quality.inspect` | Sí |
| Q3 Registrar una no conformidad | `quality.inspect` | Sí |
| Q4 Liberar fabricación | `quality.release` | Sí |
| Q5 Devolver fabricación a producción | por definir | No |

## 3. Decisiones de modelado

### El único `<<extend>>` de todo el modelo

**Q3 extiende Q2.** Registrar una no conformidad ocurre **sólo cuando** la
inspección resulta no conforme: es comportamiento condicional, bien delimitado,
sobre un caso base que se completa perfectamente sin él. Es el caso de libro
para `<<extend>>`.

Es el único de los seis diagramas. En todos los demás, forzar una relación UML
habría sido menos verdadero que no ponerla.

### «Aprobar fabricación» **no** es un caso separado

El borrador lo listaba como UC-QA-F03. Aprobar es el **desenlace conforme** de
la inspección, no un objetivo independiente. Modelarlo aparte duplicaría el
caso y obligaría a un `<<include>>` injustificado entre ambos.

Lo que sí es un caso distinto es **Q4 Liberar fabricación**: liberar es un acto
con consecuencia sobre el estado de la OT y con un permiso propio ya sembrado
(`quality.release`), y puede ostentarlo un cargo distinto del inspector.

### Sin `<<include>>`

`Registrar una inspección` no incluye obligatoriamente `Consultar fabricación
pendiente`: se puede inspeccionar un elemento alcanzado por otra vía. Es
precondición de pantalla, no ejecución obligatoria.

### Q5 lleva advertencia explícita

**No implementar todavía.** El retrabajo toca avance productivo ya registrado y
**no hay regla de negocio decidida** sobre qué ocurre con ese avance previo:

- ¿Se descuenta el avance registrado?
- ¿Se conserva y se añade un proceso de retrabajo?
- ¿Se anulan las sesiones de trabajo asociadas?

Implementar Q5 sin resolver esto corrompería datos de producción reales.
Primero la regla, después el código.

## 4. La pregunta que bloquea todo el módulo

**TBD-11: ¿Calidad inspecciona durante la fabricación, al final, o en ambos
momentos?**

La respuesta cambia la forma del módulo entero:

| Respuesta | Consecuencia de diseño |
|---|---|
| **Durante** | La inspección se ancla a `avance_elemento_proceso` (componente/proceso). Q1 es una cola por proceso. Puede bloquear el paso siguiente de la ruta. |
| **Al final** | La inspección se ancla a la OT o a la revisión de Packing List. Q1 es una cola por OT. Se acerca a un hito de liberación previo al despacho. |
| **Ambos** | Hacen falta **dos** entidades de inspección distintas, o una con tipo. Es la opción más cara y la que más fácilmente se modela mal si se decide tarde. |

**No hay ninguna evidencia en el repositorio que responda a esto.** El flujo
macro de negocio lo lista explícitamente como punto a validar.

## 5. Dependencia dura con Producción

```mermaid
flowchart TB
    F4("Registrar avance de producción<br/>BLOCKED · P0-01")
    FO("Transicionar el estado de una OT<br/>INTENDED · P0-02")
    Q1("Consultar fabricación pendiente de inspección")
    Q2("Registrar una inspección de calidad")
    Q4("Liberar fabricación")

    F4 --> Q1
    Q1 --> Q2
    Q2 --> Q4
    FO --> Q4
```

**Q1 no puede existir antes que F4.** Sin ejecución real de producción no hay
fabricación que inspeccionar: la cola de inspección estaría vacía, o se
poblaría con datos inventados.

**Q4 no puede existir antes que UC-OT-F01.** «Liberar para la siguiente etapa»
no significa nada mientras la OT no tenga una máquina de estados operativa.

> **Conclusión de secuenciación:** Calidad es un módulo importante y bien
> anticipado por el RBAC, pero **no es el siguiente paso**. Construirlo antes
> de cerrar P0-01 y P0-02 produciría una pantalla sin datos reales que mostrar.

## 6. Lo que este diagrama no propone

- Ningún certificado de calidad, dossier ni protocolo documental. Existe una
  bandeja documental genérica por OT (`documentos_seguimiento`) y el permiso
  `quality.documents.upload`, pero no hay ningún diseño de documentación de
  calidad y no se inventa aquí.
- Ninguna integración con normas, planes de muestreo ni criterios de
  aceptación. Nada de eso tiene huella en el repositorio.
- Ninguna métrica ni gráfico de calidad. **No se crean KPIs ficticios.**
