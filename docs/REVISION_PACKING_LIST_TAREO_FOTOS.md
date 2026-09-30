# Revisión del vínculo de producción, tareo y fotografías

Fecha: 30/09/2026. Revisión del código local, previa a implementar conexiones.

## Corrección de alcance

El usuario solicita recomendaciones de personas dentro del packing list. La
recomendación debe apoyarse en tareo y fotografías; el usuario decide a qué
packing list, estructura, marca o registro de avance corresponde el trabajo.
No se deben completar cantidades ni distribuir horas entre lotes automáticamente.

## Estructura comprobada

| Área | Relación existente | Fuente |
| --- | --- | --- |
| Packing list | Pertenece a una OT; contiene componentes con identidad propia | `backend/models/produccion.py`, `PackingList`, `ComponenteOT` |
| Sub-OT | Puede vincularse a un alcance operativo; el alcance admite ausencia de Sub-OT | `backend/models/alcance_ot.py`, `OTAlcance` |
| Estructuras | Cada estructura pertenece a un alcance y a una OT | `backend/models/alcance_ot.py`, `OTEstructura` |
| Plantillas | El tipo puede apuntar a un PL; la cobertura indica las estructuras incluidas en ese PL | `OTEstructuraTipo`, `PLCoberturaEstructura` |
| Avance por estructuras | Un lote registra proceso, estructuras y, opcionalmente, componentes seleccionados; sus líneas atribuyen partes del avance existente | `AvanceLote`, `AvanceLoteLinea`, `backend/services/structure_progress_service.py` |
| Asignación de personal | Una persona se asigna al avance de un componente y proceso concretos | `AsignacionPersonalProceso`, `frontend/src/features/production/components/ExecutionPanel.tsx` |
| Tareo diario local | Persona, periodo exacto, OT y proceso; el tramo no identifica PL, Sub-OT, estructura ni componente | `backend/models/production_labor_intervals.py` |
| Fotografías locales | Personas identificadas, captura, OT/proceso propuestos y tramos que respaldan el cruce; sin identificación de PL o estructura | `backend/models/photo_inbox.py`, `backend/services/photo_inbox.py` |

El PL no tiene una relación directa obligatoria `sub_ot_id`. El vínculo
operativo pasa por alcance, estructuras y cobertura cuando se ha preparado.
No debe imponerse a los PL que aún no tienen esa preparación.

La pantalla de producción llama «lote» al PL seleccionado
(`ProductionPanel.tsx`). Además existen lotes como hechos de avance por
estructuras. Son identidades diferentes. La recomendación debe conservar el
PL y los componentes elegidos; si el usuario opera por estructuras también
debe conservar las estructuras elegidas.

## Flujo propuesto, pendiente de implementación

1. El usuario abre un PL de una OT y elige proceso y fecha o periodo de trabajo.
2. Se presentan personas con tareo activo de esa OT/proceso en ese periodo.
   Sus horarios son evidencia a nivel de OT, no horas ya atribuidas al PL.
3. Se muestran las fotografías identificadas que coinciden con cada persona,
   OT/proceso y periodo. La falta de fotos no elimina un tareo válido; fotos
   incompletas o con destinos distintos no prueban una vinculación al PL.
4. La lista expresa «Trabajó en esta OT; pendiente confirmar este PL».
   Las asignaciones ya existentes al componente se distinguen de sugerencias.
5. El usuario selecciona personas y el destino concreto dentro del PL.
   Las cantidades, estructuras y marcas del avance continúan bajo selección
   y confirmación del usuario, mediante los flujos de producción vigentes.

Ejemplo: Ana tiene cuatro horas de armado en una OT con PL Torre y PL
Pasarela. Puede aparecer recomendada al revisar cualquiera de esos PL, pero
ninguno recibe automáticamente sus cuatro horas ni cantidades fabricadas.
El usuario confirma si participó en Torre, Pasarela o ambos. Si después se
desea distribuir horas, se necesita un reparto explícito que respete el total
original, sin crear un segundo tareo.

## Límites de la primera conexión

- Proponer personas no crea sesiones MES, avance, cantidades, horas o costos.
- El usuario que registra el lote no equivale a sus trabajadores ejecutores.
- Asignar una persona no acredita por sí mismo trabajo realizado ni duración.
- Para afirmar una relación con Sub-OT o estructura hace falta identificación
  explícita o una relación operativa ya confirmada; coincidir en OT no basta.
- Reutilizar una sugerencia en varios PL no multiplica horas ni costos.
- Mantener permisos de producción, tareo y costos separados. La recomendación
  no debe abrir el módulo de tareo a Comercial ni revelar costos u otros OT.

Durante la revisión inicial no se modificaron modelos, rutas, interfaz, datos
ni integración de producción. La comprobación fue de código local; no de datos actuales
de producción. Drive real y la atribución física siguen siendo fases pendientes.

## Inicio real anterior al registro

Requisito adicional del usuario: al registrar el trabajo de un elemento y
proceso, permitir indicar una fecha real anterior, por ejemplo registrar el
30/09/2026 un inicio real del 28/09/2026. Implementado después localmente
en la interfaz junto con las recomendaciones de personas.

Hallazgo de código: `ExecutionPanel.tsx` envía «Iniciar sesión» sin fecha;
`production_execution_controller.py` llama `open_session`, y el servicio usa
`inicio=_utc_now()`. Ese camino siempre inicia desde el instante de registro.
Existe `capture_retrospective_execution` en el servicio y pruebas de fechas
pasadas, equipo y ausencia de sesiones inventadas; no se encontró su opción
en la interfaz actual de producción. Reutilizar esta base exige verificar su
alcance y adaptarla al trabajo que todavía continúa, sin confundirlo con una
sesión abierta desde hace dos días.

Contrato propuesto:

- Ofrecer «Iniciar ahora» y «Registrar trabajo iniciado antes» dentro del
  elemento/proceso elegido, conservando el contexto del PL y las estructuras.
- Permitir inicio real y, si ya terminó, término real. Pedir hora únicamente
  cuando se conoce; una fecha sin hora no se convierte en un instante inventado.
- Conservar por separado fecha real del trabajo y fecha/autor del registro o
  corrección. Las correcciones posteriores deben dejar rastro.
- Un inicio real dos días antes no genera 48 horas, tareos o costos. Las horas
  efectivamente trabajadas proceden del tareo y de sesiones válidas.
- Consultar las sugerencias de personas y fotografías en el periodo real
  elegido, sin trasladar automáticamente ese trabajo a otros PL de la OT.
- Verificar precedencia, versiones y estados del proceso antes de aceptar
  fechas o avances históricos, sin alterar la fecha documental de la OT.

## Implementación posterior a la aclaración

El usuario confirmó que producción registra días de fabricación y el tareo
registra horas. Se implementaron fechas anteriores/correcciones auditadas y
recomendaciones por OT/proceso/periodo con confirmación en el elemento, sin
crear horas o cantidades. El contrato, permisos, validación y límites actuales
están en `PRODUCTION_WORK_EVIDENCE.md`. No se publicó esta fase.
