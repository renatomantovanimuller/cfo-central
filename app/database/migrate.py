"""Aplica o schema: Alembic (upgrade head) no Postgres; create_all em SQLite (dev/testes)."""
from __future__ import annotations

import logging
from pathlib import Path

from app.config.settings import get_settings
from app.database.session import Base, get_engine, session_scope

ROOT = Path(__file__).resolve().parents[2]
log = logging.getLogger(__name__)


def migrate() -> None:
    import app.models  # noqa: F401 — registra tabelas

    url = get_settings().database_url
    engine = get_engine()
    if url.startswith("sqlite") or not (ROOT / "alembic.ini").exists():
        Base.metadata.create_all(engine)
    else:
        from alembic import command
        from alembic.config import Config

        cfg = Config(str(ROOT / "alembic.ini"))
        cfg.attributes["configure_logger"] = False
        cfg.set_main_option("script_location", str(ROOT / "migrations"))
        cfg.set_main_option("sqlalchemy.url", url.replace("%", "%%"))
        command.upgrade(cfg, "head")
        harden(engine)
    from app.categorization.chart import seed_chart
    with session_scope() as s:
        seed_chart(s)


HARDEN_SQL = """
DO $$
DECLARE r record;
BEGIN
  -- toda tabela do schema public com RLS ligado e sem política: a API REST do Supabase (anon/authenticated)
  -- não lê nem escreve nada. O app conecta com o papel dono das tabelas, que não é afetado pelo RLS.
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.relname);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated';
    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated';
    EXECUTE 'REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated';
  END IF;
END $$;
"""


def harden(engine) -> None:
    """Idempotente; só Postgres. Roda depois de cada migração para cobrir também tabelas novas."""
    if engine.dialect.name != "postgresql":
        return
    from sqlalchemy import text
    with engine.begin() as c:
        c.execute(text(HARDEN_SQL))
