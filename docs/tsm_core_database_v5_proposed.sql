-- ============================================================================
-- TSM Core Database V5 — DISEÑO PROPUESTO PARA UNA INSTALACIÓN NUEVA
-- ============================================================================
-- NO EJECUTAR. Este archivo no es una migración ni altera ninguna base actual.
-- No contiene credenciales, usuarios, clientes ni datos reales.
-- PostgreSQL 15+; las fechas operativas usan timestamptz en UTC.
-- ============================================================================

BEGIN;

-- --------------------------------------------------------------------------
-- Identidad y RBAC normalizado
-- --------------------------------------------------------------------------

CREATE TABLE usuarios (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username            varchar(80) NOT NULL UNIQUE,
    password_hash       varchar(255) NOT NULL,
    nombre              varchar(160) NOT NULL,
    activo              boolean NOT NULL DEFAULT true,
    fecha_creacion      timestamptz NOT NULL DEFAULT now(),
    fecha_actualizacion timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE roles_sistema (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    clave       varchar(80) NOT NULL UNIQUE,
    nombre      varchar(120) NOT NULL,
    descripcion text,
    activo      boolean NOT NULL DEFAULT true
);

CREATE TABLE permisos_sistema (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    clave       varchar(120) NOT NULL UNIQUE,
    nombre      varchar(160) NOT NULL,
    descripcion text
);

CREATE TABLE usuario_roles (
    usuario_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    rol_id     bigint NOT NULL REFERENCES roles_sistema(id) ON DELETE CASCADE,
    PRIMARY KEY (usuario_id, rol_id)
);

CREATE TABLE rol_permisos (
    rol_id     bigint NOT NULL REFERENCES roles_sistema(id) ON DELETE CASCADE,
    permiso_id bigint NOT NULL REFERENCES permisos_sistema(id) ON DELETE CASCADE,
    PRIMARY KEY (rol_id, permiso_id)
);

-- --------------------------------------------------------------------------
-- Órdenes de trabajo y Packing Lists
-- --------------------------------------------------------------------------

CREATE TABLE catalogo_ot (
    item                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ot                  varchar(50) NOT NULL UNIQUE,
    cliente             varchar(160) NOT NULL,
    descripcion         text,
    fecha_iniciado      date NOT NULL,
    fecha_termino       date NOT NULL,
    estado              varchar(30) NOT NULL DEFAULT 'NO_INICIADA',
    version             integer NOT NULL DEFAULT 1,
    archivado           boolean NOT NULL DEFAULT false,
    fecha_archivado     timestamptz,
    archivado_por_id    bigint REFERENCES usuarios(id) ON DELETE SET NULL,
    fecha_creacion      timestamptz NOT NULL DEFAULT now(),
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_catalogo_ot_periodo CHECK (fecha_termino >= fecha_iniciado),
    CONSTRAINT ck_catalogo_ot_version CHECK (version >= 1),
    CONSTRAINT ck_catalogo_ot_estado CHECK (
        estado IN ('NO_INICIADA', 'EN_PROCESO', 'PAUSADA', 'TERMINADA', 'CANCELADA')
    ),
    CONSTRAINT ck_catalogo_ot_archivo CHECK (
        (NOT archivado AND fecha_archivado IS NULL)
        OR (archivado AND fecha_archivado IS NOT NULL)
    )
);

CREATE INDEX ix_catalogo_ot_operacion
    ON catalogo_ot (archivado, estado, fecha_termino);

CREATE TABLE packing_lists (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ot_id               bigint NOT NULL REFERENCES catalogo_ot(item) ON DELETE CASCADE,
    nombre              varchar(150) NOT NULL,
    site                varchar(150),
    orden               integer NOT NULL DEFAULT 0,
    version             integer NOT NULL DEFAULT 1,
    archivado           boolean NOT NULL DEFAULT false,
    fecha_archivado     timestamptz,
    archivado_por_id    bigint REFERENCES usuarios(id) ON DELETE SET NULL,
    fecha_inicio_real   date,
    fecha_termino_real  date,
    fecha_creacion      timestamptz NOT NULL DEFAULT now(),
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_packing_lists_ot_orden UNIQUE (ot_id, orden),
    CONSTRAINT ck_packing_lists_orden CHECK (orden >= 0),
    CONSTRAINT ck_packing_lists_version CHECK (version >= 1),
    CONSTRAINT ck_packing_lists_periodo CHECK (
        fecha_inicio_real IS NULL OR fecha_termino_real IS NULL
        OR fecha_termino_real >= fecha_inicio_real
    )
);

CREATE INDEX ix_packing_lists_ot_activo
    ON packing_lists (ot_id, archivado, orden);

-- --------------------------------------------------------------------------
-- Procesos y rutas inmutables por versión
-- --------------------------------------------------------------------------

CREATE TABLE procesos_produccion (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo              varchar(30) NOT NULL UNIQUE,
    nombre              varchar(100) NOT NULL,
    descripcion         text,
    orden_referencia    integer NOT NULL DEFAULT 0,
    peso_default        numeric(7,4) NOT NULL DEFAULT 0,
    controla_cantidad   boolean NOT NULL DEFAULT true,
    activo              boolean NOT NULL DEFAULT true,
    fecha_creacion      timestamptz NOT NULL DEFAULT now(),
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_procesos_orden CHECK (orden_referencia >= 0),
    CONSTRAINT ck_procesos_peso CHECK (peso_default >= 0 AND peso_default <= 100)
);

CREATE TABLE rutas_produccion (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo              varchar(50) NOT NULL UNIQUE,
    nombre              varchar(120) NOT NULL,
    descripcion         text,
    activo              boolean NOT NULL DEFAULT true,
    fecha_creacion      timestamptz NOT NULL DEFAULT now(),
    fecha_actualizacion timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ruta_versiones (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ruta_id             bigint NOT NULL REFERENCES rutas_produccion(id) ON DELETE RESTRICT,
    numero_version      integer NOT NULL,
    estado              varchar(20) NOT NULL DEFAULT 'BORRADOR',
    es_actual           boolean NOT NULL DEFAULT false,
    notas               text,
    publicada_por_id    bigint REFERENCES usuarios(id) ON DELETE SET NULL,
    fecha_publicacion   timestamptz,
    fecha_creacion      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_ruta_version UNIQUE (ruta_id, numero_version),
    CONSTRAINT ck_ruta_version_numero CHECK (numero_version >= 1),
    CONSTRAINT ck_ruta_version_estado CHECK (
        estado IN ('BORRADOR', 'PUBLICADA', 'RETIRADA')
    ),
    CONSTRAINT ck_ruta_version_actual CHECK (
        NOT es_actual OR estado = 'PUBLICADA'
    )
);

CREATE UNIQUE INDEX uq_ruta_version_actual
    ON ruta_versiones (ruta_id)
    WHERE es_actual;

CREATE TABLE ruta_version_procesos (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ruta_version_id  bigint NOT NULL REFERENCES ruta_versiones(id) ON DELETE RESTRICT,
    proceso_id       bigint NOT NULL REFERENCES procesos_produccion(id) ON DELETE RESTRICT,
    orden            integer NOT NULL,
    obligatorio      boolean NOT NULL DEFAULT true,
    peso             numeric(7,4) NOT NULL,
    CONSTRAINT uq_ruta_version_proceso UNIQUE (ruta_version_id, proceso_id),
    CONSTRAINT uq_ruta_version_orden UNIQUE (ruta_version_id, orden),
    CONSTRAINT ck_ruta_version_proceso_orden CHECK (orden >= 0),
    CONSTRAINT ck_ruta_version_proceso_peso CHECK (peso >= 0 AND peso <= 100)
);

-- --------------------------------------------------------------------------
-- Importación, componentes y avance normalizado
-- --------------------------------------------------------------------------

CREATE TABLE importaciones_packing_list (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pl_id          bigint NOT NULL REFERENCES packing_lists(id) ON DELETE CASCADE,
    archivo        varchar(255),
    hoja           varchar(120),
    ot_detectada   varchar(50),
    cantidad_items integer NOT NULL DEFAULT 0,
    advertencias   jsonb NOT NULL DEFAULT '[]'::jsonb,
    checksum       varchar(128),
    creado_por_id  bigint REFERENCES usuarios(id) ON DELETE SET NULL,
    fecha_creacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_importacion_cantidad CHECK (cantidad_items >= 0)
);

CREATE INDEX ix_importaciones_pl_fecha
    ON importaciones_packing_list (pl_id, fecha_creacion DESC);

CREATE TABLE componentes_ot (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pl_id               bigint NOT NULL REFERENCES packing_lists(id) ON DELETE CASCADE,
    ruta_version_id     bigint REFERENCES ruta_versiones(id) ON DELETE RESTRICT,
    importacion_id      bigint REFERENCES importaciones_packing_list(id) ON DELETE SET NULL,
    marca               varchar(100) NOT NULL,
    cantidad            numeric(14,3) NOT NULL,
    descripcion         text,
    categoria           varchar(30) NOT NULL,
    subcategoria        varchar(80),
    unidad              varchar(20) NOT NULL DEFAULT 'UND',
    ubicacion_referencia varchar(255),
    perfil              varchar(150),
    material            varchar(150),
    longitud_mm         numeric(14,3),
    area_unitaria_m2    numeric(14,4),
    area_total_m2       numeric(14,4),
    peso_unitario_kg    numeric(14,4),
    peso_total_kg       numeric(14,4),
    fila_origen         integer,
    fecha_inicio_real   date,
    fecha_termino_real  date,
    alerta              boolean NOT NULL DEFAULT false,
    fecha_creacion      timestamptz NOT NULL DEFAULT now(),
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_componentes_cantidad CHECK (cantidad >= 0),
    CONSTRAINT ck_componentes_categoria CHECK (
        categoria IN ('FABRICACION', 'PERNERIA', 'SUMINISTRO', 'OTRO')
    ),
    CONSTRAINT ck_componentes_pesos CHECK (
        (peso_unitario_kg IS NULL OR peso_unitario_kg >= 0)
        AND (peso_total_kg IS NULL OR peso_total_kg >= 0)
    ),
    CONSTRAINT ck_componentes_areas CHECK (
        (area_unitaria_m2 IS NULL OR area_unitaria_m2 >= 0)
        AND (area_total_m2 IS NULL OR area_total_m2 >= 0)
    ),
    CONSTRAINT ck_componentes_periodo CHECK (
        fecha_inicio_real IS NULL OR fecha_termino_real IS NULL
        OR fecha_termino_real >= fecha_inicio_real
    )
);

CREATE INDEX ix_componentes_pl ON componentes_ot (pl_id);
CREATE INDEX ix_componentes_ruta ON componentes_ot (ruta_version_id);
CREATE INDEX ix_componentes_categoria ON componentes_ot (categoria);
CREATE INDEX ix_componentes_marca ON componentes_ot (marca);

CREATE TABLE avance_elemento_proceso (
    id                       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    componente_id            bigint NOT NULL REFERENCES componentes_ot(id) ON DELETE CASCADE,
    ruta_version_proceso_id  bigint NOT NULL REFERENCES ruta_version_procesos(id) ON DELETE RESTRICT,
    aplica                   boolean NOT NULL DEFAULT true,
    cantidad_completada      numeric(14,3),
    fecha_inicio             date,
    fecha_fin                date,
    actualizado_por_id       bigint REFERENCES usuarios(id) ON DELETE SET NULL,
    fecha_actualizacion      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_avance_componente_paso UNIQUE (
        componente_id, ruta_version_proceso_id
    ),
    CONSTRAINT ck_avance_cantidad CHECK (
        cantidad_completada IS NULL OR cantidad_completada >= 0
    ),
    CONSTRAINT ck_avance_periodo CHECK (
        fecha_inicio IS NULL OR fecha_fin IS NULL OR fecha_fin >= fecha_inicio
    )
);

CREATE INDEX ix_avance_componente ON avance_elemento_proceso (componente_id);
CREATE INDEX ix_avance_paso ON avance_elemento_proceso (ruta_version_proceso_id);

-- --------------------------------------------------------------------------
-- Personal, asignación y ejecución real
-- --------------------------------------------------------------------------

CREATE TABLE personal_produccion (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo              varchar(50) UNIQUE,
    nombre              varchar(160) NOT NULL,
    nombre_clave        varchar(200) NOT NULL UNIQUE,
    activo              boolean NOT NULL DEFAULT true,
    fecha_creacion      timestamptz NOT NULL DEFAULT now(),
    fecha_actualizacion timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE asignaciones_personal_proceso (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    avance_id           bigint NOT NULL REFERENCES avance_elemento_proceso(id) ON DELETE CASCADE,
    personal_id         bigint NOT NULL REFERENCES personal_produccion(id) ON DELETE RESTRICT,
    rol_trabajo         varchar(30) NOT NULL DEFAULT 'EJECUTOR',
    estado              varchar(20) NOT NULL DEFAULT 'ASIGNADA',
    fecha_hora_inicio   timestamptz,
    fecha_hora_fin      timestamptz,
    asignado_por_id     bigint REFERENCES usuarios(id) ON DELETE SET NULL,
    fecha_creacion      timestamptz NOT NULL DEFAULT now(),
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_asignacion_rol CHECK (
        rol_trabajo IN ('RESPONSABLE', 'EJECUTOR', 'APOYO', 'INSPECTOR')
    ),
    CONSTRAINT ck_asignacion_estado CHECK (
        estado IN ('ASIGNADA', 'EN_TRABAJO', 'PAUSADA', 'FINALIZADA', 'CANCELADA')
    ),
    CONSTRAINT ck_asignacion_periodo CHECK (
        fecha_hora_inicio IS NULL OR fecha_hora_fin IS NULL
        OR fecha_hora_fin >= fecha_hora_inicio
    )
);

CREATE UNIQUE INDEX uq_asignacion_personal_activa
    ON asignaciones_personal_proceso (avance_id, personal_id)
    WHERE estado IN ('ASIGNADA', 'EN_TRABAJO', 'PAUSADA');
CREATE INDEX ix_asignacion_personal_estado
    ON asignaciones_personal_proceso (personal_id, estado);
CREATE INDEX ix_asignacion_avance
    ON asignaciones_personal_proceso (avance_id);

CREATE TABLE sesiones_personal_proceso (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    asignacion_id       bigint NOT NULL REFERENCES asignaciones_personal_proceso(id) ON DELETE CASCADE,
    turno               varchar(50),
    inicio              timestamptz NOT NULL,
    fin                 timestamptz,
    estado              varchar(20) NOT NULL DEFAULT 'ABIERTA',
    observacion         text,
    registrado_por_id  bigint REFERENCES usuarios(id) ON DELETE SET NULL,
    fecha_creacion      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_sesion_estado CHECK (estado IN ('ABIERTA', 'CERRADA', 'ANULADA')),
    CONSTRAINT ck_sesion_periodo CHECK (fin IS NULL OR fin >= inicio)
);

CREATE INDEX ix_sesion_asignacion_inicio
    ON sesiones_personal_proceso (asignacion_id, inicio DESC);

CREATE TABLE eventos_produccion (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    avance_id       bigint NOT NULL REFERENCES avance_elemento_proceso(id) ON DELETE CASCADE,
    asignacion_id   bigint REFERENCES asignaciones_personal_proceso(id) ON DELETE SET NULL,
    tipo_evento     varchar(30) NOT NULL,
    cantidad_delta numeric(14,3),
    fecha_hora      timestamptz NOT NULL DEFAULT now(),
    usuario_id      bigint REFERENCES usuarios(id) ON DELETE SET NULL,
    observacion     text,
    metadata_json   jsonb NOT NULL DEFAULT '{}'::jsonb,
    CONSTRAINT ck_evento_produccion_tipo CHECK (
        tipo_evento IN (
            'INICIO', 'PAUSA', 'REANUDACION', 'AVANCE', 'FINALIZACION',
            'AJUSTE', 'MIGRACION_SNAPSHOT'
        )
    ),
    CONSTRAINT ck_evento_produccion_cantidad CHECK (
        cantidad_delta IS NULL OR cantidad_delta <> 0
    )
);

CREATE INDEX ix_evento_avance_fecha
    ON eventos_produccion (avance_id, fecha_hora DESC);
CREATE INDEX ix_evento_asignacion_fecha
    ON eventos_produccion (asignacion_id, fecha_hora DESC)
    WHERE asignacion_id IS NOT NULL;

-- --------------------------------------------------------------------------
-- Almacén V5: requerimientos separados del ledger
-- --------------------------------------------------------------------------

CREATE TABLE articulos_almacen (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo              varchar(100) NOT NULL UNIQUE,
    descripcion         text NOT NULL,
    unidad_base         varchar(20) NOT NULL,
    categoria           varchar(50),
    activo              boolean NOT NULL DEFAULT true,
    fecha_creacion      timestamptz NOT NULL DEFAULT now(),
    fecha_actualizacion timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ubicaciones_almacen (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo              varchar(80) NOT NULL UNIQUE,
    nombre              varchar(160) NOT NULL,
    ubicacion_padre_id  bigint REFERENCES ubicaciones_almacen(id) ON DELETE RESTRICT,
    activo              boolean NOT NULL DEFAULT true
);

CREATE TABLE requerimientos_almacen (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ot_id               bigint NOT NULL REFERENCES catalogo_ot(item) ON DELETE CASCADE,
    packing_list_id     bigint REFERENCES packing_lists(id) ON DELETE SET NULL,
    codigo              varchar(80) NOT NULL UNIQUE,
    estado              varchar(25) NOT NULL DEFAULT 'ABIERTO',
    solicitado_por_id   bigint REFERENCES usuarios(id) ON DELETE SET NULL,
    fecha_solicitud     timestamptz NOT NULL DEFAULT now(),
    fecha_necesaria     date,
    fecha_cierre        timestamptz,
    observacion         text,
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_requerimiento_estado CHECK (
        estado IN ('BORRADOR', 'ABIERTO', 'EN_ATENCION', 'COMPLETADO', 'CANCELADO')
    ),
    CONSTRAINT ck_requerimiento_cierre CHECK (
        estado NOT IN ('COMPLETADO', 'CANCELADO') OR fecha_cierre IS NOT NULL
    )
);

CREATE INDEX ix_requerimiento_ot_estado
    ON requerimientos_almacen (ot_id, estado);

CREATE TABLE requerimiento_almacen_items (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    requerimiento_id    bigint NOT NULL REFERENCES requerimientos_almacen(id) ON DELETE CASCADE,
    componente_id       bigint REFERENCES componentes_ot(id) ON DELETE SET NULL,
    articulo_id         bigint NOT NULL REFERENCES articulos_almacen(id) ON DELETE RESTRICT,
    cantidad_requerida  numeric(14,3) NOT NULL,
    unidad              varchar(20) NOT NULL,
    estado              varchar(25) NOT NULL DEFAULT 'SOLICITADO',
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_requerimiento_componente UNIQUE (requerimiento_id, componente_id),
    CONSTRAINT ck_requerimiento_item_cantidad CHECK (cantidad_requerida > 0),
    CONSTRAINT ck_requerimiento_item_estado CHECK (
        estado IN (
            'SOLICITADO', 'EN_COMPRA', 'RECIBIDO', 'PREPARADO',
            'ENTREGADO', 'NO_DISPONIBLE', 'CANCELADO'
        )
    )
);

CREATE INDEX ix_requerimiento_item_estado
    ON requerimiento_almacen_items (requerimiento_id, estado);
CREATE INDEX ix_requerimiento_item_articulo
    ON requerimiento_almacen_items (articulo_id, estado);

CREATE TABLE movimientos_almacen (
    id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo               varchar(100) NOT NULL UNIQUE,
    tipo                 varchar(30) NOT NULL,
    estado               varchar(20) NOT NULL DEFAULT 'BORRADOR',
    requerimiento_id     bigint REFERENCES requerimientos_almacen(id) ON DELETE SET NULL,
    referencia_externa  varchar(160),
    observacion          text,
    creado_por_id        bigint REFERENCES usuarios(id) ON DELETE SET NULL,
    confirmado_por_id    bigint REFERENCES usuarios(id) ON DELETE SET NULL,
    fecha_hora           timestamptz NOT NULL DEFAULT now(),
    fecha_confirmacion   timestamptz,
    CONSTRAINT ck_movimiento_tipo CHECK (
        tipo IN (
            'ENTRADA', 'SALIDA', 'TRASLADO', 'RESERVA',
            'LIBERACION_RESERVA', 'DEVOLUCION',
            'AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO'
        )
    ),
    CONSTRAINT ck_movimiento_estado CHECK (
        estado IN ('BORRADOR', 'CONFIRMADO', 'ANULADO')
    ),
    CONSTRAINT ck_movimiento_confirmacion CHECK (
        estado <> 'CONFIRMADO' OR fecha_confirmacion IS NOT NULL
    )
);

CREATE INDEX ix_movimiento_fecha_tipo
    ON movimientos_almacen (fecha_hora DESC, tipo);

CREATE TABLE movimiento_almacen_items (
    id                    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    movimiento_id         bigint NOT NULL REFERENCES movimientos_almacen(id) ON DELETE RESTRICT,
    requerimiento_item_id bigint REFERENCES requerimiento_almacen_items(id) ON DELETE SET NULL,
    articulo_id           bigint NOT NULL REFERENCES articulos_almacen(id) ON DELETE RESTRICT,
    ubicacion_origen_id   bigint REFERENCES ubicaciones_almacen(id) ON DELETE RESTRICT,
    ubicacion_destino_id  bigint REFERENCES ubicaciones_almacen(id) ON DELETE RESTRICT,
    cantidad              numeric(14,3) NOT NULL,
    unidad                varchar(20) NOT NULL,
    lote                  varchar(100),
    CONSTRAINT ck_movimiento_item_cantidad CHECK (cantidad > 0),
    CONSTRAINT ck_movimiento_item_ubicacion CHECK (
        ubicacion_origen_id IS NOT NULL OR ubicacion_destino_id IS NOT NULL
    )
);

CREATE INDEX ix_movimiento_item_articulo_origen
    ON movimiento_almacen_items (articulo_id, ubicacion_origen_id);
CREATE INDEX ix_movimiento_item_articulo_destino
    ON movimiento_almacen_items (articulo_id, ubicacion_destino_id);

-- --------------------------------------------------------------------------
-- Archivos neutrales, mensajes, auditoría y notificaciones
-- --------------------------------------------------------------------------

CREATE TABLE archivos_ot (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ot_id               bigint NOT NULL REFERENCES catalogo_ot(item) ON DELETE CASCADE,
    categoria           varchar(30) NOT NULL,
    nombre              varchar(255) NOT NULL,
    mime_type           varchar(160) NOT NULL,
    tamano_bytes        bigint,
    storage_provider    varchar(30) NOT NULL,
    container_name      varchar(255) NOT NULL,
    storage_key         varchar(700) NOT NULL,
    checksum            varchar(128),
    visible             boolean NOT NULL DEFAULT false,
    orden               integer NOT NULL DEFAULT 0,
    metadata_json       jsonb NOT NULL DEFAULT '{}'::jsonb,
    creado_por_id       bigint REFERENCES usuarios(id) ON DELETE SET NULL,
    fecha_creacion      timestamptz NOT NULL DEFAULT now(),
    fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_archivo_storage UNIQUE (
        storage_provider, container_name, storage_key
    ),
    CONSTRAINT ck_archivo_categoria CHECK (
        categoria IN ('FOTOGRAFIA', 'PLANO', 'DOCUMENTO', 'REPORTE')
    ),
    CONSTRAINT ck_archivo_tamano CHECK (tamano_bytes IS NULL OR tamano_bytes >= 0),
    CONSTRAINT ck_archivo_orden CHECK (orden >= 0)
);

CREATE INDEX ix_archivos_ot_categoria
    ON archivos_ot (ot_id, categoria, visible, orden);

CREATE TABLE mensajes_ot (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ot_id          bigint NOT NULL REFERENCES catalogo_ot(item) ON DELETE CASCADE,
    usuario_id     bigint REFERENCES usuarios(id) ON DELETE SET NULL,
    usuario_nombre varchar(160),
    mensaje        text NOT NULL,
    editado        boolean NOT NULL DEFAULT false,
    fecha_creacion timestamptz NOT NULL DEFAULT now(),
    fecha_edicion  timestamptz,
    CONSTRAINT ck_mensaje_no_vacio CHECK (length(btrim(mensaje)) > 0)
);

CREATE INDEX ix_mensajes_ot_fecha
    ON mensajes_ot (ot_id, fecha_creacion);

CREATE TABLE eventos_auditoria (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ot_id          bigint REFERENCES catalogo_ot(item) ON DELETE SET NULL,
    usuario_id     bigint REFERENCES usuarios(id) ON DELETE SET NULL,
    accion         varchar(100) NOT NULL,
    entidad_tipo   varchar(100) NOT NULL,
    entidad_id     varchar(120),
    request_id     varchar(100),
    cambios_json   jsonb NOT NULL DEFAULT '{}'::jsonb,
    metadata_json  jsonb NOT NULL DEFAULT '{}'::jsonb,
    fecha_creacion timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ix_auditoria_entidad_fecha
    ON eventos_auditoria (entidad_tipo, entidad_id, fecha_creacion DESC);
CREATE INDEX ix_auditoria_ot_fecha
    ON eventos_auditoria (ot_id, fecha_creacion DESC)
    WHERE ot_id IS NOT NULL;

CREATE TABLE notificaciones (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_destino_id  bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    tipo                varchar(60) NOT NULL,
    titulo              varchar(200) NOT NULL,
    mensaje             text NOT NULL,
    url_destino         varchar(700),
    leido               boolean NOT NULL DEFAULT false,
    fecha_creacion      timestamptz NOT NULL DEFAULT now(),
    fecha_lectura       timestamptz,
    metadata_json       jsonb NOT NULL DEFAULT '{}'::jsonb,
    CONSTRAINT ck_notificacion_lectura CHECK (
        (leido AND fecha_lectura IS NOT NULL)
        OR (NOT leido AND fecha_lectura IS NULL)
    )
);

CREATE INDEX ix_notificacion_usuario_fecha
    ON notificaciones (usuario_destino_id, fecha_creacion DESC);
CREATE INDEX ix_notificacion_no_leida
    ON notificaciones (usuario_destino_id, fecha_creacion DESC)
    WHERE NOT leido;

-- --------------------------------------------------------------------------
-- Vistas derivadas. Nunca se editan directamente.
-- --------------------------------------------------------------------------

CREATE VIEW vw_avance_componente_produccion AS
SELECT
    c.id AS componente_id,
    CASE
        WHEN c.peso_total_kg > 0 THEN c.peso_total_kg
        WHEN c.peso_unitario_kg > 0 AND c.cantidad > 0
            THEN c.peso_unitario_kg * c.cantidad
        ELSE NULL
    END AS peso_componente_kg,
    COALESCE(
        100 * SUM(
            CASE
                WHEN a.aplica AND p.codigo <> 'des' THEN
                    rvp.peso * LEAST(
                        GREATEST(
                            COALESCE(a.cantidad_completada, 0)
                            / NULLIF(c.cantidad, 0),
                            0
                        ),
                        1
                    )
                ELSE 0
            END
        ) / NULLIF(
            SUM(rvp.peso) FILTER (WHERE a.aplica AND p.codigo <> 'des'),
            0
        ),
        0
    ) AS avance_porcentaje
FROM componentes_ot c
LEFT JOIN avance_elemento_proceso a ON a.componente_id = c.id
LEFT JOIN ruta_version_procesos rvp ON rvp.id = a.ruta_version_proceso_id
LEFT JOIN procesos_produccion p ON p.id = rvp.proceso_id
WHERE c.categoria = 'FABRICACION'
GROUP BY c.id;

CREATE VIEW vw_avance_ot_produccion AS
WITH agregado AS (
    SELECT
        pl.ot_id,
        SUM(v.peso_componente_kg) AS peso_total_kg,
        SUM(v.peso_componente_kg * v.avance_porcentaje / 100) AS peso_avanzado_kg,
        COUNT(*) FILTER (WHERE v.peso_componente_kg IS NULL) AS componentes_sin_peso
    FROM packing_lists pl
    JOIN componentes_ot c ON c.pl_id = pl.id AND c.categoria = 'FABRICACION'
    JOIN vw_avance_componente_produccion v ON v.componente_id = c.id
    WHERE NOT pl.archivado
    GROUP BY pl.ot_id
)
SELECT
    ot.item AS ot_id,
    COALESCE(a.peso_total_kg, 0) AS peso_total_kg,
    COALESCE(a.peso_avanzado_kg, 0) AS peso_avanzado_kg,
    COALESCE(
        100 * a.peso_avanzado_kg / NULLIF(a.peso_total_kg, 0),
        0
    ) AS avance_produccion,
    COALESCE(a.componentes_sin_peso, 0) AS componentes_sin_peso
FROM catalogo_ot ot
LEFT JOIN agregado a ON a.ot_id = ot.item;

CREATE VIEW vw_avance_ot_almacen AS
SELECT
    r.ot_id,
    COALESCE(
        100 * SUM(
            i.cantidad_requerida * CASE i.estado
                WHEN 'SOLICITADO' THEN 0
                WHEN 'NO_DISPONIBLE' THEN 0
                WHEN 'EN_COMPRA' THEN 0.25
                WHEN 'RECIBIDO' THEN 0.50
                WHEN 'PREPARADO' THEN 0.75
                WHEN 'ENTREGADO' THEN 1.00
                ELSE 0
            END
        ) FILTER (WHERE i.estado <> 'CANCELADO')
        / NULLIF(
            SUM(i.cantidad_requerida) FILTER (WHERE i.estado <> 'CANCELADO'),
            0
        ),
        0
    ) AS avance_almacen
FROM requerimientos_almacen r
JOIN requerimiento_almacen_items i ON i.requerimiento_id = r.id
WHERE r.estado <> 'CANCELADO'
GROUP BY r.ot_id;

CREATE VIEW vw_existencias_almacen AS
WITH efectos AS (
    SELECT
        mi.articulo_id,
        mi.ubicacion_destino_id AS ubicacion_id,
        CASE
            WHEN m.tipo IN ('ENTRADA', 'DEVOLUCION', 'AJUSTE_POSITIVO', 'TRASLADO')
                THEN mi.cantidad
            ELSE 0
        END AS saldo_delta,
        0::numeric AS reserva_delta
    FROM movimientos_almacen m
    JOIN movimiento_almacen_items mi ON mi.movimiento_id = m.id
    WHERE m.estado = 'CONFIRMADO' AND mi.ubicacion_destino_id IS NOT NULL

    UNION ALL

    SELECT
        mi.articulo_id,
        mi.ubicacion_origen_id AS ubicacion_id,
        CASE
            WHEN m.tipo IN ('SALIDA', 'AJUSTE_NEGATIVO', 'TRASLADO')
                THEN -mi.cantidad
            ELSE 0
        END AS saldo_delta,
        CASE
            WHEN m.tipo = 'RESERVA' THEN mi.cantidad
            WHEN m.tipo = 'LIBERACION_RESERVA' THEN -mi.cantidad
            ELSE 0
        END AS reserva_delta
    FROM movimientos_almacen m
    JOIN movimiento_almacen_items mi ON mi.movimiento_id = m.id
    WHERE m.estado = 'CONFIRMADO' AND mi.ubicacion_origen_id IS NOT NULL
)
SELECT
    articulo_id,
    ubicacion_id,
    SUM(saldo_delta) AS saldo,
    SUM(reserva_delta) AS reservado,
    SUM(saldo_delta) - SUM(reserva_delta) AS disponible
FROM efectos
GROUP BY articulo_id, ubicacion_id;

CREATE VIEW vw_ot_personal_produccion AS
SELECT DISTINCT
    ot.item AS ot_id,
    ot.ot,
    c.id AS componente_id,
    p.id AS proceso_id,
    p.codigo AS proceso_codigo,
    ap.id AS asignacion_id,
    per.id AS personal_id,
    per.nombre AS personal_nombre,
    ap.rol_trabajo,
    ap.estado
FROM catalogo_ot ot
JOIN packing_lists pl ON pl.ot_id = ot.item AND NOT pl.archivado
JOIN componentes_ot c ON c.pl_id = pl.id
JOIN avance_elemento_proceso a ON a.componente_id = c.id
JOIN ruta_version_procesos rvp ON rvp.id = a.ruta_version_proceso_id
JOIN procesos_produccion p ON p.id = rvp.proceso_id
JOIN asignaciones_personal_proceso ap ON ap.avance_id = a.id
JOIN personal_produccion per ON per.id = ap.personal_id;

-- Esta transacción aparece solo para que el documento sea autocontenido.
-- Ejecutarla sigue estando prohibido hasta revisión y migraciones aprobadas.
COMMIT;
