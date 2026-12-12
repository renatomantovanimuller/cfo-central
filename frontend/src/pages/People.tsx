import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Cake, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { api } from "../api";
import { QueryState } from "../components/QueryState";
import { Drawer, Empty } from "../components/ui";
import { useApiMutation } from "../hooks/useApiMutation";
import { avatarColor, initials, MONTHS_LONG, relDay } from "../life";

type Person = { id: number; nome: string; relacao: string | null; aniversario: string | null; ano_conhecido: boolean; prioridade: string;
  notas: string | null; proximo_aniversario: string | null; dias_para_aniversario: number | null; fara_anos: number | null };
const KEYS = [["life-people"], ["life-agenda"], ["life-today"], ["today"]];

const bdayText = (p: Person) => {
  if (!p.aniversario) return "sem aniversário";
  const [, m, d] = p.aniversario.split("-").map(Number);
  return `${d} de ${MONTHS_LONG[m - 1]}`;
};

function PersonForm({ p, onClose }: { p?: Person | null; onClose: () => void }) {
  const [f, setF] = useState<any>({ nome: p?.nome ?? "", relacao: p?.relacao ?? "", prioridade: p?.prioridade ?? "normal", notas: p?.notas ?? "",
    dia: p?.aniversario ? p.aniversario.slice(8) : "", mes: p?.aniversario ? p.aniversario.slice(5, 7) : "",
    ano: p?.aniversario && p.ano_conhecido ? p.aniversario.slice(0, 4) : "" });
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const bday = f.dia && f.mes ? `${f.dia}/${f.mes}${f.ano ? `/${f.ano}` : ""}` : null;
  const save = useApiMutation({
    mutationFn: () => api(p ? `/api/life/people/${p.id}` : "/api/life/people", { method: p ? "PATCH" : "POST",
      body: { nome: f.nome, relacao: f.relacao || null, prioridade: f.prioridade, notas: f.notas || null, aniversario: bday } }),
    successMessage: p ? "Pessoa atualizada" : "Pessoa adicionada", invalidate: KEYS, onSuccess: onClose,
  });
  const del = useApiMutation({ mutationFn: () => api(`/api/life/people/${p!.id}`, { method: "DELETE" }), successMessage: "Removida", invalidate: KEYS, onSuccess: onClose });
  return (
    <Drawer title={p ? "Editar pessoa" : "Nova pessoa"} onClose={onClose}>
      <form className="form-grid" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <label className="wide">Nome<input className="input" autoFocus value={f.nome} onChange={set("nome")} required /></label>
        <label>Relação<input className="input" list="relacoes" value={f.relacao} onChange={set("relacao")} placeholder="família, amigo…" />
          <datalist id="relacoes">{["família", "amigo", "trabalho", "vizinho"].map((r) => <option key={r} value={r} />)}</datalist></label>
        <label>Prioridade<select className="select" value={f.prioridade} onChange={set("prioridade")}>
          <option value="normal">Normal</option><option value="alta">Alta (avisa na véspera)</option></select></label>
        <label>Dia<input className="input" type="number" min={1} max={31} value={f.dia} onChange={set("dia")} /></label>
        <label>Mês<select className="select" value={f.mes} onChange={set("mes")}><option value="">—</option>
          {MONTHS_LONG.map((m, i) => <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>)}</select></label>
        <label>Ano (opcional)<input className="input" type="number" min={1900} max={2100} value={f.ano} onChange={set("ano")} /></label>
        <label className="wide">Notas (presentes, gostos…)<textarea className="input" rows={3} value={f.notas} onChange={set("notas")} style={{ height: "auto", padding: 8 }} /></label>
        <div className="wide" style={{ display: "flex", gap: 8 }}>
          <button className="btn primary" disabled={save.isPending}>Salvar</button>
          {p && <button type="button" className="btn danger" style={{ marginLeft: "auto" }} onClick={() => del.mutate()}><Trash2 size={14} /> Remover</button>}
        </div>
      </form>
    </Drawer>
  );
}

export default function People() {
  const q = useQuery({ queryKey: ["life-people"], queryFn: () => api<Person[]>("/api/life/people") });
  const [edit, setEdit] = useState<Person | null | undefined>(undefined);
  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <p className="soft" style={{ margin: 0 }}>Aniversários entram na agenda e na tela Hoje. Prioridade alta ganha aviso na véspera.</p>
        <button className="btn primary" onClick={() => setEdit(null)}><Plus size={15} /> Pessoa</button>
      </div>
      <QueryState q={q} what="as pessoas" isEmpty={(d) => !d.length}
        empty={<Empty title="Ninguém cadastrado ainda" action={<button className="btn primary" onClick={() => setEdit(null)}>Adicionar alguém</button>}>
          Comece pela família: nome e aniversário bastam.</Empty>}>
        {(d) => (
          <div className="people">
            {d.map((p) => {
              const soon = p.dias_para_aniversario != null && p.dias_para_aniversario <= 7;
              return (
                <div key={p.id} className="person">
                  <div className="top">
                    <span className="avatar" style={{ background: avatarColor(p.nome) }}>{initials(p.nome)}</span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="strong">{p.nome} {p.prioridade === "alta" && <Star size={13} fill="#f59e0b" color="#f59e0b" style={{ verticalAlign: -1 }} />}</div>
                      <div className="small muted">{p.relacao ?? "—"}</div>
                    </div>
                    <button className="btn ghost sm" onClick={() => setEdit(p)} aria-label="Editar"><Pencil size={14} /></button>
                  </div>
                  <div className="when"><Cake size={13} style={{ verticalAlign: -2, marginRight: 4 }} />{bdayText(p)}
                    {p.proximo_aniversario && <span className={soon ? "soon" : "muted"}> · {p.dias_para_aniversario === 0 ? "é hoje!" : relDay(p.proximo_aniversario)}
                      {p.fara_anos ? ` (${p.fara_anos} anos)` : ""}</span>}</div>
                  {p.notas && <div className="small soft">{p.notas}</div>}
                </div>
              );
            })}
          </div>
        )}
      </QueryState>
      {edit !== undefined && <PersonForm p={edit} onClose={() => setEdit(undefined)} />}
    </>
  );
}
