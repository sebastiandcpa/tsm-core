from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return (ROOT / path).read_text(encoding='utf-8')


def test_catalog_uses_ot_link_and_text_overflow_menu(client, login):
    login('editor')
    page = client.get('/catalogo-ot').get_data(as_text=True)

    assert 'class="tsm-ot-link"' in page
    assert 'data-tooltip="Ver OT"' not in page
    assert '#eye' not in page
    assert 'Abrir producci' in page
    assert 'Abrir almac' in page
    assert 'Seguimiento integral' in page
    assert 'Editar OT' in page
    assert 'ot-actions-grid' not in page
    assert 'Archivar OT' in read('templates/components/work_order_actions.html')


def test_viewer_does_not_receive_lifecycle_mutations(client, login):
    login('viewer')
    page = client.get('/catalogo-ot').get_data(as_text=True)

    assert 'class="tsm-ot-link"' in page
    assert 'Editar OT' not in page
    assert 'Archivar OT' not in page


def test_semantic_work_order_entry_renders_integral_summary(
    client, login, ids
):
    login('viewer')
    response = client.get(f"/ordenes/{ids['ot']}")
    page = response.get_data(as_text=True)

    assert response.status_code == 200
    assert 'Resumen operativo' in page
    assert 'Avance producci' in page
    assert 'Avance almac' in page
    assert '/seguimiento/ot/2026-TEST' in page


def test_reports_have_real_module_entry_and_existing_generator(client, login):
    login('editor')
    response = client.get('/mes/reportes')
    page = response.get_data(as_text=True)

    assert response.status_code == 200
    assert 'Órdenes con reportes' in page
    assert 'Fotogr' in page
    assert '/reporte/seleccionar/' in page


def test_production_no_longer_owns_report_menu():
    production = read('templates/produccion.html')

    assert 'production-report-menu' not in production
    assert "module_key='reportes'" not in production
    assert "lucide_icon('activity')" in production


def test_production_exposes_review_before_packing_list_import():
    production = read('templates/produccion.html')
    script = read('static/js/produccion.js')

    assert 'Importar Packing List' in production
    assert 'packing-import-review' in production
    assert 'Confirmar carga' in production
    assert 'confirmarVistaPreviaImportacion' in script
    assert "renderPackingImportPreview({" in script
    assert "fetch('/api/produccion/importar'" in script


def test_warehouse_uses_compact_domain_columns_and_real_detail_tabs():
    warehouse = read('templates/almacen.html')

    assert 'Cliente / estructura' in warehouse
    assert 'Avance producción' in warehouse
    assert 'Avance almacén' in warehouse
    assert 'Requerimientos' in warehouse
    assert 'data-warehouse-tab="summary"' in warehouse
    assert 'data-warehouse-tab="requirements"' in warehouse


def test_top_navigation_uses_compact_domain_dropdowns_without_future_modules():
    navigation = read('templates/_mes_navigation.html')
    script = read('static/js/base.js')
    styles = read('static/css/base.css')

    assert 'data-app-dropdown' in navigation
    assert '<span>Producción</span>' in navigation
    assert '>Almacén</a>' in navigation
    assert 'Seguimiento integral' not in navigation
    assert 'initializeTopNavigation' in script
    assert 'setMobileNavigation' in script
    assert '--tsm-topbar-height: 3.25rem' in styles
    assert '.app-nav-popover' in styles
    assert '.app-primary-nav' in styles
    assert 'transition: all' not in styles


def test_warehouse_uses_same_shared_action_component():
    warehouse = read('templates/almacen.html')
    component = read('templates/components/work_order_actions.html')
    styles = read('static/css/mes.css')

    assert 'warehouse_actions(order)' in warehouse
    assert 'Abrir almac' in component
    assert 'Mensajes de la OT' in component
    assert '.warehouse-catalog-mobile { display: none;' in styles
    assert '.warehouse-catalog-mobile { display: flex; }' in styles


def test_navigation_uses_local_lucide_sprite_without_bootstrap_icons():
    base = read('templates/base.html')
    navigation = read('templates/_mes_navigation.html')
    icons = read('templates/components/icons.html')
    sprite = read('static/icons/lucide-sprite.svg')

    assert 'bootstrap-icons' not in base
    assert 'bi bi-' not in navigation
    assert 'lucide-sprite.svg' in icons
    assert '<symbol id="layout-dashboard"' in sprite
    assert '<symbol id="factory"' in sprite
    assert '<symbol id="warehouse"' in sprite


def test_reusable_action_tooltips_are_keyboard_accessible():
    component = read('templates/components/work_order_actions.html')
    script = read('static/js/base.js')
    styles = read('static/css/base.css')

    assert 'aria-label="Más acciones para' in component
    assert 'data-tooltip="Más acciones"' in component
    assert "target.addEventListener('focus'" in script
    assert '}, 250);' in script
    assert '.app-tooltip' in styles


def test_production_global_routes_have_distinct_operational_purposes(client, login):
    login('editor')
    execution = client.get('/produccion')
    tracking = client.get('/produccion/seguimiento')

    assert execution.status_code == 200
    assert tracking.status_code == 200
    assert 'Cola de fabricación' in execution.get_data(as_text=True)
    assert 'Selecciona una orden para continuar su fabricación.' in execution.get_data(as_text=True)
    assert 'Prioridades operativas' in tracking.get_data(as_text=True)
    assert 'Supervisa prioridades, fechas y avance transversal' in tracking.get_data(as_text=True)


def test_system_wide_operational_navigation_and_table_contracts():
    navigation = read('templates/_mes_navigation.html')
    base = read('templates/base.html')
    action_component = read('templates/components/work_order_actions.html')
    scoped_templates = [
        read('templates/catalogo_ot.html'),
        read('templates/production_execution.html'),
        read('templates/production_tracking.html'),
        read('templates/almacen.html'),
        read('templates/reportes.html'),
    ]

    assert '>Panel<' not in navigation
    assert '>Ejecución<' in navigation
    assert "url_for('mes_bp.production_execution')" in navigation
    assert "url_for('mes_bp.production_tracking')" in navigation
    assert 'app-sidebar' not in base
    assert "lucide_icon('eye')" not in action_component

    for template in scoped_templates:
        assert '<th>Acciones</th>' not in template
        assert '<th>ACCIONES</th>' not in template
        assert "lucide_icon('eye')" not in template

    for template_path in (
        'templates/catalogo_ot.html',
        'templates/production_execution.html',
        'templates/almacen.html',
        'templates/reportes.html',
    ):
        template = read(template_path)
        assert 'tsm-data-table' in template
        assert '<colgroup>' in template
