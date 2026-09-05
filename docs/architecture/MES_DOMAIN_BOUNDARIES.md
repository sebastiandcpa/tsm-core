# TSM Core — Límites de dominio (contextos acotados)

> Status: TARGET ARCHITECTURE (conceptual) · 2026-09-04
> **No reorganiza código.** Propone los límites lógicos que el código debería
> respetar a medida que crece.
> Alcance: [`../product/MES_SCOPE.md`](../product/MES_SCOPE.md)

## Postura arquitectónica

**Monolito modular. No microservicios.**

Razones concretas, no ideológicas:

1. Todo el dominio cuelga de **un agregado raíz** (la OT). Partirlo en
   servicios obligaría a transacciones distribuidas para operaciones que hoy son
   un `commit` — por ejemplo, `open_session` crea la sesión **y** el evento en
   una sola transacción.
2. El volumen no lo exige, ni lo exigirá pronto. Cientos o miles de OT con
   decenas de miles de eventos es tamaño de una sola base de datos bien
   indexada.
3. Un equipo pequeño paga el coste operativo de los microservicios sin recibir
   su beneficio.

**Lo que sí importa ahora:** que los límites de módulo sean nítidos, para que la
opción de partir exista más adelante sin reescribir el dominio.

---

## Regla de dependencia

```
Identity/Access  ←── todos (transversal)
        │
     Orders  ←────────────────────────┐
        │                             │
   ┌────┴────┬──────────┬─────────┐   │
Planning  Engineering  Supply   Production Execution
                         │            │
                         └──► Production Tracking ◄── Quality
                                      │
                                 Dispatch
                                      │
                    Reports ◄─────────┘
                    Documents (transversal, sólo referencias)
                    Integrations (transversal, sólo salida)
```

**Reglas duras:**

1. **Nadie escribe en tablas de otro módulo.** Se pide al módulo dueño.
2. **Las dependencias apuntan hacia el núcleo**, nunca al revés. Production
   Execution no sabe que existe Reports.
3. **Los módulos periféricos se comunican por eventos**, no por llamadas
   directas.
4. **Documents e Integrations no contienen dominio.** Sólo referencias y salida.

---

## Los doce módulos

### 1. Identity & Access
| | |
|---|---|
| **Responsabilidad** | Quién es el usuario y qué puede hacer |
| **Entidades** | `usuarios`, `roles_sistema`, permisos, sesión |
| **Consume** | — |
| **Produce** | `UserDeactivated` |
| **Depende de** | nada — **es el único módulo sin dependencias** |
| **Hoy** | ✅ completo y funcionando |

### 2. Orders *(agregado raíz)*
| | |
|---|---|
| **Responsabilidad** | Identidad y ciclo de vida operativo de la OT |
| **Entidades** | `catalogo_ot`, `bitacora_ot` |
| **Consume** | `ProcessCompleted`, `QualityReleased`, `DispatchConfirmed` — para derivar estado |
| **Produce** | `OTActivated`, `OTStateChanged`, `OTCancelled`, `OTClosed` |
| **Depende de** | Identity |
| **Hoy** | ⚠️ consulta ✅ · lifecycle ❌ *(el `CHECK` de 7 estados ya existe en BD)* |

> **Es el único módulo del que todos los demás dependen.** Su límite debe ser el
> más estable del sistema.

### 3. Planning
| | |
|---|---|
| **Responsabilidad** | Cuándo y en qué orden se fabrica |
| **Entidades** | fecha objetivo, prioridad, línea base del plan *(por crear)* |
| **Consume** | `OTActivated`, `ProgressRecorded` — para plan vs. real |
| **Produce** | `OTScheduled`, `PriorityChanged` |
| **Depende de** | Orders |
| **Hoy** | ❌ — rol y permisos sembrados, cero superficie |

### 4. Engineering *(colaborador)*
| | |
|---|---|
| **Responsabilidad** | Qué revisión de plano rige para fabricar |
| **Entidades** | referencia de revisión vigente |
| **Produce** | `DrawingRevisionPublished` |
| **Depende de** | Orders, Documents |
| **Hoy** | ❌ — **ni siquiera existe rol de Ingeniería** |
| **Límite** | Guarda **referencia y número de revisión**. Nunca el archivo, nunca memorias de cálculo ni BOM |

### 5. Manufacturing Structure
| | |
|---|---|
| **Responsabilidad** | Qué hay que fabricar y por qué pasos |
| **Entidades** | `packing_lists`, `packing_list_revisions`, `componentes_ot`, `rutas_produccion`, `ruta_versiones`, `procesos_produccion` |
| **Produce** | `PackingListRevisionPublished`, `RouteVersionPublished` |
| **Depende de** | Orders |
| **Hoy** | ⚠️ estructura ✅ · revisiones y versionado sin superficie |

> Se separa de Production Execution deliberadamente: **definir qué fabricar** y
> **fabricarlo** cambian por razones distintas y a ritmos distintos.

### 6. Production Execution ⭐
| | |
|---|---|
| **Responsabilidad** | Quién ejecuta qué, cuándo, y cuánto avanzó |
| **Entidades** | `asignaciones_personal_proceso`, `sesiones_personal_proceso`, `eventos_produccion`, `avance_elemento_proceso`, `incidencias_produccion`, `personal_produccion` |
| **Consume** | `PackingListRevisionPublished`, `RouteVersionPublished` |
| **Produce** | `WorkAssigned`, `SessionOpened/Paused/Resumed/Closed`, `ProgressRecorded`, `ProcessCompleted`, `IncidentReported` |
| **Depende de** | Orders, Manufacturing Structure, Identity |
| **Hoy** | ✅ dominio · ❌ superficie — **18 de 19 comandos sin HTTP** |
| **Límite** | Es el **corazón del MES**. No debe conocer Reports, Documents ni Dispatch |

### 7. Production Tracking
| | |
|---|---|
| **Responsabilidad** | Agregar y explicar el estado productivo |
| **Entidades** | **ninguna propia** — es read model puro |
| **Consume** | todos los eventos de Execution |
| **Depende de** | Execution (sólo lectura) |
| **Hoy** | ✅ el módulo más maduro del sistema |
| **Límite** | **No muta nada.** Si necesita escribir, el límite está mal trazado |

### 8. Supply / Warehouse
| | |
|---|---|
| **Responsabilidad** | Si el material está disponible para fabricar |
| **Entidades** | `estado_suministro` en componentes, `movimientos_almacen` |
| **Produce** | `SupplyStateChanged`, `MaterialAvailable` |
| **Depende de** | Orders, Manufacturing Structure |
| **Hoy** | ✅ la única mutación operativa alcanzable desde React |
| **Límite** | *Si llegó*, no *a cuánto ni a quién*. **Ni precios, ni OC, ni proveedores** |
| **Tensión conocida** | Sus 7 estados cubren Compras, Almacén y Despacho bajo un permiso (TBD-19) |

### 9. Quality
| | |
|---|---|
| **Responsabilidad** | Si lo fabricado es conforme y está liberado |
| **Entidades** | inspección, no conformidad *(por crear)* |
| **Consume** | `ProcessCompleted` |
| **Produce** | `InspectionRecorded`, `NonConformityRaised`, `QualityReleased` |
| **Depende de** | Execution, Manufacturing Structure |
| **Hoy** | ❌ — 4 permisos sembrados, cero superficie |
| **Anclaje obligatorio** | El proceso `lib` (Liberación), orden 4 de 8, ya sembrado en ambas rutas. **No crear un anclaje paralelo** |

### 10. Dispatch
| | |
|---|---|
| **Responsabilidad** | Si la OT está lista para salir y confirmar la salida |
| **Entidades** | preparación de embarque *(por crear)* |
| **Consume** | `ProcessCompleted`, `QualityReleased`, `SupplyStateChanged` |
| **Produce** | `DispatchReady`, `DispatchConfirmed` |
| **Depende de** | Execution, Quality, Supply |
| **Hoy** | ❌ — `des` existe como proceso de ruta con **peso 0** |
| **Límite** | Guía de remisión: **operativo, entra**. Factura de esa remisión: **financiero, no entra** |

### 11. Reports
| | |
|---|---|
| **Responsabilidad** | Producir salidas operativas legibles |
| **Entidades** | ninguna — genera bajo demanda, no persiste |
| **Consume** | lectura de todos los módulos |
| **Hoy** | ⚠️ reporte fotográfico ✅ · otros 4 son placeholders honestos |
| **Nota** | El reporte fotográfico produce un **documento obligatorio del dossier** |

### 12. Documents *(transversal, sin dominio)*
| | |
|---|---|
| **Responsabilidad** | Saber **dónde** está un documento y **si** existe. Nunca almacenarlo |
| **Entidades** | `documentos_seguimiento`, `fotos_seguimiento`, `drive_folder_id` de la OT *(por crear)*, definiciones de documento requerido *(por crear)* |
| **Depende de** | Orders, Integrations |
| **Hoy** | ⚠️ **2 documentos por OT** (`UNIQUE(ot_id, categoria)`) frente a 39 subcarpetas del negocio |
| **Límite** | **Metadato y estado. Jamás bytes.** Excluye `07. TESORERIA` |

### 13. Integrations *(transversal, sólo salida)*
| | |
|---|---|
| **Responsabilidad** | Hablar con Google Drive y con sistemas externos |
| **Entidades** | ninguna |
| **Hoy** | ⚠️ Drive por cuenta de servicio, resolviendo carpetas **por nombre** |
| **Límite** | Ningún otro módulo llama a la API de Drive directamente |

---

## Eventos de dominio — contrato conceptual

| Evento | Productor | Consumidores |
|---|---|---|
| `OTActivated` | Orders | Planning, Documents, Integrations |
| `OTStateChanged` | Orders | Tracking, Reports |
| `PackingListRevisionPublished` | Manufacturing Structure | Execution, Supply |
| `RouteVersionPublished` | Manufacturing Structure | Execution |
| `WorkAssigned` | Execution | Tracking |
| `SessionOpened/Closed` | Execution | Tracking, *(Tareo)* |
| `ProgressRecorded` | Execution | Tracking, Planning, Dispatch |
| `ProcessCompleted` | Execution | Quality, Dispatch, Orders |
| `IncidentReported` | Execution | Tracking |
| `QualityReleased` | Quality | Dispatch, Orders |
| `SupplyStateChanged` | Supply | Tracking, Dispatch |
| `DispatchConfirmed` | Dispatch | Orders |

**`eventos_produccion` ya es una tabla de eventos real**, con
`UNIQUE(idempotency_key)` e índices por `(ot_id, fecha_hora)`. Los eventos de
Execution **no hay que inventarlos**: hay que leerlos y publicarlos.

---

## Reglas para no romper los límites

1. **Un módulo, un dueño de escritura por tabla.**
2. **Los read models no mutan.**
3. **Los eventos son hechos en pasado**, no órdenes.
4. **Un módulo periférico caído no debe impedir fabricar.** Si Drive no
   responde, la ejecución de producción continúa.
5. **Ningún módulo importa el ORM de otro módulo.** Es la señal temprana de que
   el límite se está borrando.
6. **Los conceptos financieros no cruzan a ningún módulo.** No hay módulo
   financiero, y no debe haberlo.

---

## Qué debe estar bien **ahora** y qué puede esperar

| Debe estar correcto ahora | Puede esperar |
|---|---|
| El límite Orders ↔ Execution *(todo depende de él)* | Separar físicamente los módulos |
| `eventos_produccion` como registro append-only | Un bus de eventos real |
| `UNIQUE(componente_id, proceso_id)` en avance | Proyecciones materializadas |
| Idempotencia en los comandos de ejecución | CQRS formal |
| Que Documents guarde **referencias**, no archivos | Sincronización bidireccional con Drive |
| Que lo financiero no entre en ningún módulo | — |

Los seis de la izquierda **ya están correctos en el esquema actual**. Ésa es la
razón por la que el sistema puede crecer sin reescribirse.
