"""Cloudflare Access como porta de entrada (modo nuvem).

O Access fica na frente do domínio e só deixa passar o e-mail do dono. Mesmo assim o app confere o JWT que o
Access injeta em `Cf-Access-Jwt-Assertion` (assinatura pelas chaves públicas do time, audiência e validade),
para que um acesso direto ao endereço da Vercel, sem passar pelo Access, seja recusado.

Caminhos que não passam pelo Access (chamadas de máquina) têm credencial própria:
- /api/cron/*  → Authorization: Bearer CRON_SECRET (Vercel Cron, pg_cron)
- /mcp         → Authorization: Bearer MCP_TOKEN (Claude)
- /api/webhooks/pluggy → validado pela rota do webhook
"""
from __future__ import annotations

import hmac
import logging
import time

import jwt
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.config.settings import get_settings

log = logging.getLogger(__name__)
HEADER = "Cf-Access-Jwt-Assertion"
MACHINE_PREFIXES = ("/api/cron/", "/mcp", "/api/webhooks/")
_jwks: dict = {"client": None, "domain": None}


def _client(domain: str) -> jwt.PyJWKClient:
    if _jwks["client"] is None or _jwks["domain"] != domain:
        _jwks.update(client=jwt.PyJWKClient(f"https://{domain}/cdn-cgi/access/certs", cache_keys=True, lifespan=3600),
                     domain=domain)
    return _jwks["client"]


def verify_access_jwt(token: str, key=None) -> dict:
    """Devolve as claims ou levanta jwt.PyJWTError. `key` só em testes."""
    st = get_settings()
    signing = key if key is not None else _client(st.cf_access_team_domain).get_signing_key_from_jwt(token).key
    claims = jwt.decode(token, signing, algorithms=["RS256"], audience=st.cf_access_aud,
                        issuer=f"https://{st.cf_access_team_domain}", options={"require": ["exp", "iat", "aud"]})
    allowed = {e.strip().lower() for e in st.cf_access_emails.split(",") if e.strip()}
    if allowed and str(claims.get("email", "")).lower() not in allowed:
        raise jwt.InvalidTokenError("e-mail fora da lista")
    return claims


def bearer_ok(request: Request, secret: str) -> bool:
    auth = request.headers.get("authorization", "")
    return bool(secret) and auth.startswith("Bearer ") and hmac.compare_digest(auth[7:].strip(), secret)


class AccessGuard(BaseHTTPMiddleware):
    """Ativo só com CF_ACCESS_TEAM_DOMAIN e CF_ACCESS_AUD. Sem JWT válido: 403 antes de qualquer rota."""

    async def dispatch(self, request: Request, call_next):
        st = get_settings()
        path = request.url.path
        if not st.access_enabled or path.startswith(MACHINE_PREFIXES):
            return await call_next(request)
        token = request.headers.get(HEADER) or request.cookies.get("CF_Authorization")
        if not token:
            return JSONResponse({"detail": "acesso só pelo Cloudflare Access"}, status_code=403)
        try:
            claims = verify_access_jwt(token)
        except jwt.PyJWTError as e:
            log.warning("JWT do Access recusado: %s", e)
            return JSONResponse({"detail": "acesso só pelo Cloudflare Access"}, status_code=403)
        request.state.access_email = claims.get("email")
        request.state.access_checked_at = time.time()
        return await call_next(request)
