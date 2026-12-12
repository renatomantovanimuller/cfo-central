import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import { api } from "../api";
import { QueryState } from "../components/QueryState";
import { Drawer, Empty, Panel } from "../components/ui";
import { useApiMutation } from "../hooks/useApiMutation";
import { AREAS, areaColor, RECURRENCE, recurrenceText, relDay, todayIso } from "../life";

export type Task = {
  id: number; titulo: string; notas: string | null; area: string; prioridade: number; data: string | null;
  recorrencia: string; intervalo: number; xp: number; rotina: boolean; status: string; feita_em: string | null; feita_hoje: boolean;
};
const KEYS = [["life-tasks"], ["life-today"], ["today"], ["life-agenda"]];

export function useTaskActions() {
  const done = useApiMutation({
    mutationFn: (t: Task) => api<any>(`/api/life/tasks/${t.id}/done`, { method: "POST" }),
    successMessage: (r: any, t) => r.ja_feita ? "Já estava feita hoje" : t.rotina ? `Feito! Próxima: ${relDay(r.proxima)}` : `Feito! +${t.xp} XP`,
    invalidate: KEYS,
  });
  const undo = useApiMutation({ mutationFn: (t: Task) => api(`/api/life/tasks/${t.id}/undo`, { method: "POST" }), invalidate: KEYS });
  return { done, undo };
}

export function TaskRow({ t, onEdit, compact = false }: { t: Task; onEdit?: (t: Task) => void; compact?: boolean }) {
  const { done, undo } = useTaskActions();
  const isDone = !!t.feita_em || t.feita_hoje;
  return (
    <div className={`task ${isDone ? "done" : ""}`}>
      <button className={`check ${isDone ? "on" : ""}`} aria-label={isDone ? "Desfazer" : "Concluir"} title={isDone ? "Desfazer" : "Concluir"}
        onClick={() => (isDone ? undo.mutate(t) : done.mutate(t))}>{isDone && <Check size={14} strokeWidth={3} />}</button>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="t">{t.titulo}</div>
        <div className="meta">
          <span className="area-tag" style={{ ["--c" as any]: areaColor(t.area) }}>{AREAS[t.area]?.label ?? t.area}</span>
          {t.data && <span className={t.status === "atrasada" ? "overdue" : ""}>{t.status === "atrasada" ? `atrasada · ${relDay(t.data)}` : relDay(t.data)}</span>}
          {t.rotina && <span><Repeat size={11} style={{ verticalAlign: -1 }} /> {recurrenceText(t.recorrencia, t.intervalo)}</span>}
          {t.prioridade === 1 && <span className="overdue">prioridade alta</span>}
          {!compact && <span>+{t.xp} XP</span>}
        </div>
      </div>
      {onEdit && <div className="actions"><button className="btn ghost sm" onClick={() => onEdit(t)} aria-label="Editar"><Pencil size={14} /></button></div>}
    </div>
  );
}

const EMPTY = { titulo: "", data: "", area: "pessoal", prioridade: 2, recorrencia: "none", intervalo: 1, notas: "", xp: 10 };

export function TaskForm({ task, onClose }: { task?: Task | null; onClose: () => void }) {
  const [f, setF] = useState<any>(task ? { ...EMPTY, ...task, data: task.data ?? "", notas: task.notas ?? "" } : { ...EMPTY });
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const save = useApiMutation({
    mutationFn: () => api(task ? `/api/life/tasks/${task.id}` : "/api/life/tasks", { method: task ? "PATCH" : "POST",
      body: { ...f, data: f.data || null, intervalo: Number(f.intervalo) || 1, prioridade: Number(f.prioridade), xp: Number(f.xp) } }),
    successMessage: task ? "Tarefa atualizada" : "Tarefa criada", invalidate: KEYS, onSuccess: onClose,
  });
  const del = useApiMutation({ mutationFn: () => api(`/api/life/tasks/${task!.id}`, { method: "DELETE" }), successMessage: "Tarefa excluída", invalidate: KEYS, onSuccess: onClose });
  return (
    <Drawer title={task ? "Editar tarefa" : "Nova tarefa"} onClose={onClose}>
      <form className="form-grid" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <label className="wide">O que fazer<input className="input" autoFocus value={f.titulo} onChange={set("titulo")} required /></label>
        <label>Data<input className="input" type="date" value={f.data} onChange={set("data")} /></label>
        <label>Área<select className="select" value={f.area} onChange={set("area")}>
          {Object.entries(AREAS).map(([k, a]) => <option key={k} value={k}>{a.label}</option>)}</select></label>
        <label>Repetir<select className="select" value={f.recorrencia} onChange={set("recorrencia")}>
          {Object.entries(RECURRENCE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        {f.recorrencia !== "none" && <label>A cada<input className="input" type="number" min={1} value={f.intervalo} onChange={set("intervalo")} /></label>}
        <label>Prioridade<select className="select" value={f.prioridade} onChange={set("prioridade")}>
          <option value={1}>Alta</option><option value={2}>Normal</option><option value={3}>Baixa</option></select></label>
        <label>XP<input className="input" type="number" min={0} max={100} value={f.xp} onChange={set("xp")} /></label>
        <label className="wide">Notas<textarea className="input" rows={3} value={f.notas} onChange={set("notas")} style={{ height: "auto", padding: 8 }} /></label>
        <div className="wide" style={{ display: "flex", gap: 8 }}>
          <button className="btn primary" disabled={save.isPending}>Salvar</button>
          {task && <button type="button" className="btn danger" style={{ marginLeft: "auto" }} onClick={() => del.mutate()}><Trash2 size={14} /> Excluir</button>}
        </div>
      </form>
    </Drawer>
  );
}

export function QuickAddTask({ placeholder = "Adicionar tarefa para hoje…" }: { placeholder?: string }) {
  const [v, setV] = useState("");
  const add = useApiMutation({
    mutationFn: (titulo: string) => api("/api/life/tasks", { method: "POST", body: { titulo, data: todayIso() } }),
    invalidate: KEYS, onSuccess: () => setV(""),
  });
  return (
    <form className="quick-add" onSubmit={(e) => { e.preventDefault(); if (v.trim()) add.mutate(v.trim()); }}>
      <input className="input" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} aria-label="Nova tarefa" />
      <button className="btn primary" disabled={!v.trim() || add.isPending}><Plus size={15} /> Adicionar</button>
    </form>
  );
}

export default function Tasks() {
  const q = useQuery({ queryKey: ["life-tasks"], queryFn: () => api<any>("/api/life/tasks") });
  const [edit, setEdit] = useState<Task | null | undefined>(undefined);
  const [tab, setTab] = useState<"abertas" | "rotinas" | "feitas">("abertas");
  return (
    <>
      <QueryState q={q} what="as tarefas">{(d: any) => {
        const total = d.hoje.length + d.feitas_hoje;
        return (<>
          <div className="stat-row">
            <div className="stat"><span className="k">Para hoje</span><span className="v">{d.hoje.length}</span>
              <span className="s">{d.hoje.filter((t: Task) => t.status === "atrasada").length} atrasada(s)</span></div>
            <div className="stat"><span className="k">Feitas hoje</span><span className="v">{d.feitas_hoje}</span>
              <span className="s">{total ? `${Math.round((d.feitas_hoje / total) * 100)}% do dia` : "nada planejado"}</span></div>
            <div className="stat"><span className="k">Rotinas ativas</span><span className="v">{d.rotinas.length}</span><span className="s">casa, saúde, contas…</span></div>
            <div className="stat"><span className="k">Próximas</span><span className="v">{d.proximas.length}</span><span className="s">com data marcada</span></div>
          </div>
          <Panel title="Adicionar" tools={<button className="btn sm" onClick={() => setEdit(null)}><Plus size={14} /> Com detalhes</button>}>
            <QuickAddTask />
          </Panel>
          <Panel title="Tarefas" tools={
            <div className="segmented sm">{([["abertas", "Abertas"], ["rotinas", "Rotinas"], ["feitas", "Concluídas"]] as const).map(([k, l]) =>
              <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}</div>}>
            {tab === "abertas" && (<>
              <Section title="Hoje e atrasadas" rows={d.hoje} onEdit={setEdit} empty="Nada para hoje. Aproveite o dia." />
              <Section title="Próximas" rows={d.proximas} onEdit={setEdit} />
              <Section title="Sem data" rows={d.sem_data} onEdit={setEdit} />
            </>)}
            {tab === "rotinas" && (d.rotinas.length
              ? d.rotinas.map((t: Task) => <TaskRow key={t.id} t={t} onEdit={setEdit} />)
              : <Empty title="Nenhuma rotina ainda">Crie rotinas como "Lavar roupa a cada 4 dias" ou "Pagar condomínio todo mês". Ao concluir, a próxima data é marcada sozinha.</Empty>)}
            {tab === "feitas" && (d.concluidas.length
              ? d.concluidas.map((t: Task) => <TaskRow key={t.id} t={t} onEdit={setEdit} />)
              : <Empty title="Nada concluído ainda" />)}
          </Panel>
        </>);
      }}</QueryState>
      {edit !== undefined && <TaskForm task={edit} onClose={() => setEdit(undefined)} />}
    </>
  );
}

function Section({ title, rows, onEdit, empty }: { title: string; rows: Task[]; onEdit: (t: Task) => void; empty?: string }) {
  if (!rows.length && !empty) return null;
  return (
    <div style={{ marginBottom: 14 }}>
      <h6 className="soft" style={{ margin: "6px 0 2px", fontSize: 11, textTransform: "uppercase", letterSpacing: ".06em" }}>{title} · {rows.length}</h6>
      {rows.length ? rows.map((t) => <TaskRow key={t.id} t={t} onEdit={onEdit} />) : <p className="muted small" style={{ margin: "6px 0" }}>{empty}</p>}
    </div>
  );
}
