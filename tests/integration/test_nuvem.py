"""Modo nuvem: Cloudflare Access, rotinas por cron, MCP por HTTP e conexão com o pooler do Supabase."""
import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient

TEAM = "time-teste.cloudflareaccess.com"
AUD = "aud-teste"
MCP_TOKEN = "m" * 40


@pytest.fixture()
def cloud(db_reset, monkeypatch):
    from app.config.settings import get_settings
    monkeypatch.setenv("CF_ACCESS_TEAM_DOMAIN", TEAM)
    monkeypatch.setenv("CF_ACCESS_AUD", AUD)
    monkeypatch.setenv("CF_ACCESS_EMAILS", "dono@exemplo.com")
    monkeypatch.setenv("CRON_SECRET", "segredo-do-cron")
    monkeypatch.setenv("MCP_TOKEN", MCP_TOKEN)
    get_settings.cache_clear()
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    from app.auth import access
    monkeypatch.setattr(access, "_client", lambda domain: type("K", (), {
        "get_signing_key_from_jwt": staticmethod(lambda tok: type("S", (), {"key": key.public_key()})())})())
    from app.main import create_app
    with TestClient(create_app()) as c:
        yield c, key
    get_settings.cache_clear()


def _jwt(key, email="dono@exemplo.com", aud=AUD, exp=600):
    now = int(time.time())
    return jwt.encode({"aud": [aud], "email": email, "iss": f"https://{TEAM}", "iat": now, "exp": now + exp},
                      key, algorithm="RS256")


def test_access_guard_requires_valid_jwt(cloud):
    c, key = cloud
    assert c.get("/api/auth/status").status_code == 403  # direto na Vercel, sem passar pelo Access
    assert c.get("/api/auth/status", headers={"Cf-Access-Jwt-Assertion": _jwt(key, aud="outra")}).status_code == 403
    assert c.get("/api/auth/status", headers={"Cf-Access-Jwt-Assertion": _jwt(key, email="x@y.com")}).status_code == 403
    assert c.get("/api/auth/status", headers={"Cf-Access-Jwt-Assertion": _jwt(key, exp=-10)}).status_code == 403
    other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    assert c.get("/api/auth/status", headers={"Cf-Access-Jwt-Assertion": _jwt(other)}).status_code == 403
    ok = c.get("/api/auth/status", headers={"Cf-Access-Jwt-Assertion": _jwt(key)})
    assert ok.status_code != 403
    # passar pelo Access não dispensa a sessão do app: rota protegida continua pedindo login
    assert c.get("/api/life/tasks", headers={"Cf-Access-Jwt-Assertion": _jwt(key)}).status_code == 401


def test_cron_needs_its_own_secret(cloud, monkeypatch):
    c, _ = cloud
    assert c.get("/api/cron/alerts").status_code == 401
    assert c.get("/api/cron/alerts", headers={"Authorization": "Bearer errado"}).status_code == 401
    import app.main as M
    monkeypatch.setattr(M, "_alerts_job", lambda: None)
    r = c.get("/api/cron/alerts", headers={"Authorization": "Bearer segredo-do-cron"})
    assert r.status_code == 200 and r.json()["ok"]
    assert c.post("/api/cron/nada", headers={"Authorization": "Bearer segredo-do-cron"}).status_code == 404


def test_mcp_http_needs_token_and_hides_sql(cloud):
    c, _ = cloud
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}}
    hdr = {"Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
    assert c.post("/mcp/", json=body, headers=hdr).status_code == 401
    r = c.post("/mcp/", json=body, headers={**hdr, "Authorization": f"Bearer {MCP_TOKEN}"})
    assert r.status_code == 200, r.text
    names = {t["name"] for t in r.json()["result"]["tools"]}
    assert "resumo_compacto" in names and "adicionar_tarefa" in names
    assert "consulta_sql" not in names and "esquema" not in names


def test_pooler_kwargs():
    from app.database.session import pooler_kwargs
    k = pooler_kwargs("postgresql+psycopg://u:p@aws-0-sa-east-1.pooler.supabase.com:6543/postgres")
    assert k["poolclass"].__name__ == "NullPool"
    assert k["connect_args"] == {"prepare_threshold": None, "sslmode": "require"}
    assert pooler_kwargs("postgresql+psycopg://cfo:cfo@localhost:5432/cfo") == {}
    assert pooler_kwargs("sqlite:///x.db") == {}


def test_resumo_compacto_is_small(synced):
    import json

    from app.assistant import mcp_server as M
    out = M.resumo_compacto()
    assert set(out) >= {"dinheiro", "agenda_hoje", "tarefas", "vencimentos_7d"}
    assert len(json.dumps(out, ensure_ascii=False)) < len(json.dumps(M.hoje(), ensure_ascii=False)) / 4
