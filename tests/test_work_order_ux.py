from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return (ROOT / path).read_text(encoding='utf-8')


def test_catalog_uses_icon_primary_action_and_text_overflow_menu(client, login):
    login('editor')
    page = client.get('/catalogo-ot').get_data(as_text=True)

    assert 'work-order-action-button is-primary' in page
    assert 'data-tooltip="Ver OT"' in page
    assert '#eye' in page
    assert 'Abrir producci' in page
    assert 'Abrir almac' in page
    assert 'Seguimiento integral' in page
    assert 'Editar OT' in page
    assert 'ot-actions-grid' not in page
    assert 'Archivar OT' in read('templates/components/work_order_actions.html')


def test_viewer_does_not_receive_lifecycle_mutations(client, login):
    login('viewer')
    page = client.get('/catalogo-ot').get_data(as_text=True)

    assert 'data-tooltip="Ver OT"' in page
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
    assert 'Informes por orden de trabajo' in page
    assert 'Reporte fotogr' in page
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


def test_sidebar_uses_compact_domain_accordions_without_integral_module():
    navigation = read('templates/_mes_navigation.html')
    script = read('static/js/base.js')
    styles = read('static/css/base.css')

    assert 'data-sidebar-group="production"' in navigation
    assert 'data-sidebar-group="warehouse"' in navigation
    assert 'sidebar-group-link' in navigation
    assert 'Seguimiento integral' not in navigation
    assert 'setDesktopSidebarCollapsed(false)' in script
    assert '--sidebar-duration: 260ms' in styles
    assert '--sidebar-ease: cubic-bezier(.22, 1, .36, 1)' in styles
    assert 'grid-template-columns: 22px minmax(0, 1fr) 18px' in styles
    assert '.sidebar-collapsed .sidebar-group.is-open .sidebar-group-items' in styles
    assert "event.propertyName !== 'width'" in script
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

    assert 'aria-label="Ver OT' in component
    assert 'data-tooltip="Más acciones"' in component
    assert "target.addEventListener('focus'" in script
    assert '}, 300);' in script
    assert '.app-tooltip' in styles
