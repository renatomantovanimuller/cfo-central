import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Cake, CheckCircle2, Circle, Flame, HeartPulse, Landmark, ListChecks, Lock, Shield, Star, Trophy, Wallet } from "lucide-react";
import { api } from "../api";
import { QueryState } from "../components/QueryState";
import { Chip, Money, Panel } from "../components/ui";
import { useApiMutation } from "../hooks/useApiMutation";
import { brl, date, pct, prettyName } from "../format";
import { relDay } from "../life";
import { AgendaLine, type AgendaItem } from "./Agenda";
import { QuickAddTask, TaskRow, type Task } from "./Tasks";

const WEEKDAY = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const KIND_LABEL: Record<string, string> = { diaria: "do dia", mensal: "do mês", extra: "bônus" };
const TIER: Record<string, string> = { saudavel: "saudável", equilibrando: "equilibrando", vulneravel: "vulnerável" };

export default function Today() {
  const nav = useNavigate();
  const q = useQuery({ queryKey: ["today"], queryFn: () => api<any>("/api/today") });
  const ack = useApiMutation({ mutationFn: (missao: string) => api("/api/today/ack", { method: "POST", body: { missao } }), invalidate: [["today"]] });
  const done = useApiMutation({
    mutationFn: () => api<any>("/api/today/checkin", { method: "POST" }),
    successMessage: (r: any) => r.xp_ganho ? `Dia concluído: +${r.xp_ganho} XP · ${r.sequencia} ${r.sequencia === 1 ? "dia" : "dias"} seguidos` : "Dia concluído",
    invalidate: [["today"]],
  });
  const d = q.data;
  if (!d) return <QueryState q={q} what="o seu dia">{() => null}</QueryState>;
  const inv = d.inventario;
  const dt = new Date(`${d.data}T12:00:00`);
  const pending = d.missoes.filter((m: any) => !m.feito);
  const open = (m: any) => {
    if (m.acao === "ver") { ack.mutate(m.id); document.getElementById(`hoje-${m.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); }
    else if (m.link) nav(m.link);
  };
  const vida = d.vida;
  const nextAgenda: AgendaItem[] = vida ? [...vida.agenda_hoje, ...vida.aniversarios.filter((x: AgendaItem) => x.data === d.data)] : [];
  return (
    <>
      <section className="hub-hero" aria-label="Seu dia">
        <div className="grow">
          <div className="hello">{d.saudacao}!</div>
          <div className="date">Hoje é {WEEKDAY[dt.getDay()]}, {date(d.data)}{vida ? ` · ${vida.agenda_hoje.length} compromisso(s), ${vida.tarefas.length} tarefa(s)` : ""}</div>
          <div className="stats">
            <span className="pill" title="Dias seguidos com o dia concluído"><Flame size={15} /> {d.sequencia} {d.sequencia === 1 ? "dia" : "dias"}</span>
            <span className="pill" title={`${d.xp_total} XP no total`}><Star size={15} /> Nível {d.nivel}</span>
            <div className="xp" title={`${d.xp_no_nivel} de ${d.xp_por_nivel} XP para o próximo nível`}><i style={{ width: `${(d.xp_no_nivel / d.xp_por_nivel) * 100}%` }} /></div>
            <span className="pill">{pending.length ? `${pending.length} ${pending.length === 1 ? "missão" : "missões"} pela frente` : "tudo em dia"}</span>
          </div>
        </div>
        {d.concluido_hoje
          ? <div className="done"><CheckCircle2 size={18} /> Dia concluído</div>
          : <button className="btn" disabled={done.isPending} onClick={() => done.mutate()}>Concluir o dia{d.xp_disponivel ? ` (+${d.xp_disponivel} XP)` : ""}</button>}
      </section>

      <div className="stat-row">
        <a className="stat" href="/painel" onClick={(e) => { e.preventDefault(); nav("/painel"); }}>
          <span className="k"><span className="ic" style={{ background: "#ecfdf5", color: "#059669" }}><Wallet size={14} /></span>Pode gastar hoje</span>
          <span className={`v ${inv.pode_gastar_hoje < 0 ? "neg" : ""}`}>{inv.pode_gastar_hoje != null ? brl(inv.pode_gastar_hoje, 0) : "—"}</span>
          <span className="s">{inv.pode_gastar_mes != null ? `${brl(inv.pode_gastar_mes, 0)} até o fim do mês` : ""}</span></a>
        <a className="stat" href="/patrimonio" onClick={(e) => { e.preventDefault(); nav("/patrimonio"); }}>
          <span className="k"><span className="ic" style={{ background: "#eef2ff", color: "#4f46e5" }}><Landmark size={14} /></span>Patrimônio</span>
          <span className="v">{brl(inv.patrimonio_liquido, 0)}</span><span className="s">{brl(inv.disponivel_1_dia, 0)} disponível em 1 dia</span></a>
        <a className="stat" href="/patrimonio" onClick={(e) => { e.preventDefault(); nav("/patrimonio"); }}>
          <span className="k"><span className="ic" style={{ background: "#fef3c7", color: "#b45309" }}><Shield size={14} /></span>Reserva</span>
          <span className="v">{inv.reserva.meses != null ? `${inv.reserva.meses.toFixed(1).replace(".", ",")} meses` : "—"}</span>
          <span className="s">{inv.reserva.proximo ? `próximo degrau: ${inv.reserva.proximo.nome}` : "completa"}</span></a>
        {inv.saude && <a className="stat" href="/planejamento" onClick={(e) => { e.preventDefault(); nav("/planejamento"); }}>
          <span className="k"><span className="ic" style={{ background: "#fdf2f8", color: "#db2777" }}><HeartPulse size={14} /></span>Saúde financeira</span>
          <span className="v">{inv.saude.nota}<span className="soft" style={{ fontSize: 14 }}>/100</span></span><span className="s">{TIER[inv.saude.faixa] ?? inv.saude.faixa}</span></a>}
        {vida && <a className="stat" href="/tarefas" onClick={(e) => { e.preventDefault(); nav("/tarefas"); }}>
          <span className="k"><span className="ic" style={{ background: "#f0fdfa", color: "#0d9488" }}><ListChecks size={14} /></span>Tarefas</span>
          <span className="v">{vida.tarefas_feitas_hoje}<span className="soft" style={{ fontSize: 14 }}>/{vida.tarefas_feitas_hoje + vida.tarefas.length}</span></span>
          <span className="s">feitas hoje</span></a>}
      </div>

      <div className="hub-grid">
        <div className="hub-col">
          {vida && <Panel title="Agenda" hint="hoje e amanhã" tools={<button className="btn sm ghost" onClick={() => nav("/agenda")}>Abrir agenda</button>}>
            {nextAgenda.length ? <div className="tl">{nextAgenda.map((it, i) => <AgendaLine key={i} it={it} />)}</div>
              : <p className="muted" style={{ margin: 0 }}>Nenhum compromisso hoje.</p>}
            {vida.agenda_amanha.length > 0 && <>
              <div className="small soft" style={{ margin: "12px 0 0", fontWeight: 650 }}>Amanhã</div>
              <div className="tl">{vida.agenda_amanha.map((it: AgendaItem, i: number) => <AgendaLine key={i} it={it} />)}</div></>}
            {vida.aniversarios.filter((x: AgendaItem) => x.data !== d.data).length > 0 && <>
              <div className="small soft" style={{ margin: "12px 0 0", fontWeight: 650 }}>Aniversários da semana</div>
              <div className="tl">{vida.aniversarios.filter((x: AgendaItem) => x.data !== d.data).map((it: AgendaItem, i: number) => (
                <div key={i} className="tl-item" style={{ cursor: "pointer" }} onClick={() => nav("/pessoas")}>
                  <span className="tl-time">{relDay(it.data)}</span><span className="tl-bar" style={{ background: "#db2777" }} />
                  <div><div className="tl-title"><Cake size={13} style={{ verticalAlign: -2, marginRight: 5, color: "#db2777" }} />{it.titulo}</div>
                    {it.detalhe && <div className="tl-sub">{it.detalhe}</div>}</div><span /></div>))}</div></>}
          </Panel>}

          {vida && <Panel title="Tarefas de hoje" hint={vida.tarefas.length ? `${vida.tarefas.length} pendente(s)` : "tudo feito"}
            tools={<button className="btn sm ghost" onClick={() => nav("/tarefas")}>Todas</button>}>
            <QuickAddTask />
            <div style={{ marginTop: 6 }}>{vida.tarefas.map((t: Task) => <TaskRow key={t.id} t={t} compact />)}</div>
            {!vida.tarefas.length && <p className="muted small" style={{ margin: "10px 0 0" }}>{vida.tarefas_feitas_hoje ? `${vida.tarefas_feitas_hoje} feita(s) hoje. Bom trabalho.` : "Nada pendente."}</p>}
          </Panel>}

          <Panel title="Missões" hint="cumpra e conclua o dia para ganhar XP" flush>
            {d.missoes.map((m: any) => (
              <div key={m.id} className={`quest ${m.feito ? "done" : ""}`}>
                {m.feito ? <CheckCircle2 size={18} className="pos" /> : <Circle size={18} className="soft" />}
                <div className="grow">
                  <div className="t">{m.titulo} <span className="soft small">· {KIND_LABEL[m.tipo] ?? m.tipo}</span></div>
                  <div className="s">{m.detalhe}</div>
                  {m.progresso != null && <div className="bar" style={{ marginTop: 4, maxWidth: 260 }}><i style={{ width: `${m.progresso * 100}%` }} /></div>}
                </div>
                <Chip tone={m.feito ? "green" : undefined}>+{m.xp} XP</Chip>
                {!m.feito && (m.link || m.acao) && <button className="btn sm" onClick={() => open(m)}>{m.acao === "ver" ? "Ver" : "Ir"}</button>}
              </div>))}
          </Panel>
        </div>

        <div className="hub-col">
          <Panel title="Dinheiro nos próximos 7 dias" tools={<button className="btn sm ghost" onClick={() => nav("/planejamento")}>Planejamento</button>}>
            {d.proximos_7_dias.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nenhuma conta fixa, fatura ou entrada prevista.</p> :
              <div className="tl">{d.proximos_7_dias.map((x: any, i: number) => (
                <div key={i} className="tl-item"><span className="tl-time">{relDay(x.data)}</span>
                  <span className="tl-bar" style={{ background: x.valor > 0 ? "#10b981" : x.tipo === "fatura" ? "#f43f5e" : "#6366f1" }} />
                  <div style={{ minWidth: 0 }}><div className="tl-title" title={x.descricao}>{prettyName(x.descricao)}</div><div className="tl-sub">{x.tipo}</div></div>
                  <Money v={x.valor} digits={0} /></div>))}</div>}
          </Panel>

          <Panel title="Ontem" hint={date(d.ontem.data)}>
            <div id="hoje-ontem" />
            <div className="num" style={{ textAlign: "left", fontSize: 28, fontWeight: 720, letterSpacing: "-0.02em" }}>{brl(d.ontem.gasto, 0)}</div>
            <p className="small soft">{d.ontem.comparacao == null ? "sem dias suficientes para comparar"
              : d.ontem.comparacao > 0.15 ? `${pct(d.ontem.comparacao, 0)} acima de um dia típico (${brl(d.ontem.dia_tipico, 0)})`
                : d.ontem.comparacao < -0.15 ? `${pct(-d.ontem.comparacao, 0)} abaixo de um dia típico (${brl(d.ontem.dia_tipico, 0)})`
                  : `perto de um dia típico (${brl(d.ontem.dia_tipico, 0)})`}</p>
            {d.ontem.maiores.map((x: any, i: number) => <div key={i} className="bar-row" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
              <span>{prettyName(x.descricao)}</span><Money v={x.valor} /></div>)}
          </Panel>

          <Panel title="Desde a última vez" hint={`desde ${new Date(d.novidades.desde).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`}>
            <div id="hoje-novidades" />
            {d.novidades.quantidade === 0 ? <p className="muted" style={{ margin: 0 }}>Nada novo. Os bancos atualizam cerca de uma vez por dia.</p> : <>
              <p className="small" style={{ marginTop: 0 }}>{d.novidades.quantidade} lançamentos · entrou {brl(d.novidades.entradas, 0)} · saiu {brl(d.novidades.gastos, 0)}
                {d.novidades.salario && <> · <Chip tone="green">salário caiu</Chip></>}</p>
              {d.novidades.destaques.slice(0, 4).map((x: any) => (
                <div key={x.id} className="bar-row" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
                  <span title={x.descricao}>{prettyName(x.descricao)}{x.revisar && <> <Chip tone="ochre">revisar</Chip></>}</span>
                  <Money v={x.valor} /></div>))}
              <button className="btn sm ghost" onClick={() => { ack.mutate("novidades"); nav("/razao"); }}>Ver todos</button></>}
          </Panel>

          <Panel title="Bolsos" tools={<button className="btn sm ghost" onClick={() => nav("/patrimonio")}>Patrimônio</button>}>
            {inv.bolsos.map((b: any) => (
              <div key={b.nome} className="bar-row" style={{ gridTemplateColumns: "minmax(0,1fr) 100px 90px" }}>
                <span>{b.nome}</span>{b.alvo ? <div className="bar"><i style={{ width: `${Math.min(100, (b.progresso ?? 0) * 100)}%` }} /></div> : <span />}
                <span className="num small">{brl(b.valor, 0)}</span></div>))}
          </Panel>
        </div>
      </div>

      <Panel title="Conquistas" hint={`${d.conquistas.filter((b: any) => b.conquistada).length} de ${d.conquistas.length}`}>
        <div className="badges">{d.conquistas.map((b: any) => (
          <div key={b.id} className={`badge ${b.conquistada ? "on" : ""}`} title={b.descricao}>
            {b.conquistada ? <Trophy size={20} /> : <Lock size={20} />}<b>{b.nome}</b><span>{b.descricao}</span></div>))}</div>
      </Panel>
    </>
  );
}
