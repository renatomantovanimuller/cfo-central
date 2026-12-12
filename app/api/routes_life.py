"""Life OS: agenda, tarefas e rotinas, pessoas."""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth.security import CurrentUser
from app.database.session import get_db
from app.life import service as L
from app.models.life import AREAS, AgendaEvent, LifeTask, Person
from app.utils.time import today_brt

router = APIRouter(prefix="/api/life", dependencies=[CurrentUser])


def _get(db: Session, model, id_: int):
    obj = db.get(model, id_)
    if obj is None:
        raise HTTPException(404, "não encontrado")
    return obj


def _guard(fn, *a):
    try:
        return fn(*a)
    except (ValueError, KeyError, TypeError) as e:
        raise HTTPException(422, str(e)) from e


@router.get("/meta")
def meta() -> dict:
    return {"areas": list(AREAS), "recorrencias": ["none", "daily", "weekly", "monthly", "yearly"]}


@router.get("/today")
def today(db: Session = Depends(get_db)) -> dict:
    return L.life_today(db)


# ---------------- agenda

@router.get("/agenda")
def agenda(de: date | None = None, ate: date | None = None, dinheiro: bool = True, tarefas: bool = True,
           db: Session = Depends(get_db)) -> dict:
    a = de or today_brt()
    b = ate or a + timedelta(days=30)
    return {"de": a, "ate": b, "itens": L.agenda(db, a, b, dinheiro, tarefas)}


@router.post("/events")
def create_event(body: dict[str, Any] = Body(...), db: Session = Depends(get_db)) -> dict:
    e = _guard(L.create_event, db, body)
    db.commit()
    return L.event_dict(e)


@router.patch("/events/{id_}")
def update_event(id_: int, body: dict[str, Any] = Body(...), db: Session = Depends(get_db)) -> dict:
    e = _guard(L.update_event, db, _get(db, AgendaEvent, id_), body)
    db.commit()
    return L.event_dict(e)


@router.delete("/events/{id_}")
def delete_event(id_: int, db: Session = Depends(get_db)) -> dict:
    db.delete(_get(db, AgendaEvent, id_))
    db.commit()
    return {"ok": True}


# ---------------- tarefas

@router.get("/tasks")
def tasks(db: Session = Depends(get_db)) -> dict:
    return L.tasks_board(db)


@router.post("/tasks")
def create_task(body: dict[str, Any] = Body(...), db: Session = Depends(get_db)) -> dict:
    t = _guard(L.create_task, db, body)
    db.commit()
    return L.task_dict(t, today_brt())


@router.patch("/tasks/{id_}")
def update_task(id_: int, body: dict[str, Any] = Body(...), db: Session = Depends(get_db)) -> dict:
    t = _guard(L.update_task, db, _get(db, LifeTask, id_), body)
    db.commit()
    return L.task_dict(t, today_brt())


@router.post("/tasks/{id_}/done")
def complete_task(id_: int, db: Session = Depends(get_db)) -> dict:
    res = L.complete_task(db, _get(db, LifeTask, id_))
    db.commit()
    return res


@router.post("/tasks/{id_}/undo")
def reopen_task(id_: int, db: Session = Depends(get_db)) -> dict:
    L.reopen_task(db, _get(db, LifeTask, id_))
    db.commit()
    return {"ok": True}


@router.delete("/tasks/{id_}")
def delete_task(id_: int, db: Session = Depends(get_db)) -> dict:
    db.delete(_get(db, LifeTask, id_))
    db.commit()
    return {"ok": True}


# ---------------- pessoas

@router.get("/people")
def people(db: Session = Depends(get_db)) -> list[dict]:
    return L.people_list(db)


@router.post("/people")
def create_person(body: dict[str, Any] = Body(...), db: Session = Depends(get_db)) -> dict:
    p = _guard(L.create_person, db, body)
    db.commit()
    return L.person_dict(p, today_brt())


@router.patch("/people/{id_}")
def update_person(id_: int, body: dict[str, Any] = Body(...), db: Session = Depends(get_db)) -> dict:
    p = _guard(L.update_person, db, _get(db, Person, id_), body)
    db.commit()
    return L.person_dict(p, today_brt())


@router.delete("/people/{id_}")
def delete_person(id_: int, db: Session = Depends(get_db)) -> dict:
    db.delete(_get(db, Person, id_))
    db.commit()
    return {"ok": True}
