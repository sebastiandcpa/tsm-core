"""Retiro puntual de la OT 2025-0236 (revisión 20260911_0035).

La revisión borra una fila real, así que lo que se prueba es que no borre nada
que arrastre historial y que no toque ninguna otra OT.
"""

import importlib.util
from datetime import date
from pathlib import Path

import pytest

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import PackingList


RUTA = (Path(__file__).resolve().parent.parent
        / 'migrations' / 'versions' / '20260911_0035_retire_ot_2025_0236.py')


def _modulo():
    spec = importlib.util.spec_from_file_location('retiro_0034', RUTA)
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


retiro = _modulo()


def _crear(numero):
    orden = CatalogoOT(
        ot=numero, cliente='CONTRATA JOAO',
        fecha_iniciado=date(2025, 12, 22), estado='Terminado',
    )
    db.session.add(orden)
    db.session.commit()
    return orden.item


def test_la_revision_nombra_una_sola_ot():
    assert retiro.OT_NUMERO == '2025-0236'
    assert retiro.down_revision == '20260911_0034'
    fuente = RUTA.read_text(encoding='utf-8')
    # Nada de borrados por año: la revisión no puede llevarse 2025 entero.
    assert "LIKE '2025" not in fuente
    assert 'DELETE FROM catalogo_ot WHERE item = :item' in fuente


def test_detecta_el_historial_antes_de_borrar(app):
    with app.app_context():
        item = _crear('2025-0236')
        db.session.add(PackingList(ot_id=item, nombre='PL HISTORICA', orden=0))
        db.session.commit()

        encontradas = retiro.dependencias(db.session.connection(), item)
        assert encontradas.get('packing_lists') == 1

        with pytest.raises(RuntimeError, match='historial operativo'):
            retiro.retirar(db.session.connection())

        # La OT sigue ahí: la revisión se detuvo, no cascadeó.
        assert CatalogoOT.query.filter_by(ot='2025-0236').one_or_none() is not None


def test_retira_solo_esa_ot_cuando_no_arrastra_nada(app):
    with app.app_context():
        _crear('2025-0236')
        _crear('2025-0235')
        _crear('2026-0001')

        assert retiro.dependencias(db.session.connection(), 0) == {}
        retiro.retirar(db.session.connection())
        db.session.commit()

        assert CatalogoOT.query.filter_by(ot='2025-0236').one_or_none() is None
        # Las vecinas no se tocan: no es una limpieza de 2025.
        assert CatalogoOT.query.filter_by(ot='2025-0235').one_or_none() is not None
        assert CatalogoOT.query.filter_by(ot='2026-0001').one_or_none() is not None


def test_sobre_una_base_sin_esa_ot_no_hace_nada(app):
    with app.app_context():
        antes = CatalogoOT.query.count()
        retiro.retirar(db.session.connection())
        assert CatalogoOT.query.count() == antes


def test_el_retiro_no_se_deshace_en_silencio(app):
    with app.app_context():
        with pytest.raises(RuntimeError, match='no es reversible'):
            retiro.downgrade()
