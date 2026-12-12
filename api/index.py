"""Entrada da função Python na Vercel: a mesma aplicação FastAPI do modo local.

Na Vercel: SCHEDULER_ENABLED=false (rotinas vêm de /api/cron/*) e RUN_MIGRATIONS=false (migração roda à mão,
ver docs/plano-supabase-vercel.md). O front estático é servido pela própria Vercel a partir de frontend/dist.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.main import app  # noqa: E402,F401
