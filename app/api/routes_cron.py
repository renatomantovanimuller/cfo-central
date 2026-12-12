"""Rotinas agendadas em modo nuvem (sem processo sempre ligado para o APScheduler).

Quem chama: Vercel Cron (plano gratuito: uma vez por dia) e, para a sincronização a cada 4 h, pg_cron + pg_net no
próprio Supabase. Ambos mandam `Authorization: Bearer CRON_SECRET`. Tudo roda dentro da requisição (função
serverless não mantém thread viva depois da resposta).
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from app.auth.access import bearer_ok
from app.config.settings import get_settings
from app.services.pipeline import pipeline

router = APIRouter(prefix="/api/cron", include_in_schema=False)


def _auth(request: Request) -> None:
    if not bearer_ok(request, get_settings().cron_secret):
        raise HTTPException(status_code=401, detail="cron sem credencial")


def _run(job: str) -> dict:
    from app.main import _alerts_job
    if job == "sync":
        return {"sync": pipeline.sync("cron")}
    if job == "market":
        return {"market": pipeline.market("cron"), "rebuild": pipeline.rebuild_now("market")}
    if job == "alerts":
        _alerts_job()
        return {"alerts": "ok"}
    if job == "daily":  # uma chamada só para o plano gratuito da Vercel (1 cron por dia)
        out = _run("sync")
        out.update(_run("market"))
        out.update(_run("alerts"))
        return out
    raise HTTPException(status_code=404, detail="rotina desconhecida")


# Vercel Cron chama com GET; pg_net pode usar POST
@router.get("/{job}")
@router.post("/{job}")
def cron(job: str, request: Request) -> dict:
    _auth(request)
    res = _run(job)
    return {"ok": True, "job": job, "resumo": {k: (v if not isinstance(v, dict) else
                                                   {x: y for x, y in v.items() if not isinstance(y, (list, dict))})
                                               for k, v in res.items()}}
