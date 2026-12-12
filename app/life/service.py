"""Regras do Life OS: recorrência, agenda unificada, tarefas e rotinas, aniversários.

A agenda junta quatro fontes numa linha do tempo só:
- compromissos (AgendaEvent), com recorrência calculada na hora;
- aniversários (Person);
- vencimentos do dinheiro (faturas de cartão e contas fixas detectadas pelo razão);
- tarefas com data.
"""
from __future__ import annotations

import calendar
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.life import AREAS, RECURRENCES, AgendaEvent, LifeTask, Person, TaskCompletion
from app.utils.time import today_brt, utcnow

UNKNOWN_YEAR = 1900
MAX_RANGE_DAYS = 400


# ---------------------------------------------------------------- recorrência

def add_months(d: date, n: int, day: int | None = None) -> date:
    """Soma meses mantendo o dia original quando possível (31/jan + 1 mês = 28 ou 29/fev)."""
    m = d.month - 1 + n
    y, m = d.year + m // 12, m % 12 + 1
    return date(y, m, min(day or d.day, calendar.monthrange(y, m)[1]))


def step(d: date, recurrence: str, interval: int, anchor: date) -> date:
    k = max(1, interval or 1)
    if recurrence == "daily":
        return d + timedelta(days=k)
    if recurrence == "weekly":
        return d + timedelta(weeks=k)
    if recurrence == "monthly":
        return add_months(d, k, anchor.day)
    if recurrence == "yearly":
        return add_months(d, 12 * k, anchor.day)
    raise ValueError(recurrence)


def occurrences(start: date, recurrence: str, interval: int, a: date, b: date, until: date | None = None) -> list[date]:
    """Datas de uma série dentro de [a, b]."""
    if recurrence not in RECURRENCES:
        raise ValueError(recurrence)
    last = min(b, until) if until else b
    if recurrence == "none":
        return [start] if a <= start <= last else []
    out: list[date] = []
    d = start
    # pula direto para perto de `a` nas séries diárias/semanais (evita iterar anos de histórico)
    if recurrence in ("daily", "weekly") and d < a:
        unit = (interval or 1) * (7 if recurrence == "weekly" else 1)
        d = d + timedelta(days=((a - d).days // unit) * unit)
    n = 0
    while d <= last and n < 5000:
        if d >= a:
            out.append(d)
        d = step(d, recurrence, interval, start)
        n += 1
    return out


def next_birthday(bday: date, today: date) -> date:
    for y in (today.year, today.year + 1):
        day = min(bday.day, calendar.monthrange(y, bday.month)[1])
        d = date(y, bday.month, day)
        if d >= today:
            return d
    raise AssertionError


def age_on(bday: date, d: date) -> int | None:
    return None if bday.year <= UNKNOWN_YEAR else d.year - bday.year


# ---------------------------------------------------------------- serialização

def event_dict(e: AgendaEvent) -> dict:
    return {"id": e.id, "titulo": e.title, "data": e.start_date, "hora": e.start_time, "hora_fim": e.end_time,
            "local": e.location, "notas": e.notes, "area": e.area, "recorrencia": e.recurrence,
            "intervalo": e.interval, "ate": e.until, "lembrete_min": e.remind_minutes, "origem": e.source}


def task_dict(t: LifeTask, today: date, done_today: set[int] | None = None) -> dict:
    status = "feita" if t.done_at else (
        "atrasada" if t.due_date and t.due_date < today else
        "hoje" if t.due_date == today else "proxima" if t.due_date else "sem_data")
    return {"id": t.id, "titulo": t.title, "notas": t.notes, "area": t.area, "prioridade": t.priority,
            "data": t.due_date, "recorrencia": t.recurrence, "intervalo": t.interval, "xp": t.xp,
            "rotina": t.recurrence != "none", "status": status, "feita_em": t.done_at,
            "feita_hoje": bool(done_today and t.id in done_today), "origem": t.source}


def person_dict(p: Person, today: date) -> dict:
    nb = next_birthday(p.birthday, today) if p.birthday else None
    return {"id": p.id, "nome": p.name, "relacao": p.relation, "aniversario": p.birthday,
            "ano_conhecido": bool(p.birthday and p.birthday.year > UNKNOWN_YEAR), "prioridade": p.priority,
            "notas": p.notes, "proximo_aniversario": nb, "dias_para_aniversario": (nb - today).days if nb else None,
            "fara_anos": age_on(p.birthday, nb) if nb else None}


# ---------------------------------------------------------------- validação

def clean_area(v: str | None) -> str:
    v = (v or "pessoal").strip().lower()
    return v if v in AREAS else "pessoal"


def clean_recurrence(v: str | None) -> str:
    v = (v or "none").strip().lower()
    if v not in RECURRENCES:
        raise ValueError(f"recorrência inválida: {v} (use {', '.join(RECURRENCES)})")
    return v


def clean_time(v: str | None) -> str | None:
    if not v:
        return None
    hh, _, mm = v.strip().partition(":")
    h, m = int(hh), int(mm or 0)
    if not (0 <= h < 24 and 0 <= m < 60):
        raise ValueError(f"horário inválido: {v}")
    return f"{h:02d}:{m:02d}"


# ---------------------------------------------------------------- agenda

def _money_items(s: Session, a: date, b: date) -> list[dict]:
    """Faturas e contas fixas do razão no intervalo (só o próximo vencimento conhecido de cada uma)."""
    from app.models import Account, RecurringRule
    out = []
    for r in s.scalars(select(RecurringRule).where(RecurringRule.status != "ignored",
                                                   RecurringRule.next_date.between(a, b))):
        sign = 1 if r.direction == "in" else -1
        out.append({"tipo": "dinheiro", "id": f"rec-{r.id}", "titulo": r.description, "data": r.next_date,
                    "hora": None, "valor": round((r.expected_amount or 0) * sign, 2),
                    "detalhe": "entrada prevista" if r.direction == "in" else "conta fixa", "link": "/planejamento"})
    for acc in s.scalars(select(Account).where(Account.type == "CREDIT", Account.removed_at.is_(None),
                                               Account.bill_due_date.between(a, b))):
        out.append({"tipo": "dinheiro", "id": f"fatura-{acc.id}", "titulo": f"Fatura {acc.name}",
                    "data": acc.bill_due_date, "hora": None, "valor": -abs(acc.balance or 0.0),
                    "detalhe": "vencimento da fatura", "link": "/cartoes"})
    return out


def agenda(s: Session, a: date, b: date, incluir_dinheiro: bool = True, incluir_tarefas: bool = True) -> list[dict]:
    if b < a:
        a, b = b, a
    b = min(b, a + timedelta(days=MAX_RANGE_DAYS))
    today = today_brt()
    items: list[dict] = []
    for e in s.scalars(select(AgendaEvent).where(AgendaEvent.start_date <= b)):
        for d in occurrences(e.start_date, e.recurrence, e.interval, a, b, e.until):
            items.append({**event_dict(e), "tipo": "compromisso", "data": d, "serie_inicio": e.start_date,
                          "id": e.id})
    for p in s.scalars(select(Person).where(Person.active.is_(True), Person.birthday.is_not(None))):
        d = next_birthday(p.birthday, a)
        while d <= b:
            idade = age_on(p.birthday, d)
            items.append({"tipo": "aniversario", "id": f"pessoa-{p.id}", "pessoa_id": p.id,
                          "titulo": f"Aniversário de {p.name}", "data": d, "hora": None,
                          "detalhe": f"faz {idade} anos" if idade else (p.relation or None),
                          "prioridade": p.priority, "link": "/pessoas"})
            d = next_birthday(p.birthday, d + timedelta(days=1))
    if incluir_dinheiro:
        items.extend(_money_items(s, a, b))
    if incluir_tarefas:
        for t in s.scalars(select(LifeTask).where(LifeTask.archived.is_(False), LifeTask.done_at.is_(None),
                                                  LifeTask.due_date.between(a, b))):
            items.append({**task_dict(t, today), "tipo": "tarefa", "hora": None})
    items.sort(key=lambda x: (x["data"], x.get("hora") or "99:99", {"aniversario": 0, "compromisso": 1,
                                                                     "dinheiro": 2, "tarefa": 3}[x["tipo"]]))
    return items


def create_event(s: Session, data: dict, source: str = "manual") -> AgendaEvent:
    if not (data.get("titulo") or "").strip():
        raise ValueError("título obrigatório")
    e = AgendaEvent(title=data["titulo"].strip()[:200], start_date=_d(data["data"]),
                    start_time=clean_time(data.get("hora")), end_time=clean_time(data.get("hora_fim")),
                    location=data.get("local"), notes=data.get("notas"), area=clean_area(data.get("area")),
                    recurrence=clean_recurrence(data.get("recorrencia")), interval=max(1, int(data.get("intervalo") or 1)),
                    until=_d(data["ate"]) if data.get("ate") else None, remind_minutes=data.get("lembrete_min"),
                    source=source)
    s.add(e)
    s.flush()
    return e


def update_event(s: Session, e: AgendaEvent, data: dict) -> AgendaEvent:
    m = {"titulo": "title", "local": "location", "notas": "notes", "lembrete_min": "remind_minutes"}
    for k, attr in m.items():
        if k in data:
            setattr(e, attr, data[k])
    if "data" in data:
        e.start_date = _d(data["data"])
    if "hora" in data:
        e.start_time = clean_time(data["hora"])
    if "hora_fim" in data:
        e.end_time = clean_time(data["hora_fim"])
    if "area" in data:
        e.area = clean_area(data["area"])
    if "recorrencia" in data:
        e.recurrence = clean_recurrence(data["recorrencia"])
    if "intervalo" in data:
        e.interval = max(1, int(data["intervalo"] or 1))
    if "ate" in data:
        e.until = _d(data["ate"]) if data["ate"] else None
    return e


def _d(v) -> date:
    return v if isinstance(v, date) else date.fromisoformat(str(v)[:10])


# ---------------------------------------------------------------- tarefas

def done_on(s: Session, day: date) -> set[int]:
    return set(s.scalars(select(TaskCompletion.task_id).where(TaskCompletion.day == day)))


def create_task(s: Session, data: dict, source: str = "manual") -> LifeTask:
    if not (data.get("titulo") or "").strip():
        raise ValueError("título obrigatório")
    rec = clean_recurrence(data.get("recorrencia"))
    due = _d(data["data"]) if data.get("data") else (today_brt() if rec != "none" else None)
    t = LifeTask(title=data["titulo"].strip()[:200], notes=data.get("notas"), area=clean_area(data.get("area")),
                 priority=min(3, max(1, int(data.get("prioridade") or 2))), due_date=due, recurrence=rec,
                 interval=max(1, int(data.get("intervalo") or 1)), xp=min(100, max(0, int(data.get("xp") or 10))),
                 source=source)
    s.add(t)
    s.flush()
    return t


def update_task(s: Session, t: LifeTask, data: dict) -> LifeTask:
    for k, attr in {"titulo": "title", "notas": "notes"}.items():
        if k in data:
            setattr(t, attr, data[k])
    if "area" in data:
        t.area = clean_area(data["area"])
    if "prioridade" in data:
        t.priority = min(3, max(1, int(data["prioridade"] or 2)))
    if "data" in data:
        t.due_date = _d(data["data"]) if data["data"] else None
    if "recorrencia" in data:
        t.recurrence = clean_recurrence(data["recorrencia"])
    if "intervalo" in data:
        t.interval = max(1, int(data["intervalo"] or 1))
    if "xp" in data:
        t.xp = min(100, max(0, int(data["xp"] or 0)))
    if "arquivada" in data:
        t.archived = bool(data["arquivada"])
    return t


def complete_task(s: Session, t: LifeTask, day: date | None = None) -> dict:
    """Conclui. Rotina: registra o dia e empurra a próxima data a partir de hoje (atraso não acumula)."""
    day = day or today_brt()
    if t.id in done_on(s, day) and t.recurrence != "none":
        return {"ok": True, "ja_feita": True, "proxima": t.due_date}
    s.add(TaskCompletion(task_id=t.id, day=day))
    if t.recurrence == "none":
        t.done_at = utcnow()
        nxt = None
    else:
        base = max(day, t.due_date or day)
        nxt = step(base, t.recurrence, t.interval, t.due_date or day)
        t.due_date = nxt
    s.flush()
    return {"ok": True, "ja_feita": False, "proxima": nxt, "xp": t.xp}


def reopen_task(s: Session, t: LifeTask) -> None:
    t.done_at = None
    last = s.scalars(select(TaskCompletion).where(TaskCompletion.task_id == t.id)
                     .order_by(TaskCompletion.done_at.desc()).limit(1)).first()
    if last is not None:
        if t.recurrence != "none" and last.day == today_brt() and t.due_date:
            t.due_date = last.day  # desfaz o empurrão da rotina
        s.delete(last)
    s.flush()


def tasks_board(s: Session) -> dict:
    today = today_brt()
    done = done_on(s, today)
    open_ = s.scalars(select(LifeTask).where(LifeTask.archived.is_(False), LifeTask.done_at.is_(None))).all()
    recent_done = s.scalars(select(LifeTask).where(LifeTask.archived.is_(False), LifeTask.done_at.is_not(None))
                            .order_by(LifeTask.done_at.desc()).limit(20)).all()
    rows = [task_dict(t, today, done) for t in open_]
    key = lambda x: (x["data"] or date.max, x["prioridade"], x["titulo"].lower())  # noqa: E731
    pick = lambda st: sorted([r for r in rows if r["status"] == st], key=key)  # noqa: E731
    routines = sorted([r for r in rows if r["rotina"]], key=key)
    return {"hoje": pick("atrasada") + pick("hoje"), "proximas": pick("proxima"), "sem_data": pick("sem_data"),
            "rotinas": routines, "concluidas": [task_dict(t, today, done) for t in recent_done],
            "feitas_hoje": len(done), "streaks": routine_streaks(s, [t.id for t in open_ if t.recurrence != "none"])}


def routine_streaks(s: Session, ids: list[int]) -> dict[int, int]:
    """Quantas vezes seguidas a rotina foi feita sem passar da data (aproximação: conclusões nos últimos 60 dias)."""
    if not ids:
        return {}
    since = today_brt() - timedelta(days=60)
    out: dict[int, int] = {}
    for tid, day in s.execute(select(TaskCompletion.task_id, TaskCompletion.day)
                              .where(TaskCompletion.task_id.in_(ids), TaskCompletion.day >= since)):
        out[tid] = out.get(tid, 0) + 1
    return out


# ---------------------------------------------------------------- pessoas

def create_person(s: Session, data: dict) -> Person:
    if not (data.get("nome") or "").strip():
        raise ValueError("nome obrigatório")
    p = Person(name=data["nome"].strip()[:120], relation=data.get("relacao"),
               birthday=_birthday(data.get("aniversario")), priority="alta" if data.get("prioridade") == "alta" else "normal",
               notes=data.get("notas"))
    s.add(p)
    s.flush()
    return p


def update_person(s: Session, p: Person, data: dict) -> Person:
    if "nome" in data:
        p.name = data["nome"].strip()[:120]
    if "relacao" in data:
        p.relation = data["relacao"]
    if "aniversario" in data:
        p.birthday = _birthday(data["aniversario"])
    if "prioridade" in data:
        p.priority = "alta" if data["prioridade"] == "alta" else "normal"
    if "notas" in data:
        p.notes = data["notas"]
    if "ativo" in data:
        p.active = bool(data["ativo"])
    return p


def _birthday(v) -> date | None:
    """Aceita AAAA-MM-DD, DD/MM/AAAA ou DD/MM (sem ano)."""
    if not v:
        return None
    if isinstance(v, date):
        return v
    v = str(v).strip()
    if "/" in v:
        parts = [int(x) for x in v.split("/")]
        d, m = parts[0], parts[1]
        y = parts[2] if len(parts) > 2 else UNKNOWN_YEAR
        return date(y, m, d)
    if len(v) == 5 and v[2] == "-":  # MM-DD
        return date(UNKNOWN_YEAR, int(v[:2]), int(v[3:]))
    return date.fromisoformat(v[:10])


def people_list(s: Session) -> list[dict]:
    today = today_brt()
    rows = [person_dict(p, today) for p in s.scalars(select(Person).where(Person.active.is_(True)))]
    return sorted(rows, key=lambda r: (r["dias_para_aniversario"] if r["dias_para_aniversario"] is not None else 999,
                                       r["nome"].lower()))


# ---------------------------------------------------------------- dia

def life_today(s: Session) -> dict:
    """O pedaço não-financeiro da tela Hoje."""
    today = today_brt()
    week = agenda(s, today, today + timedelta(days=7), incluir_dinheiro=False, incluir_tarefas=False)
    done = done_on(s, today)
    board = tasks_board(s)
    return {
        "agenda_hoje": [x for x in week if x["data"] == today and x["tipo"] == "compromisso"],
        "agenda_amanha": [x for x in week if x["data"] == today + timedelta(days=1) and x["tipo"] == "compromisso"],
        "aniversarios": [x for x in week if x["tipo"] == "aniversario"],
        "tarefas": board["hoje"],
        "tarefas_feitas_hoje": len(done),
        "xp_tarefas_hoje": sum(t.xp for t in s.scalars(select(LifeTask).where(LifeTask.id.in_(done)))) if done else 0,
        "semana": week,
    }
