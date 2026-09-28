# Auditoría de viabilidad de un asistente para MES TSM CORE

Fecha: 28 de septiembre de 2026. Código de referencia: `55baa11`, con el estado local del repositorio al momento de la revisión.

## Dictamen

Sí conviene incorporar consultas operativas en lenguaje cotidiano. Para los ejemplos solicitados, el valor principal está en consultar y comparar datos confiables; un modelo de IA es una capa opcional para entender preguntas y redactar explicaciones.

Recomendación: construir primero un servicio de consultas verificables sobre los cálculos existentes, con preguntas sugeridas y respuestas por plantilla. Añadir después un modelo local si se necesita mayor libertad al escribir. No contratar una API para esta primera versión.

Es viable eliminar el pago por consultas a un proveedor de IA. No se puede prometer costo total cero: hay desarrollo, mantenimiento, electricidad y capacidad de cómputo. Si el equipo actual no alcanza, el requisito de no comprar infraestructura limita la opción de IA local.

## Alcance y límites de la auditoría

Se revisaron modelos, servicios de producción y tareo, consultas del dashboard, permisos y pruebas existentes. También se contrastó documentación oficial de opciones de IA. No se consultó la base de producción, no se midió la calidad de sus registros, no se ejecutaron pruebas ni modelos y no se modificó la aplicación. La existencia de campos y funciones no demuestra que estén desplegados o completos en producción.

La documentación de reportes revisada tiene fecha de septiembre 4 y no refleja todas las capacidades presentes en el código; este informe prioriza la implementación inspeccionada.

## Qué podría responder

| Pregunta | Base encontrada | Viabilidad y condiciones |
|---|---|---|
| Resumen general de producción | Dashboard con estado actual, avance, actividad, alertas y HH por periodo | Alta; conservar filtros y advertencias de calidad |
| Peso total de las OTs en proceso | Pesos por componente y cálculo de avance ponderado | Alta; acordar qué estados y categorías entran, e informar componentes sin peso |
| Comparación de HH entre dos OTs | Tareo por OT y desglose por proceso/persona | Alta; comparar el mismo periodo o los acumulados completos |
| OT que consumió más HH | El dashboard ya ordena HH por OT de mayor a menor | Alta; identificar periodo, empates y si se incluyen archivadas |
| OT más eficiente de las últimas terminadas | Pesos, HH, planificación y fechas de terminación | Condicionada; definir eficiencia y seleccionar trabajos comparables |
| OT más rentable económicamente | Costos de mano de obra; no se identificó un registro estructurado completo de ingresos y costos por OT | Insuficiente para afirmar rentabilidad económica |

No se encontró una integración de chat con un modelo en los servicios, controladores, dependencias y frontend examinados. Esto es una propuesta de extensión, no una función que ya esté disponible.

## Evidencia del repositorio

- `backend/read_models/dashboard_read_model.py:348`: `_man_hours_by_order` agrupa tareos y ordena las OTs por HH. El módulo también expone días efectivos, personal participante y calidad del tareo.
- `backend/services/production_labor_service.py:479`: `order_labor_breakdown` suma registros activos, separa horas normales y extra, agrupa por proceso/persona y expone horas pendientes de valorizar.
- `backend/controllers/production_labor_controller.py:716`: consulta del desglose por OT; solo incluye dinero si el usuario tiene el permiso correspondiente.
- `backend/services/production_progress.py:314`: `component_weight_kg` prioriza peso total positivo y, en su ausencia, peso unitario por cantidad. El resumen de producción informa componentes sin peso.
- `backend/models/catalogo_ot.py:188`: `OTPlanificacion` contiene fechas del plan y HH previstas. El ciclo de vida guarda por separado terminación de producción y cierre.
- `backend/controllers/api_v1_controller.py:1138`: dashboard protegido por permisos, con costos condicionados a `production.labor_cost.view` y caché de cálculos.
- `backend/services/labor_reconciliation.py`: distingue lo registrado en producción de lo declarado en tareo; no inventa horas para hacer coincidir ambas fuentes.
- Hay pruebas específicas en `test_dashboard_analytics.py`, `test_labor_order_breakdown.py`, `test_production_progress_service.py` y `test_production_lifecycle.py`. Se inspeccionaron, pero no se ejecutaron en esta auditoría.

## Hallazgos que condicionan la fiabilidad

### 1. Hay definiciones distintas de peso

`dashboard_read_model.py`, función `_related_kg`, suma `peso_total_kg` de componentes de Packing Lists no archivados, sin filtrar fabricación ni aplicar la alternativa de peso unitario por cantidad. El servicio de avance utiliza otra definición: fabricación, alternativa de peso y reporte de componentes sin peso.

Ambas métricas pueden tener propósitos distintos, pero no deben presentarse como el mismo «peso de la OT». La nueva consulta debe indicar si responde peso de fabricación, peso de todos los componentes, peso equivalente de avance o peso pendiente. Un peso equivalente según avance no es evidencia de toneladas físicas terminadas.

### 2. Fechas previstas y fechas reales pueden confundirse

En `build_dashboard`, las filas del análisis por periodo asignan `plan_inicio_fabricacion` a `fabrication_start` y `plan_termino_fabricacion` a `production_end`. `_overlapping_orders` también selecciona por esa ventana planificada. Esos campos no prueban cuándo ocurrió realmente la fabricación.

Para comparar duración real se necesita una definición explícita del inicio real y una fecha real de fin. El ciclo de vida dispone de `fecha_produccion_terminada` y `fecha_cierre`; el primer tareo puede servir como aproximación al inicio solo si se declara como tal. Días calendario, días con tareo y HH deben mantenerse separados.

### 3. Una OT activa puede tener producción terminada

`_is_active_order` considera activas OTs con ciclo de vida distinto de CERRADA/CANCELADA; por tanto, una COMPLETADA puede seguir activa administrativamente. El controlador antiguo también conserva filtros por el texto «En Proceso».

La pregunta «OTs en proceso» necesita una regla única. La respuesta debe mostrar si se refiere a fabricación pendiente o a OTs abiertas administrativamente, y cómo trata registros antiguos sin ciclo de vida.

### 4. Una lista visible no equivale al universo de datos

El dashboard limita filas de OTs a 200 y gráficos a 100; la ventana predeterminada es de 14 días. Los totales globales de tareo pueden incluir centros de costo sin OT, mientras que los rankings por OT los excluyen.

No calcular totales generales sumando las filas mostradas ni interpretar el ranking de un periodo como ranking histórico. Las consultas deben agregar sobre el universo autorizado antes de limitar el resultado y declarar filtros, cobertura y exclusiones.

### 5. Falta de registro no equivale a cero consumo

Los tareos activos son la fuente de HH imputadas. Las sesiones y la asistencia responden otras preguntas y no deben sumarse nuevamente como HH de la OT. Hay registros que admiten horas sin costo por falta de jornal.

Un costo parcial debe aparecer como parcial. Una OT sin tareo no debe ganar el ranking de eficiencia por mostrar cero horas. La ausencia de pesos, de HH previstas o de fechas impide algunas comparaciones y debe quedar explícita.

## Eficiencia y rentabilidad

Para la comparación «entre tiempo y horas hombre», conviene ofrecer indicadores separados:

- **HH totales:** esfuerzo registrado; por sí solo no compara productividad entre tamaños distintos.
- **HH por tonelada:** `HH / (kg de fabricación / 1000)`, inicialmente para OTs terminadas, con pesos y tareos completos y alcance comparable. Un valor menor indica menor intensidad de mano de obra bajo esas condiciones.
- **Desviación de HH frente al plan:** `(HH reales - HH previstas) / HH previstas × 100`, cuando hay una previsión positiva y un alcance comparable.
- **Cumplimiento del plazo:** fin real frente al compromiso original; mostrar aparte reprogramaciones y fechas inciertas.
- **Costo de mano de obra por tonelada:** solo con costos completos, permisos suficientes y alcance consistente.

Ejemplo ficticio: A tiene 10 toneladas y 500 HH; B tiene 4 toneladas y 300 HH. A consumió más HH totales, pero necesitó 50 HH/t frente a 75 HH/t de B. No demuestra mayor rentabilidad ni superioridad si los trabajos tienen distinta complejidad.

Para margen económico harían falta ingresos atribuibles a la OT y costos completos de materiales, mano de obra, servicios externos y otros conceptos definidos por el negocio. La documentación de arquitectura sitúa parte de lo financiero fuera del MES; incorporar rentabilidad exigiría acordar esa integración. No corresponde reconstruir ingresos a partir de descripciones o números de presupuesto.

«Últimas OTs» debería resolverse mediante cantidad y fecha relevantes, por ejemplo las últimas 10 con producción terminada por su fecha real de terminación, excluyendo canceladas. Es una propuesta de criterio, no una regla ya implementada.

## Opciones sin pagar una API

| Opción | Costo por consulta de IA | Ventajas | Limitaciones | Recomendación |
|---|---|---|---|---|
| Consultas predefinidas y resúmenes por plantilla | Ninguno; no usa un modelo | Cálculos verificables, bajo consumo, reutiliza el servidor actual | Lenguaje limitado a casos implementados | Primera etapa |
| Modelo ejecutado localmente mediante Ollama | Sin tarifa de proveedor por inferencia local | Preguntas más flexibles y datos procesados en infraestructura propia | Requiere recursos, disponibilidad, mantenimiento y evaluación del modelo | Piloto posterior |
| API con cuota gratuita, por ejemplo Gemini | Gratuita dentro de condiciones y límites del modelo elegido | Evita ejecutar el modelo localmente | Cuotas, dependencia externa y condiciones de tratamiento de datos | No usar como base de esta necesidad |

Ollama permite ejecución local y desactivar funciones de nube. Su documentación indica que los prompts locales no se envían a Ollama. El software tiene licencia MIT; la licencia y requisitos del modelo descargado deben evaluarse por separado. Referencias: [FAQ](https://docs.ollama.com/faq) y [licencia](https://github.com/ollama/ollama/blob/main/LICENSE).

Gemini ofrece niveles gratuitos para determinados modelos; las condiciones de servicios no pagados contemplan uso de contenido para mejorar productos y posible revisión humana, con excepciones descritas en los términos. Esto no encaja bien como opción predeterminada para datos internos de clientes, personal y costos. Referencias: [precios](https://ai.google.dev/gemini-api/docs/pricing) y [tratamiento de datos](https://ai.google.dev/gemini-api/terms).

No se ha elegido un modelo ni probado el hardware. No es responsable prometer velocidad o un número de usuarios simultáneos sin esa prueba. Si MES está alojado en nube y el modelo está en una PC de planta, necesitarán conectividad privada y esa PC disponible; cuando no lo esté, deben seguir funcionando las consultas sin IA.

## Integración propuesta

Flujo: pregunta → interpretación de intención y filtros → validación de permisos y parámetros → función de consulta aprobada → resultado calculado → explicación con evidencia.

El servidor calcula todos los números y resuelve el acceso. El modelo recibe solo los datos necesarios y autorizados; no recibe credenciales ni ejecuta SQL arbitrario. Los permisos también se aplican al historial y la caché para evitar mostrar respuestas de otro perfil.

El catálogo inicial puede incluir resumen de producción, peso de OTs en fabricación, comparación de HH, ranking de HH, desviación frente al plan y calidad de datos. No se necesita entrenar un modelo con toda la base ni crear una base vectorial para sumar y comparar tablas.

Ollama admite [salidas estructuradas](https://docs.ollama.com/capabilities/structured-outputs), útiles para devolver intención, OTs y filtros. Ese formato no garantiza que haya entendido bien: el servidor debe validar entidades, fechas y operaciones. Ante ambigüedad material, ofrecer una aclaración; ante una consulta no soportada, decirlo.

Toda respuesta debe incluir valor, unidad, periodo o fecha de corte, criterio de selección, cobertura relevante y acceso al detalle. Un resumen generado no debe inventar causas de retrasos o sobrecostos que no estén registradas. Los números y tablas deberían mostrarse directamente desde el resultado calculado, aunque el texto lo redacte un modelo.

## Secuencia y condiciones para avanzar

1. Acordar las definiciones anteriores y medir en una lectura controlada la cobertura real de pesos, tareos, jornales, planes y fechas.
2. Extraer o reutilizar cálculos en un servicio común, resolviendo las diferencias de peso, fechas y población. Evitar duplicar reglas dentro del chat.
3. Publicar los casos iniciales mediante preguntas sugeridas y respuestas por plantilla, sin costo de IA.
4. Si el lenguaje libre aporta valor, evaluar un modelo local en el equipo disponible con preguntas reales en español y respuestas esperadas.

Antes de habilitarlo deben verificarse: coincidencia de cifras con el cálculo de referencia; exclusión de tareos anulados; ausencia de doble conteo; tratamiento de empates, ceros y datos faltantes; protección de costos; diferencias entre periodo e histórico; y funcionamiento cuando el modelo no está disponible. La evaluación debe incluir preguntas ambiguas y OTs inexistentes, además de las preguntas fáciles.

Decisión propuesta: avanzar con analítica consultable y sin API de pago. Añadir IA local solo después de comprobar utilidad y rendimiento. Mantener fuera de la primera versión las afirmaciones de rentabilidad económica y las acciones de escritura sobre OTs.
