# 08 — Calidad de código y deuda técnica

## Herramientas ejecutadas

Todas se instalaron en un entorno virtual aislado del scratchpad, sin tocar el proyecto. Se analizó `backend/` excluyendo `tests/` y `migrations/`.

| Herramienta | Resultado |
|---|---|
| `python -m compileall` | Ejecutado en CI (verde) |
| `ruff --isolated --select F,E9` | 67 avisos: **65 F401** (imports sin uso), 1 F541, 1 F841. **0 nombres indefinidos (F821), 0 redefiniciones (F811), 0 errores de sintaxis** |
| `ruff --select B,BLE,C901,PLR0912,PLR0915` | 65 C901 (complejidad > 15), 65 PLR0912, 55 PLR0915, **50 BLE001** (`except Exception`), 8 B905, 7 B904, **5 B023** (variable de bucle capturada en closure) |
| `radon cc` | 1.846 bloques, **complejidad media B (6,05)**, **20 funciones de grado F (> 40)** |
| `radon mi` | Índice de mantenibilidad C en `api_v1_controller`, `gestion_ot_controller`, `produccion_controller`, `notification_service`, `ot_scope_service` y `packing_progress_service`; 2 archivos con BOM U+FEFF no analizables |
| `bandit -r` | 9 avisos: 4 HIGH B324 (SHA1/MD5) que son **falsos positivos** (deduplicación de avisos y verificación MD5 exigida por Drive), 1 MEDIUM B104 (`app.run` local), 4 LOW. **Ningún problema de seguridad real.** |
| `tsc -b` (frontend) | 0 errores; 0 `any`; 0 `@ts-ignore` |
| Linter frontend | **No existe** (TSM-CODE-003) |

## Funciones más complejas (radon)

| Función | Archivo | CC |
|---|---|---|
| `_importar_excel` | controllers/produccion_controller.py:1792 | 99 |
| `_build_photo_report` | controllers/api_v1_controller.py:2035 | 89 |
| `execute` | services/packing_progress_service.py:227 | 85 |
| `history_report` | services/attendance_reporting.py:121 | 84 |
| `_build_tracking_summary` | controllers/gestion_ot_controller.py:997 | 74 |
| `get_production_order_workspace` | read_models/production_order_read_model.py:391 | 63 |
| `execute` | services/simple_production.py:119 | 61 |
| `evaluate` | services/labor_history.py:112 | 56 |
| `batch_action` | services/photo_batches.py:28 | 54 |
| `report_day` | services/attendance_legacy_report.py:56 | 54 |

Coinciden con los procesos industriales más sensibles: importar el packing list, registrar el avance y armar los reportes.

## Deuda técnica identificada

| Tema | Evidencia | Hallazgo |
|---|---|---|
| Controladores gigantes | 3.030 y 2.547 líneas | TSM-CODE-001 |
| Excepciones amplias | 50 `except Exception`; en su mayoría registran con `logger.exception` y devuelven 500 (aceptable); revisar los 5 B023 | TSM-CODE-002 |
| Código muerto | 65 imports sin uso; 4 paquetes de fuentes sin uso; previews HTML de desarrollo versionados en `frontend/` (`*-preview.html`, `ot-selected-ejemplo.pdf`) | TSM-CODE-002, TSM-FE-003, TSM-REPO-001 |
| Duplicación | `utc_now` en 8 módulos; dos contratos de respuesta (heredado y `/api/v1`) | TSM-DB-001, 03 |
| Dependencias servicio → controlador | `packing_source_service.py` importa `controllers.produccion_controller`; `order_progress_access.detail` importa `controllers.gestion_ot_controller._build_tracking_summary` (función privada de un controlador usada por un servicio) | 01 |
| Valores hardcodeados | Límites razonables y configurables por variable de entorno (`MAX_*`); umbral de bloqueo `LOCK_THRESHOLD = 3` fijo en código | TSM-SEC-003 |
| Código de depuración | 0 `console.log` en el frontend; sin `print` de depuración relevante en controladores | — |
| Archivos temporales | `antigravity-claude-wip-before-recovery.patch`, `pace and navigation"`, `test-diagram.png` en la raíz | TSM-REPO-001 |
| Estilo | Comentarios y nombres mezclan español e inglés; los comentarios son abundantes y explican el *porqué* (valor alto para mantenimiento) | — |
| Manifiestos | `requirements.txt` = `pyproject.toml` verificado por prueba (`test_dependency_manifests.py`); venv local desalineado | TSM-CODE-004 |

## Puntuaciones

- **Calidad de código: 68/100.** Muy buen tipado en el frontend, cero errores de nombres y seguridad estática limpia. Restan la complejidad extrema en el núcleo del MES y la falta de linters en CI.
- **Mantenibilidad: 62/100.** El código está bien comentado y probado. Penalizan la dependencia de una persona (bus factor), el modelo de ramas, la documentación contradictoria y las funciones de complejidad cercana a 100.
