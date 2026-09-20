"""El que ya estaba escrito en corto es la misma persona del Excel."""

import importlib.util
import pathlib
import types

SCRIPT = (
    pathlib.Path(__file__).resolve().parents[1]
    / 'scripts' / 'load_production_personnel.py'
)
_spec = importlib.util.spec_from_file_location('load_personnel', SCRIPT)
loader = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(loader)


def _excel(codigo, nombre):
    return {'codigo': codigo, 'nombre': nombre,
            'clave': loader.personnel_key(nombre)}


def _stored(identifier, nombre, codigo=None):
    return types.SimpleNamespace(
        id=identifier, nombre=nombre,
        nombre_clave=loader.personnel_key(nombre),
        codigo_trabajador=codigo,
    )


EXCEL = [
    _excel('002', 'Rubina Reynoso, Nilton Aquiles'),
    _excel('004', 'Rincon Ramírez, Giovanni José'),
    _excel('053', 'Curitima Murayari, Jorge Miguel'),
    _excel('105', 'Curitima Murayari Jorge Miguel'),
    _excel('131', 'Capcha Rojas, Genaro Vicente'),
]


def test_el_nombre_corto_encuentra_su_fila_del_excel():
    stored = {5: _stored(5, 'Nilton Rubina'), 14: _stored(14, 'Genaro Capcha')}
    matched, ambiguous = loader.match_short_names(EXCEL, stored)
    assert matched['002'].id == 5
    assert matched['131'].id == 14
    assert ambiguous == {}


def test_los_acentos_no_impiden_el_encuentro():
    stored = {6: _stored(6, 'Giovanni Rincon')}
    matched, _ = loader.match_short_names(EXCEL, stored)
    assert matched['004'].id == 6


def test_cuando_encaja_en_dos_no_se_elige_a_ninguno():
    # El mismo Curitima está dos veces en el Excel; escoger uno mezclaría dos
    # historias, así que queda en duda y nadie lo toca.
    stored = {13: _stored(13, 'Jorge Curitima')}
    matched, ambiguous = loader.match_short_names(EXCEL, stored)
    assert matched == {}
    assert ambiguous[13][1] == ['053', '105']


def test_quien_ya_tiene_codigo_no_se_vuelve_a_emparejar():
    stored = {5: _stored(5, 'Nilton Rubina', codigo='002')}
    matched, ambiguous = loader.match_short_names(EXCEL, stored)
    assert matched == {} and ambiguous == {}


def test_una_coma_de_diferencia_no_crea_dos_personas():
    # El Excel trae al mismo Curitima dos veces; se conserva la fila vigente.
    filas = [
        dict(_excel('053', 'Curitima Murayari, Jorge Miguel'), activo=False),
        dict(_excel('105', 'Curitima Murayari Jorge Miguel'), activo=True),
        dict(_excel('124', 'Zuta Vilca, Edinson'), activo=True),
        dict(_excel('125', 'Zuta Vilca, Juan Carlos'), activo=True),
    ]
    kept, skipped = loader.resolve_collisions(filas)
    assert [row['codigo'] for row in kept] == ['105', '124', '125']
    assert [row['codigo'] for row in skipped] == ['053']


def test_resuelto_el_duplicado_el_nombre_corto_ya_no_queda_en_duda():
    filas = [
        dict(_excel('053', 'Curitima Murayari, Jorge Miguel'), activo=False),
        dict(_excel('105', 'Curitima Murayari Jorge Miguel'), activo=True),
    ]
    kept, _ = loader.resolve_collisions(filas)
    matched, ambiguous = loader.match_short_names(
        kept, {13: _stored(13, 'Jorge Curitima')}
    )
    assert matched['105'].id == 13
    assert ambiguous == {}


def test_un_nombre_ajeno_no_se_parece_a_nadie():
    stored = {99: _stored(99, 'Persona Inexistente')}
    matched, ambiguous = loader.match_short_names(EXCEL, stored)
    assert matched == {} and ambiguous == {}
