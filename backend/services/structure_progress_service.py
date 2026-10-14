"""Avance de producción por lote de estructuras iguales.

«Habilitado ×4» o «Armado ×2 (T01–T02)» en un solo paso, sin recorrer el
Packing List componente por componente.

Reglas que sostiene (docs/TSM_CORE_OPERATING_MODEL.md, CLAUDE.md):

* **Una fila de avance por componente y proceso.** El lote no crea filas: suma
  a ``avance_elemento_proceso`` como cualquier otro avance y deja en
  ``avance_lote_lineas`` qué parte de ese total corresponde a cada estructura.
* **Cantidad por estructura = cantidad del PL ÷ N**, donde N es el tamaño de la
  cobertura del PL (``pl_estructura_cobertura``). Una marca que no se reparte
  exacto no participa del avance por estructura y se informa.
* **Primero se atribuye, después se avanza.** Si la fila ya tiene avance sin
  estructura (cargado en la matriz), el lote le asigna dueño sin sumar nada;
  sólo el resto es avance nuevo, con su ``PRODUCTION_PROGRESS_RECORDED``.
* **Nunca más de lo requerido**, ni por fila ni por estructura; la precedencia
  de la ruta se aplica a la fila (``_enforce_precedence``) y a cada estructura.
* **No se inventan sesiones, eventos ni horas.** El avance del lote no tiene
  sesión, igual que el que acepta ``record_progress``; la fecha del evento es
  la de registro.
* **Un lote es un solo hecho auditable** (``avance_lotes`` + un evento de
  auditoría con el detalle). Anularlo es otro lote que compensa, nunca un
  borrado.

Nada hace commit: el llamador es dueño de la transacción. Orden de bloqueo:
OT → filas de avance.
"""

from __future__ import annotations

import hashlib
import json
from decimal import Decimal

from sqlalchemy import func

from db_config import db
from models.alcance_ot import (
    AvanceLote,
    AvanceLoteLinea,
    OTEstructura,
    OTEstructuraTipo,
    PLCoberturaEstructura,
    structure_types,
)
from models.produccion import (
    AvanceElementoProcesoV5,
    ComponenteOT,
    PackingList,
    ProcesoProduccionV5,
)
from services import audit_trail
from services.production_execution_service import (
    ProductionExecutionError,
    ProductionExecutionService as Execution,
    _stamp_finished,
    _stamp_started,
)
from services.production_lifecycle import is_closed_state, lifecycle_state, lock_order
from services.production_progress import component_progress_integrity
from utils.schema_capabilities import get_schema_capabilities


MAX_ESTRUCTURAS = 500
MAX_KEY = 100
#: Procesos que no forman parte de la secuencia física (ver _enforce_precedence).
FUERA_DE_SECUENCIA = frozenset({'lib', 'des'})


class StructureProgressError(ValueError):
    def __init__(self, code, message, status=422, *, details=None):
        super().__init__(message)
        self.code = code
        self.status = status
        self.details = details or {}


def require_schema():
    capabilities = get_schema_capabilities()
    if not (capabilities.supports_structure_batches and capabilities.supports_v5_production_execution):
        raise StructureProgressError(
            'SCHEMA_REQUIRED',
            'El avance por estructuras requiere la revisión 20260928_0074 de la base de datos.',
            409,
        )


def _entero_positivo(valor, etiqueta):
    if isinstance(valor, bool):
        raise StructureProgressError('INVALID_BATCH', f'{etiqueta} no es válido.')
    try:
        numero = int(str(valor).strip())
    except (TypeError, ValueError):
        raise StructureProgressError('INVALID_BATCH', f'{etiqueta} no es válido.') from None
    if numero < 1:
        raise StructureProgressError('INVALID_BATCH', f'{etiqueta} no es válido.')
    return numero


def _ids(valores, etiqueta, maximo):
    if not isinstance(valores, list) or not valores:
        raise StructureProgressError('INVALID_BATCH', f'Selecciona al menos {etiqueta}.')
    if len(valores) > maximo:
        raise StructureProgressError('INVALID_BATCH', f'Se admiten hasta {maximo} elementos.')
    ids = [_entero_positivo(valor, etiqueta) for valor in valores]
    if len(set(ids)) != len(ids):
        raise StructureProgressError('INVALID_BATCH', 'Hay elementos repetidos en la selección.')
    return ids


def _int(value):
    return int(Decimal(str(value or 0)))


# --- contexto: plantillas, cobertura y libro -----------------------------------

class _Contexto:
    """Todo lo que el cálculo necesita de una OT, leído una sola vez."""

    def __init__(self, order_id):
        self.order_id = order_id
        self._secuencias = {}
        self.estructuras = {e.id: e for e in OTEstructura.query.filter_by(ot_id=order_id)}
        self.tipo_de = structure_types(self.estructuras)
        self.tipos = {t.id: t for t in OTEstructuraTipo.query.filter_by(ot_id=order_id)}
        self.cobertura = {}
        for fila in PLCoberturaEstructura.query.filter_by(ot_id=order_id):
            self.cobertura.setdefault(fila.pl_id, set()).add(fila.estructura_id)
        self.pls = {
            pl.id: pl for pl in PackingList.query.filter(
                PackingList.id.in_(list(self.cobertura) or [0]),
                PackingList.archivado.is_(False),
            )
        }
        self.componentes = {}
        for componente in ComponenteOT.query.filter(
            ComponenteOT.pl_id.in_(list(self.pls) or [0]),
            func.upper(func.coalesce(ComponenteOT.categoria, 'FABRICACION')) == 'FABRICACION',
        ).order_by(ComponenteOT.pl_id, ComponenteOT.id):
            self.componentes[componente.id] = componente
        self.filas = {}
        self.filas_por_componente = {}
        for fila in AvanceElementoProcesoV5.query.filter(
            AvanceElementoProcesoV5.componente_id.in_(list(self.componentes) or [0]),
            AvanceElementoProcesoV5.aplica.is_(True),
        ).order_by(AvanceElementoProcesoV5.componente_id, AvanceElementoProcesoV5.orden):
            self.filas[fila.id] = fila
            self.filas_por_componente.setdefault(fila.componente_id, []).append(fila)
        self.procesos = {
            p.id: p for p in ProcesoProduccionV5.query.filter(
                ProcesoProduccionV5.id.in_({f.proceso_id for f in self.filas.values()} or {0})
            )
        }
        self.atribuido = {}
        self.atribuido_fila = {}
        self.estructuras_atribuidas = {}
        for avance_id, estructura_id, total in db.session.query(
            AvanceLoteLinea.avance_id, AvanceLoteLinea.estructura_id, func.sum(AvanceLoteLinea.cantidad),
        ).filter(AvanceLoteLinea.ot_id == order_id).group_by(
            AvanceLoteLinea.avance_id, AvanceLoteLinea.estructura_id,
        ):
            self.atribuido[(avance_id, estructura_id)] = _int(total)
            self.estructuras_atribuidas.setdefault(avance_id, set()).add(estructura_id)
            self.atribuido_fila[avance_id] = self.atribuido_fila.get(avance_id, 0) + _int(total)

    def n(self, pl_id):
        return len(self.cobertura.get(pl_id, ()))

    def por_estructura(self, componente):
        """Cantidad de la marca que lleva UNA estructura, o None si no se reparte."""
        n = self.n(componente.pl_id)
        cantidad = _int(componente.cantidad)
        if not n or cantidad % n:
            return None
        return cantidad // n

    def sin_asignar(self, fila):
        return _int(fila.cantidad_completada) - self.atribuido_fila.get(fila.id, 0)

    def codigo_proceso(self, fila):
        proceso = self.procesos.get(fila.proceso_id)
        return str(getattr(proceso, 'codigo', '') or '').casefold()

    def pls_de(self, estructura_id):
        return [pl_id for pl_id, ids in self.cobertura.items() if estructura_id in ids and pl_id in self.pls]

    def secuencia(self, componente_id):
        """Filas de la secuencia física, la misma que usa ``_enforce_precedence``."""
        if componente_id not in self._secuencias:
            componente = self.componentes[componente_id]
            esperados = [
                codigo for codigo in component_progress_integrity(componente)['expected_processes']
                if codigo not in FUERA_DE_SECUENCIA
            ]
            por_codigo = {
                self.codigo_proceso(f): f for f in self.filas_por_componente.get(componente_id, [])
            }
            self._secuencias[componente_id] = [
                por_codigo[codigo] for codigo in esperados if codigo in por_codigo
            ]
        return self._secuencias[componente_id]

    def anteriores(self, fila):
        secuencia = self.secuencia(fila.componente_id)
        return secuencia[:secuencia.index(fila)] if fila in secuencia else []

    def posteriores(self, fila):
        secuencia = self.secuencia(fila.componente_id)
        return secuencia[secuencia.index(fila) + 1:] if fila in secuencia else []


# --- cálculo del lote -------------------------------------------------------------

def _attribution_conflict(ctx, anterior, posterior, *, anterior_changes=None,
                          posterior_changes=None, libre=None):
    """La cantidad sin estructura es una sola reserva para toda la fila.

    Incluye lotes anteriores y todas las etapas posteriores. Una pieza que
    ya respalda otra estructura o etapa no vuelve a liberar la reserva.
    """
    anterior_changes = anterior_changes or {}
    posterior_changes = posterior_changes or {}
    posteriores = ctx.posteriores(anterior)
    demand_ids = {fila.id for fila in posteriores} | {posterior.id}
    estructuras = set(anterior_changes) | set(posterior_changes)
    for avance_id in demand_ids | {anterior.id}:
        estructuras.update(ctx.estructuras_atribuidas.get(avance_id, ()))
    restante = max(ctx.sin_asignar(anterior) if libre is None else libre, 0)
    for estructura_id in sorted(estructuras):
        objetivo = max(
            ctx.atribuido.get((avance_id, estructura_id), 0)
            + (posterior_changes.get(estructura_id, 0) if avance_id == posterior.id else 0)
            for avance_id in demand_ids
        )
        propio = (ctx.atribuido.get((anterior.id, estructura_id), 0)
                  + anterior_changes.get(estructura_id, 0))
        necesario = max(objetivo - propio, 0)
        if necesario > restante:
            codigo = ctx.estructuras[estructura_id].codigo
            return (
                f'{ctx.codigo_proceso(anterior).upper()} de {codigo} registra '
                f'{propio + restante}; no alcanza para {objetivo}'
            )
        restante -= necesario
    return None


def _plan(ctx, proceso_id, estructura_ids, componente_ids):
    """Qué haría el lote, fila por fila, sin escribir nada.

    Devuelve ``(filas, bloqueos, excluidas)``. Cada fila planificada lleva la
    parte que se atribuye y la que se avanza por estructura.
    """
    filas = []
    bloqueos = []
    excluidas = []
    for estructura_id in estructura_ids:
        estructura = ctx.estructuras.get(estructura_id)
        if estructura is None:
            raise StructureProgressError('STRUCTURE_NOT_FOUND', 'Alguna estructura no existe en esta OT.', 404)
        if estructura.estado != 'ACTIVA':
            raise StructureProgressError(
                'STRUCTURE_RETIRED', f'La estructura {estructura.codigo} está retirada.', 409,
            )
        if not ctx.pls_de(estructura_id):
            raise StructureProgressError(
                'STRUCTURE_WITHOUT_TEMPLATE',
                f'La estructura {estructura.codigo} no está cubierta por ninguna plantilla '
                'vigente. Vincula la plantilla de su tipo en Alcance.',
                409,
            )

    elegidos = set(componente_ids) if componente_ids is not None else None
    if elegidos is not None:
        desconocidos = elegidos - set(ctx.componentes)
        if desconocidos:
            raise StructureProgressError(
                'COMPONENT_NOT_IN_TEMPLATE', 'Alguna marca no pertenece a las plantillas de la OT.', 404,
            )

    for componente in ctx.componentes.values():
        if elegidos is not None and componente.id not in elegidos:
            continue
        cubiertas = [e for e in estructura_ids if e in ctx.cobertura.get(componente.pl_id, ())]
        if not cubiertas:
            continue
        fila = next(
            (f for f in ctx.filas_por_componente.get(componente.id, []) if f.proceso_id == proceso_id),
            None,
        )
        if fila is None:
            # El proceso no es parte de la ruta de esta marca: no hay nada que avanzar.
            continue
        unidad = ctx.por_estructura(componente)
        if unidad is None:
            excluidas.append({
                'componente_id': componente.id, 'marca': componente.marca,
                'motivo': f'{_int(componente.cantidad)} no se reparte entre '
                          f'{ctx.n(componente.pl_id)} estructuras',
            })
            continue
        faltas = {}
        for estructura_id in cubiertas:
            falta = unidad - ctx.atribuido.get((fila.id, estructura_id), 0)
            if falta > 0:
                faltas[estructura_id] = falta
        if not faltas:
            continue
        pedido = sum(faltas.values())
        libre = max(ctx.sin_asignar(fila), 0)
        atribuir = min(libre, pedido)
        nuevo = pedido - atribuir
        requerido = _int(componente.cantidad)
        antes = _int(fila.cantidad_completada)
        despues = antes + nuevo
        motivo = None
        if fila.estado in {'OMITIDO', 'BLOQUEADO'}:
            motivo = f'la fila está {fila.estado.lower()}'
        elif despues > requerido:
            motivo = 'superaría la cantidad requerida'
        else:
            # Precedencia de la fila (la misma regla que el avance normal).
            try:
                if nuevo:
                    Execution._enforce_precedence(fila, despues)
            except ProductionExecutionError as exc:
                motivo = str(exc)
        if motivo is None:
            # Y por estructura: una torre no se arma antes de habilitarse.
            for anterior in ctx.anteriores(fila):
                motivo = _attribution_conflict(ctx, anterior, fila, posterior_changes=faltas)
                if motivo:
                    break
        if motivo is None:
            # Atribuir una etapa anterior tampoco puede consumir la reserva
            # que ya sostiene estructuras de una etapa posterior.
            for posterior in ctx.posteriores(fila):
                motivo = _attribution_conflict(
                    ctx, fila, posterior, anterior_changes=faltas, libre=libre - atribuir,
                )
                if motivo:
                    break
        registro = {
            'fila': fila,
            'componente': componente,
            'unidad': unidad,
            'faltas': faltas,
            'atribuir': atribuir,
            'nuevo': nuevo,
            'antes': antes,
            'despues': despues,
            'requerido': requerido,
        }
        if motivo:
            bloqueos.append({
                'componente_id': componente.id, 'marca': componente.marca, 'motivo': motivo,
            })
        else:
            filas.append(registro)
    return filas, bloqueos, excluidas


def _preview(ctx, proceso, estructura_ids, filas, bloqueos, excluidas):
    por_tipo = {}
    for estructura_id in estructura_ids:
        estructura = ctx.estructuras[estructura_id]
        tipo = ctx.tipos.get(ctx.tipo_de.get(estructura.id))
        clave = tipo.codigo if tipo else 'Sin tipo'
        por_tipo.setdefault(clave, []).append(estructura.codigo)
    return {
        'proceso': {'id': proceso.id, 'codigo': proceso.codigo, 'nombre': proceso.nombre},
        'estructuras': [ctx.estructuras[e].codigo for e in estructura_ids],
        'por_tipo': [{'tipo': clave, 'estructuras': codigos} for clave, codigos in por_tipo.items()],
        'marcas': [
            {
                'componente_id': f['componente'].id,
                'marca': f['componente'].marca,
                'por_estructura': f['unidad'],
                'estructuras': len(f['faltas']),
                'atribuir': f['atribuir'],
                'nuevo': f['nuevo'],
                'antes': f['antes'],
                'despues': f['despues'],
                'requerido': f['requerido'],
            }
            for f in filas
        ],
        'totales': {
            'marcas': len(filas),
            'nuevo': sum(f['nuevo'] for f in filas),
            'atribuir': sum(f['atribuir'] for f in filas),
        },
        'bloqueos': bloqueos,
        'excluidas': excluidas,
    }


def _fingerprint(payload):
    return hashlib.sha256(json.dumps(payload, sort_keys=True, default=str).encode()).hexdigest()


def _actor(actor):
    nombre = getattr(actor, 'nombre', None) or f'Usuario {getattr(actor, "id", "")}'
    return getattr(actor, 'id', None), str(nombre)[:160]


def _lock_operable(order_id):
    order = lock_order(order_id)
    if order is None:
        raise StructureProgressError('ORDER_NOT_FOUND', 'La OT no existe.', 404)
    if order.archivado or is_closed_state(lifecycle_state(order_id)):
        raise StructureProgressError(
            'ORDER_CLOSED',
            'La OT está archivada, completada, cerrada o cancelada: no admite avance.',
            409,
        )
    return order


def register_batch(order_id, data, *, actor, dry_run=False):
    """Registra (o previsualiza) el avance de un proceso para varias estructuras."""
    require_schema()
    if not isinstance(data, dict):
        raise StructureProgressError('INVALID_BATCH', 'Los datos del lote deben ser un objeto.')
    proceso_id = _entero_positivo(data.get('proceso_id'), 'El proceso')
    estructura_ids = _ids(data.get('estructura_ids'), 'una estructura', MAX_ESTRUCTURAS)
    componente_ids = (
        _ids(data.get('componente_ids'), 'una marca', 5000)
        if data.get('componente_ids') is not None else None
    )
    observacion = str(data.get('observacion') or '').strip()[:2000] or None
    key = None
    if not dry_run:
        key = str(data.get('idempotency_key') or '').strip()
        if not key or len(key) > MAX_KEY:
            raise StructureProgressError('INVALID_BATCH', f'La clave de reintento es obligatoria (máximo {MAX_KEY}).')
        fingerprint = _fingerprint({
            'ot': order_id, 'proceso': proceso_id, 'estructuras': estructura_ids,
            'componentes': componente_ids, 'actor': getattr(actor, 'id', None),
        })
        # Check the retry receipt after the OT lock: another request may have
        # committed this exact batch while we were waiting for that lock.
        lock_order(order_id)
        existente = AvanceLote.query.filter_by(idempotency_key=key).one_or_none()
        if existente is not None:
            if (existente.resumen_json or {}).get('_fingerprint') != fingerprint:
                raise StructureProgressError(
                    'IDEMPOTENCY_CONFLICT', 'La clave de reintento ya pertenece a otro lote.', 409,
                )
            resumen = {k: v for k, v in (existente.resumen_json or {}).items() if not k.startswith('_')}
            return {'lote_id': existente.id, 'replayed': True, **resumen}

    _lock_operable(order_id)
    proceso = db.session.get(ProcesoProduccionV5, proceso_id)
    if proceso is None:
        raise StructureProgressError('PROCESS_NOT_FOUND', 'El proceso no existe.', 404)
    ctx = _Contexto(order_id)
    filas, bloqueos, excluidas = _plan(ctx, proceso_id, estructura_ids, componente_ids)
    preview = _preview(ctx, proceso, estructura_ids, filas, bloqueos, excluidas)
    if dry_run:
        return preview
    if bloqueos:
        raise StructureProgressError(
            'BATCH_BLOCKED',
            f'{len(bloqueos)} marcas no pueden avanzar. Revisa la vista previa o '
            'excluye esas marcas.',
            409,
            details={'bloqueos': bloqueos[:50]},
        )
    if not filas:
        raise StructureProgressError(
            'NOTHING_TO_RECORD',
            'Las estructuras elegidas ya tienen completo este proceso en las marcas seleccionadas.',
            409,
        )

    actor_id, actor_nombre = _actor(actor)
    lote = AvanceLote(
        ot_id=order_id,
        proceso_id=proceso_id,
        alcance='MARCAS' if componente_ids is not None else 'ESTRUCTURA',
        estructuras_json=[
            {
                'id': e, 'codigo': ctx.estructuras[e].codigo,
                'tipo': getattr(ctx.tipos.get(ctx.tipo_de.get(e)), 'codigo', None),
            }
            for e in estructura_ids
        ],
        componentes_json=componente_ids,
        resumen_json={**{k: preview[k] for k in ('totales', 'excluidas', 'por_tipo')}, '_fingerprint': fingerprint},
        observacion=observacion,
        idempotency_key=key,
        registrado_por_id=actor_id,
        registrado_por_nombre=actor_nombre,
    )
    db.session.add(lote)
    db.session.flush()

    pls_tocados = set()
    for plan in filas:
        # Relee y bloquea la fila en el orden OT → fila; el cálculo se hizo con
        # la OT ya bloqueada, así que ninguna escritura concurrente lo invalidó.
        fila = Execution._progress(plan['fila'].id, lock=True)
        evento = None
        if plan['nuevo']:
            fila.cantidad_completada = plan['despues']
            fila.estado = 'EN_EJECUCION'
            _stamp_started(fila)
            Execution._sync_quantity(fila, actor_id)
            evento = Execution._create_event(
                fila, 'PRODUCTION_PROGRESS_RECORDED', f'{key}:{fila.id}', actor_nombre,
                user_id=actor_id, quantity_delta=Decimal(plan['nuevo']),
                payload={
                    'before': float(plan['antes']), 'after': float(plan['despues']),
                    'lote_id': lote.id, 'entry_mode': 'STRUCTURE_BATCH',
                    'estructuras': [ctx.estructuras[e].codigo for e in plan['faltas']],
                    'atribuido': plan['atribuir'],
                },
            )
        if (
            plan['despues'] == plan['requerido'] and plan['requerido'] > 0
            and fila.estado != 'COMPLETADO'
            and not Execution._has_sessions(fila.id, Execution.NON_TERMINAL_SESSION_STATES)
        ):
            fila.estado = 'COMPLETADO'
            _stamp_started(fila)
            _stamp_finished(fila)
            Execution._create_event(
                fila, 'PROCESS_COMPLETED', f'{key}:{fila.id}:fin', actor_nombre,
                user_id=actor_id, payload={'lote_id': lote.id, 'entry_mode': 'STRUCTURE_BATCH'},
            )
        # Reparte primero lo atribuido y después lo nuevo, estructura por estructura.
        por_atribuir = plan['atribuir']
        for estructura_id, falta in plan['faltas'].items():
            atribuida = min(falta, por_atribuir)
            por_atribuir -= atribuida
            if atribuida:
                db.session.add(AvanceLoteLinea(
                    ot_id=order_id, lote_id=lote.id, avance_id=fila.id,
                    estructura_id=estructura_id, tipo='ATRIBUCION', cantidad=atribuida,
                ))
            if falta - atribuida:
                db.session.add(AvanceLoteLinea(
                    ot_id=order_id, lote_id=lote.id, avance_id=fila.id,
                    estructura_id=estructura_id, tipo='AVANCE', cantidad=falta - atribuida,
                    evento_id=evento.id if evento is not None else None,
                ))
        pls_tocados.add(plan['componente'].pl_id)
    for pl_id in pls_tocados:
        # La matriz usa la versión del PL para detectar ediciones concurrentes.
        ctx.pls[pl_id].incrementar_version()
    db.session.flush()
    audit_trail.record(
        'AVANCE_LOTE_REGISTRADO',
        entidad_tipo='avance_lote',
        entidad_id=lote.id,
        ot_id=order_id,
        despues={
            'proceso': proceso.codigo,
            'estructuras': preview['estructuras'],
            'marcas': len(filas),
            'nuevo': preview['totales']['nuevo'],
            'atribuido': preview['totales']['atribuir'],
        },
        actor=actor,
        metadata={
            'lote_id': lote.id,
            'alcance': lote.alcance,
            'por_tipo': preview['por_tipo'],
            'excluidas': excluidas[:50],
            'observacion': observacion,
        },
    )
    return {'lote_id': lote.id, 'replayed': False, **preview}


def annul_batch(order_id, lote_id, data, *, actor):
    """Deshace un lote con asientos compensatorios. Exige motivo.

    Lo avanzado vuelve atrás con ``PRODUCTION_ADJUSTED``; lo atribuido vuelve a
    quedar sin estructura. Si un proceso posterior ya depende de ese avance —en
    la fila o en la estructura—, no se anula.
    """
    require_schema()
    if not isinstance(data, dict):
        raise StructureProgressError('INVALID_BATCH', 'Los datos deben ser un objeto.')
    motivo = str(data.get('motivo') or '').strip()
    if not motivo:
        raise StructureProgressError('REASON_REQUIRED', 'Anular un lote exige motivo.')
    key = str(data.get('idempotency_key') or '').strip()
    if not key or len(key) > MAX_KEY:
        raise StructureProgressError('INVALID_BATCH', f'La clave de reintento es obligatoria (máximo {MAX_KEY}).')
    existente = AvanceLote.query.filter_by(idempotency_key=key).one_or_none()
    if existente is not None:
        if existente.anula_lote_id != lote_id:
            raise StructureProgressError('IDEMPOTENCY_CONFLICT', 'La clave de reintento ya pertenece a otro lote.', 409)
        return {'lote_id': existente.id, 'replayed': True}

    _lock_operable(order_id)
    lote = AvanceLote.query.filter_by(id=lote_id, ot_id=order_id).one_or_none()
    if lote is None or lote.alcance == 'ANULACION':
        raise StructureProgressError('BATCH_NOT_FOUND', 'El lote no existe en esta OT.', 404)
    if AvanceLote.query.filter_by(anula_lote_id=lote.id).first() is not None:
        raise StructureProgressError('BATCH_ALREADY_ANNULLED', 'El lote ya fue anulado.', 409)

    lineas = AvanceLoteLinea.query.filter_by(lote_id=lote.id).order_by(AvanceLoteLinea.id).all()
    ctx = _Contexto(order_id)
    por_fila = {}
    for linea in lineas:
        por_fila.setdefault(linea.avance_id, []).append(linea)

    # Validar todo antes de escribir nada.
    planes = []
    for avance_id, suyas in por_fila.items():
        fila = ctx.filas.get(avance_id) or db.session.get(AvanceElementoProcesoV5, avance_id)
        nuevo = sum(_int(l.cantidad) for l in suyas if l.tipo == 'AVANCE')
        despues = _int(fila.cantidad_completada) - nuevo
        if nuevo and Execution._has_sessions(fila.id, Execution.NON_TERMINAL_SESSION_STATES):
            raise StructureProgressError(
                'OPEN_SESSIONS', 'Hay sesiones abiertas en una de las filas del lote; ciérralas antes de anular.', 409,
            )
        try:
            if nuevo:
                Execution._enforce_precedence(fila, despues)
        except ProductionExecutionError as exc:
            raise StructureProgressError('ANNUL_BLOCKED', f'No se puede anular: {exc}', 409) from None
        quitado = {}
        for linea in suyas:
            quitado[linea.estructura_id] = quitado.get(linea.estructura_id, 0) + _int(linea.cantidad)
        libre_despues = ctx.sin_asignar(fila) + sum(
            _int(l.cantidad) for l in suyas if l.tipo == 'ATRIBUCION'
        )
        for posterior in ctx.posteriores(fila):
            conflicto = _attribution_conflict(
                ctx, fila, posterior,
                anterior_changes={estructura_id: -cantidad for estructura_id, cantidad in quitado.items()},
                libre=libre_despues,
            )
            if conflicto:
                raise StructureProgressError('ANNUL_BLOCKED', f'No se puede anular: {conflicto}', 409)
        planes.append((fila, suyas, nuevo, despues))

    actor_id, actor_nombre = _actor(actor)
    anulacion = AvanceLote(
        ot_id=order_id,
        proceso_id=lote.proceso_id,
        alcance='ANULACION',
        estructuras_json=lote.estructuras_json,
        componentes_json=lote.componentes_json,
        resumen_json={'anula': lote.id},
        anula_lote_id=lote.id,
        motivo=motivo,
        idempotency_key=key,
        registrado_por_id=actor_id,
        registrado_por_nombre=actor_nombre,
    )
    db.session.add(anulacion)
    db.session.flush()
    pls_tocados = set()
    for fila, suyas, nuevo, despues in planes:
        fila = Execution._progress(fila.id, lock=True)
        evento = None
        if nuevo:
            componente = db.session.get(ComponenteOT, fila.componente_id)
            antes = _int(fila.cantidad_completada)
            fila.cantidad_completada = despues
            requerido = _int(componente.cantidad)
            fila.estado = 'COMPLETADO' if despues == requerido and requerido else (
                'EN_EJECUCION' if despues > 0 else 'PENDIENTE'
            )
            if fila.estado != 'COMPLETADO':
                fila.fecha_fin = None
            Execution._sync_quantity(fila, actor_id)
            evento = Execution._create_event(
                fila, 'PRODUCTION_ADJUSTED', f'{key}:{fila.id}', actor_nombre,
                user_id=actor_id, quantity_delta=Decimal(despues - antes), reason=motivo,
                payload={
                    'before': float(antes), 'after': float(despues),
                    'lote_id': anulacion.id, 'anula_lote_id': lote.id,
                    'entry_mode': 'STRUCTURE_BATCH_ANNULMENT',
                },
            )
            pls_tocados.add(componente.pl_id)
        for linea in suyas:
            db.session.add(AvanceLoteLinea(
                ot_id=order_id, lote_id=anulacion.id, avance_id=fila.id,
                estructura_id=linea.estructura_id, tipo=linea.tipo,
                cantidad=-Decimal(linea.cantidad),
                evento_id=evento.id if evento is not None and linea.tipo == 'AVANCE' else None,
            ))
    for pl_id in pls_tocados:
        pl = db.session.get(PackingList, pl_id)
        if pl is not None:
            pl.incrementar_version()
    db.session.flush()
    audit_trail.record(
        'AVANCE_LOTE_ANULADO',
        entidad_tipo='avance_lote',
        entidad_id=lote.id,
        ot_id=order_id,
        motivo=motivo,
        actor=actor,
        metadata={'anulacion_id': anulacion.id, 'filas': len(planes)},
    )
    return {'lote_id': anulacion.id, 'anula_lote_id': lote.id, 'replayed': False}


# --- lectura ------------------------------------------------------------------------

def structure_progress(order_id):
    """Estado por estructura y proceso, resumen por tipo, marcas y lotes."""
    require_schema()
    ctx = _Contexto(order_id)
    procesos_usados = {}
    for fila in ctx.filas.values():
        procesos_usados.setdefault(fila.proceso_id, fila.orden)
    procesos = sorted(
        (ctx.procesos[p] for p in procesos_usados if p in ctx.procesos),
        key=lambda p: (procesos_usados[p.id], p.orden or 0, p.id),
    )

    # Requerido y hecho por estructura y proceso.
    estado = {}
    sin_asignar = {}
    for componente in ctx.componentes.values():
        unidad = ctx.por_estructura(componente)
        cubiertas = ctx.cobertura.get(componente.pl_id, set())
        for fila in ctx.filas_por_componente.get(componente.id, []):
            libre = ctx.sin_asignar(fila)
            if libre:
                sin_asignar[fila.proceso_id] = sin_asignar.get(fila.proceso_id, 0) + libre
            for estructura_id in cubiertas:
                celda = estado.setdefault((estructura_id, fila.proceso_id), {
                    'hecho': 0, 'requerido': 0, 'no_divisibles': 0,
                })
                if unidad is None:
                    celda['no_divisibles'] += 1
                    continue
                celda['requerido'] += unidad
                celda['hecho'] += ctx.atribuido.get((fila.id, estructura_id), 0)

    def _estado_celda(celda):
        if celda is None or (not celda['requerido'] and not celda['no_divisibles']):
            return 'NO_APLICA'
        if celda['requerido'] and celda['hecho'] >= celda['requerido']:
            return 'PARCIAL' if celda['no_divisibles'] else 'COMPLETO'
        return 'PARCIAL' if celda['hecho'] else 'PENDIENTE'

    cubiertas_todas = set().union(*ctx.cobertura.values()) if ctx.cobertura else set()
    estructuras = []
    for estructura in sorted(ctx.estructuras.values(), key=lambda e: e.codigo):
        tipo = ctx.tipos.get(ctx.tipo_de.get(estructura.id))
        celdas = {}
        for proceso in procesos:
            celda = estado.get((estructura.id, proceso.id))
            celdas[str(proceso.id)] = {
                'estado': _estado_celda(celda),
                'hecho': celda['hecho'] if celda else 0,
                'requerido': celda['requerido'] if celda else 0,
            }
        estructuras.append({
            'id': estructura.id,
            'codigo': estructura.codigo,
            'estado': estructura.estado,
            'tipo': {'id': tipo.id, 'codigo': tipo.codigo} if tipo else None,
            'con_plantilla': estructura.id in cubiertas_todas and bool(ctx.pls_de(estructura.id)),
            'procesos': celdas,
        })

    activas = [e for e in estructuras if e['estado'] == 'ACTIVA' and e['con_plantilla']]
    resumen = []
    for proceso in procesos:
        clave = str(proceso.id)
        aplican = [e for e in activas if e['procesos'][clave]['estado'] != 'NO_APLICA']
        completas = [e['codigo'] for e in aplican if e['procesos'][clave]['estado'] == 'COMPLETO']
        resumen.append({
            'proceso_id': proceso.id,
            'completas': len(completas),
            'total': len(aplican),
            'pendientes': [e['codigo'] for e in aplican if e['procesos'][clave]['estado'] != 'COMPLETO'],
            'sin_asignar': sin_asignar.get(proceso.id, 0),
        })

    plantillas = []
    for pl_id, pl in sorted(ctx.pls.items()):
        marcas = [
            {
                'componente_id': c.id,
                'marca': c.marca,
                'descripcion': c.descripcion,
                'cantidad': _int(c.cantidad),
                'por_estructura': ctx.por_estructura(c),
                'procesos': [f.proceso_id for f in ctx.filas_por_componente.get(c.id, [])],
            }
            for c in ctx.componentes.values() if c.pl_id == pl_id
        ]
        plantillas.append({
            'pl_id': pl_id,
            'nombre': pl.nombre,
            'n': ctx.n(pl_id),
            'estructuras': sorted(ctx.estructuras[e].codigo for e in ctx.cobertura.get(pl_id, ()) if e in ctx.estructuras),
            'marcas': marcas,
        })

    anulados = {
        l.anula_lote_id for l in AvanceLote.query.filter(
            AvanceLote.ot_id == order_id, AvanceLote.anula_lote_id.isnot(None),
        )
    }
    lotes = [
        {
            'id': lote.id,
            'proceso_id': lote.proceso_id,
            'estructuras': [e.get('codigo') for e in lote.estructuras_json or []],
            'alcance': lote.alcance,
            'nuevo': (lote.resumen_json or {}).get('totales', {}).get('nuevo', 0),
            'atribuido': (lote.resumen_json or {}).get('totales', {}).get('atribuir', 0),
            'registrado_por': lote.registrado_por_nombre,
            'fecha': lote.fecha.isoformat() + 'Z' if lote.fecha else None,
            'anulado': lote.id in anulados,
        }
        for lote in AvanceLote.query.filter(
            AvanceLote.ot_id == order_id, AvanceLote.alcance != 'ANULACION',
        ).order_by(AvanceLote.id.desc()).limit(20)
    ]

    return {
        'procesos': [{'id': p.id, 'codigo': p.codigo, 'nombre': p.nombre} for p in procesos],
        'tipos': [
            {'id': t.id, 'codigo': t.codigo, 'nombre': t.nombre, 'pl_id': t.pl_id}
            for t in sorted(ctx.tipos.values(), key=lambda t: t.codigo)
        ],
        'estructuras': estructuras,
        'resumen': resumen,
        'plantillas': plantillas,
        'lotes': lotes,
    }
