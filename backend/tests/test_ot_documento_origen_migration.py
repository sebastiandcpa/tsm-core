"""Focused checks for migration 20260913_0045 category constraint handling."""

import importlib.util
from pathlib import Path

import pytest


MIGRATION_PATH = (
    Path(__file__).resolve().parents[1]
    / 'migrations'
    / 'versions'
    / '20260913_0045_ot_documento_origen.py'
)


@pytest.fixture()
def migration():
    spec = importlib.util.spec_from_file_location('migration_0045', MIGRATION_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class FakeInspector:
    def __init__(self, checks):
        self.checks = checks

    def get_check_constraints(self, table):
        assert table == 'documentos_seguimiento'
        return self.checks


class FakeOperation:
    def __init__(self):
        self.bind = object()
        self.dropped = []
        self.created = []

    def get_bind(self):
        return self.bind

    def drop_constraint(self, name, table, type_):
        self.dropped.append((name, table, type_))

    def create_check_constraint(self, name, table, expression):
        self.created.append((name, table, expression))


def reconcile(migration, monkeypatch, checks, allowed, previous):
    operation = FakeOperation()
    monkeypatch.setattr(migration, 'op', operation)
    monkeypatch.setattr(migration.sa, 'inspect', lambda bind: FakeInspector(checks))
    migration._replace_categoria_check(allowed, previous)
    return operation


@pytest.mark.parametrize(('name', 'expression'), [
    ('documentos_seguimiento_categoria_check', "CHECK (categoria IN ('planos', 'otros'))"),
    ('ck_documentos_seguimiento_categoria', "CHECK (categoria IN ('planos', 'otros'))"),
    (
        'constraint_generado_42',
        "CHECK (((categoria)::text = ANY ((ARRAY['planos'::character varying, "
        "'otros'::character varying])::text[])))",
    ),
])
def test_upgrade_replaces_every_legacy_category_check_name(
    migration, monkeypatch, name, expression,
):
    operation = reconcile(
        migration,
        monkeypatch,
        [{'name': name, 'sqltext': expression}],
        migration.CATEGORIAS_CON_ORIGEN,
        migration.CATEGORIAS_ANTERIORES,
    )

    assert operation.dropped == [(name, 'documentos_seguimiento', 'check')]
    assert operation.created == [(
        'ck_documentos_seguimiento_categoria',
        'documentos_seguimiento',
        "categoria IN ('origen', 'otros', 'planos')",
    )]


def test_upgrade_creates_category_check_when_the_old_one_is_absent(migration, monkeypatch):
    operation = reconcile(
        migration,
        monkeypatch,
        [{'name': 'ck_documentos_seguimiento_archivo', 'sqltext': 'drive_file_id IS NOT NULL'}],
        migration.CATEGORIAS_CON_ORIGEN,
        migration.CATEGORIAS_ANTERIORES,
    )

    assert operation.dropped == []
    assert operation.created[0][2] == "categoria IN ('origen', 'otros', 'planos')"


def test_upgrade_keeps_existing_equivalent_constraint_and_other_checks(migration, monkeypatch):
    operation = reconcile(
        migration,
        monkeypatch,
        [
            {'name': 'categoria_v2', 'sqltext': "categoria IN ('planos', 'otros', 'origen')"},
            {'name': 'ck_documentos_seguimiento_ot', 'sqltext': 'ot_id > 0'},
        ],
        migration.CATEGORIAS_CON_ORIGEN,
        migration.CATEGORIAS_ANTERIORES,
    )

    assert operation.dropped == []
    assert operation.created == []


def test_downgrade_restores_old_values_without_assuming_name(migration, monkeypatch):
    operation = reconcile(
        migration,
        monkeypatch,
        [{'name': 'categoria_v2', 'sqltext': "categoria IN ('planos', 'otros', 'origen')"}],
        migration.CATEGORIAS_ANTERIORES,
        migration.CATEGORIAS_CON_ORIGEN,
    )

    assert operation.dropped == [('categoria_v2', 'documentos_seguimiento', 'check')]
    assert operation.created[0][2] == "categoria IN ('otros', 'planos')"


def test_unrelated_categoria_check_is_not_removed(migration, monkeypatch):
    checks = [
        {'name': 'ck_documentos_seguimiento_estado', 'sqltext': "estado IN ('planos', 'otros')"},
        {'name': 'ck_documentos_seguimiento_categoria_activa', 'sqltext': "categoria IN ('planos', 'otros') AND activo = true"},
    ]
    operation = reconcile(
        migration,
        monkeypatch,
        checks,
        migration.CATEGORIAS_CON_ORIGEN,
        migration.CATEGORIAS_ANTERIORES,
    )

    assert operation.dropped == []
    assert operation.created[0][0] == 'ck_documentos_seguimiento_categoria'
