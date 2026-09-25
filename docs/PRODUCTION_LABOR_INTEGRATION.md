# Producción, personal y futura integración de Tareo

## Propósito

Documentar la decisión operativa implementada para registrar ejecución retrospectiva sin confundir responsabilidad, fabricación, tiempo efectivo ni Horas Hombre oficiales.

## Decisión de implementación

La unidad productiva continúa siendo única:

```text
ProductionComponent
  └─ ProcessProgress por proceso
       ├─ Assignment RESPONSABLE (0..1 actual)
       ├─ Assignment APOYO (0..N actuales)
       ├─ WorkSession (0..N, solo trabajo medido por el MES)
       └─ ProductionEvent append-only
```

No se duplican componentes ni avances por participante. Una captura retrospectiva actualiza `ProcessProgress`, reconcilia assignments y anexa `PRODUCTION_ADJUSTED` en una misma transacción. No crea `WorkSession` ni retrodata el evento.

## A. Assignment

Pregunta: **¿quién tiene responsabilidad sobre el trabajo?**

Una asignación relaciona `personal_produccion.id` con un avance. Puede ser `RESPONSABLE` o `APOYO`, conserva vigencia y lifecycle. Como máximo existe un RESPONSABLE operativo actual; puede haber múltiples apoyos. Reemplazar al responsable termina la vigencia anterior como `CANCELADA`, no como `COMPLETADA`, porque el cambio de persona no prueba que el proceso terminó.

## B. ProcessProgress

Responde:

- ¿qué se fabricó?
- ¿cuándo comenzó realmente el proceso?
- ¿cuándo terminó realmente?
- ¿qué cantidad quedó completada?

`fecha_inicio` y `fecha_fin` son SQL `DATE`: conservan la precisión realmente conocida y no inventan una hora. `cantidad_completada` pertenece al proceso, no a cada persona. La duración entre fechas es lead time/calendario del proceso, no Horas Hombre.

## C. WorkSession

Pregunta: **¿cuándo trabajó efectivamente una persona dentro del MES?**

Una sesión nace únicamente de una acción real de inicio y puede pausarse, reanudarse, cerrarse o anularse. La captura retrospectiva general del proceso no crea sesiones porque un período de proceso no demuestra cuántas horas trabajó cada participante.

## D. Tareo

Responde:

- ¿cuántas Horas Hombre oficiales fueron imputadas?
- ¿en qué fecha?
- ¿a qué OT y proceso?
- ¿cuál fue su costo?

Tareo no está implementado todavía. El modelo conceptual futuro es:

```text
TareoEntry
  → personal_id
  → ot_id
  → proceso_id
  → fecha
  → horas
  → tipo_hora
  → costo_hora_snapshot
  → component_id (opcional)
```

`component_id` debe ser opcional porque la fuente real puede identificar solamente persona, OT, proceso, fecha y horas.

## Identidad de personal: requisito previo

Actualmente `personal_produccion` posee:

- `id`: identidad técnica estable y FK correcta para assignments/sesiones/Tareo futuro;
- `nombre`: etiqueta visible;
- `nombre_clave`: texto normalizado del nombre, único;
- `activo`: disponibilidad para nuevas asignaciones.

No existe todavía código interno de trabajador, DNI/documento ni identificador de empleado. Por tanto, `nombre_clave` **no es una clave de integración adecuada** para un importador de Tareo: sigue expuesto a homónimos, errores ortográficos, tildes, abreviaciones y cambios de nombre mostrado.

Antes de importar Tareo debe aprobarse una clave de negocio estable, idealmente `codigo_trabajador` o un identificador laboral equivalente, único y nullable durante la migración. No se modifica el esquema como parte de esta funcionalidad.

## Ejemplo operativo

```text
OT:            2026-0100
Componente:    S-015
Proceso:       Habilitado
Inicio real:   05/08/2026
Fin real:      07/08/2026
Responsable:   Miguel Muñoz
Apoyo:         Juan Pérez, Carlos Torres
Cantidad:      4/4
```

Resultado de la captura:

- 1 `ProductionComponent`;
- 1 `ProcessProgress`;
- 3 `Assignment`;
- 0 `WorkSession` creadas automáticamente;
- 1 evento append-only registrado hoy con `entry_mode=RETROSPECTIVE_MANUAL`, actor, `registered_at`, `before`, `after`, fechas reales y cambios de assignments.

Un Tareo posterior podría registrar Miguel 12 HH, Juan 12 HH y Carlos 10 HH: total 34 HH. La cantidad fabricada continúa siendo 4, no 12.

## Separaciones obligatorias

```text
Assignment != WorkSession != Tareo
Process duration != Hours worked
Real date != Registration timestamp
Participant count does not multiply completed quantity
```

## Comparación con el marcador de asistencia

Control de asistencia (marcador Hikvision) y Tareo de producción son registros
**independientes**: uno dice cuántas horas se le pagan a la persona por estar
en planta; el otro, a qué OT y proceso se cargaron. Ninguno calcula, completa ni
corrige al otro.

La pantalla **Comparación de horas** (`/hours-comparison`) sólo los lee lado a
lado:

- entra únicamente el obrero de producción: grupo `PRODUCTION` y categoría
  `OBRERO` en el marcador; oficina, grating y empleados no tienen horas por OT;
- las horas del marcador son las del tareo de planilla (jornal + H.S. +
  dominical, con justificaciones y ajustes de RR. HH.); las de OT, la suma de
  `registros_tareo_produccion` activos del día;
- por día se marca `UNALLOCATED` (marcador > OT), `OVER_ALLOCATED` (OT >
  marcador), `NO_MARKS` (OT sin marcación) o `NO_LABOR` (marcación sin OT). Una
  diferencia de hasta 0,5 h no se marca: el tareo se escribe en medias horas.

El vínculo entre las dos fichas es `attendance_people.production_person_id`
(nulo por defecto, único, `ON DELETE SET NULL`). La pantalla sugiere la pareja
por DNI o por nombre, pero sólo se guarda cuando alguien la confirma. Vincular
no cambia horas, bajas ni fichas de ningún módulo.

Acceso: permiso `attendance.labor.compare`, por ahora sólo del administrador
del sistema. Vincular exige además `attendance.manage`.

## Analytics futuros, no implementados

- HH por OT, proceso y trabajador;
- HH y costo HH por tonelada;
- costo HH por OT y proceso;
- lead time por proceso y OT;
- duración vs HH;
- Tareo oficial vs sesiones MES.

Estos indicadores requieren Tareo real, reglas de costo y fuentes reconciliadas. No deben calcularse a partir de la diferencia entre `fecha_inicio` y `fecha_fin`.
