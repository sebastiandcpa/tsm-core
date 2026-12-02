# 15 — Informe final de auditoría integral

**Sistema:** TSM Core (MES metalmecánico) · **Fecha:** 01/12/2026 · **Commit:** `01a12bce` = imagen en producción (`sha256:4f894e8e1263…`)
**Modo:** solo lectura. Las pruebas con escritura se hicieron sobre SQLite temporal desechable. No hubo cambios funcionales, commits, despliegues ni pruebas de carga contra producción.

## 1. Resumen ejecutivo

TSM Core es un monolito Flask + React bien construido para su tamaño: una planta y unos 10 usuarios. Tiene controles de integridad y seguridad que muchos sistemas empresariales no tienen: idempotencia, bloqueos ordenados, versiones optimistas, CSP estricta, CSRF por origen, cero dependencias vulnerables, cero secretos en el historial y unas 3.000 pruebas automatizadas en verde.

Los riesgos reales no están en el código central. Están en **cómo se opera**:
- una suscripción académica de Azure;
- respaldos nunca restaurados;
- una sola réplica sin alertas;
- despliegues y migraciones manuales que dependen de una persona.

Hay además **una fuga de control de acceso que expone el DNI de los trabajadores** a cualquier usuario con sesión. Se corrige en horas.

## 2. Estado real

En producción, estable, con una arquitectura adecuada al negocio, **pero con continuidad operativa frágil**. No se encontraron vulnerabilidades críticas (P0) ni pérdidas de datos.

## 3. Puntuación global ponderada: **66 / 100**

## 4. Puntuación por categoría

| Categoría | Peso | Puntuación | Justificación breve (detalle en el documento indicado) |
|---|---|---|---|
| Seguridad | 14 | 66 | Base sólida; DNI expuesto, sin MFA, expuesto a Internet (05) |
| Autenticación y autorización | 9 | 64 | Sesiones revocables y RBAC por capacidad; 5 rutas abiertas; bloqueo aprovechable (05) |
| Integridad de datos | 11 | 76 | Idempotencia, bloqueos, `Decimal`, auditoría; restauración no probada (10, 12) |
| Lógica de negocio | 10 | 74 | Reglas explícitas y probadas; no cotejado con datos reales (10) |
| Continuidad operativa | 10 | 35 | Suscripción académica, sin restauración probada, sin HA (12) |
| Backend | 7 | 76 | Validación, límites, contrato de errores; rutas heredadas (03) |
| Bases de datos | 6 | 72 | Precisión, restricciones, migraciones probadas en CI; fechas mezcladas, sin retención (04) |
| Infraestructura | 6 | 55 | Contenedor y CI excelentes; operación manual, sin staging (07) |
| Pruebas | 5 | 75 | ~3.000 pruebas en verde; sin cobertura, e2e ni matriz de permisos (09) |
| Arquitectura | 4 | 74 | Monolito adecuado; doble API, controladores gigantes (01) |
| Rendimiento | 4 | 72 | TTFB y CLS excelentes; FCP mejorable; carga solo histórica (06) |
| Calidad de código | 3 | 68 | Tipado y estática limpios; complejidad extrema en el núcleo (08) |
| Observabilidad | 3 | 55 | Logs con `request_id`; sin alertas ni métricas (07) |
| Escalabilidad | 2 | 55 | Una réplica fija y estado en memoria (11) |
| Frontend | 2 | 78 | Typecheck limpio, lazy loading, 966 pruebas; CSS pesado (02) |
| Mantenibilidad | 2 | 62 | Bien comentado; bus factor 1, ramas, documentación contradictoria (08) |
| Documentación | 1 | 65 | Abundante; contradicciones con la realidad (00) |
| UX/UI | 1 | **N/E** | Solo login y landing observables sin credenciales (02) |
| Bases de datos NoSQL | — | **N/A** | No se usan |

**Cálculo:** Σ(peso × puntuación) / Σ(pesos evaluados) = 6.503 / 99 = **65,7 ≈ 66**. UX/UI queda N/E, así que su peso (1) sale del denominador. Los pesos privilegian seguridad, integridad, lógica de negocio y continuidad (54 de 100), como pide el encargo.

## 5. Cobertura efectiva y confianza

| Área | Cobertura | Confianza |
|---|---|---|
| Seguridad del código y autorización (284 rutas sondeadas) | Alta | Alta |
| Configuración de producción (Azure, cabeceras, imagen) | Alta | Alta |
| Dependencias y secretos | Alta | Alta |
| Backend, base de datos y migraciones (código y CI) | Media-alta | Media-alta |
| Lógica de negocio MES | Media (código y pruebas; sin datos reales) | Media |
| Rendimiento | Baja-media (2 páginas públicas; carga histórica) | Media |
| UX/UI | Baja | Baja |
| Respaldo y restauración | Documental | Media |

**Cobertura global estimada: ~65 % del alcance solicitado. Confianza general: media-alta** en los hallazgos de seguridad e infraestructura, **media** en negocio y rendimiento.

## 6. Hallazgos por gravedad

| P0 | P1 | P2 | P3 | P4 | Total |
|---|---|---|---|---|---|
| 0 | 3 | 8 | 16 | 7 | 34 |

Detalle con los 20 campos obligatorios: [13_HALLAZGOS_CONSOLIDADOS.md](13_HALLAZGOS_CONSOLIDADOS.md) · [AUDIT_FINDINGS.json](AUDIT_FINDINGS.json).

## 7. Principales fortalezas

1. Controles de integridad operativa de nivel empresarial: idempotencia, `FOR UPDATE` con orden global y 409 con versión.
2. Seguridad web bien configurada en producción: CSP por hash, HSTS, cookies `Secure`/`HttpOnly`/`SameSite`, CSRF por origen y cargas de archivos endurecidas.
3. Sesiones revocables en servidor; desactivación y cambio de permisos con efecto inmediato.
4. 0 vulnerabilidades conocidas en dependencias y 0 secretos en las 488 confirmaciones del historial.
5. CI que no publica sin ~2.000 pruebas en PostgreSQL real, 966 de frontend y migraciones probadas desde la revisión de producción.
6. Imágenes trazables por commit y desplegadas por digest.
7. Documentación de decisiones (concurrencia, respaldo, despliegue) honesta sobre lo pendiente.

## 8. Principales debilidades

1. Continuidad: suscripción Azure for Students, restauración nunca probada, PITR de 7 días, sin HA ni geo-redundancia, Drive sin respaldo.
2. Rutas heredadas sin permiso; una de ellas expone el DNI.
3. Operación manual y dependiente de una persona: despliegue, migraciones, sin staging.
4. Sin alertas.
5. Complejidad extrema en las funciones centrales del MES.

## 9. Vulnerabilidades detectadas

TSM-SEC-001 (P1, DNI), TSM-SEC-002 (P2, BFLA), TSM-SEC-003 (P2, DoS por bloqueo), TSM-SEC-004 (P2, sin MFA), TSM-SEC-005/006/007/008 (P3) y TSM-SEC-009 (P4). **Ninguna permite escribir datos sin permiso ni acceder sin autenticación.**

## 10. Cuellos de botella

CPU de 0,75 vCPU (histórico: p95 2,6 s con 30 usuarios intensivos), scrypt en logins simultáneos, ~600 ms de arranque antes del primer pintado y Drive como dependencia externa.

## 11. Problemas de integridad de datos

Ningún defecto de integridad confirmado. Hay riesgos de integridad por continuidad (restauración no probada, retención de 7 días), convención de fechas mezclada (TSM-DB-001) y dos caminos de cálculo de porcentaje (TSM-MES-001).

## 12. Deuda técnica

20 funciones con CC > 40 (máximo 99); controladores de 3.030 y 2.547 líneas; doble contrato de API; 65 imports sin uso; sin linters en CI; 1,07 MB de CSS; repositorio con más de 1.700 archivos ajenos al producto.

## 13. Riesgos operativos

Suspensión de la suscripción, indisponibilidad no detectada, error humano al migrar desde el PC, bloqueo malicioso de la cuenta del administrador y salida o indisponibilidad de la única persona que despliega.

## 14. Alto impacto, bajo esfuerzo

1. Permisos en las 5 rutas y prueba de matriz (1-1,5 días).
2. Alertas de Azure Monitor (medio día).
3. Simulacro de restauración (medio a un día).
4. Bloqueo por (usuario, IP) (1 día).
5. `main` = producción (medio día).

## 15. Mejoras arquitectónicas justificadas

Solo dos: (a) jobs programados para purga, respaldo lógico y, a futuro, reportes pesados; (b) Redis compartido **cuando** se necesiten 2 réplicas. Ni microservicios ni bases de datos nuevas.

## 16. Plan de acción inmediato

Ver [14_PLAN_DE_OPTIMIZACION.md](14_PLAN_DE_OPTIMIZACION.md), sección «Inmediato».

## 17. Plan a 7, 30, 60 y 90 días

Ver [14_PLAN_DE_OPTIMIZACION.md](14_PLAN_DE_OPTIMIZACION.md).

## 18. Esfuerzo estimado

≈ 38-59 días-persona en 90 días (ver 14). El costo de una suscripción de pago y la evaluación legal de datos personales se cotizan aparte.

## 19. Métricas actuales frente a objetivos

Ver la tabla al final de [14_PLAN_DE_OPTIMIZACION.md](14_PLAN_DE_OPTIMIZACION.md).

## 20. Limitaciones de la auditoría

- No se usaron credenciales reales: pantallas autenticadas, UX, contraste e INP quedan **N/E**.
- No se consultó la base de producción: `EXPLAIN`, huérfanos, duplicados y coherencia mostrado/almacenado quedan **N/E**.
- No se ejecutaron pruebas de carga (no hay entorno equivalente; está prohibido en producción). La capacidad se basa en una medición del 26/09/2026.
- El estado de respaldo de PostgreSQL se tomó de la documentación (lectura de Azure del 02/10/2026), sin re-verificarlo hoy.
- Lighthouse no se ejecutó; las métricas web salen de PerformanceObserver en una única carga.
- Alertas de logs (`scheduled-query`) no verificadas: falta la extensión de Azure CLI y no se instaló sin autorización.
- La suite local corrió sobre SQLite (más lenta y menos fiel que PostgreSQL). La evidencia principal sobre PostgreSQL es el run de CI del mismo commit. Ver 09.
- Revisión de código por muestreo dirigido (rutas de riesgo, servicios críticos, configuración); no se leyeron línea a línea las ~100.000 líneas.

## 21. Veredicto

### **Apto para producción con restricciones**

El sistema puede seguir operando en la planta. Las restricciones aplican hasta cerrar los P1:
1. Corregir TSM-SEC-001 (DNI) **antes de crear cuentas nuevas** de roles no productivos.
2. No ampliar a más usuarios, sedes o clientes externos hasta que haya **restauración probada** (TSM-OPS-002), **alertas** (TSM-OPS-005) y una **suscripción de la empresa** (TSM-OPS-001).
3. No considerarlo «preparado para operación empresarial»: la continuidad operativa (35/100) no lo permite, aunque el código esté por encima de ese nivel.

Una puntuación de 66 no oculta que los tres P1 son de corrección barata y de impacto alto si se materializan.
