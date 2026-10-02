"""Protect the audit history in PostgreSQL, not only in the ORM.

Revision ID: 20261002_0083
Revises: 20261001_0082

``eventos_produccion`` is append-only through a trigger since 20260830_0024.
``eventos_auditoria`` —reprogramming, closures, priority, scope, user
administration and requirements— only had an ORM guard, so a direct or bulk
``UPDATE``/``DELETE`` from the application role erased history silently.

The one update PostgreSQL itself performs is kept: ``ot_id`` and
``usuario_id`` are ``ON DELETE SET NULL``. Deleting a typo account or a work
order nulls the reference and the row keeps ``actor_nombre`` and the rest of
its content; any other change is rejected.

Exceptional retention or repair is a DBA procedure (docs/operations/AUDIT_HISTORY.md):
``ALTER TABLE eventos_auditoria DISABLE TRIGGER trg_eventos_auditoria_append_only``
inside a reviewed transaction. This migration adds no column and changes no
row; SQLite (the test suite) has no trigger and relies on the ORM guard.
"""

from alembic import op

from utils.migration_introspection import has_table, has_trigger


revision = '20261002_0083'
down_revision = '20261001_0082'
branch_labels = None
depends_on = None

TRIGGER = 'trg_eventos_auditoria_append_only'


def upgrade():
    bind = op.get_bind()
    if bind.dialect.name != 'postgresql' or not has_table(bind, 'eventos_auditoria'):
        return
    op.execute("""
        CREATE OR REPLACE FUNCTION tsm_guard_append_only_audit_event()
        RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF TG_OP = 'UPDATE'
               AND (NEW.ot_id IS NOT DISTINCT FROM OLD.ot_id OR NEW.ot_id IS NULL)
               AND (NEW.usuario_id IS NOT DISTINCT FROM OLD.usuario_id OR NEW.usuario_id IS NULL)
               AND (to_jsonb(NEW) - 'ot_id' - 'usuario_id')
                   = (to_jsonb(OLD) - 'ot_id' - 'usuario_id')
            THEN
                RETURN NEW;
            END IF;
            RAISE EXCEPTION 'audit events are append-only';
        END;
        $$;
    """)
    if not has_trigger(bind, TRIGGER):
        op.execute(f"""
            CREATE TRIGGER {TRIGGER}
            BEFORE UPDATE OR DELETE ON eventos_auditoria
            FOR EACH ROW EXECUTE FUNCTION tsm_guard_append_only_audit_event();
        """)


def downgrade():
    bind = op.get_bind()
    if bind.dialect.name != 'postgresql':
        return
    op.execute(f'DROP TRIGGER IF EXISTS {TRIGGER} ON eventos_auditoria')
    op.execute('DROP FUNCTION IF EXISTS tsm_guard_append_only_audit_event()')
