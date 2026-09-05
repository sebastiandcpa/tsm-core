# Diagrama de casos de uso — Administración y accesos CURRENT

> Status: CURRENT + FUTURE · Verificado contra código: 2026-09-04
> Convención de notación: [`use-cases-current.md`](use-cases-current.md)
> Detalle: [`../product/USE_CASE_CURRENT.md`](../product/USE_CASE_CURRENT.md)
> RBAC: [`../architecture/SECURITY_AND_RBAC.md`](../architecture/SECURITY_AND_RBAC.md)

## 1. Lo que el Administrador del Sistema puede hacer hoy

```mermaid
flowchart LR
    AD(("Administrador<br/>del Sistema"))
    U(("Usuario TSM Core"))

    subgraph TSM["TSM CORE — Administración"]
        direction TB
        S1("Gestionar usuarios")
        A1("Iniciar sesión")
        A2("Cerrar sesión")
        A3("Gestionar perfil propio")
    end

    AD --- S1
    U --- A1
    U --- A2
    U --- A3
    AD -.-> U
```

| Caso | Superficie | Permiso |
|---|---|---|
| Gestionar usuarios | `/settings` · `GET/POST /api/v1/users`, `PUT /api/v1/users/<id>` | `users.manage` |
| Gestionar perfil propio | `/profile` · `GET/PUT /api/v1/profile`, `PUT /api/v1/profile/password` | sólo sesión |

**Alcance real de «Gestionar usuarios»:** listar; crear (nombre, usuario,
contraseña, casillas de rol); editar (roles, indicador de activo, restablecer
contraseña). La asignación de roles ocurre **dentro** de este caso, sobre un
catálogo fijo de 10 roles.

**Protección propia verificada:** un administrador no puede desactivarse ni
quitarse sus propios roles — se bloquea en el servidor.

## 2. Corrección al modelo propuesto: «Gestionar accesos» no existe

El borrador listaba «UC-USR-02 Gestionar accesos» como CURRENT. **No lo es.**

Verificado: `roles.manage` y `permissions.manage` están sembrados en
`backend/utils/rbac_catalog.py` y **no protegen ningún endpoint del
repositorio**. El catálogo de roles y permisos no es editable desde la
aplicación por ningún usuario.

Lo CURRENT es asignar roles ya existentes dentro del formulario de usuario.
La administración del catálogo en sí es FUTURE.

## 3. El hallazgo más incómodo del modelo

`administrador_sistema` tiene exactamente cinco permisos:

```
users.manage · roles.manage · permissions.manage · settings.manage · audit.view
```

**Ninguno es `ot.view`.** Y `GET /api/v1/dashboard`, `/orders`,
`/production/*`, `/warehouse/*` y `/reports/orders` exigen `ot.view`,
`production.view`, `production.summary.view` o `reports.view`.

**Consecuencia verificada:** un usuario que sólo tenga el rol
`administrador_sistema` recibe **403 en todas las secciones operativas**. Es
el rol con menos superficie alcanzable del sistema — cuatro casos de uso
frente a los doce de `produccion_oficina`.

### Y la navegación no lo refleja (INC-01)

`frontend/src/app/layouts/AppShell.tsx:80` condiciona **únicamente** por
`users.manage`. Todos los demás enlaces se muestran a todo el mundo. Un
administrador puro **ve** Dashboard, Órdenes, Producción, Almacén y Reportes
en el menú, y recibe 403 al entrar en cualquiera de ellos.

El backend hace lo correcto. Lo que falla es la coherencia de la navegación.

```mermaid
flowchart LR
    AD(("Administrador<br/>del Sistema"))

    subgraph VIS["Lo que la navegación le muestra"]
        direction TB
        N1("Dashboard")
        N2("Órdenes")
        N3("Producción")
        N4("Almacén")
        N5("Reportes")
        N6("Ajustes")
    end

    subgraph REAL["Lo que el backend le concede"]
        direction TB
        R6("Ajustes — usuarios")
        R7("Perfil propio")
    end

    AD --- N1
    AD --- N2
    AD --- N3
    AD --- N4
    AD --- N5
    AD --- N6
    AD --- R6
    AD --- R7

    N1 -.->|403| REAL
    N2 -.->|403| REAL
    N3 -.->|403| REAL
    N4 -.->|403| REAL
    N5 -.->|403| REAL
```

> Este segundo diagrama **no** es UML de casos de uso: es un diagrama de
> diagnóstico de la incoherencia INC-01. Se incluye aquí porque es el sitio
> donde alguien lo buscará.

## 4. Distinción que hay que repetir

**Administrador del Sistema ≠ área de Administración / RR.HH.**

| | Rol | Permisos | Naturaleza |
|---|---|---|---|
| Administrador del Sistema | `administrador_sistema` | 5 | Técnica: usuarios, roles, configuración, auditoría |
| Área de Administración | `administracion` | 9 | Consulta operativa de sólo lectura: OT, dashboard, almacén, reportes |

No comparten **ni un solo permiso**. Confundirlos es el error de modelado más
probable en este dominio.

Aparte: `administracion` (9 permisos) y `gerencia` (12 permisos) se solapan
casi por completo, ambos de sólo lectura, sin razón de negocio documentada
para la separación más allá del nombre. Ver TBD-15.

## 5. Administración FUTURE

```mermaid
flowchart LR
    AD(("Administrador<br/>del Sistema"))

    subgraph FUT["TSM CORE — FUTURE, nada construido"]
        direction TB
        F1("Administrar roles y permisos")
        F2("Consultar la auditoría")
        F3("Gestionar la configuración técnica")
    end

    AD --- F1
    AD --- F2
    AD --- F3
```

| Caso | Permiso sembrado | Superficie | Nota |
|---|---|---|---|
| Administrar roles y permisos | `roles.manage`, `permissions.manage` | **ninguna** | El catálogo de 10 roles es fijo |
| Consultar la auditoría | `audit.view` | **ninguna** | Sí se escriben rastros reales (`MovimientoAlmacen`, bitácora); falta la pantalla |
| Gestionar la configuración técnica | `settings.manage` | **ninguna** | |

**Los cinco permisos del rol administrador gobiernan una sola superficie
real.** Los otros cuatro no desbloquean nada hoy.

## 6. Capacidades de RBAC que ni siquiera existen como permiso

Para el ciclo de vida de la OT harían falta claves que **no están** entre los
44 permisos sembrados:

```
orders.prepare · orders.complete · orders.close · orders.cancel
orders.block   · production.release
```

Esto no es un fallo de RBAC: es la consecuencia de que
[UC-OT-F01](../product/USE_CASE_FUTURE.md) no exista. El permiso se añadirá
junto con el caso, no antes.
