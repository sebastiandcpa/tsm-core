> ANTECEDENTE HISTÓRICO. Copia de la documentación anterior a la actualización del 7 de octubre de 2026. Las fechas y resultados originales se conservan; para capacidades vigentes consulte el paquete de lanzamiento.

# TSM Core — Mapa de capacidades del MES

> **Verificado 2026-09-05:** la ejecución ya tiene interfaz API/React para
> Oficina: asignación, sesiones, cantidad, ajuste e incidencias por proceso.
> Conserva la consulta para Planta; no se resolvió autoservicio de operario.
> La carga interna de PL la hacen Responsable MES/administrador y Oficina
> (decisión explícita del propietario); no Almacén. Calidad, planificación y
> despacho siguen sin flujo completo: permisos o `lib/des` no son capacidades
> operativas completas. Contratos por actor, comando, validación, evento,
> persistencia, permiso y efecto: [DOMAIN_MODEL](../../../architecture/DOMAIN_MODEL.md).

> Status: CAPABILITY MODEL · 2026-09-04
> Alcance: [`MES_SCOPE.md`](../../../product/MES_SCOPE.md) ·
> Secuencia: [`TSM_CORE_PRODUCT_ROADMAP.md`](../../../product/TSM_CORE_PRODUCT_ROADMAP.md) ·
> Brechas: [`../architecture/CURRENT_TO_TARGET_GAPS.md`](../../../architecture/CURRENT_TO_TARGET_GAPS.md)
>
> Una **capacidad** es lo que el negocio puede hacer, no una pantalla ni un
> endpoint. Se clasifica por valor de ejecución de fabricación.

## Clasificación

| Etiqueta | Significado |
|---|---|
| **CORE NOW** | Existe y funciona hoy para un usuario real |
| **CORE TARGET** | **Debe** existir para que TSM Core sea un MES de producción coherente |
| **EXPANSION** | Amplía la colaboración operativa sin convertirlo en ERP |
| **EXTERNAL / NOT MES** | Pertenece a otro sistema. No construir |

---

## 1. Control de Órdenes

| Capacidad | Clase | Evidencia / estado |
|---|---|---|
| Consultar catálogo de OT | **CORE NOW** | `/orders`, `GET /api/v1/orders` |
| Consultar detalle de OT | **CORE NOW** | `/orders/:id` |
| Crear / editar / archivar OT | **CORE TARGET** | Existe **sólo** como endpoint legacy sin UI |
| Activar una OT en el MES | **CORE TARGET** | Hoy la OT nace en una hoja maestra externa → TBD-V3-02 |
| Ciclo de vida operativo gobernado | **CORE TARGET** | `estado_operacional` **ya tiene CHECK con los 7 estados**; falta servicio y transiciones |
| Cancelar OT con motivo y responsable | **CORE TARGET** | Columnas y CHECK ya existen en `catalogo_ot` |
| Cerrar operativamente la OT | **CORE TARGET** | → TBD-V3-09 |
| Registro comercial, contrato, OC | **EXTERNAL / NOT MES** | Drive `00` |

## 2. Planeamiento de producción

| Capacidad | Clase | Evidencia / estado |
|---|---|---|
| Definir fecha objetivo de la OT | **CORE TARGET** | Existe `fecha-termino` legacy bajo `ot.edit`, **no** bajo `planning.*` |
| Priorizar OT | **CORE TARGET** | No existe modelo de prioridad |
| Programar fabricación (cronograma) | **EXPANSION** | Drive `01`, obligatorio para dossier |
| **Plan vs. real** | **CORE TARGET** | Drive `01` fila 8 («curvas S, informes de desviación»). El MES es el único con avance real |
| Gantt del proyecto | **EXTERNAL / NOT MES** | Drive `01`, no obligatorio. Herramienta de proyecto, no de ejecución |
| Consultar capacidad de planta | **EXPANSION** | Sin modelo de capacidad ni calendario |

## 3. Estructura de fabricación

| Capacidad | Clase | Evidencia / estado |
|---|---|---|
| Importar Packing List | **CORE NOW** *(legacy, sin UI)* | `POST /api/produccion/importar`, destructivo |
| Publicar revisión inmutable de PL | **CORE TARGET** | Tablas migradas y **sin leer** |
| Gestionar componentes | **CORE NOW** *(lectura)* | Matriz componente/proceso |
| Definir y versionar rutas | **CORE TARGET** | `ProductionRouteService` completo, **cero endpoints** |
| Configurar procesos activos y pesos | **CORE NOW** *(legacy)* | `configuracion-procesos`, JSON en `catalogo_ot` |
| **Saber qué revisión de plano rige** | **EXPANSION** | Drive `02`. El MES sólo necesita la referencia vigente |
| Elaborar planos | **EXTERNAL / NOT MES** | Ingeniería, en Drive |
| RM / BOM | **EXTERNAL / NOT MES** | Drive `02`, no obligatorio |

## 4. Ejecución

| Capacidad | Clase | Evidencia / estado |
|---|---|---|
| Asignar trabajo a personal | **CORE TARGET** | `assign` existe, sin `/api/v1` ni UI |
| Consultar trabajo asignado (operario) | **CORE TARGET** | Sin read model del operario |
| Iniciar / pausar / reanudar / finalizar sesión | **CORE TARGET** | 5 comandos, **cero HTTP** |
| Registrar avance físico | **CORE TARGET** | `record_progress`, `complete_process` sin HTTP |
| Ajustar avance con motivo | **CORE TARGET** | `adjust_progress` sin HTTP |
| Captura retrospectiva | **CORE NOW** *(legacy, sin UI)* | Único comando con llamador HTTP |
| Actualizar celda de avance | **CORE NOW** *(legacy, sin UI)* | `actualizar_celda` — mutación real |
| Registrar incidencia | **CORE TARGET** | Servicio + tabla, sin HTTP |
| **Horas hombre / Tareo** | **EXPANSION** | Drive `04`, **no obligatorio**. Debe **derivarse** de sesiones. **Nunca conectar a nómina** |

## 5. Seguimiento y control

| Capacidad | Clase | Evidencia / estado |
|---|---|---|
| Cola de ejecución de producción | **CORE NOW** | `/production` |
| Workspace de OT | **CORE NOW** *(lectura)* | `/production/orders/:id` |
| Seguimiento transversal | **CORE NOW** | `/production/tracking` con filtro de atención |
| Dashboard operacional | **CORE NOW** | `/dashboard`, datos reales |
| **Trazabilidad por evento** | **CORE TARGET** | `eventos_produccion` existe, sin lectura |
| Alertas y desvíos | **CORE NOW** *(parcial)* | Alertas reales en tracking |

## 6. Calidad

| Capacidad | Clase | Evidencia / estado |
|---|---|---|
| Liberación como paso de ruta | **CORE NOW** *(implícita)* | `lib`, proceso 4 de 8, peso 6 |
| Registrar inspección | **CORE TARGET** | No existe. `quality.inspect` sembrado |
| Registrar no conformidad | **CORE TARGET** | Drive `04` la asigna a **Producción**, no a Calidad |
| Liberar fabricación | **CORE TARGET** | `quality.release` sembrado |
| Devolver a producción (retrabajo) | **EXPANSION** | Regla de negocio sin decidir |
| Plan de inspección (ITP) | **EXTERNAL / NOT MES** | Drive `05`, acordado con el cliente |
| Compilar dossier de calidad | **EXTERNAL / NOT MES** | Drive `05`. El MES calcula **completitud**, no compila |

## 7. Abastecimiento y almacén

| Capacidad | Clase | Evidencia / estado |
|---|---|---|
| Consultar abastecimiento por OT | **CORE NOW** | `/warehouse` |
| Cambiar estado de suministro | **CORE NOW** | La única mutación operativa en React |
| Requerimiento formal de materiales | **EXPANSION** | V5.7, sin tabla |
| Entrega parcial a producción | **EXPANSION** | V5.7/5.8 |
| **Estado de servicio externo** | **EXPANSION** | Drive `03`: 3 certificados obligatorios de servicios |
| Kardex / ajuste de existencias | **EXPANSION** | Permisos sembrados, sin tabla |
| Órdenes de compra y proveedores | **EXTERNAL / NOT MES** | Drive `03` |
| Certificados de materiales | **EXTERNAL** *(ref en MES)* | Drive `03`, 4 obligatorios |

## 8. Despacho

| Capacidad | Clase | Evidencia / estado |
|---|---|---|
| Despacho como paso de ruta | **CORE NOW** *(implícita)* | `des`, orden 8, **peso 0**, excluido del avance |
| Estado `Despachado` del componente | **CORE NOW** | Séptimo estado de suministro |
| **Preparación / readiness de despacho** | **CORE TARGET** | Derivable de avance + calidad + suministro. No existe |
| Confirmar despacho operativo | **EXPANSION** | `logistics.dispatch.*` sembrado, sin tabla |
| Packing List de despacho | **EXPANSION** | Drive `06`, obligatorio. **Documento distinto** del PL de fabricación |
| Guía de remisión, acta de conformidad | **EXTERNAL** *(ref en MES)* | Drive `06`, obligatorios |

## 9. Documentos

| Capacidad | Clase | Evidencia / estado |
|---|---|---|
| Referencia a documento de la OT | **CORE NOW** *(muy limitada)* | **2 documentos por OT** (`planos`, `otros`) |
| **Guardar el ID de carpeta de la OT** | **CORE TARGET** | **No existe.** Se resuelve por nombre — riesgo de rotura |
| Enlazar el workspace de Drive | **EXPANSION** | |
| Completitud del dossier | **EXPANSION** | 21 obligatorios de 39 |
| Almacenar archivos | **EXTERNAL / NOT MES** | Drive. **Nunca** |
| Versionado de archivos | **EXTERNAL / NOT MES** | Drive |
| Permisos por carpeta | **EXTERNAL / NOT MES** | Google Groups |

## 10. Reportes

| Capacidad | Clase | Evidencia / estado |
|---|---|---|
| **Reporte fotográfico** | **CORE NOW** | Produce el documento **obligatorio** de la fila 21. No es una función accesoria |
| Catálogo de reportes | **CORE NOW** *(con placeholders honestos)* | 4 tipos «Próximamente» |
| Reporte de avance de OT | **CORE TARGET** | Drive `04` fila 22 |
| Elementos faltantes / galvanizado / abastecimiento | **EXPANSION** | Placeholders |
| Exportación operativa | **EXPANSION** | `reports.export` sembrado |

## 11. Administración

| Capacidad | Clase | Evidencia / estado |
|---|---|---|
| Gestionar usuarios y asignar roles | **CORE NOW** | `/settings` |
| Gestionar perfil propio | **CORE NOW** | `/profile` |
| Administrar roles y permisos | **EXPANSION** | Permisos sembrados, sin superficie |
| Consultar auditoría | **CORE TARGET** | `audit.view` sembrado; hay rastros escritos, no hay pantalla |
| Organigrama, personal, nómina | **EXTERNAL / NOT MES** | |

## 12. ERP / Financiero — frontera dura

| Capacidad | Clase |
|---|---|
| Facturación, cobranza, tesorería, contabilidad | **EXTERNAL / NOT MES** |
| Costos y presupuestos | **EXTERNAL / NOT MES** |
| Compras (OC, proveedores, precios) | **EXTERNAL / NOT MES** |
| Nómina y RRHH | **EXTERNAL / NOT MES** |
| CRM y oportunidades | **EXTERNAL / NOT MES** |
| Impuestos | **EXTERNAL / NOT MES** |

---

## Resumen cuantitativo

| Clase | Capacidades | Lectura |
|---|---|---|
| **CORE NOW** | 17 | De las cuales **sólo 2 mutan datos operativos** desde React |
| **CORE TARGET** | 21 | El MES mínimo coherente |
| **EXPANSION** | 18 | Colaboración sin ERP |
| **EXTERNAL / NOT MES** | 20 | No construir |

**Diagnóstico:** TSM Core tiene hoy un **excelente sistema de consulta** y
casi ningún sistema de ejecución. De las 21 capacidades CORE TARGET, **13 ya
tienen la lógica de negocio escrita** en `ProductionExecutionService` y
`ProductionRouteService` — lo que falta es la superficie HTTP y la UI, no el
dominio.

Es una posición mucho mejor de lo que parece: **el trabajo pendiente es de
exposición, no de invención.**
