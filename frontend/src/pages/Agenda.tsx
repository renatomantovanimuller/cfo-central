import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Cake, ChevronLeft, ChevronRight, MapPin, Plus, Repeat, Trash2, Wallet } from "lucide-react";
import { api } from "../api";
import { Drawer, Money, Panel } from "../components/ui";
import { useApiMutation } from "../hooks/useApiMutation";
import { addDays, AREAS, areaColor, iso, KIND_COLOR, MONTHS_LONG, parseIso, RECURRENCE, recurrenceText, relDay, todayIso, WEEKDAYS_SHORT } from "../life";

export type AgendaItem = {
  tipo: "compromisso" | "aniversario" | "dinheiro" | "tarefa"; id: any; titulo: string; data: string; hora?: string | null;
  hora_fim?: string | null; local?: string | null; area?: string; recorrencia?: string; intervalo?: number; detalhe?: string;
  valor?: number; link?: string; notas?: string | null; serie_inicio?: string; prioridade?: any;
};
const KEYS = [["life-agenda"], ["life-today"], ["today"]];
export const itemColor = (it: AgendaItem) => (it.tipo === "compromisso" ? areaColor(it.area) : KIND_COLOR[it.tipo]);

/** Grade de 6 semanas, começando na segunda-feira. */
function monthGrid(ym: string) {
  const first = parseIso(`${ym}-01`);
  const offset = (first.getDay() + 6) % 7;
  const start = addDays(`${ym}-01`, -offset);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function AgendaLine({ it, onOpen }: { it: AgendaItem; onOpen?: (it: AgendaItem) => void }) {
  const nav = useNavigate();
  const Icon = it.tipo === "aniversario" ? Cake : it.tipo === "dinheiro" ? Wallet : null;
  const click = () => (it.tipo === "compromisso" ? onOpen?.(it) : it.link ? nav(it.link) : it.tipo === "tarefa" ? nav("/tarefas") : undefined);
  return (
    <div className="tl-item" onClick={click} style={{ cursor: "pointer" }}>
      <span className="tl-time">{it.hora ?? (it.tipo === "compromisso" ? "dia todo" : "")}</span>
      <span className="tl-bar" style={{ background: itemColor(it) }} />
      <div style={{ minWidth: 0 }}>
        <div className="tl-title">{Icon && <Icon size={13} style={{ verticalAlign: -2, marginRight: 5, color: itemColor(it) }} />}{it.titulo}</div>
        <div className="tl-sub">
          {it.tipo === "compromisso" && <>{AREAS[it.area ?? "pessoal"]?.label}{it.hora_fim ? ` · até ${it.hora_fim}` : ""}
            {it.local && <> · <MapPin size={11} style={{ verticalAlign: -1 }} /> {it.local}</>}
            {it.recorrencia && it.recorrencia !== "none" && <> · <Repeat size={11} style={{ verticalAlign: -1 }} /> {recurrenceText(it.recorrencia, it.intervalo)}</>}</>}
          {it.tipo !== "compromisso" && (it.detalhe ?? (it.tipo === "tarefa" ? "tarefa" : ""))}
        </div>
      </div>
      {it.valor != null ? <Money v={it.valor} digits={0} /> : <span />}
    </div>
  );
}

const EMPTY = { titulo: "", data: "", hora: "", hora_fim: "", local: "", area: "pessoal", recorrencia: "none", intervalo: 1, notas: "" };

export function EventForm({ ev, day, onClose }: { ev?: AgendaItem | null; day?: string; onClose: () => void }) {
  const [f, setF] = useState<any>(ev ? { ...EMPTY, ...ev, data: ev.serie_inicio ?? ev.data, hora: ev.hora ?? "", hora_fim: ev.hora_fim ?? "", local: ev.local ?? "", notas: ev.notas ?? "" }
    : { ...EMPTY, data: day ?? todayIso() });
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const save = useApiMutation({
    mutationFn: () => api(ev ? `/api/life/events/${ev.id}` : "/api/life/events", { method: ev ? "PATCH" : "POST",
      body: { titulo: f.titulo, data: f.data, hora: f.hora || null, hora_fim: f.hora_fim || null, local: f.local || null, area: f.area,
        recorrencia: f.recorrencia, intervalo: Number(f.intervalo) || 1, notas: f.notas || null } }),
    successMessage: ev ? "Compromisso atualizado" : "Compromisso criado", invalidate: KEYS, onSuccess: onClose,
  });
  const del = useApiMutation({ mutationFn: () => api(`/api/life/events/${ev!.id}`, { method: "DELETE" }), successMessage: "Compromisso excluído", invalidate: KEYS, onSuccess: onClose });
  return (
    <Drawer title={ev ? "Editar compromisso" : "Novo compromisso"} onClose={onClose}>
      <form className="form-grid" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <label className="wide">Título<input className="input" autoFocus value={f.titulo} onChange={set("titulo")} required /></label>
        <label>Data<input className="input" type="date" value={f.data} onChange={set("data")} required /></label>
        <label>Início<input className="input" type="time" value={f.hora} onChange={set("hora")} /></label>
        <label>Fim<input className="input" type="time" value={f.hora_fim} onChange={set("hora_fim")} /></label>
        <label>Área<select className="select" value={f.area} onChange={set("area")}>
          {Object.entries(AREAS).map(([k, a]) => <option key={k} value={k}>{a.label}</option>)}</select></label>
        <label className="wide">Local<input className="input" value={f.local} onChange={set("local")} /></label>
        <label>Repetir<select className="select" value={f.recorrencia} onChange={set("recorrencia")}>
          {Object.entries(RECURRENCE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        {f.recorrencia !== "none" && <label>A cada<input className="input" type="number" min={1} value={f.intervalo} onChange={set("intervalo")} /></label>}
        <label className="wide">Notas<textarea className="input" rows={3} value={f.notas} onChange={set("notas")} style={{ height: "auto", padding: 8 }} /></label>
        <div className="wide" style={{ display: "flex", gap: 8 }}>
          <button className="btn primary" disabled={save.isPending}>Salvar</button>
          {ev && <button type="button" className="btn danger" style={{ marginLeft: "auto" }} onClick={() => del.mutate()}><Trash2 size={14} /> Excluir{ev.recorrencia !== "none" ? " a série" : ""}</button>}
        </div>
      </form>
    </Drawer>
  );
}

export default function Agenda() {
  const t = todayIso();
  const [ym, setYm] = useState(t.slice(0, 7));
  const [sel, setSel] = useState(t);
  const [edit, setEdit] = useState<AgendaItem | null | undefined>(undefined);
  const [money, setMoney] = useState(true);
  const grid = useMemo(() => monthGrid(ym), [ym]);
  const q = useQuery({ queryKey: ["life-agenda", grid[0], grid[41], money],
    queryFn: () => api<any>(`/api/life/agenda?de=${grid[0]}&ate=${grid[41]}&dinheiro=${money}`) });
  const byDay = useMemo(() => {
    const m: Record<string, AgendaItem[]> = {};
    (q.data?.itens ?? []).forEach((it: AgendaItem) => { (m[it.data] ??= []).push(it); });
    return m;
  }, [q.data]);
  const shift = (n: number) => { const d = parseIso(`${ym}-01`); d.setMonth(d.getMonth() + n); setYm(iso(d).slice(0, 7)); };
  const [y, mo] = ym.split("-").map(Number);
  const dayItems = byDay[sel] ?? [];
  const upcoming = (q.data?.itens ?? []).filter((it: AgendaItem) => it.data >= t).slice(0, 8);
  return (
    <>
      <div className="agenda-layout">
        <Panel title={<>{MONTHS_LONG[mo - 1][0].toUpperCase() + MONTHS_LONG[mo - 1].slice(1)} de {y}</>} flush tools={<>
          <label className="small soft" style={{ display: "flex", gap: 6, alignItems: "center", marginRight: 6 }}>
            <input type="checkbox" checked={money} onChange={(e) => setMoney(e.target.checked)} /> vencimentos</label>
          <div className="segmented sm">
            <button onClick={() => shift(-1)} aria-label="Mês anterior"><ChevronLeft size={14} /></button>
            <button onClick={() => { setYm(t.slice(0, 7)); setSel(t); }}>Hoje</button>
            <button onClick={() => shift(1)} aria-label="Próximo mês"><ChevronRight size={14} /></button>
          </div>
          <button className="btn primary sm" onClick={() => setEdit(null)}><Plus size={14} /> Compromisso</button></>}>
          <div className="cal" style={{ marginTop: 12 }}>
            {WEEKDAYS_SHORT.map((w) => <div key={w} className="cal-h">{w}</div>)}
            {grid.map((d) => {
              const items = byDay[d] ?? [];
              return (
                <div key={d} className={`cal-d ${d.slice(0, 7) !== ym ? "out" : ""} ${d === t ? "today" : ""} ${d === sel ? "sel" : ""}`}
                  onClick={() => setSel(d)} onDoubleClick={() => { setSel(d); setEdit(null); }}>
                  <span className="n">{Number(d.slice(8))}</span>
                  {items.slice(0, 3).map((it, i) => <span key={i} className="cal-ev" style={{ ["--c" as any]: itemColor(it) }} title={it.titulo}>
                    {it.hora ? `${it.hora} ` : ""}{it.titulo}</span>)}
                  {items.length > 3 && <span className="cal-more">+{items.length - 3}</span>}
                </div>
              );
            })}
          </div>
        </Panel>
        <div className="hub-col">
          <Panel title={<>{relDay(sel)[0].toUpperCase() + relDay(sel).slice(1)}</>} hint={sel.split("-").reverse().join("/")}
            tools={<button className="btn sm" onClick={() => setEdit(null)}><Plus size={14} /></button>}>
            {dayItems.length ? <div className="tl">{dayItems.map((it, i) => <AgendaLine key={i} it={it} onOpen={setEdit} />)}</div>
              : <p className="muted" style={{ margin: 0 }}>Dia livre. Dê dois cliques num dia para marcar algo.</p>}
          </Panel>
          <Panel title="Próximos">
            {upcoming.length ? <div className="tl">{upcoming.map((it: AgendaItem, i: number) => (
              <div key={i}><div className="small soft" style={{ marginTop: i ? 8 : 0, fontWeight: 600 }}>
                {i === 0 || upcoming[i - 1].data !== it.data ? relDay(it.data) : ""}</div><AgendaLine it={it} onOpen={setEdit} /></div>))}</div>
              : <p className="muted" style={{ margin: 0 }}>Nada marcado.</p>}
          </Panel>
        </div>
      </div>
      {edit !== undefined && <EventForm ev={edit} day={sel} onClose={() => setEdit(undefined)} />}
    </>
  );
}
