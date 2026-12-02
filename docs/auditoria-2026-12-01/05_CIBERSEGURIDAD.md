# 05 — Ciberseguridad, autenticación y autorización

> Auditoría defensiva. Las pruebas activas se ejecutaron **solo** sobre SQLite temporal desechable. Contra producción se hicieron únicamente 3 peticiones GET a páginas públicas (cabeceras y métricas) y lecturas de configuración de Azure con los valores secretos omitidos. No se ejecutaron ataques ni pruebas de carga contra producción. No se exponen credenciales en este informe.

## Hallazgos de seguridad

| ID | Gravedad | Título |
|---|---|---|
| TSM-SEC-001 | **P1** | DNI y datos del personal visibles para cualquier usuario autenticado |
| TSM-SEC-002 | P2 | 4 rutas de lectura de producción sin permiso (BFLA) |
| TSM-SEC-003 | P2 | Bloqueo por usuario aprovechable para DoS dirigido |
| TSM-SEC-004 | P2 | Sin MFA con exposición total a Internet |
| TSM-SEC-005 | P3 | Validación antes de autorización en `/catalogo-ot/guardar` |
| TSM-SEC-006 | P3 | Enlace de invitado: nombre como identificación y token en claro |
| TSM-SEC-007 | P3 | Credencial de larga duración del ACR en GitHub |
| TSM-SEC-008 | P3 | Imágenes base sin digest; sin SBOM |
| TSM-REPO-001 | P3 | Perfil de Chrome y binarios versionados (verificado sin cookies ni credenciales) |
| TSM-SEC-009 | P4 | `server: gunicorn` y `/health` con estado interno |

## Revisión OWASP Top 10 / API Top 10

| Riesgo | Resultado | Evidencia |
|---|---|---|
| A01 Control de acceso roto / BOLA / BFLA | **Fallo parcial** | TSM-SEC-001/002. En `/api/v1` los recursos por OT validan pertenencia (p. ej. fotos y documentos de invitado: `photo.ot_id != order.item` → 404, `packing_progress_controller.py`). |
| A02 Fallos criptográficos | Correcto | Contraseñas con `werkzeug.generate_password_hash` (scrypt por defecto); TLS 1.2+ gestionado por Azure; tokens con `secrets.token_urlsafe` (192-256 bits); sesiones de invitado guardadas como SHA-256. |
| A03 Inyección (SQL, comandos, NoSQL) | Sin hallazgos | Ver 03. NoSQL: no aplica. |
| XSS | Riesgo bajo | React escapa por defecto; 2 `dangerouslySetInnerHTML` con SVG estático; CSP con `script-src 'self' 'sha256-…'` sin `unsafe-inline`. `style-src 'unsafe-inline'` justificado por el reporte en blob (`utils/security_headers.py:91-140`). |
| CSRF | Correcto | `/api/v1` está exento de Flask-WTF pero protegido por verificación de `Origin`/`Referer`/`Sec-Fetch-Site` (`utils/request_origin.py`), cookie `SameSite=Lax` y doble envío `XSRF-TOKEN`. Las rutas heredadas validan el token de Flask-WTF. |
| SSRF | Sin hallazgos | No hay descargas de URLs suministradas por el usuario; Drive se consulta por `file_id` con cuenta de servicio. |
| Path traversal | Sin hallazgos | `send_from_directory` en `/assets`; nombres de archivo reducidos a basename (`photo_inbox.prepare_upload`, `ORGANIZATION_LOGO_FILENAME`). |
| Mass assignment | Sin hallazgos | Los servicios copian campos explícitos; no hay `**request.json` hacia modelos. |
| Open redirect | Sin hallazgos | Solo `redirect('/login')` fijo. |
| Deserialización insegura | Sin hallazgos | `itsdangerous` firmado para invitaciones; sin `pickle`. |
| Carga de archivos maliciosos | Mitigada | Ver 03 (Pillow verify, límite de píxeles, ZIP expandido, defusedxml). |
| Fuerza bruta / enumeración | Mitigada con efecto secundario | Hash señuelo para usuarios inexistentes y contador idéntico exista o no la cuenta; el bloqueo permite DoS (TSM-SEC-003). |
| Rate limiting | Presente | Login, restablecimiento, reportes e invitado. |
| Dependencias vulnerables | **0** | `pip-audit` sobre `constraints.txt` (73 paquetes fijados): sin vulnerabilidades conocidas; `npm audit`: 0. |
| Secretos en código / historial | **Sin hallazgos** | Búsqueda en las 488 confirmaciones de todas las ramas: claves privadas, URL PostgreSQL con contraseña, claves de Google, `AccountKey`, tokens de GitHub o OpenAI y endpoints Neon reales. Solo aparecen marcadores de prueba (`db.example`, `database-host`, `-----BEGIN PRIVATE KEY-----\ntest`). |
| Exposición de información en logs | Mitigada | Formateador JSON que no vuelca valores de formularios ni el hash; redacción de `<token>` en la ruta (`utils/logging_config.py`). |
| Configuración insegura | Ver infraestructura | Ingress público sin restricción de IP; `FLASK_DEBUG` desactivado por defecto; `app.run(host='0.0.0.0')` solo en ejecución local (bandit B104, sin efecto en gunicorn). |

## Cabeceras verificadas en producción (`https://app.tsmcore.com/login`)

```
strict-transport-security: max-age=31536000; includeSubDomains
content-security-policy: default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self';
  form-action 'self'; script-src 'self' 'sha256-…'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; …;
  upgrade-insecure-requests
x-content-type-options: nosniff
x-frame-options: SAMEORIGIN
referrer-policy: strict-origin-when-cross-origin
permissions-policy: camera=(), microphone=(), geolocation=()
x-robots-tag: noindex, nofollow, noarchive, nosnippet
set-cookie: session=…; Secure; HttpOnly; Path=/; SameSite=Lax
set-cookie: XSRF-TOKEN=…; Secure; Path=/; SameSite=Lax      (legible por JS a propósito: doble envío)
server: gunicorn                                             (TSM-SEC-009)
```

Certificado válido (`ssl_verify_result=0`). HSTS sin `preload` (opcional).

## Autenticación y sesiones

| Aspecto | Estado |
|---|---|
| Inicio de sesión | `POST /api/v1/auth/login`: tipos y longitudes validados, hash señuelo, evento de seguridad, `session.clear()` antes de emitir sesión (evita fijación). |
| Sesiones revocables | Nonce aleatorio ligado a una fila `auth_sessions` (`services/auth_sessions.py`); el logout revoca en BD; un cambio de contraseña invalida las otras sesiones por huella de credencial. |
| Expiración | 8 h deslizantes (`SESSION_LIFETIME_HOURS`); el latido de presencia no renueva la cookie (`_PresenceAwareSessionInterface`). |
| Desactivación de usuario | `load_user` exige `activo` y sesión válida en cada petición: efecto inmediato. |
| Cambio de permisos con sesión activa | Inmediato: los permisos se leen de `roles`/`permisos` en cada petición (`Usuario.has_permission`). |
| Restablecimiento de contraseña | Solicitud registrada y atendida por un administrador (`users.manage`); respuesta idéntica exista o no la cuenta (202). Sin correo electrónico. |
| Política de contraseñas | 8-128 caracteres; sin lista de contraseñas comprometidas (parte de TSM-SEC-004). |
| MFA | No existe (TSM-SEC-004). |
| Registro de accesos | `auth_security_events` (éxito, fallo, bloqueo, con IP y user-agent truncados); sin retención (TSM-DB-002). |
| Tokens | No se usan JWT; cookie firmada de Flask más la fila de servidor. |

## Autorización (RBAC)

- **Modelo:** roles aditivos con permisos por capacidad (unos 80 en `utils/rbac_catalog.py`), roles en BD (`roles_sistema`, `rol_permisos`, `usuario_roles`). El respaldo heredado `rol='admin'` deja de aplicarse en cuanto el usuario tiene roles normalizados (`models/usuario.py:173-178`), lo que evita resucitar permisos retirados.
- **Mínimo privilegio:** bien modelado (p. ej. `production.progress.record` separado de `production.edit`, `attendance.devices.manage` separado de `attendance.manage`), salvo las rutas de TSM-SEC-001/002.
- **Multiempresa:** **no aplica.** El sistema es de una sola organización; no hay aislamiento por tenant que verificar.
- **Comprobación directa contra la API:** hecha sobre las 284 rutas (ver 03). Un usuario sin permisos **sí** puede leer 5 recursos que no debería; no pudo realizar **ninguna mutación** de negocio.

## Privacidad (Ley 29733, Perú): hallazgos técnicos

**Requieren evaluación legal especializada; no son opinión jurídica.**
- Datos personales tratados: nombres y **DNI** de trabajadores (`personal_produccion.documento_identidad`), marcaciones de asistencia, horas y jornales, IP y user-agent en eventos de seguridad y sesiones de invitado, y nombres de invitados.
- Hallazgos técnicos: exposición del DNI a roles sin necesidad (TSM-SEC-001), retención indefinida (TSM-DB-002) y datos alojados en Azure Chile Central y Google Drive, es decir, transferencia fuera del Perú (a evaluar por un especialista).
- `docs/DATA_RETENTION.md` propone plazos que no están implementados.

## Puntuaciones

- **Seguridad: 66/100.** Base técnica muy sólida (CSP, CSRF por origen, cargas endurecidas, 0 CVE, 0 secretos, cabeceras correctas) con un fallo de control de acceso que expone DNI. Restan además la falta de MFA y la exposición total a Internet.
- **Autenticación y autorización: 64/100.** Sesiones revocables y RBAC por capacidad bien diseñados. Restan las rutas heredadas sin permiso, el bloqueo aprovechable y la ausencia de MFA.
