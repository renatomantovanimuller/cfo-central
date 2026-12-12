/** Vocabulário comum do Life OS: áreas da vida, recorrências e datas relativas. */
import { today as todayDate } from "./format";

export const AREAS: Record<string, { label: string; color: string }> = {
  pessoal: { label: "Pessoal", color: "#4f46e5" },
  casa: { label: "Casa", color: "#0d9488" },
  trabalho: { label: "Trabalho", color: "#2563eb" },
  saude: { label: "Saúde", color: "#db2777" },
  financas: { label: "Finanças", color: "#059669" },
  familia: { label: "Família", color: "#ea580c" },
  estudos: { label: "Estudos", color: "#7c3aed" },
};
export const areaColor = (a?: string | null) => AREAS[a ?? "pessoal"]?.color ?? "#4f46e5";

export const RECURRENCE: Record<string, string> = { none: "Não repete", daily: "Diária", weekly: "Semanal", monthly: "Mensal", yearly: "Anual" };
const UNIT: Record<string, [string, string]> = { daily: ["dia", "dias"], weekly: ["semana", "semanas"], monthly: ["mês", "meses"], yearly: ["ano", "anos"] };
export const recurrenceText = (r: string, n = 1) =>
  r === "none" ? "" : n <= 1 ? RECURRENCE[r].toLowerCase() : `a cada ${n} ${UNIT[r][1]}`;

/** Item da agenda por tipo: cor quando não há área. */
export const KIND_COLOR: Record<string, string> = { aniversario: "#db2777", dinheiro: "#059669", tarefa: "#0d9488", compromisso: "#4f46e5" };

export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const todayIso = () => iso(todayDate());
export const parseIso = (s: string) => new Date(`${s.slice(0, 10)}T12:00:00`);
export const addDays = (s: string, n: number) => { const d = parseIso(s); d.setDate(d.getDate() + n); return iso(d); };

const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const WEEKDAYS_SHORT = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
export const MONTHS_LONG = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "hoje", "amanhã", "ontem", "seg, 14 dez". */
export function relDay(s: string | null | undefined): string {
  if (!s) return "";
  const t = todayIso();
  const diff = Math.round((parseIso(s).getTime() - parseIso(t).getTime()) / 86_400_000);
  if (diff === 0) return "hoje";
  if (diff === 1) return "amanhã";
  if (diff === -1) return "ontem";
  const d = parseIso(s);
  return `${WD[d.getDay()]}, ${d.getDate()} ${MO[d.getMonth()]}`;
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
const AVATAR = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#14b8a6", "#f97316"];
export const avatarColor = (name: string) => AVATAR[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR.length];
