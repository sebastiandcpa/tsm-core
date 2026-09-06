"""Introspection helpers so pending migrations converge a drifted database.

Revisions 20260824_0015 .. 20260830_0025 were never recorded by Alembic in
production, while the retired runtime auto-repair created part of the objects
they describe.  The database therefore holds a hybrid of those revisions and
plain ``CREATE TABLE`` / ``ADD COLUMN`` would abort on duplicates.

These helpers let a migration ask what actually exists instead of assuming the
physical schema of its ``down_revision``.  They stay dialect-neutral: the
PostgreSQL catalogs answer authoritatively where available and the SQLAlchemy
inspector covers the SQLite path used by the test suite.
"""

import sqlalchemy as sa


def _is_postgres(bind):
    return bind.dialect.name == 'postgresql'


def has_table(bind, table):
    return sa.inspect(bind).has_table(table)


def has_column(bind, table, column):
    if not has_table(bind, table):
        return False
    return any(
        entry['name'] == column
        for entry in sa.inspect(bind).get_columns(table)
    )


def column_is_nullable(bind, table, column):
    """Return ``True`` only when the column exists and accepts NULL."""
    if not has_table(bind, table):
        return False
    for entry in sa.inspect(bind).get_columns(table):
        if entry['name'] == column:
            return bool(entry['nullable'])
    return False


def has_index(bind, table, index):
    """Index lookup by name, including indexes backing a constraint."""
    if _is_postgres(bind):
        return bool(bind.execute(
            sa.text(
                'SELECT 1 FROM pg_class c '
                'JOIN pg_namespace n ON n.oid = c.relnamespace '
                "WHERE c.relkind = 'i' AND n.nspname = current_schema() "
                'AND c.relname = :name'
            ),
            {'name': index},
        ).scalar())
    if not has_table(bind, table):
        return False
    return any(
        entry['name'] == index
        for entry in sa.inspect(bind).get_indexes(table)
    )


def has_constraint(bind, table, name):
    """Constraint lookup by name across check/unique/foreign/primary kinds."""
    if _is_postgres(bind):
        return bool(bind.execute(
            sa.text(
                'SELECT 1 FROM pg_constraint c '
                'JOIN pg_namespace n ON n.oid = c.connamespace '
                'WHERE n.nspname = current_schema() AND c.conname = :name'
            ),
            {'name': name},
        ).scalar())
    if not has_table(bind, table):
        return False
    inspector = sa.inspect(bind)
    collected = []
    for reader in (
        inspector.get_check_constraints,
        inspector.get_unique_constraints,
        inspector.get_foreign_keys,
    ):
        try:
            collected.extend(reader(table))
        except NotImplementedError:
            continue
    return any(entry.get('name') == name for entry in collected)


def has_view(bind, view):
    if _is_postgres(bind):
        return bool(bind.execute(
            sa.text(
                'SELECT 1 FROM pg_views '
                'WHERE schemaname = current_schema() AND viewname = :name'
            ),
            {'name': view},
        ).scalar())
    return view in sa.inspect(bind).get_view_names()


def has_trigger(bind, trigger):
    if not _is_postgres(bind):
        return False
    return bool(bind.execute(
        sa.text(
            'SELECT 1 FROM pg_trigger '
            'WHERE NOT tgisinternal AND tgname = :name'
        ),
        {'name': trigger},
    ).scalar())


def drop_constraint_if_exists(bind, op, table, name, type_):
    if has_constraint(bind, table, name):
        op.drop_constraint(name, table, type_=type_)
        return True
    return False


def drop_index_if_exists(bind, op, table, name):
    if has_index(bind, table, name):
        op.drop_index(name, table_name=table)
        return True
    return False
