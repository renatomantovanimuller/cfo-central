"""Life OS: agenda, tarefas e rotinas, pessoas. Tudo que não é dinheiro, mas organiza o dia.

Fonte única no próprio app (o usuário digita ou pede ao Claude pelo MCP); a tela Hoje e o resumo diário leem daqui.
"""
from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.session import Base
from app.utils.time import utcnow

AREAS = ("pessoal", "casa", "trabalho", "saude", "financas", "familia", "estudos")
RECURRENCES = ("none", "daily", "weekly", "monthly", "yearly")


class Person(Base):
    """Gente que importa: aniversários e lembretes. Prioridade alta (família) avisa na véspera."""
    __tablename__ = "people"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120))
    relation: Mapped[str | None] = mapped_column(String(40))  # família, amigo, trabalho…
    birthday: Mapped[date | None] = mapped_column(Date)  # o ano é opcional: 1900 = ano desconhecido
    priority: Mapped[str] = mapped_column(String(10), default="normal")  # alta | normal
    notes: Mapped[str | None] = mapped_column(Text)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AgendaEvent(Base):
    """Compromisso da agenda. Com recorrência, a ocorrência é calculada (nunca gravada uma a uma)."""
    __tablename__ = "agenda_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(200))
    start_date: Mapped[date] = mapped_column(Date, index=True)
    start_time: Mapped[str | None] = mapped_column(String(5))  # "HH:MM"; vazio = dia inteiro
    end_time: Mapped[str | None] = mapped_column(String(5))
    location: Mapped[str | None] = mapped_column(String(200))
    notes: Mapped[str | None] = mapped_column(Text)
    area: Mapped[str] = mapped_column(String(20), default="pessoal")
    recurrence: Mapped[str] = mapped_column(String(10), default="none")
    interval: Mapped[int] = mapped_column(Integer, default=1)
    until: Mapped[date | None] = mapped_column(Date)
    remind_minutes: Mapped[int | None] = mapped_column(Integer)
    source: Mapped[str] = mapped_column(String(20), default="manual")  # manual | assistente
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class LifeTask(Base):
    """Tarefa pontual ou rotina recorrente (lavar roupa a cada 4 dias, conta de luz todo dia 10)."""
    __tablename__ = "life_tasks"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(200))
    notes: Mapped[str | None] = mapped_column(Text)
    area: Mapped[str] = mapped_column(String(20), default="pessoal")
    priority: Mapped[int] = mapped_column(Integer, default=2)  # 1 alta · 2 normal · 3 baixa
    due_date: Mapped[date | None] = mapped_column(Date, index=True)
    recurrence: Mapped[str] = mapped_column(String(10), default="none")
    interval: Mapped[int] = mapped_column(Integer, default=1)
    xp: Mapped[int] = mapped_column(Integer, default=10)
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # só tarefas pontuais
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    source: Mapped[str] = mapped_column(String(20), default="manual")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class TaskCompletion(Base):
    """Histórico de conclusões: sequência de rotinas e XP do dia."""
    __tablename__ = "task_completions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("life_tasks.id", ondelete="CASCADE"), index=True)
    day: Mapped[date] = mapped_column(Date, index=True)
    done_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
