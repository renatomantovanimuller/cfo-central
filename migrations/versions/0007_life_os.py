"""Life OS: pessoas, agenda, tarefas e rotinas

Revision ID: 0007
Revises: 0006
"""
from alembic import op
import sqlalchemy as sa

revision = '0007'
down_revision = '0006'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('people',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('name', sa.String(120), nullable=False),
        sa.Column('relation', sa.String(40)),
        sa.Column('birthday', sa.Date()),
        sa.Column('priority', sa.String(10), nullable=False, server_default='normal'),
        sa.Column('notes', sa.Text()),
        sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('created_at', sa.DateTime(timezone=True)))
    op.create_table('agenda_events',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('title', sa.String(200), nullable=False),
        sa.Column('start_date', sa.Date(), nullable=False),
        sa.Column('start_time', sa.String(5)),
        sa.Column('end_time', sa.String(5)),
        sa.Column('location', sa.String(200)),
        sa.Column('notes', sa.Text()),
        sa.Column('area', sa.String(20), nullable=False, server_default='pessoal'),
        sa.Column('recurrence', sa.String(10), nullable=False, server_default='none'),
        sa.Column('interval', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('until', sa.Date()),
        sa.Column('remind_minutes', sa.Integer()),
        sa.Column('source', sa.String(20), nullable=False, server_default='manual'),
        sa.Column('created_at', sa.DateTime(timezone=True)))
    op.create_index('ix_agenda_events_start_date', 'agenda_events', ['start_date'])
    op.create_table('life_tasks',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('title', sa.String(200), nullable=False),
        sa.Column('notes', sa.Text()),
        sa.Column('area', sa.String(20), nullable=False, server_default='pessoal'),
        sa.Column('priority', sa.Integer(), nullable=False, server_default='2'),
        sa.Column('due_date', sa.Date()),
        sa.Column('recurrence', sa.String(10), nullable=False, server_default='none'),
        sa.Column('interval', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('xp', sa.Integer(), nullable=False, server_default='10'),
        sa.Column('done_at', sa.DateTime(timezone=True)),
        sa.Column('archived', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('source', sa.String(20), nullable=False, server_default='manual'),
        sa.Column('created_at', sa.DateTime(timezone=True)))
    op.create_index('ix_life_tasks_due_date', 'life_tasks', ['due_date'])
    op.create_table('task_completions',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('task_id', sa.Integer(), sa.ForeignKey('life_tasks.id', ondelete='CASCADE'), nullable=False),
        sa.Column('day', sa.Date(), nullable=False),
        sa.Column('done_at', sa.DateTime(timezone=True)))
    op.create_index('ix_task_completions_task_id', 'task_completions', ['task_id'])
    op.create_index('ix_task_completions_day', 'task_completions', ['day'])


def downgrade() -> None:
    op.drop_table('task_completions')
    op.drop_table('life_tasks')
    op.drop_table('agenda_events')
    op.drop_table('people')
