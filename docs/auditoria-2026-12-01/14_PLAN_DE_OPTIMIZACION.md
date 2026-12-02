# 14 — Plan de mejora priorizado

Orden por riesgo, con las dependencias respetadas. Los esfuerzos son estimaciones de una persona con conocimiento del código.

## Estado de las correcciones (02/12/2026, autorizadas por el dueño; sin commit ni despliegue)

| Hallazgo | Estado | Qué se hizo |
|---|---|---|
| TSM-SEC-001 | Corregido en el repositorio | `/api/produccion/personal` exige `production.personnel.assign`; el DNI sólo se entrega con `users.manage` |
| TSM-SEC-002 | Corregido en el repositorio | Las 4 lecturas heredadas exigen `production.view` |
| TSM-SEC-005 | Corregido en el repositorio | `/catalogo-ot/guardar` exige `ot.create` u `ot.edit` antes de validar o consultar la OT |
| TSM-QA-001 | Corregido en el repositorio | `tests/test_route_authorization_matrix.py` recorre `app.url_map` con un usuario anónimo y otro sin permisos |
| TSM-SEC-003 | Corregido en el repositorio | Bloqueo por (usuario, IP) a los 3 fallos; bloqueo de cuenta a los 20, que no alcanza a IPs donde el usuario ya entró; límite de tasa por usuario + IP |
| TSM-SEC-009 | Parcial | Cabecera `Server: tsm-core`; `/health` se mantiene igual (sirve para diagnosticar y no expone datos) |
| TSM-SEC-008 | Corregido en el repositorio | Imágenes base por digest; SBOM SPDX como artefacto del run |
| TSM-CODE-002 | Parcial | Ruff en CI con reglas de errores reales (E9, F63, F7, F82); BOM retirados. Los F401/B023 resultaron falsos positivos o imports intencionales |
| TSM-FE-003 | Corregido en el repositorio | Retiradas las 4 fuentes sin uso |
| TSM-MES-001 | Corregido en el repositorio | El read model de producción calcula el porcentaje en `Decimal` con `ROUND_HALF_UP` |
| TSM-REPO-001 | Parcial | Perfil de Chrome y archivo basura fuera del índice; `output/` y el `.patch` se dejaron (parecen documentos del dueño) |
| TSM-SEC-006 | Pendiente de decisión | Hashear el nonce obliga a mostrar el enlace una sola vez; el alcance amplio es intencional según el código |
| TSM-SEC-004 | Corregido en el repositorio | Segundo factor TOTP para cualquier cuenta desde Perfil > Contraseña; obligatorio para administradores con `MFA_REQUIRED_FOR_ADMINS=true` (apagado por omisión). Migración `20261202_0107` (sólo crea `auth_mfa_factors`), sin aplicar en Azure. Recuperación: `scripts/reset_user_mfa.py`. Secreto en claro en la base (riesgo aceptado, documentado) |
| TSM-DB-001 | Corregido en el repositorio | `utils/clock.py` es el único reloj; una prueba AST prohíbe `datetime.now()`, `utcnow()` y `date.today()` fuera de él. Corrigió el PDF de avance, que fechaba con el reloj del servidor y no con el día de planta |
| TSM-DB-002 | Parcial | `scripts/purge_expired_security_data.py` (simula por defecto). Los plazos son propuesta y **no se ha ejecutado** contra datos reales; falta aprobarlos y programarlo |
| TSM-CODE-003 | Corregido en el repositorio | `npm run lint` con oxlint (`rules-of-hooks` como error) en la CI; 29 avisos de dependencias quedan para revisar pantalla por pantalla |
| TSM-QA-002 | Corregido en el repositorio | Cobertura informativa (backend combinada de los 4 grupos y frontend) en el resumen de la CI; 4 flujos Playwright contra la imagen real en el job `docker` |
| TSM-FE-001 | Parcial | Retiradas ~920 líneas de CSS cuyas clases no aparecen en ningún componente ni en el HTML del backend; capturas antes/después idénticas en 11 pantallas. El chunk de Asistencia queda en 195 kB: bajar de 100 kB exige revisar reglas vivas superpuestas con capturas aprobadas |
| TSM-FE-002 | Corregido en el repositorio | La consulta de sesión arranca desde `index.html` en paralelo con el JavaScript; en local el LCP del login pasó de ~700 a ~590 ms. Falta repetir la medición en producción |
| TSM-FE-004 | Corregido en el repositorio | Las listas de OT, Producción y Almacén ya paginaban en el servidor; la de Reportes (todas las OT activas) ahora dibuja de a 50 filas y busca sobre todas |
| TSM-CODE-001 | Parcial | Primera extracción con pruebas de caracterización: la elección y la carga de la ruta salen de `_importar_excel` (`_resolve_import_route_code`, `_load_import_route`). Quedan las otras cuatro funciones |
| TSM-DOC-001 | Corregido en el repositorio | `docs/operations/CURRENT_DEPLOYMENT.md` describe el despliegue real; `docs/README.md` separa la auditoría vigente de las históricas; `main.bicep` aclara que la plantilla no es lo desplegado |
| Resto (OPS-*, SEC-007, DB-003, CODE-004, PERF-001) | Pendiente | Requieren Azure, costo o una decisión del dueño |

## Grafo de dependencias

```mermaid
flowchart TD
  A[TSM-QA-001 prueba de matriz de rutas] --> B[TSM-SEC-001 / 002 / 005 permisos en rutas heredadas]
  C[TSM-OPS-002 simulacro de restauración] --> D[TSM-OPS-001 migrar suscripción]
  E[TSM-SEC-007 OIDC para ACR] --> F[TSM-OPS-004 despliegue y migración por pipeline]
  D --> F
  F --> G[TSM-OPS-008 retirar :v1]
  F --> H[TSM-DB-003 respaldo obligatorio antes de migrar]
  I[TSM-OPS-005 alertas] --> J[TSM-OPS-003 / 007 Redis + 2 réplicas]
  K[TSM-OPS-006 main = producción] --> L[Dependabot y CI sobre el código vivo]
```

## Inmediato (esta semana; poco esfuerzo, alto impacto)

| # | Acción | Hallazgos | Esfuerzo |
|---|---|---|---|
| 1 | Prueba de matriz de autorización y permisos en las 5 rutas heredadas; quitar el DNI del payload salvo para `users.manage` | QA-001, SEC-001, SEC-002, SEC-005 | 1-1,5 días |
| 2 | Alertas de Azure Monitor (reinicios, 5xx, CPU, BD) y ping externo a `/health/ready` | OPS-005 | 0,5 día |
| 3 | Simulacro de restauración con recibos y RPO/RTO medidos | OPS-002 | 0,5-1 día |
| 4 | Bloqueo de login por (usuario, IP) con retardo progresivo por usuario | SEC-003 | 1 día |

## 7 días

| Acción | Hallazgos | Esfuerzo |
|---|---|---|
| Fusionar el estado de producción en `main` y proteger la rama | OPS-006 | 0,5 día |
| Dump lógico programado fuera de la suscripción; confirmar la propiedad de Drive | OPS-002 | 1 día |
| `.gitignore` y retirar del índice el perfil de Chrome, `output/` y binarios (con autorización) | REPO-001 | 1 h |
| ruff (F, E9, B) en CI; eslint solo con reglas de hooks | CODE-002, CODE-003 | 1 día |
| Reinstalar el venv local con constraints | CODE-004 | 5 min |

## 30 días

| Acción | Hallazgos | Esfuerzo |
|---|---|---|
| Migrar a una suscripción de pago de la empresa, con presupuesto y alertas de costo | OPS-001 | 1-3 días + decisión de costo |
| OIDC para ACR y Azure; `deploy-azure.yml` operativo con aprobación y paso de migración con respaldo previo | SEC-007, OPS-004, DB-003 | 2-3 días |
| MFA (TOTP) para roles administrativos | SEC-004 | 3-5 días |
| Purga y retención programadas | DB-002 | 1 día |
| Documentación vigente frente a histórica; arquitectura real | DOC-001 | 1 día |
| Imágenes base por digest y SBOM como artefacto | SEC-008 | 2 h |

## 60 días

| Acción | Hallazgos | Esfuerzo |
|---|---|---|
| Staging mínimo con escala a cero y prueba de carga controlada (10/30/50 usuarios) | OPS-004, PERF-001 | 2-3 días |
| Cobertura informativa y 3-5 flujos Playwright | QA-002 | 2-3 días |
| Perfilar y adelantar el primer pintado; podar el CSS de Asistencia y Órdenes | FE-002, FE-001 | 2-4 días |
| Enlace de invitado: nonce con hash y perfil de datos reducido | SEC-006 | 1 día |
| Reloj único y convención de fechas | DB-001 | 0,5 día |

## 90 días

| Acción | Hallazgos | Esfuerzo |
|---|---|---|
| Refactor por extracción de las 5 funciones más complejas, con pruebas de caracterización | CODE-001 | 2-4 semanas repartidas |
| Unificar el contrato de respuestas heredado con `/api/v1` al tocar cada ruta | 03 | continuo |
| Redis y 2 réplicas si el uso lo justifica | OPS-003, OPS-007 | 2-4 días |
| Repetir esta auditoría con acceso de solo lectura a una copia restaurada (EXPLAIN, coherencia de datos) | 04, 10 | 2 días |

## Esfuerzo total estimado

| Horizonte | Días-persona |
|---|---|
| Inmediato + 7 días | 6-8 |
| 30 días | 9-14 |
| 60 días | 8-12 |
| 90 días | 15-25 |
| **Total** | **≈ 38-59 días-persona**, sin contar el costo de Azure ni la decisión legal |

## Métricas actuales frente a objetivos

| Métrica | Actual | Objetivo |
|---|---|---|
| Rutas de negocio accesibles sin permiso | 5 de ~270 | 0, vigilado por prueba |
| Restauraciones probadas | 0 | 1 cada 6 meses, con recibo |
| RPO / RTO | sin definir | ≤ 1 h / ≤ 4 h (a validar) |
| Retención de respaldos | 7 días | ≥ 30 días + mensual 12 meses |
| Alertas activas | 0 | ≥ 4 (reinicio, 5xx, CPU, BD) |
| Réplicas | 1 | 1 con alertas (hoy) → 2 cuando haya Redis |
| MFA en administradores | no | sí |
| Funciones con CC > 40 | 20 | ≤ 5 |
| FCP login (frío, escritorio) | 1,4 s | < 0,9 s |
| CSS total | 1.072 kB | < 600 kB |
| Vulnerabilidades conocidas en dependencias | 0 | 0 |
| Pruebas en CI | 1.995 backend (PostgreSQL) + 966 frontend | + matriz de autorización + e2e |
