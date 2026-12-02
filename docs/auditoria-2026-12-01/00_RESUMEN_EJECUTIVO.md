# 00 — Resumen ejecutivo

**Auditoría integral de TSM Core · 01/12/2026**
Commit `01a12bce`, que es **exactamente** la imagen que corre hoy en producción (verificado por digest).

## Veredicto

**Apto para producción con restricciones. Puntuación global: 66/100.**
Cobertura efectiva ≈ 65 % · Confianza media-alta.

## Lo más importante

> **Hallazgo P1 a corregir primero (TSM-SEC-001):** cualquier usuario con sesión, aunque no tenga ningún permiso, puede pedir a la API la lista del personal de producción con **nombre y DNI**. Se comprobó con una prueba real sobre una base desechable. La corrección es añadir el permiso a la ruta (2-4 horas).

Los otros dos P1 no son de código, son de operación:

- **TSM-OPS-001:** producción vive en una suscripción **«Azure for Students»**. Si se acaba el crédito o la elegibilidad, se apaga todo (aplicación, base y respaldos).
- **TSM-OPS-002:** hay copias automáticas de 7 días, pero **nunca se ha probado restaurarlas**. Sin esa prueba, el respaldo no es confiable. Las fotos y documentos de Drive no tienen respaldo propio.

## Cifras

| | |
|---|---|
| Hallazgos | **34**: 0 P0 · 3 P1 · 8 P2 · 16 P3 · 7 P4 |
| Rutas de la API sondeadas | 284: sin sesión todas cerradas; con un usuario sin permisos, **5 abiertas** (todas en rutas heredadas, solo lectura) |
| Vulnerabilidades en dependencias | **0** (pip-audit, npm audit) |
| Secretos en el historial (488 confirmaciones) | **0** |
| Pruebas del commit en CI (PostgreSQL) | **1.995 backend + 966 frontend, todas en verde** |
| Typecheck / build del frontend | OK / OK |
| Producción: TTFB, FCP, CLS (login) | 221 ms · 1,4 s · 0 |
| Infraestructura | 1 réplica · 0,75 vCPU · sin alertas configuradas |

## Fortalezas

Integridad operativa de nivel empresarial (idempotencia, bloqueos ordenados, versiones con 409, cálculos en `Decimal`, auditoría), seguridad web bien configurada en producción, sesiones revocables, una CI que no publica sin pruebas en PostgreSQL y despliegues trazables por digest.

## Debilidades

Continuidad operativa frágil (35/100), operación manual que depende de una persona, sin alertas, sin MFA con la aplicación abierta a Internet, y funciones centrales del MES con complejidad extrema (hasta 99).

## Primeros pasos recomendados (≈ 4 días)

1. Permisos en las 5 rutas abiertas y una prueba que recorra todas las rutas (TSM-SEC-001/002, TSM-QA-001).
2. Alertas básicas en Azure (TSM-OPS-005).
3. Simulacro de restauración con tiempos medidos (TSM-OPS-002).
4. Bloqueo de login por usuario e IP, para que un tercero no pueda bloquear al administrador (TSM-SEC-003).

Después: migrar la suscripción, automatizar despliegue y migraciones, y añadir MFA (ver [14_PLAN_DE_OPTIMIZACION.md](14_PLAN_DE_OPTIMIZACION.md)).

## Documentos

| # | Documento |
|---|---|
| 01 | [Arquitectura](01_ARQUITECTURA.md) |
| 02 | [Frontend y UX/UI](02_FRONTEND_Y_UX_UI.md) |
| 03 | [Backend y API](03_BACKEND_Y_API.md) |
| 04 | [Bases de datos](04_BASES_DE_DATOS.md) |
| 05 | [Ciberseguridad, autenticación y autorización](05_CIBERSEGURIDAD.md) |
| 06 | [Rendimiento y caché](06_RENDIMIENTO.md) |
| 07 | [Infraestructura, DevOps y observabilidad](07_INFRAESTRUCTURA_Y_DEVOPS.md) |
| 08 | [Calidad de código y mantenibilidad](08_CALIDAD_DE_CODIGO.md) |
| 09 | [Pruebas y QA](09_PRUEBAS_Y_QA.md) |
| 10 | [Lógica de negocio MES e integridad](10_LOGICA_DE_NEGOCIO_MES.md) |
| 11 | [Escalabilidad](11_ESCALABILIDAD.md) |
| 12 | [Respaldo y recuperación](12_RESPALDO_Y_RECUPERACION.md) |
| 13 | [Hallazgos consolidados](13_HALLAZGOS_CONSOLIDADOS.md) |
| 14 | [Plan de mejora](14_PLAN_DE_OPTIMIZACION.md) |
| 15 | [Informe final](15_INFORME_FINAL.md) |
| — | [AUDIT_FINDINGS.json](AUDIT_FINDINGS.json) |

## Documentación técnica del proyecto (evaluación breve)

Hay un README, `docs/README.md`, arquitectura, contratos de API, ADR, runbook, despliegue, respaldo, concurrencia, variables de entorno y guías por rol. Es más de lo habitual. El problema es la **vigencia**: la plantilla bicep dice «no desplegado», `CLAUDE.md` prohíbe implementar módulos que ya están en producción, y hay seis auditorías previas sin marcar cuál manda (TSM-DOC-001).

Falta, para que otra persona mantenga el sistema sola:
- un único documento con el despliegue real (suscripción, recursos, DNS, secretos por nombre);
- un procedimiento de despliegue y migración que no dependa de un PC concreto;
- RPO/RTO acordados;
- un diagrama entidad-relación al día. Los ERD existentes (`docs/diagrams/TSM_CORE_ERD_OPERATIONAL.md`, 30/08; `docs/architecture/DATA_MODEL.md`, 05/09) no incluyen asistencia, tareo ni la bandeja de fotos.

**Puntuación de documentación: 65/100.**
