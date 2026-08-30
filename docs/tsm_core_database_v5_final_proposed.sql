-- STATUS: DESIGN FREEZE — READY FOR IMPLEMENTATION
-- DO NOT EXECUTE DIRECTLY.
-- TSM Core Database V5 FINAL — DOCUMENTO DE DISEÑO, NO EJECUTAR.
-- No es migración. No altera PostgreSQL. PostgreSQL 15+.
-- Representa el target lógico reconciliado; el paso V4→V5 será aditivo.

BEGIN;

-- IDENTITY / CONFIGURATION (CORE)
CREATE TABLE system_installation (
 id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
 organization_name varchar(160) NOT NULL,
 timezone_name varchar(80) NOT NULL DEFAULT 'America/Lima',
 locale varchar(20) NOT NULL DEFAULT 'es-PE',
 branding_json jsonb NOT NULL DEFAULT '{}'::jsonb,
 settings_json jsonb NOT NULL DEFAULT '{}'::jsonb,
 updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE system_modules (
 installation_id smallint NOT NULL DEFAULT 1 REFERENCES system_installation(id) ON DELETE RESTRICT,
 module_key varchar(50) NOT NULL,
 name varchar(100) NOT NULL,
 classification varchar(12) NOT NULL CHECK (classification IN ('CORE','OPTIONAL')),
 enabled boolean NOT NULL DEFAULT false,
 settings_json jsonb NOT NULL DEFAULT '{}'::jsonb,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (installation_id,module_key),
 CHECK (classification <> 'CORE' OR enabled)
);

CREATE TABLE usuarios (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 username varchar(80) NOT NULL UNIQUE,
 password_hash varchar(255) NOT NULL,
 nombre varchar(160) NOT NULL,
 activo boolean NOT NULL DEFAULT true,
 fecha_creacion timestamptz NOT NULL DEFAULT now(),
 fecha_actualizacion timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE roles_sistema (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 clave varchar(80) NOT NULL UNIQUE, nombre varchar(120) NOT NULL,
 descripcion text, activo boolean NOT NULL DEFAULT true
);
CREATE TABLE permisos_sistema (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 clave varchar(120) NOT NULL UNIQUE, nombre varchar(160) NOT NULL, descripcion text
);
CREATE TABLE usuario_roles (
 usuario_id integer NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
 rol_id integer NOT NULL REFERENCES roles_sistema(id) ON DELETE CASCADE,
 PRIMARY KEY (usuario_id, rol_id)
);
CREATE TABLE rol_permisos (
 rol_id integer NOT NULL REFERENCES roles_sistema(id) ON DELETE CASCADE,
 permiso_id integer NOT NULL REFERENCES permisos_sistema(id) ON DELETE CASCADE,
 PRIMARY KEY (rol_id, permiso_id)
);

-- WORK ORDERS / PACKING LISTS (CORE)
CREATE TABLE catalogo_ot (
 item integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 ot varchar(50) NOT NULL UNIQUE,
 cliente varchar(160) NOT NULL,
 descripcion text,
 fecha_iniciado date NOT NULL,
 fecha_termino date,
 estado_operacional varchar(25) NOT NULL DEFAULT 'BORRADOR' CHECK (
  estado_operacional IN ('BORRADOR','PREPARACION','EN_EJECUCION','EN_FINALIZACION','COMPLETADA','CERRADA','CANCELADA')),
 motivo_cancelacion text,
 cancelada_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL,
 cancelada_por_nombre varchar(160),
 fecha_cancelacion timestamptz,
 version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
 archivado boolean NOT NULL DEFAULT false,
 fecha_archivado timestamptz,
 archivado_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL,
 fecha_creacion timestamptz NOT NULL DEFAULT now(),
 fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
 CHECK (fecha_termino IS NULL OR fecha_termino >= fecha_iniciado),
 CHECK (
  (estado_operacional='CANCELADA' AND motivo_cancelacion IS NOT NULL AND cancelada_por_nombre IS NOT NULL AND fecha_cancelacion IS NOT NULL)
  OR
  (estado_operacional<>'CANCELADA' AND motivo_cancelacion IS NULL AND cancelada_por_id IS NULL AND cancelada_por_nombre IS NULL AND fecha_cancelacion IS NULL)
 ),
 CHECK ((NOT archivado AND fecha_archivado IS NULL) OR (archivado AND fecha_archivado IS NOT NULL))
);
CREATE INDEX ix_catalogo_ot_operacion ON catalogo_ot(archivado,estado_operacional,fecha_termino);

CREATE TABLE bloqueos_ot (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 ot_id integer NOT NULL REFERENCES catalogo_ot(item) ON DELETE RESTRICT,
 alcance varchar(30) NOT NULL DEFAULT 'OT', motivo text NOT NULL,
 severidad varchar(15) NOT NULL DEFAULT 'MEDIA' CHECK (severidad IN ('BAJA','MEDIA','ALTA','CRITICA')),
 bloqueado_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL,
 bloqueado_por_nombre varchar(160), fecha_bloqueo timestamptz NOT NULL DEFAULT now(),
 resuelto boolean NOT NULL DEFAULT false, resolucion text,
 resuelto_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL, fecha_resolucion timestamptz,
 CHECK ((NOT resuelto AND fecha_resolucion IS NULL) OR (resuelto AND fecha_resolucion IS NOT NULL AND resolucion IS NOT NULL))
);
CREATE INDEX ix_bloqueos_ot_activos ON bloqueos_ot(ot_id,fecha_bloqueo DESC) WHERE NOT resuelto;

CREATE TABLE packing_lists (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 ot_id integer NOT NULL REFERENCES catalogo_ot(item) ON DELETE RESTRICT,
 nombre varchar(150) NOT NULL, site varchar(150), orden integer NOT NULL DEFAULT 0 CHECK (orden>=0),
 estado varchar(15) NOT NULL DEFAULT 'BORRADOR' CHECK (estado IN ('BORRADOR','ACTIVO','ARCHIVADO')),
 version integer NOT NULL DEFAULT 1 CHECK (version>=1),
 fecha_inicio_real date, fecha_termino_real date,
 archivado_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL, fecha_archivado timestamptz,
 fecha_creacion timestamptz NOT NULL DEFAULT now(), fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
 UNIQUE(ot_id,orden),
 CHECK (fecha_inicio_real IS NULL OR fecha_termino_real IS NULL OR fecha_termino_real>=fecha_inicio_real),
 CHECK ((estado='ARCHIVADO') = (fecha_archivado IS NOT NULL))
);
CREATE INDEX ix_packing_lists_ot_estado ON packing_lists(ot_id,estado,orden);

CREATE TABLE importaciones_packing_list (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 pl_id integer NOT NULL REFERENCES packing_lists(id) ON DELETE RESTRICT,
 estado varchar(15) NOT NULL DEFAULT 'CANDIDATA' CHECK (estado IN ('CANDIDATA','VALIDADA','RECHAZADA','CONFIRMADA','FALLIDA')),
 archivo varchar(255), hoja varchar(120), ot_detectada varchar(50), site_detectado varchar(150),
 cantidad_items integer NOT NULL DEFAULT 0 CHECK (cantidad_items>=0),
 advertencias jsonb NOT NULL DEFAULT '[]'::jsonb, checksum varchar(128),
 payload_normalizado jsonb, motivo_rechazo text,
 creado_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL,
 fecha_creacion timestamptz NOT NULL DEFAULT now(), fecha_resolucion timestamptz,
 CHECK (estado NOT IN ('RECHAZADA','CONFIRMADA','FALLIDA') OR fecha_resolucion IS NOT NULL)
);
CREATE INDEX ix_importaciones_pl_fecha ON importaciones_packing_list(pl_id,fecha_creacion DESC);

CREATE TABLE packing_list_revisions (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 pl_id integer NOT NULL REFERENCES packing_lists(id) ON DELETE RESTRICT,
 importacion_id integer UNIQUE REFERENCES importaciones_packing_list(id) ON DELETE RESTRICT,
 origen_revision varchar(12) NOT NULL CHECK (origen_revision IN ('IMPORTACION','MIGRACION','MANUAL')),
 numero_revision integer NOT NULL CHECK (numero_revision>=1),
 estado varchar(12) NOT NULL CHECK (estado IN ('ACTIVA','SUPERADA')),
 confirmada_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL,
 confirmada_por_nombre varchar(160), fecha_confirmacion timestamptz NOT NULL DEFAULT now(),
 superada_por_revision_id integer REFERENCES packing_list_revisions(id) ON DELETE RESTRICT,
 metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
 UNIQUE(pl_id,numero_revision),
 CHECK ((origen_revision='IMPORTACION' AND importacion_id IS NOT NULL) OR (origen_revision IN ('MIGRACION','MANUAL')))
);
CREATE UNIQUE INDEX uq_pl_revision_activa ON packing_list_revisions(pl_id) WHERE estado='ACTIVA';

CREATE TABLE packing_list_revision_items (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 revision_id integer NOT NULL REFERENCES packing_list_revisions(id) ON DELETE RESTRICT,
 linea_numero integer NOT NULL CHECK (linea_numero>=1),
 fila_origen integer CHECK (fila_origen>=0),
 clave_origen varchar(160),
 marca varchar(100) NOT NULL, cantidad numeric(14,3) NOT NULL CHECK (cantidad>=0),
 descripcion text, categoria varchar(20) NOT NULL CHECK (categoria IN ('FABRICACION','PERNERIA','SUMINISTRO','OTRO')),
 subcategoria varchar(80), gestionable_almacen boolean NOT NULL DEFAULT false,
 unidad varchar(20) NOT NULL DEFAULT 'UND', ubicacion_referencia varchar(255),
 perfil varchar(150), material varchar(150), longitud_mm numeric(14,3),
 area_unitaria_m2 numeric(14,4), area_total_m2 numeric(14,4),
 peso_unitario_kg numeric(14,4), peso_total_kg numeric(14,4), metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
 UNIQUE(revision_id,linea_numero),
 UNIQUE(revision_id,clave_origen),
 CHECK (peso_unitario_kg IS NULL OR peso_unitario_kg>=0), CHECK (peso_total_kg IS NULL OR peso_total_kg>=0),
 CHECK (NOT gestionable_almacen OR categoria IN ('PERNERIA','SUMINISTRO'))
);
CREATE INDEX ix_revision_items_categoria ON packing_list_revision_items(revision_id,categoria);
CREATE INDEX ix_revision_items_marca ON packing_list_revision_items(marca);

-- PRODUCTION (CORE)
CREATE TABLE procesos_produccion (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 codigo varchar(30) NOT NULL UNIQUE, nombre varchar(100) NOT NULL, descripcion text,
 orden_referencia integer NOT NULL DEFAULT 0 CHECK (orden_referencia>=0),
 peso_default numeric(7,4) NOT NULL DEFAULT 0 CHECK (peso_default>=0 AND peso_default<=100),
 controla_cantidad boolean NOT NULL DEFAULT true, cuenta_avance_fisico boolean NOT NULL DEFAULT true,
 activo boolean NOT NULL DEFAULT true, fecha_creacion timestamptz NOT NULL DEFAULT now(), fecha_actualizacion timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE rutas_produccion (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, codigo varchar(50) NOT NULL UNIQUE,
 nombre varchar(120) NOT NULL, descripcion text, activo boolean NOT NULL DEFAULT true,
 fecha_creacion timestamptz NOT NULL DEFAULT now(), fecha_actualizacion timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ruta_versiones (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 ruta_id integer NOT NULL REFERENCES rutas_produccion(id) ON DELETE RESTRICT,
 numero_version integer NOT NULL CHECK (numero_version>=1),
 estado varchar(12) NOT NULL DEFAULT 'BORRADOR' CHECK (estado IN ('BORRADOR','PUBLICADA','RETIRADA')),
 es_actual boolean NOT NULL DEFAULT false, notas text,
 publicada_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL, fecha_publicacion timestamptz,
 fecha_creacion timestamptz NOT NULL DEFAULT now(), UNIQUE(ruta_id,numero_version),
 CHECK (NOT es_actual OR estado='PUBLICADA'), CHECK (estado<>'PUBLICADA' OR fecha_publicacion IS NOT NULL)
);
CREATE UNIQUE INDEX uq_ruta_version_actual ON ruta_versiones(ruta_id) WHERE es_actual;
CREATE TABLE ruta_version_procesos (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 ruta_version_id integer NOT NULL REFERENCES ruta_versiones(id) ON DELETE RESTRICT,
 proceso_id integer NOT NULL REFERENCES procesos_produccion(id) ON DELETE RESTRICT,
 orden integer NOT NULL CHECK (orden>=0), obligatorio boolean NOT NULL DEFAULT true,
 peso numeric(7,4) NOT NULL CHECK (peso>=0 AND peso<=100),
 UNIQUE(ruta_version_id,proceso_id), UNIQUE(ruta_version_id,orden)
);

CREATE TABLE componentes_ot (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 revision_item_id integer NOT NULL UNIQUE REFERENCES packing_list_revision_items(id) ON DELETE RESTRICT,
 ruta_version_id integer REFERENCES ruta_versiones(id) ON DELETE RESTRICT,
 estado varchar(15) NOT NULL DEFAULT 'PREPARACION' CHECK (estado IN ('PREPARACION','LIBERADO','EN_EJECUCION','COMPLETADO','CANCELADO')),
 fecha_inicio_real timestamptz, fecha_termino_real timestamptz,
 creado_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL,
 fecha_creacion timestamptz NOT NULL DEFAULT now(), fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
 CHECK (fecha_inicio_real IS NULL OR fecha_termino_real IS NULL OR fecha_termino_real>=fecha_inicio_real)
);
CREATE INDEX ix_componentes_ruta_estado ON componentes_ot(ruta_version_id,estado);

CREATE TABLE avance_elemento_proceso (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 componente_id integer NOT NULL REFERENCES componentes_ot(id) ON DELETE RESTRICT,
 ruta_version_proceso_id integer NOT NULL REFERENCES ruta_version_procesos(id) ON DELETE RESTRICT,
 aplica boolean NOT NULL DEFAULT true,
 estado varchar(15) NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE','LISTO','EN_EJECUCION','PAUSADO','BLOQUEADO','COMPLETADO','OMITIDO')),
 cantidad_completada numeric(14,3) CHECK (cantidad_completada IS NULL OR cantidad_completada>=0),
 fecha_inicio timestamptz, fecha_fin timestamptz,
 actualizado_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL,
 fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
 UNIQUE(componente_id,ruta_version_proceso_id),
 CHECK (fecha_inicio IS NULL OR fecha_fin IS NULL OR fecha_fin>=fecha_inicio),
 CHECK (aplica OR estado='OMITIDO')
);
CREATE INDEX ix_avance_componente_estado ON avance_elemento_proceso(componente_id,estado);

CREATE TABLE personal_produccion (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, codigo varchar(50) UNIQUE,
 nombre varchar(160) NOT NULL, nombre_clave varchar(200) NOT NULL UNIQUE,
 activo boolean NOT NULL DEFAULT true, fecha_creacion timestamptz NOT NULL DEFAULT now(), fecha_actualizacion timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE asignaciones_personal_proceso (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 avance_id integer NOT NULL REFERENCES avance_elemento_proceso(id) ON DELETE RESTRICT,
 personal_id integer NOT NULL REFERENCES personal_produccion(id) ON DELETE RESTRICT,
 rol_trabajo varchar(15) NOT NULL DEFAULT 'RESPONSABLE' CHECK (rol_trabajo IN ('RESPONSABLE','APOYO')),
 estado varchar(12) NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE','ACTIVA','COMPLETADA','CANCELADA')),
 vigente_desde timestamptz, vigente_hasta timestamptz,
 asignado_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL,
 fecha_creacion timestamptz NOT NULL DEFAULT now(), fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
 CHECK (vigente_desde IS NULL OR vigente_hasta IS NULL OR vigente_hasta>=vigente_desde)
);
CREATE UNIQUE INDEX uq_asignacion_activa ON asignaciones_personal_proceso(avance_id,personal_id) WHERE estado IN ('PENDIENTE','ACTIVA');
CREATE INDEX ix_asignacion_personal_estado ON asignaciones_personal_proceso(personal_id,estado);

CREATE TABLE sesiones_personal_proceso (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 asignacion_id integer NOT NULL REFERENCES asignaciones_personal_proceso(id) ON DELETE RESTRICT,
 turno varchar(50), estado varchar(10) NOT NULL DEFAULT 'ABIERTA' CHECK (estado IN ('ABIERTA','PAUSADA','CERRADA','ANULADA')),
 inicio timestamptz NOT NULL, fin timestamptz, observacion text,
 registrado_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL, fecha_creacion timestamptz NOT NULL DEFAULT now(),
 CHECK (fin IS NULL OR fin>=inicio), CHECK (estado NOT IN ('CERRADA','ANULADA') OR fin IS NOT NULL)
);
CREATE INDEX ix_sesiones_asignacion_inicio ON sesiones_personal_proceso(asignacion_id,inicio DESC);

CREATE TABLE eventos_produccion (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 ot_id integer NOT NULL REFERENCES catalogo_ot(item) ON DELETE RESTRICT,
 avance_id integer NOT NULL REFERENCES avance_elemento_proceso(id) ON DELETE RESTRICT,
 asignacion_id integer REFERENCES asignaciones_personal_proceso(id) ON DELETE RESTRICT,
 sesion_id integer REFERENCES sesiones_personal_proceso(id) ON DELETE RESTRICT,
 tipo_evento varchar(40) NOT NULL CHECK (tipo_evento IN ('PROCESS_STARTED','PROCESS_PAUSED','PROCESS_RESUMED','PRODUCTION_PROGRESS_RECORDED','PROCESS_COMPLETED','PRODUCTION_ADJUSTED','ISSUE_REPORTED','MIGRATION_SNAPSHOT')),
 cantidad_delta numeric(14,3), motivo text, payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
 usuario_id integer REFERENCES usuarios(id) ON DELETE SET NULL, actor_nombre varchar(160),
 idempotency_key varchar(100), fecha_hora timestamptz NOT NULL DEFAULT now(),
 UNIQUE(idempotency_key),
 CHECK (tipo_evento<>'PRODUCTION_PROGRESS_RECORDED' OR cantidad_delta IS NOT NULL),
 CHECK (tipo_evento<>'PRODUCTION_ADJUSTED' OR motivo IS NOT NULL)
);
CREATE INDEX ix_eventos_prod_avance_fecha ON eventos_produccion(avance_id,fecha_hora DESC);
CREATE INDEX ix_eventos_prod_ot_fecha ON eventos_produccion(ot_id,fecha_hora DESC);

CREATE TABLE incidencias_produccion (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 ot_id integer NOT NULL REFERENCES catalogo_ot(item) ON DELETE RESTRICT,
 componente_id integer REFERENCES componentes_ot(id) ON DELETE RESTRICT,
 avance_id integer REFERENCES avance_elemento_proceso(id) ON DELETE RESTRICT,
 tipo varchar(50) NOT NULL, severidad varchar(15) NOT NULL CHECK (severidad IN ('BAJA','MEDIA','ALTA','CRITICA')),
 estado varchar(12) NOT NULL DEFAULT 'ABIERTA' CHECK (estado IN ('ABIERTA','EN_REVISION','RESUELTA','CANCELADA')),
 descripcion text NOT NULL, reportada_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL,
 reportada_por_nombre varchar(160), fecha_reporte timestamptz NOT NULL DEFAULT now(),
 resolucion text, resuelta_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL, fecha_resolucion timestamptz,
 CHECK (estado<>'RESUELTA' OR (resolucion IS NOT NULL AND fecha_resolucion IS NOT NULL))
);
CREATE INDEX ix_incidencias_ot_estado ON incidencias_produccion(ot_id,estado,severidad);

-- WAREHOUSE HANDOFF (OPTIONAL; NO INVENTORY/KARDEX)
CREATE TABLE requerimientos_almacen (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 ot_id integer NOT NULL REFERENCES catalogo_ot(item) ON DELETE RESTRICT,
 revision_id integer NOT NULL REFERENCES packing_list_revisions(id) ON DELETE RESTRICT,
 codigo varchar(80) NOT NULL UNIQUE,
 estado varchar(25) NOT NULL DEFAULT 'BORRADOR' CHECK (estado IN ('BORRADOR','SOLICITADO','EN_GESTION','PARCIALMENTE_ATENDIDO','ATENDIDO','CANCELADO')),
 prioridad varchar(12) NOT NULL DEFAULT 'NORMAL' CHECK (prioridad IN ('BAJA','NORMAL','ALTA','URGENTE')),
 solicitado_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL,
 fecha_solicitud timestamptz, fecha_necesaria date, fecha_cierre timestamptz, observacion text,
 fecha_creacion timestamptz NOT NULL DEFAULT now(), fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
 UNIQUE(ot_id,revision_id), CHECK (estado<>'SOLICITADO' OR fecha_solicitud IS NOT NULL)
);
CREATE INDEX ix_req_almacen_ot_estado ON requerimientos_almacen(ot_id,estado);

CREATE TABLE requerimiento_almacen_items (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 requerimiento_id integer NOT NULL REFERENCES requerimientos_almacen(id) ON DELETE RESTRICT,
 revision_item_id integer NOT NULL REFERENCES packing_list_revision_items(id) ON DELETE RESTRICT,
 cantidad_requerida numeric(14,3) NOT NULL CHECK (cantidad_requerida>0),
 cantidad_preparada numeric(14,3) NOT NULL DEFAULT 0 CHECK (cantidad_preparada>=0),
 cantidad_entregada numeric(14,3) NOT NULL DEFAULT 0 CHECK (cantidad_entregada>=0),
 unidad varchar(20) NOT NULL,
 estado varchar(28) NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE','EN_COMPRA','COMPRADO','DISPONIBLE','PARCIALMENTE_ENTREGADO','ENTREGADO','NO_COMPRADO','CANCELADO')),
 motivo_excepcion text, fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
 UNIQUE(requerimiento_id,revision_item_id),
 CHECK (cantidad_preparada<=cantidad_requerida AND cantidad_entregada<=cantidad_requerida),
 CHECK (estado<>'NO_COMPRADO' OR motivo_excepcion IS NOT NULL)
);
CREATE INDEX ix_req_items_estado ON requerimiento_almacen_items(requerimiento_id,estado);

CREATE TABLE eventos_requerimiento_almacen (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 requerimiento_id integer NOT NULL REFERENCES requerimientos_almacen(id) ON DELETE RESTRICT,
 requerimiento_item_id integer REFERENCES requerimiento_almacen_items(id) ON DELETE RESTRICT,
 tipo_evento varchar(35) NOT NULL CHECK (tipo_evento IN ('REQUESTED','PURCHASE_STARTED','PURCHASED','MARKED_UNAVAILABLE','PREPARED','CANCELLED_BALANCE','MIGRATION_SNAPSHOT')),
 cantidad numeric(14,3) CHECK (cantidad IS NULL OR cantidad>0), motivo text,
 payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
 usuario_id integer REFERENCES usuarios(id) ON DELETE SET NULL, actor_nombre varchar(160),
 idempotency_key varchar(100) UNIQUE, fecha_hora timestamptz NOT NULL DEFAULT now(),
 CHECK (tipo_evento<>'MARKED_UNAVAILABLE' OR motivo IS NOT NULL)
);
CREATE INDEX ix_eventos_req_fecha ON eventos_requerimiento_almacen(requerimiento_id,fecha_hora DESC);

CREATE TABLE entregas_almacen (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 requerimiento_id integer NOT NULL REFERENCES requerimientos_almacen(id) ON DELETE RESTRICT,
 codigo varchar(80) NOT NULL UNIQUE,
 estado varchar(12) NOT NULL DEFAULT 'BORRADOR' CHECK (estado IN ('BORRADOR','CONFIRMADA','ANULADA')),
 entregado_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL, entregado_por_nombre varchar(160),
 recibido_por_personal_id integer REFERENCES personal_produccion(id) ON DELETE RESTRICT,
 recibido_por_nombre varchar(160), fecha_entrega timestamptz, observacion text,
 fecha_creacion timestamptz NOT NULL DEFAULT now(),
 CHECK (estado<>'CONFIRMADA' OR (fecha_entrega IS NOT NULL AND recibido_por_nombre IS NOT NULL))
);
CREATE INDEX ix_entregas_req_fecha ON entregas_almacen(requerimiento_id,fecha_entrega DESC);

CREATE TABLE entrega_almacen_items (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 entrega_id integer NOT NULL REFERENCES entregas_almacen(id) ON DELETE RESTRICT,
 requerimiento_item_id integer NOT NULL REFERENCES requerimiento_almacen_items(id) ON DELETE RESTRICT,
 cantidad numeric(14,3) NOT NULL CHECK (cantidad>0), unidad varchar(20) NOT NULL,
 UNIQUE(entrega_id,requerimiento_item_id)
);

-- TRACEABILITY / COMMUNICATION / DOCUMENTS
CREATE TABLE eventos_auditoria (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 ot_id integer REFERENCES catalogo_ot(item) ON DELETE SET NULL,
 usuario_id integer REFERENCES usuarios(id) ON DELETE SET NULL, actor_nombre varchar(160),
 accion varchar(100) NOT NULL, entidad_tipo varchar(100) NOT NULL, entidad_id varchar(120),
 request_id varchar(100), motivo text, antes_json jsonb, despues_json jsonb,
 metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb, legacy_source_id varchar(120),
 fecha_creacion timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_auditoria_entidad_fecha ON eventos_auditoria(entidad_tipo,entidad_id,fecha_creacion DESC);
CREATE INDEX ix_auditoria_ot_fecha ON eventos_auditoria(ot_id,fecha_creacion DESC) WHERE ot_id IS NOT NULL;

CREATE TABLE mensajes_ot (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 ot_id integer NOT NULL REFERENCES catalogo_ot(item) ON DELETE RESTRICT,
 usuario_id integer REFERENCES usuarios(id) ON DELETE SET NULL, usuario_nombre varchar(160),
 visibilidad varchar(20) NOT NULL DEFAULT 'OT_INTERNA' CHECK (visibilidad IN ('OT_INTERNA')),
 mensaje text NOT NULL CHECK (length(btrim(mensaje))>0),
 editado boolean NOT NULL DEFAULT false, fecha_creacion timestamptz NOT NULL DEFAULT now(),
 fecha_edicion timestamptz, eliminado boolean NOT NULL DEFAULT false, fecha_eliminacion timestamptz,
 legacy_source_id varchar(120)
);
CREATE INDEX ix_mensajes_ot_fecha ON mensajes_ot(ot_id,fecha_creacion);

CREATE TABLE archivos_ot (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 ot_id integer NOT NULL REFERENCES catalogo_ot(item) ON DELETE RESTRICT,
 revision_id integer REFERENCES packing_list_revisions(id) ON DELETE RESTRICT,
 revision_item_id integer REFERENCES packing_list_revision_items(id) ON DELETE RESTRICT,
 componente_id integer REFERENCES componentes_ot(id) ON DELETE RESTRICT,
 categoria varchar(20) NOT NULL CHECK (categoria IN ('FOTOGRAFIA','PLANO','DOCUMENTO','REPORTE','EVIDENCIA')),
 nombre varchar(255) NOT NULL, mime_type varchar(160) NOT NULL, tamano_bytes bigint CHECK (tamano_bytes IS NULL OR tamano_bytes>=0),
 storage_provider varchar(30) NOT NULL, container_name varchar(255) NOT NULL, storage_key varchar(700) NOT NULL,
 checksum varchar(128), visible boolean NOT NULL DEFAULT false, orden integer NOT NULL DEFAULT 0 CHECK (orden>=0),
 metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
 creado_por_id integer REFERENCES usuarios(id) ON DELETE SET NULL,
 fecha_creacion timestamptz NOT NULL DEFAULT now(), fecha_actualizacion timestamptz NOT NULL DEFAULT now(),
 UNIQUE(storage_provider,container_name,storage_key)
);
CREATE INDEX ix_archivos_ot_categoria ON archivos_ot(ot_id,categoria,visible,orden);

CREATE TABLE notificaciones (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 usuario_destino_id integer NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
 tipo varchar(60) NOT NULL, titulo varchar(200) NOT NULL, mensaje text NOT NULL,
 source_type varchar(100), source_id varchar(120), url_destino varchar(700),
 leido boolean NOT NULL DEFAULT false, archivado boolean NOT NULL DEFAULT false,
 fecha_creacion timestamptz NOT NULL DEFAULT now(), fecha_lectura timestamptz,
 metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
 CHECK ((leido AND fecha_lectura IS NOT NULL) OR (NOT leido AND fecha_lectura IS NULL))
);
CREATE INDEX ix_notificaciones_usuario_fecha ON notificaciones(usuario_destino_id,fecha_creacion DESC);
CREATE INDEX ix_notificaciones_no_leidas ON notificaciones(usuario_destino_id,fecha_creacion DESC) WHERE NOT leido AND NOT archivado;

-- No CREATE VIEW aquí: read models se diseñarán con los servicios V5 y se
-- validarán contra el contrato de kg antes de autorizar migraciones.
-- No existen tablas de lote, artículos, ubicaciones, stock, movimientos de
-- inventario, Calidad, Planeamiento, Logística ni Comercial en este target.

COMMIT;
-- Aun con BEGIN/COMMIT, ejecutar este archivo está expresamente prohibido.
