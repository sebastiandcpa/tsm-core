"""HTTP boundary for deliverable-based work orders."""
from flask import current_app, jsonify, request, make_response
from html import escape
from flask_login import current_user
from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import PersonalProduccion
from models.simple_production import SimpleProductionEvent
from services import simple_production as service
from services.production_lifecycle import LifecycleError


def register_simple_production_routes(bp, api_error, permission_required):
    def payload(order_id):
        data = service.summary(order_id)
        if data is None:
            raise service.SimpleProductionError('Esta OT utiliza seguimiento detallado.', 'NOT_SIMPLE', 404)
        data['can_edit'] = current_user.has_permission('production.edit') and not data['locked']
        data['can_assign'] = current_user.has_permission('production.personnel.assign') and data['can_edit']
        data['can_report'] = current_user.has_permission('reports.view') and current_user.has_permission('production.order.view')
        data['personnel'] = [{'id': p.id, 'name': p.nombre} for p in PersonalProduccion.query.filter_by(activo=True).order_by(PersonalProduccion.nombre)] if data['can_assign'] else []
        data['history'] = [{'id': e.id, 'command': e.command, 'actor': e.actor_name, 'registered_at': e.registered_at.isoformat() + 'Z', 'reason': e.payload.get('reason')} for e in SimpleProductionEvent.query.filter_by(ot_id=order_id).order_by(SimpleProductionEvent.id.desc()).limit(30)]
        return data

    @bp.get('/orders/<int:order_id>/simple-production')
    @permission_required('production.order.view')
    def simple_production_resource(order_id):
        try:
            return jsonify({'data': payload(order_id)})
        except service.SimpleProductionError as exc:
            return api_error(exc.code, str(exc), exc.status)

    @bp.get('/orders/<int:order_id>/simple-production/report')
    @permission_required('production.order.view')
    @permission_required('reports.view')
    def simple_production_report(order_id):
        try:
            data = payload(order_id)
            order = db.session.get(CatalogoOT, order_id)
            safe = lambda value: escape(str(value if value not in (None, '') else 'Pendiente'))
            rows = ''.join(f'<tr><th scope="row">{safe(i["description"])}</th><td>{safe(i["unit"])}</td><td>{safe(i["planned"])}</td><td>{safe(i["completed"])}</td><td>{safe(service.quantity(i["planned"]) - service.quantity(i["completed"]))}</td></tr>' for i in data['items'])
            notes = SimpleProductionEvent.query.filter_by(ot_id=order_id, command='note').order_by(SimpleProductionEvent.id).all()
            history = ''.join(f'<li>{safe(e.registered_at.isoformat())} UTC · {safe(e.actor_name)} · {safe(e.payload.get("reason"))}</li>' for e in notes)
            html = f'''<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OT {safe(order.ot)} · Resumen de trabajo</title>
<style>body{{font:14px/1.5 "Segoe UI",sans-serif;color:#1c262e;margin:40px auto;padding:0 20px;max-width:1000px}}h1{{font-size:28px}}dt{{color:#596873}}dd{{margin:0 0 12px}}dl{{display:grid;grid-template-columns:1fr 1fr;gap:12px}}table{{border-collapse:collapse;width:100%;text-align:left}}th,td{{padding:10px;border-bottom:1px solid #d3dadd}}thead{{background:#f3f5f5}}@media print{{body{{margin:0;max-width:none}}tr{{break-inside:avoid}}}}@media(max-width:600px){{dl{{grid-template-columns:1fr}}.table{{overflow:auto}}}}</style>
<h1>OT {safe(order.ot)}</h1><p>Resumen del trabajo · Seguimiento simple · {safe(data['status'])}</p><p>{safe(order.descripcion)}</p>
<dl><div><dt>Cliente</dt><dd>{safe(order.cliente)}</dd></div><div><dt>Responsable</dt><dd>{safe(data['responsible_name'])}</dd></div><div><dt>Inicio real</dt><dd>{safe(data['started_on'])}</dd></div><div><dt>Término real</dt><dd>{safe(data['finished_on'])}</dd></div></dl>
<h2>Entregables: {data['done']} de {data['total']} terminados</h2><div class="table"><table><thead><tr><th>Trabajo</th><th>Unidad</th><th>Previsto</th><th>Terminado</th><th>Pendiente</th></tr></thead><tbody>{rows}</tbody></table></div>
<h2>Observaciones registradas</h2>{f'<ul>{history}</ul>' if history else '<p>Sin observaciones registradas.</p>'}<p>Las fotos, documentos y el tareo se consultan en la ficha de la OT.</p></html>'''
            response = make_response(html)
            response.headers['Content-Type'] = 'text/html; charset=utf-8'
            response.headers['Cache-Control'] = 'no-store'
            return response
        except service.SimpleProductionError as exc:
            return api_error(exc.code, str(exc), exc.status)

    @bp.post('/orders/<int:order_id>/simple-production/<command>')
    @permission_required('production.order.view')
    @permission_required('production.edit')
    def simple_production_command(order_id, command):
        try:
            service.execute(order_id, command, request.get_json(silent=True), current_user)
            response = payload(order_id)
            db.session.commit()
            from controllers.mes_controller import invalidate_dashboard_cache
            invalidate_dashboard_cache()
            return jsonify({'data': response})
        except service.SimpleProductionError as exc:
            db.session.rollback()
            return api_error(exc.code, str(exc), exc.status)
        except LifecycleError as exc:
            db.session.rollback()
            return api_error('PRODUCTION_LOCKED', str(exc), 409)
        except Exception:
            db.session.rollback()
            current_app.logger.exception('simple_production_command_failed', extra={'order_id': order_id})
            return api_error('SIMPLE_PRODUCTION_FAILED', 'No se pudo guardar. Conserva tus datos y vuelve a intentar.', 500)

    @bp.get('/orders/<int:order_id>/simple-production/summary')
    @permission_required('ot.view')
    def simple_production_summary(order_id):
        if not (current_user.has_permission('production.summary.view') or current_user.has_permission('production.order.view')):
            return api_error('PERMISSION_DENIED', 'No tienes permiso para consultar producción.', 403)
        try:
            data = payload(order_id)
            data.update(can_edit=False, can_assign=False, personnel=[])
            if not current_user.has_permission('production.order.view'):
                data.update(responsible_id=None, responsible_name='Sin permiso para consultar responsables', history=[])
            return jsonify({'data': data})
        except service.SimpleProductionError as exc:
            return api_error(exc.code, str(exc), exc.status)
