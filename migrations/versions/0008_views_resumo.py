"""views de resumo (poucas linhas, prontas para o Claude) e RLS

As views usam security_invoker: quem consulta precisa ter acesso às tabelas de baixo, então nada vaza pela API
REST do Supabase. Só Postgres; no SQLite (dev e testes) não há nada a fazer.

Revision ID: 0008
Revises: 0007
"""
from alembic import op

revision = '0008'
down_revision = '0007'
branch_labels = None
depends_on = None

VIEWS = {
    # um mês por linha: entradas, gastos e sobra pelo regime de competência (sem transferências e investimentos)
    "vw_resumo_mensal": """
        SELECT to_char(competence_date, 'YYYY-MM') AS mes,
               round(sum(CASE WHEN event_type IN ('INCOME', 'INVESTMENT_INCOME') THEN amount ELSE 0 END)::numeric, 2) AS entradas,
               round(-sum(CASE WHEN event_type IN ('EXPENSE', 'FINANCIAL_EXPENSE', 'TAX', 'REFUND') THEN amount ELSE 0 END)::numeric, 2) AS gastos,
               round(sum(CASE WHEN event_type IN ('INCOME', 'INVESTMENT_INCOME', 'EXPENSE', 'FINANCIAL_EXPENSE', 'TAX', 'REFUND')
                              THEN amount ELSE 0 END)::numeric, 2) AS sobra,
               count(*) FILTER (WHERE needs_review) AS a_revisar
        FROM financial_events
        WHERE NOT is_removed AND competence_date >= (current_date - interval '24 months')
        GROUP BY 1""",
    # gasto do mês corrente por categoria
    "vw_gastos_mes_categoria": """
        SELECT coalesce(c.name, 'Sem categoria') AS categoria,
               round(-sum(e.amount)::numeric, 2) AS gasto, count(*) AS lancamentos
        FROM financial_events e LEFT JOIN categories c ON c.id = e.category_id
        WHERE NOT e.is_removed AND e.event_type IN ('EXPENSE', 'FINANCIAL_EXPENSE', 'TAX', 'REFUND')
          AND e.competence_date >= date_trunc('month', current_date)
        GROUP BY 1 HAVING sum(e.amount) < 0""",
    "vw_tarefas_abertas": """
        SELECT id, title AS titulo, area, priority AS prioridade, due_date AS data, recurrence AS recorrencia,
               (due_date < current_date) AS atrasada
        FROM life_tasks WHERE NOT archived AND done_at IS NULL""",
    "vw_aniversarios_30d": """
        SELECT id, name AS nome, relation AS relacao, priority AS prioridade, birthday AS aniversario
        FROM people
        WHERE active AND birthday IS NOT NULL
          AND ((extract(doy FROM make_date(extract(year FROM current_date)::int, extract(month FROM birthday)::int,
                LEAST(extract(day FROM birthday)::int, 28))) - extract(doy FROM current_date) + 366)::int % 366) <= 30""",
}


def upgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    for name, sql in VIEWS.items():
        op.execute(f"CREATE OR REPLACE VIEW {name} WITH (security_invoker = true) AS {sql}")


def downgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    for name in VIEWS:
        op.execute(f"DROP VIEW IF EXISTS {name}")
