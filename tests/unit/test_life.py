from datetime import date, timedelta

from app.life.service import add_months, next_birthday, occurrences


def test_monthly_keeps_day_and_clamps_to_month_end():
    assert add_months(date(2026, 1, 31), 1) == date(2026, 2, 28)
    # a série volta ao dia 31 quando o mês permite (âncora no início da série)
    occ = occurrences(date(2026, 1, 31), "monthly", 1, date(2026, 1, 1), date(2026, 4, 30))
    assert occ == [date(2026, 1, 31), date(2026, 2, 28), date(2026, 3, 31), date(2026, 4, 30)]


def test_weekly_and_daily_jump_to_range_and_respect_until():
    occ = occurrences(date(2020, 1, 6), "weekly", 2, date(2026, 12, 1), date(2026, 12, 31))
    assert occ and all((d - date(2020, 1, 6)).days % 14 == 0 for d in occ)
    assert occurrences(date(2026, 12, 1), "daily", 4, date(2026, 12, 1), date(2026, 12, 31),
                       until=date(2026, 12, 10)) == [date(2026, 12, 1), date(2026, 12, 5), date(2026, 12, 9)]
    assert occurrences(date(2026, 12, 5), "none", 1, date(2026, 12, 1), date(2026, 12, 31)) == [date(2026, 12, 5)]


def test_birthday_29_feb_and_rollover():
    assert next_birthday(date(1992, 2, 29), date(2027, 1, 10)) == date(2027, 2, 28)
    assert next_birthday(date(1990, 1, 5), date(2026, 12, 12)) == date(2027, 1, 5)


def test_life_flow_tasks_agenda_people(db_reset):
    from app.life import service as L
    from app.utils.time import today_brt
    today = today_brt()
    with db_reset() as s:
        rot = L.create_task(s, {"titulo": "Lavar roupa", "recorrencia": "daily", "intervalo": 4, "area": "casa"})
        once = L.create_task(s, {"titulo": "Renovar CNH", "data": (today - timedelta(days=2)).isoformat()})
        L.create_event(s, {"titulo": "Dentista", "data": today.isoformat(), "hora": "9:30", "area": "saude"})
        L.create_person(s, {"nome": "Mãe", "aniversario": (today + timedelta(days=3)).strftime("%d/%m"),
                            "prioridade": "alta", "relacao": "família"})
        s.commit()

        board = L.tasks_board(s)
        assert [t["titulo"] for t in board["hoje"]] == ["Renovar CNH", "Lavar roupa"]
        assert board["hoje"][0]["status"] == "atrasada"

        r = L.complete_task(s, rot)
        assert r["proxima"] == today + timedelta(days=4)
        assert L.complete_task(s, rot)["ja_feita"]
        L.complete_task(s, once)
        s.commit()
        day = L.life_today(s)
        assert day["tarefas"] == [] and day["tarefas_feitas_hoje"] == 2
        assert day["agenda_hoje"][0]["hora"] == "09:30"
        assert day["aniversarios"][0]["prioridade"] == "alta"

        L.reopen_task(s, rot)
        assert rot.due_date == today

        items = L.agenda(s, today, today + timedelta(days=10))
        tipos = {i["tipo"] for i in items}
        assert {"compromisso", "aniversario", "tarefa"} <= tipos


def test_today_view_includes_life(synced):
    from app.analytics.hoje import today_view
    from app.life.service import create_task
    with synced["sf"]() as s:
        create_task(s, {"titulo": "Pagar condomínio", "recorrencia": "monthly"})
        s.commit()
        v = today_view(s)
    assert v["vida"]["tarefas"][0]["titulo"] == "Pagar condomínio"
    assert v["missoes"][0]["id"] == "tarefas"


def test_life_api_and_mcp(synced):
    import asyncio

    from app.assistant import mcp_server as M
    names = {t.name for t in asyncio.run(M.mcp.list_tools())}
    assert {"hoje", "agenda", "adicionar_tarefa", "concluir_tarefa", "adicionar_compromisso", "pessoas"} <= names
    t = M.adicionar_tarefa("Comprar ração", recorrencia="weekly")
    assert t["rotina"] and t["origem"] == "assistente"
    assert M.concluir_tarefa(t["id"])["ok"]
    assert "erro" in M.adicionar_compromisso("X", "2026-12-12", hora="25:00")
    assert M.adicionar_pessoa("Ana", aniversario="1990-05-04")["fara_anos"] is not None
