"""El catálogo de roles tiene que decir lo mismo que la matriz de acceso.

La matriz (hoja "Matriz de acceso" de TSM_CORE_Permisos_Detallados_Completados)
es la fuente de verdad de qué módulo ve cada rol. Se transcribe aquí tal cual:
si alguien cambia ROLE_SEED sin cambiar la matriz, esta prueba lo dice.
"""

import importlib.util
from pathlib import Path

import pytest

from db_config import db
from models.usuario import Usuario
from utils.rbac_catalog import (
    MANAGED_PERMISSIONS,
    MODULE_CATALOG,
    MODULE_GROUPS,
    MODULE_REQUIRED_PERMISSIONS,
    PERMISSION_SEED,
    ROLE_SEED,
)


# ROL -> módulos con VER = SÍ. Transcripción literal de la matriz.
MATRIZ = {
    'administracion': {'dashboard', 'orders', 'attendance'},
    'administrador_sistema': {
        'dashboard', 'orders', 'production', 'production_order',
        'planning', 'production_personnel', 'attendance', 'labor', 'warehouse',
        'reports', 'requirements', 'settings',
        # Marcador frente a tareo por OT: por ahora sólo el administrador.
        'hours_comparison',
    },
    'almacen': {'dashboard', 'orders', 'warehouse'},
    'calidad': {'dashboard', 'orders'},
    # Comercial consulta reportes; Costos suma HH por OT sin tareo global.
    'comercial': {'dashboard', 'orders', 'reports'},
    'costos_presupuestos': {'dashboard', 'orders', 'reports'},
    'gerencia': {'dashboard', 'orders', 'labor', 'attendance'},
    'logistica': {'dashboard', 'orders', 'requirements'},
    'planeamiento': {'dashboard', 'orders', 'planning', 'labor'},
    # Sin 'labor': las horas del personal quedan entre Gerencia y planta.
    'produccion_oficina': {
        'dashboard', 'orders', 'production', 'production_order', 'requirements', 'reports',
    },
    # El coordinador de planta registra el tareo diario: es quien sabe qué hizo
    # cada trabajador. El costo de esas horas sigue fuera de su alcance.
    # Desde 2026-11-30 también abre la producción de la OT para llenar el avance diario.
    # Desde 20261201_0105 la planta sólo trabaja en Producción (lista y producción por OT).
    'produccion_planta': {'production', 'production_order'},
    # RR. HH. existe para una sola pantalla. Que la lista sea de un elemento no
    # es un olvido: la operación del taller no es asunto suyo.
    'recursos_humanos': {'attendance'},
}

# La planta registra horas; la bandeja requiere además photos.view.
for _role in ('administrador_sistema', 'gerencia', 'planeamiento'):
    MATRIZ[_role].add('plant_photos')

VISIBILIDAD = {key: permission for key, _label, permission, _group in MODULE_CATALOG}
GRANTS = {key: set(permissions) for key, _name, permissions in ROLE_SEED}


def test_el_catalogo_cubre_los_roles_de_la_matriz():
    assert set(GRANTS) == set(MATRIZ)


def test_los_modulos_estan_repartidos_por_area():
    """Gente y material no comparten gaveta: son búsquedas distintas."""
    assert [group for group, _label in MODULE_GROUPS] == [
        'operaciones', 'personal', 'materiales', 'gestion',
    ]
    assert len(MODULE_CATALOG) == 14
    por_grupo = {}
    for key, _label, _permission, group in MODULE_CATALOG:
        por_grupo.setdefault(group, set()).add(key)
    assert por_grupo['personal'] == {
        'production_personnel', 'attendance', 'labor', 'plant_photos', 'hours_comparison',
    }
    assert por_grupo['materiales'] == {'warehouse', 'requirements'}


@pytest.mark.parametrize('rol', sorted(MATRIZ))
def test_cada_rol_ve_exactamente_los_modulos_de_la_matriz(rol):
    tiene = GRANTS[rol]
    visibles = {
        modulo for modulo, permiso in VISIBILIDAD.items()
        if permiso in tiene and set(MODULE_REQUIRED_PERMISSIONS.get(modulo, ())) <= tiene
    }
    assert visibles == MATRIZ[rol]


def test_dashboard_y_ordenes_dejaron_de_compartir_permiso():
    """Producción Planta no ve el Dashboard ni Órdenes: sólo Producción."""
    assert VISIBILIDAD['dashboard'] != VISIBILIDAD['orders']
    planta = GRANTS['produccion_planta']
    assert VISIBILIDAD['orders'] not in planta
    assert VISIBILIDAD['dashboard'] not in planta
    assert VISIBILIDAD['production'] in planta


def test_seguimiento_y_produccion_por_ot_dejaron_de_compartir_permiso():
    """Seguimiento / Producción y Producción por OT tienen llaves separadas."""
    assert VISIBILIDAD['production'] != VISIBILIDAD['production_order']
    assert VISIBILIDAD['production'] == 'production.tracking.view'
    assert VISIBILIDAD['production_order'] == 'production.order.view'
    # Administrador, oficina y planta ven Seguimiento / Producción
    solo_seguimiento_permitidos = {
        rol for rol, modulos in MATRIZ.items() if 'production' in modulos
    }
    assert solo_seguimiento_permitidos == {'administrador_sistema', 'produccion_oficina', 'produccion_planta'}


def test_no_se_concede_ningun_permiso_fuera_del_catalogo():
    conocidos = {clave for clave, _nombre in PERMISSION_SEED}
    for rol, permisos in GRANTS.items():
        assert permisos <= conocidos, rol


def test_el_alcance_gestionado_no_toca_los_dominios_ajenos_a_la_matriz():
    """Planeamiento, logística, calidad y costos quedan fuera de la sincronización."""
    for clave in ('planning.view', 'logistics.view', 'quality.view',
                  'client_portal.create', 'production.labor_cost.view'):
        assert clave not in MANAGED_PERMISSIONS


class TestGuardsDeRuta:
    """Las rutas nuevas exigen el permiso nuevo, no el que compartían."""

    def test_el_dashboard_exige_dashboard_view(self, app, login):
        with app.app_context():
            planta = Usuario.query.filter_by(username='viewer').one()
            planta.rol = 'viewer'
            db.session.commit()
        # `viewer` conserva ot.view por el respaldo heredado pero no
        # dashboard.view: la API del dashboard tiene que rechazarlo.
        cliente = login('viewer')
        assert cliente.get('/api/v1/orders').status_code == 200
        assert cliente.get('/api/v1/dashboard').status_code == 403

    def test_el_detalle_de_produccion_exige_production_order_view(self, app, client, ids):
        with app.app_context():
            from models.usuario import PermisoSistema, RolSistema
            u = Usuario(
                username='consulta-prod', nombre='Consulta Prod', rol='viewer', activo=True,
                password_hash='x',
            )
            db.session.add(u)
            db.session.flush()
            rol = RolSistema(clave='rol_consulta_prod', nombre='Consulta Prod', activo=True)
            p_view = PermisoSistema.query.filter_by(clave='production.view').first()
            if not p_view:
                p_view = PermisoSistema(clave='production.view', nombre='Consultar producción')
                db.session.add(p_view)
            rol.permisos = [p_view]
            u.roles = [rol]
            db.session.add(rol)
            db.session.commit()
            uid = u.id

        with client.session_transaction() as session:
            session['_user_id'] = str(uid)
            session['_fresh'] = True

        # Tiene production.view: puede consultar la cola
        assert client.get('/api/v1/production/orders').status_code == 200
        # No tiene production.order.view: no puede abrir el detalle de una OT
        respuesta = client.get('/api/v1/production/orders/%d' % ids['ot'])
        assert respuesta.status_code == 403


class TestMigracionDeSincronizacion:
    """La revisión 20260911_0034 alinea rol_permisos con ROLE_SEED."""

    @staticmethod
    def _modulo():
        ruta = (Path(__file__).resolve().parent.parent / 'migrations'
                / 'versions' / '20260911_0034_rbac_module_matrix.py')
        spec = importlib.util.spec_from_file_location('rbac_0034', ruta)
        modulo = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(modulo)
        return modulo

    def test_la_revision_cuelga_de_la_cabeza_anterior(self):
        modulo = self._modulo()
        assert modulo.revision == '20260911_0034'
        assert modulo.down_revision == '20260910_0033'

    def test_no_se_deshace_en_silencio(self):
        modulo = self._modulo()
        with pytest.raises(RuntimeError, match='no es reversible'):
            modulo.downgrade()

    def test_solo_toca_las_llaves_que_la_matriz_gobierna(self):
        """El alcance del sync es exactamente MANAGED_PERMISSIONS."""
        modulo = self._modulo()
        fuente = (Path(__file__).resolve().parent.parent / 'migrations'
                  / 'versions' / '20260911_0034_rbac_module_matrix.py'
                  ).read_text(encoding='utf-8')
        assert 'MANAGED_PERMISSIONS' in fuente
        # Nunca un borrado total de las concesiones de un rol.
        assert 'DELETE FROM rol_permisos\n' not in fuente.replace(
            "'DELETE FROM rol_permisos '\n                    'WHERE rol_id = :rol_id AND permiso_id = :permiso_id'",
            '')
        assert modulo.NUEVOS == ('dashboard.view', 'production.order.view')


class TestSincronizacionSobreUnaBaseReal:
    """El sync concede lo que falta, retira lo sobrante y no toca lo ajeno."""

    @staticmethod
    def _sembrar(rol_clave, concedidos):
        """Crea el catálogo de permisos y un rol con las concesiones dadas."""
        from sqlalchemy import text
        conn = db.session.connection()
        for clave, nombre in PERMISSION_SEED:
            if clave in ('dashboard.view', 'production.order.view'):
                continue  # los crea la propia revisión
            conn.execute(
                text('INSERT INTO permisos_sistema (clave, nombre) '
                     'VALUES (:c, :n)'), {'c': clave, 'n': nombre})
        conn.execute(
            text('INSERT INTO roles_sistema (clave, nombre, activo) '
                 'VALUES (:c, :n, true)'), {'c': rol_clave, 'n': rol_clave})
        rol_id = conn.execute(
            text('SELECT id FROM roles_sistema WHERE clave = :c'),
            {'c': rol_clave}).scalar()
        for clave in concedidos:
            pid = conn.execute(
                text('SELECT id FROM permisos_sistema WHERE clave = :c'),
                {'c': clave}).scalar()
            conn.execute(
                text('INSERT INTO rol_permisos (rol_id, permiso_id) '
                     'VALUES (:r, :p)'), {'r': rol_id, 'p': pid})
        return rol_id

    @staticmethod
    def _grants(rol_id):
        from sqlalchemy import text
        return {
            clave for (clave,) in db.session.connection().execute(text(
                'SELECT p.clave FROM rol_permisos rp '
                'JOIN permisos_sistema p ON p.id = rp.permiso_id '
                'WHERE rp.rol_id = :r'), {'r': rol_id}).all()
        }

    def test_deja_el_rol_igual_a_la_matriz(self, app):
        modulo = TestMigracionDeSincronizacion._modulo()
        with app.app_context():
            # Logística tenía Almacén y Reportes, que la matriz le quita, y le
            # faltaban Requerimientos y el Dashboard.
            rol_id = self._sembrar('logistica', [
                'ot.view', 'warehouse.view', 'reports.view', 'reports.export',
                'messages.view', 'logistics.view',
            ])
            resumen = modulo.sincronizar(db.session.connection())

            final = self._grants(rol_id)
            assert final & MANAGED_PERMISSIONS == GRANTS['logistica'] & MANAGED_PERMISSIONS
            # Lo que la matriz no describe sobrevive intacto.
            assert 'logistics.view' in final
            # Y lo que sí describe y ya no corresponde, se fue.
            assert 'warehouse.view' not in final
            assert 'reports.view' not in final
            assert 'requirements.view' in final
            assert 'dashboard.view' in final
            assert resumen['logistica']['retirados']

    def test_es_idempotente(self, app):
        modulo = TestMigracionDeSincronizacion._modulo()
        with app.app_context():
            rol_id = self._sembrar('comercial', ['ot.view'])
            modulo.sincronizar(db.session.connection())
            primero = self._grants(rol_id)
            segunda = modulo.sincronizar(db.session.connection())
            assert self._grants(rol_id) == primero
            # Nada que cambiar en la segunda pasada.
            assert 'comercial' not in segunda

    def test_un_rol_que_no_existe_no_se_inventa(self, app):
        from sqlalchemy import text
        modulo = TestMigracionDeSincronizacion._modulo()
        with app.app_context():
            self._sembrar('comercial', ['ot.view'])
            modulo.sincronizar(db.session.connection())
            roles = {
                clave for (clave,) in db.session.connection().execute(
                    text('SELECT clave FROM roles_sistema')).all()
            }
            assert roles == {'comercial'}
