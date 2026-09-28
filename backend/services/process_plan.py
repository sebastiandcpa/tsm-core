"""El plan de fabricación de una OT, proceso a proceso.

Lo que devuelve este módulo es el **alcance de la OT con su plan encima**, no
las filas guardadas a secas. La diferencia importa: una OT cuyo plan nadie ha
tecleado tiene igualmente ocho procesos por delante, y una lista vacía diría
que no hay nada que fabricar.

De dónde sale cada cosa
-----------------------

* **Qué procesos** y en **qué orden**: de la ruta propia de la OT si la tiene
  (la que se arma en Producción, p. ej. sólo habilitado, armado, soldado,
  limpieza y galvanizado); si no, de las rutas de los componentes
  (``ruta_procesos``). La secuencia no se copia a ``ot_plan_proceso``
  justamente para que no existan dos órdenes que puedan contradecirse.
* **Cuántos kg**: del Packing List, con la misma regla de peso que usa el
  avance ponderado —``peso_total_kg`` y, si no lo hay, ``peso_unitario_kg ×
  cantidad``—. Un proceso suma los kg de los componentes cuya ruta lo incluye,
  que no tienen por qué ser todos los de la OT.
* **Las fechas**: de ``ot_plan_proceso``, si alguien las tecleó. Mientras no,
  quedan en ``None``, que es lo que de verdad se sabe.

``kg_planificados`` guardado gana sobre el derivado, porque la carga que se
planifica lleva en la práctica un margen sobre el peso nominal del PL. El
resultado dice cuál de los dos está informando, para que la pantalla no tenga
que adivinar si esa cifra la escribió alguien o la calculó el sistema.
"""

from decimal import Decimal, InvalidOperation

from sqlalchemy.orm import joinedload, selectinload

from db_config import db
from models.catalogo_ot import CatalogoOT, OTPlanProceso
from models.produccion import (
    ComponenteOT, PackingList, RutaProceso, RutaProduccion, RutaProduccionOT,
    RutaVersion, RutaVersionProceso,
)
from utils.schema_capabilities import get_schema_capabilities


def _component_weight(component):
    """Kg de un componente con la misma regla que el avance ponderado."""
    try:
        total = Decimal(str(component.peso_total_kg or 0))
        if total > 0:
            return total
        unit = Decimal(str(component.peso_unitario_kg or 0))
        quantity = Decimal(str(component.cantidad or 0))
    except (InvalidOperation, TypeError, ValueError):
        return Decimal(0)
    product = unit * quantity
    return product if product > 0 else Decimal(0)


def _own_route_steps(order_id):
    """Pasos de la ruta propia de la OT, o ``None`` si no tiene.

    Manda la versión publicada vigente, que es la que ejecuta el taller. Si la
    ruta aún no se publicó, su borrador ya dice qué procesos lleva la OT y es
    mejor respuesta que la ruta genérica de los componentes.
    """
    if not getattr(get_schema_capabilities(), 'supports_manual_ot_routes', False):
        return None
    route = RutaProduccionOT.query.filter_by(ot_id=order_id).one_or_none()
    if route is None:
        return None
    versions = db.session.execute(
        db.select(RutaVersion)
        .where(RutaVersion.ruta_id == route.id)
        .options(selectinload(RutaVersion.pasos).joinedload(RutaVersionProceso.proceso))
        .order_by(RutaVersion.numero_version.desc())
    ).scalars().unique().all()
    version = (
        next((item for item in versions if item.estado == 'PUBLICADA' and item.es_actual), None)
        or next((item for item in versions if item.estado == 'BORRADOR'), None)
    )
    steps = [step for step in (version.pasos if version else ()) if step.proceso is not None]
    return steps or None


def _is_fabrication(component):
    return str(component.categoria or 'FABRICACION').strip().upper() == 'FABRICACION'


def order_scope(order_id):
    """Procesos que la OT atraviesa, en orden de ruta, con sus kg.

    Devuelve una lista de dicts ordenada por ``orden`` de ruta. Con ruta propia
    de la OT, sus pasos son el alcance y cada uno carga los kg de fabricación
    de la OT, porque esa ruta la recorren todos sus componentes. Sin ella, un
    proceso que aparece en varias rutas con órdenes distintas se queda con el
    menor: entra en el taller cuando entra el primer componente que lo necesita.
    """
    components = db.session.execute(
        db.select(ComponenteOT)
        .join(PackingList, ComponenteOT.pl_id == PackingList.id)
        .where(
            PackingList.ot_id == order_id,
            PackingList.archivado.is_(False),
        )
        .options(
            joinedload(ComponenteOT.ruta)
            .selectinload(RutaProduccion.procesos)
            .joinedload(RutaProceso.proceso)
        )
    ).scalars().unique().all()

    own_steps = _own_route_steps(order_id)
    if own_steps is not None:
        fabrication_kg = sum(
            (_component_weight(component) for component in components if _is_fabrication(component)),
            Decimal(0),
        )
        return [
            {
                'process_id': step.proceso_id,
                'code': step.proceso.codigo,
                'name': step.proceso.nombre,
                'order': step.orden,
                'scope_kg': fabrication_kg,
            }
            for step in sorted(own_steps, key=lambda item: item.orden)
        ]

    scope = {}
    for component in components:
        route = component.ruta
        if route is None:
            continue
        weight = _component_weight(component)
        for step in route.procesos:
            process = step.proceso
            if process is None:
                continue
            entry = scope.get(process.id)
            if entry is None:
                entry = scope[process.id] = {
                    'process_id': process.id,
                    'code': process.codigo,
                    'name': process.nombre,
                    'order': step.orden,
                    'scope_kg': Decimal(0),
                }
            entry['order'] = min(entry['order'], step.orden)
            entry['scope_kg'] += weight
    return sorted(scope.values(), key=lambda row: (row['order'], row['code']))


def process_plan(order_id):
    """El alcance de la OT con su plan encima, listo para serializar."""
    order = db.session.get(CatalogoOT, order_id)
    if order is None or order.archivado:
        return None

    stored = {}
    if get_schema_capabilities().supports_ot_plan_proceso:
        stored = {
            row.proceso_id: row
            for row in OTPlanProceso.query.filter_by(ot_id=order_id).all()
        }

    items = []
    for entry in order_scope(order_id):
        plan = stored.get(entry['process_id'])
        planned_kg = plan.kg_planificados if plan is not None else None
        items.append({
            'process_id': entry['process_id'],
            'code': entry['code'],
            'name': entry['name'],
            # Derivado de ruta_procesos.orden, nunca guardado aquí.
            'order': entry['order'],
            'plan_inicio': (
                plan.plan_inicio.isoformat()
                if plan is not None and plan.plan_inicio else None
            ),
            'plan_fin': (
                plan.plan_fin.isoformat()
                if plan is not None and plan.plan_fin else None
            ),
            'kg': float(planned_kg if planned_kg is not None else entry['scope_kg']),
            # Para que la pantalla no tenga que adivinar si la cifra la
            # escribió alguien o la calculó el sistema.
            'kg_origen': 'PLANIFICADO' if planned_kg is not None else 'ALCANCE',
            'planned': plan is not None and (
                plan.plan_inicio is not None or plan.plan_fin is not None
            ),
        })
    return {
        'order_id': order_id,
        'items': items,
        # Un plan a medio teclear no es un plan: decirlo aquí evita que cada
        # pantalla invente su propia regla para saberlo.
        'complete': bool(items) and all(item['planned'] for item in items),
    }
