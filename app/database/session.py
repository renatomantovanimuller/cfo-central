from __future__ import annotations

from contextlib import contextmanager
from typing import Iterator

from sqlalchemy import JSON, create_engine, event
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config.settings import get_settings

# JSONB no Postgres, JSON genérico em outros bancos (testes/SQLite)
JSONType = JSON().with_variant(JSONB(), "postgresql")


class Base(DeclarativeBase):
    pass


_engine: Engine | None = None
_factory: sessionmaker[Session] | None = None


def pooler_kwargs(url: str) -> dict:
    """Supabase: o pooler em modo transação (porta 6543) não guarda prepared statements entre transações e cada
    função serverless é efêmera, então nada de pool local. Host do Supabase sempre com TLS."""
    out: dict = {}
    if url.startswith("sqlite"):
        return out
    connect: dict = {}
    if ":6543" in url or "pgbouncer=true" in url:
        from sqlalchemy.pool import NullPool
        out["poolclass"] = NullPool
        connect["prepare_threshold"] = None
    if ("supabase.co" in url or "supabase.com" in url) and "sslmode=" not in url:
        connect["sslmode"] = "require"
    if connect:
        out["connect_args"] = connect
    return out


def get_engine(url: str | None = None) -> Engine:
    global _engine, _factory
    if _engine is None or url:
        url = url or get_settings().database_url
        kwargs = {"pool_pre_ping": True, "future": True}
        if url.startswith("sqlite:///") and not url.startswith("sqlite:///:memory:"):
            from pathlib import Path
            Path(url.replace("sqlite:///", "", 1)).parent.mkdir(parents=True, exist_ok=True)
        if url.startswith("sqlite"):
            kwargs["connect_args"] = {"check_same_thread": False, "timeout": 30}
        kwargs.update(pooler_kwargs(url))
        _engine = create_engine(url, **kwargs)
        if url.startswith("sqlite"):
            @event.listens_for(_engine, "connect")
            def _fk_on(dbapi_conn, _):  # noqa: ANN001
                dbapi_conn.execute("PRAGMA foreign_keys=ON")
                dbapi_conn.execute("PRAGMA journal_mode=WAL")
        _factory = sessionmaker(bind=_engine, expire_on_commit=False, future=True)
    return _engine


def session_factory() -> sessionmaker[Session]:
    if _factory is None:
        get_engine()
    assert _factory is not None
    return _factory


@contextmanager
def session_scope() -> Iterator[Session]:
    s = session_factory()()
    try:
        yield s
        s.commit()
    except Exception:
        s.rollback()
        raise
    finally:
        s.close()


def get_db() -> Iterator[Session]:
    """Dependência FastAPI."""
    s = session_factory()()
    try:
        yield s
        s.commit()
    except Exception:
        s.rollback()
        raise
    finally:
        s.close()
