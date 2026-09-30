# Auditoría — Soporte, sugerencias y recorrido de bienvenida (TSM Core)

Fecha: 2026-09-26 · Rama: `redesign/erp-plant-ui` · Esquema de referencia: `20260925_0070`.

Documento de diagnóstico y diseño. **No incluye código.** Todo lo que se afirma como “existe” fue verificado en el repositorio; lo que no se pudo verificar se marca como **POR VERIFICAR**.

---

## 1. Objetivo

Dos capacidades que hoy no tiene el sistema:

1. **Buzón de soporte**: que cualquier usuario, desde cualquier pantalla, pueda reportar un problema, avisar de lentitud o fallas de carga, proponer una mejora o hacer una consulta, y que alguien lo atienda y le responda.
2. **Recorrido de bienvenida**: la primera vez que alguien entra, un paso a paso por los módulos **que su rol tiene habilitados** (no por todos), con qué puede hacer en cada uno.

---

## 2. Hallazgo principal

**No existe nada de ninguna de las dos cosas.** Búsqueda en `frontend/src` y `backend/` (sin pruebas ni migraciones) por soporte, sugerencia, mejora, feedback, ticket, onboarding, tour, recorrido y ayuda: cero implementaciones. Las coincidencias son otras cosas (mensajes del login, incidencias de producción, comentarios de código). Ninguna tabla, endpoint, permiso ni pantalla. Tampoco figura en `docs/product/`.

---

## 3. Lo que ya existe y se puede reutilizar

| Pieza | Dónde | Cómo sirve |
|---|---|---|
| Menú filtrado por permiso | `frontend/src/app/layouts/AppSidebar.tsx:45-201` (`TOP_LEVEL_ITEMS`, `NAV_GROUPS`, `visibleTopLevel`, `visibleGroups`) | Es **la lista exacta** de módulos que cada usuario ve. El recorrido se genera desde aquí, sin escribir un recorrido por rol. |
| Descripción de cada módulo | `AppSidebar.tsx:10-11` (`NavItem.description`) | Ya hay una frase por módulo («Distribuye las horas del turno entre OT y procesos»). Hoy sólo se ve dentro del desplegable. |
| Campana de notificaciones | `backend/services/notification_catalog.py:65-118`, `backend/models/notificacion.py` | Avisar al administrador de un reporte nuevo y al autor cuando le responden. Basta con dos categorías nuevas. |
| Identificador por petición | `backend/utils/logging_config.py:83-105` | El backend ya pone `X-Request-ID` en cada respuesta y registra `duration_ms`. Permite unir el reporte del usuario con la línea exacta del log. |
| Pantallas de error | `frontend/src/shared/ui/PageState.tsx:108-150` (`ErrorState`, `ApiErrorState`, `ApiErrorNotice`) | Lugar natural para un botón «Reportar este problema» que ya sabe qué falló. |
| Pulso de presencia | `frontend/src/shared/session/usePresenceHeartbeat.ts`, `AuthUserPresence` | Patrón ya aceptado de escritura liviana del SPA al backend. |
| Tablas satélite de usuario | `backend/models/auth_security.py:5` («kept outside the frozen user table») | Confirma la regla: el estado del recorrido va en tabla aparte, **no** como columna de `usuarios`. |
| Administración con pestañas | `frontend/src/features/users/SettingsPage.tsx:275-277` (Usuarios · Restablecimientos · Módulos) | Una pestaña **Soporte** encaja sin tocar la navegación. |
| Modal propio | `frontend/src/shared/ui/Modal.tsx` | Base para el formulario y las tarjetas del recorrido. El frontend tiene sólo 3 dependencias (React, React DOM, Router); no hace falta agregar una librería de tours. |

---

## 4. Brechas y problemas encontrados

### 4.1 Problemas actuales (afectan hoy, con o sin buzón)

1. **Una falla en una pantalla deja todas en error hasta recargar.** `AuthenticatedApp.tsx:38` envuelve todas las rutas en un único `ErrorBoundary` sin reinicio por ruta; una vez en estado `failed` (`ErrorBoundary.tsx:7`), navegar a otro módulo sigue mostrando «La interfaz encontró un error inesperado». Corresponde a la misión **A. Estabilizar runtime React**.
2. **Nadie se entera de los errores de interfaz.** `ErrorBoundary.tsx:10` sólo hace `console.error` en el navegador del usuario.
3. **El usuario no tiene un código que dar.** El backend genera `X-Request-ID`, pero `frontend/src/shared/api/client.ts` nunca lo lee: ante una falla el usuario ve «No fue posible conectar con TSM Core.» o «La solicitud no pudo completarse.» sin referencia, y no hay forma de encontrar esa petición en el log.
4. **Lentitud invisible.** No hay medición de tiempos en el frontend. El backend sí registra `duration_ms` por petición, pero los logs salen por stdout del contenedor; si se conservan y se pueden consultar en Azure: **POR VERIFICAR**.

### 4.2 Brechas para el recorrido

5. **Módulos escondidos.** Personal, Materiales y Gestión son desplegables (`AppSidebar.tsx:93-183`); un usuario nuevo no sabe que ahí están Tareo, Asistencia, Requerimientos o Reportes. Por debajo de 1120 px todo el menú está además dentro de un cajón.
6. **Entrada sin contexto.** El primer ingreso cae en el primer módulo permitido (`AppRoutes.tsx:38-42`) sin ninguna explicación.
7. **Títulos duplicados.** `AppShell.tsx:14-28` (`PAGE_TITLES`) repite los nombres de `NAV_ITEMS`. El recorrido debe leer sólo de `NAV_ITEMS` para no crear una tercera copia.
8. **El menú no se puede abrir desde fuera.** El desplegable abierto vive en un estado interno de `AppMenu` (`AppSidebar.tsx:227`) y el cajón en `AppShell` (`AppShell.tsx:60`). El recorrido necesita abrirlos para señalar un módulo agrupado: requiere exponer ese control.

### 4.3 Deuda técnica relacionada (reportada, no corregida)

- `client.ts` tiene seis funciones casi idénticas (`getJson`, `postJson`, `putJson`, `postFormData`, `patchJson`, `deleteJson`). Capturar `X-Request-ID` obliga a tocar las seis o a unificarlas en un único ayudante interno. Lo segundo es el cambio mínimo coherente para la fase 0.
- El único patrón de archivos es binario dentro de la base (`backend/models/catalogo_ot.py:584`, `LargeBinary`). Guardar capturas de pantalla ahí hace crecer la base.

---

## 5. Propuesta A — Buzón de soporte

### 5.1 Qué ve el usuario

- Un botón **Ayuda (?)** en la barra superior, junto a la campana. Abre: *Reportar un problema* · *Proponer una mejora* · *Ver el recorrido otra vez* · *Mis reportes*.
- En cada pantalla de error (`ErrorState`, `ApiErrorNotice`): **«Reportar este problema»**, que abre el formulario ya con el error adjunto. Es donde el usuario está cuando algo no carga.
- Formulario de **tres pasos como máximo**, pensado también para el celular de planta:
  1. Tipo, con cuatro botones grandes: **Algo no funciona** · **Está lento / no carga** · **Tengo una idea de mejora** · **Tengo una duda**.
  2. «¿Qué pasó?» o «¿Qué propones?» (texto libre, obligatorio).
  3. Captura de pantalla opcional (ver §9, decisión 3).
- Aviso visible de lo que se adjunta solo: *pantalla donde estás, navegador y los últimos errores del sistema*.
- En **Mi perfil**: lista de sus reportes con estado y respuesta.

### 5.2 Contexto que se adjunta automáticamente

Sin pedirle nada al usuario:

- Módulo y ruta actual (sin parámetros de búsqueda: pueden llevar texto que escribió).
- Navegador, sistema, tamaño de pantalla, tema claro/oscuro.
- Versión del frontend desplegado (hash de build: **POR VERIFICAR** si hoy se expone alguno).
- Las **últimas 10 peticiones fallidas o lentas (> 3 s)**: método, ruta, estado HTTP, código de error, `request_id`, duración. Se guardan en memoria del navegador, no se envían a ningún lado hasta que el usuario reporta.

**Nunca**: contraseñas, contenido de formularios, texto de mensajes de OT, montos ni cookies.

### 5.3 Quién atiende

- **Crear**: cualquier usuario con sesión. Sin permiso nuevo: reportar no debe depender del rol.
- **Atender**: permiso nuevo `support.manage`, sólo para `administrador_sistema` (coherente con la matriz confirmada el 2026-09-25). Pestaña **Soporte** en Administración, con filtros por tipo, estado y módulo.
- Estados: **Nuevo → En revisión → Resuelto / Descartado**. Resolver o descartar exige una respuesta escrita para el autor.
- Campana: `support.report` (reporte nuevo, obligatoria para quien tiene `support.manage`) y `support.reply` (respuesta al autor, obligatoria).

### 5.4 Datos (tablas nuevas, ninguna existente cambia)

| Tabla | Campos principales |
|---|---|
| `soporte_reportes` | `id`, `tipo` (PROBLEMA · LENTITUD · MEJORA · DUDA), `estado`, `descripcion`, `modulo`, `ruta`, `autor_id`, `autor_nombre` (congelado al crear, como en `notificaciones`), `contexto` (JSON de §5.2), `respuesta`, `respondido_por_id`, `respondido_en`, `creado_en`, `clave_idempotencia` (un doble clic no crea dos reportes) |
| `soporte_adjuntos` *(sólo si se aprueba la captura)* | `reporte_id`, `nombre`, `tipo_mime`, `tamano`, `contenido` — 1 imagen por reporte, comprimida en el navegador, ≤ 1 MB |

### 5.5 Endpoints

- `POST /api/v1/support/reports` — crear (cualquier sesión).
- `GET /api/v1/support/reports/mine` — mis reportes.
- `GET /api/v1/support/reports` — bandeja (`support.manage`).
- `PATCH /api/v1/support/reports/<id>` — estado y respuesta (`support.manage`).

---

## 6. Propuesta B — Recorrido de bienvenida por rol

### 6.1 Principio

**El recorrido no se escribe por rol: se arma con los módulos que el usuario realmente ve** (`visibleTopLevel` + `visibleGroups`). Si mañana un rol gana o pierde un módulo, el recorrido cambia solo. Un usuario con varios roles ve la unión, igual que el menú.

### 6.2 Pasos

1. **Bienvenida**: nombre, rol, cuántos módulos tiene.
2. **Un paso por módulo de primer nivel** (Dashboard, Órdenes, Producción, Planeamiento), señalando el enlace real de la barra.
3. **Un paso por grupo** (Personal, Materiales, Gestión) que abre el desplegable real y lista sólo los módulos permitidos, cada uno con su `description`.
4. **Campana**: qué avisos va a recibir.
5. **Ayuda (?)**: dónde reportar problemas o proponer mejoras.
6. **Mi perfil**: datos, contraseña y cómo repetir el recorrido.

En cada módulo, una línea de **qué puede hacer ese usuario**, calculada por permisos: en Órdenes, quien tiene `ot.create` lee «Puedes crear y editar OT»; quien no, «Puedes consultar las OT y su avance».

### 6.3 Resultado por rol (según `backend/utils/rbac_catalog.py` hoy)

| Rol | Módulos que verá en el recorrido | Pasos |
|---|---|---|
| Administrador del sistema | Dashboard, Órdenes, Producción, Planeamiento · Personal (Personal de Producción, Asistencia, Tareo, Comparación de horas) · Materiales (Almacén, Requerimientos) · Gestión (Reportes, Administración) | 7 + 4 |
| Producción Oficina | Dashboard, Órdenes, Producción · Materiales (Requerimientos) | 4 + 4 |
| Producción Planta | Órdenes · Personal (Tareo) | 2 + 4 |
| Planeamiento | Dashboard, Órdenes, Planeamiento · Personal (Tareo) | 4 + 4 |
| Almacén | Dashboard, Órdenes · Materiales (Almacén) | 3 + 4 |
| Logística | Dashboard, Órdenes · Materiales (Requerimientos) | 3 + 4 |
| Calidad | Dashboard, Órdenes | 2 + 4 |
| Comercial | Dashboard, Órdenes · Personal (Tareo) · Gestión (Reportes) | 4 + 4 |
| Gerencia | Dashboard, Órdenes · Personal (Asistencia, Tareo) | 3 + 4 |
| Administración | Dashboard, Órdenes · Personal (Asistencia) | 3 + 4 |
| Recursos Humanos | Personal (Asistencia) | 1 + 4 |

«+ 4» = bienvenida, campana, ayuda y perfil. El más largo (administrador) queda en 11 pasos.

### 6.4 Cuándo aparece

- La primera vez que entra, **después** del cambio obligatorio de contraseña (`credential_change_required`), nunca encima.
- Siempre se puede **Omitir**; omitir también queda registrado y no vuelve a aparecer.
- Se repite desde **Ayuda → Ver el recorrido otra vez** o desde Mi perfil.
- Cada recorrido tiene **versión**. Si se agrega un módulo nuevo al sistema, se sube la versión y el usuario ve sólo lo nuevo («Nuevo: Comparación de horas»), no el recorrido completo.

### 6.5 Datos

| Tabla | Campos |
|---|---|
| `usuario_recorridos` | `usuario_id`, `recorrido` (p. ej. `bienvenida`), `version`, `completado_en`, `omitido_en` — clave (`usuario_id`, `recorrido`) |

El estado viaja en `GET /api/v1/auth/me` (sin petición extra al abrir la aplicación) y se marca con `POST /api/v1/onboarding/<recorrido>` (`{version, resultado: completado | omitido}`).

### 6.6 Reglas de interfaz

- Señala la interfaz **real**. No inserta datos de ejemplo, métricas ni gráficos de demostración (`FAKE_DATA_CREATED=0`). Si un módulo está vacío, lo dice.
- Funciona en el cajón móvil (< 1120 px): el paso abre el cajón antes de señalar.
- Teclado completo (Esc cierra, flechas avanzan), foco atrapado en la tarjeta, respeta `prefers-reduced-motion`.
- Mismo sistema visual (`approved-design.css`); sin rediseño global.

---

## 7. Riesgos

| Riesgo | Mitigación |
|---|---|
| Choca con la misión vigente (estabilización post-cutover; buzón y recorrido no figuran en A–F) | La fase 0 sí es estabilización. Fases 1 y 2 requieren autorización como alcance nuevo. |
| Migraciones nuevas | Primero en el laboratorio (`MIGRATIONS_DATABASE_URL`). Azure/producción sólo con autorización explícita. |
| Capturas hacen crecer la base | Fase 1 sin capturas, o 1 imagen ≤ 1 MB. |
| Reportes con datos sensibles escritos por el usuario | Sólo los ve quien tiene `support.manage`; nunca se publican ni se envían fuera. |
| Recorrido frágil si cambia la barra | Se ancla a `NAV_ITEMS` y a identificadores estables (`nav-group-<id>` ya existe en `AppSidebar.tsx:275`), no a posiciones en pantalla. |
| Pruebas que cuentan llamadas a `fetch` | El pulso de presencia ya se desactiva en pruebas (`AppShell.tsx:66`); el recorrido y el registro de errores deben seguir el mismo criterio. |

---

## 8. Plan por fases

| Fase | Contenido | Toca base | Encaja en misión |
|---|---|---|---|
| **F0** | `ErrorBoundary` que se reinicia al cambiar de ruta; `client.ts` lee `X-Request-ID` y lo muestra como «Código de referencia» en las pantallas de error; memoria de últimas peticiones fallidas/lentas | No | Sí (A) |
| **F1** | Buzón: tabla, 4 endpoints, botón Ayuda, formulario, «Reportar este problema» en errores, pestaña Soporte, 2 categorías de campana, permiso `support.manage` | Sí (1–2 tablas + permiso) | Alcance nuevo |
| **F2** | Recorrido de bienvenida: tabla, estado en `/auth/me`, componente propio, control externo del menú y cajón | Sí (1 tabla) | Alcance nuevo |
| **F3** *(opcional)* | Mini recorrido la primera vez que se abre cada módulo (2–3 pasos dentro de la pantalla) | No | Alcance nuevo |

---

## 9. Decisiones del dueño (2026-09-26)

1. **Quién atiende:** sólo el administrador del sistema (`support.manage`).
2. **Recorrido:** sólo para cuentas **nuevas**. Las cuentas existentes no lo ven solas; pueden repetirlo desde Ayuda.
3. **Capturas de pantalla:** no por ahora. Se retoman cuando exista un servidor de fotos; hasta entonces no se guardan binarios del buzón en la base.
4. **Alcance:** se autorizaron F0, F1 y F2 juntas. El autor recibe la respuesta por la campana.

---

## 10. Por verificar

- Si los logs del contenedor en Azure se conservan y permiten buscar por `request_id`.
- ~~Si el build del frontend expone algún identificador de versión.~~ Resuelto: se lee del nombre con hash del script de entrada (`index-<hash>`), sin configuración extra.
- Cómo llegan hoy los problemas y sugerencias (WhatsApp, verbal, correo) y cuántos por semana, para dimensionar la bandeja.

---

## 11. Estado de implementación

| Fase | Qué quedó | Dónde |
|---|---|---|
| F0 | La frontera de error se reinicia al cambiar de ruta; el cliente lee `X-Request-ID`, lo muestra como «Código de referencia» y guarda en memoria las últimas 10 peticiones fallidas o lentas (> 3 s), sin parámetros de búsqueda | `frontend/src/shared/ui/ErrorBoundary.tsx`, `shared/api/client.ts`, `shared/diagnostics.ts`, `shared/ui/PageState.tsx` |
| F1 | Revisión `20260926_0071` (`soporte_reportes`, permiso `support.manage`); rutas `/api/v1/support/reports` (crear, mías, bandeja, atender); categorías de campana `support.report` y `support.reply`; botón Ayuda, formulario, «Reportar este problema» en errores, pestaña Soporte en Administración y «Ayuda y reportes» en Mi perfil | `backend/services/support_service.py`, `controllers/support_controller.py`, `frontend/src/features/support/` |
| F2 | `usuario_recorridos` en la misma revisión; el alta de usuario deja el recorrido pendiente; `/auth/me` lo informa; `POST /api/v1/onboarding/<recorrido>` lo cierra; recorrido armado con los módulos visibles del menú | `backend/services/onboarding_service.py`, `frontend/src/features/support/tour.ts`, `WelcomeTour.tsx` |

La migración **no** se aplicó a Neon ni a Azure. Sin ella el buzón responde `409 SUPPORT_SCHEMA_REQUIRED`, la interfaz lo dice y el resto del sistema funciona igual.
