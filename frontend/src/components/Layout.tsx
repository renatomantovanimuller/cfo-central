import { createContext, ReactNode, useContext, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useApiMutation } from "../hooks/useApiMutation";
import { reviewSummary } from "./reviewBadge";
import { useOnboarding } from "../hooks/useOnboarding";
import {
  ArrowLeftRight, BookOpen, ClipboardList, CalendarRange, ChevronLeft, ChevronRight, CreditCard, Download, Eye, EyeOff, FileSpreadsheet, Gauge,
  Inbox, Landmark, Layers, LineChart, ListTree, LogOut, Menu, PieChart, PlugZap, Receipt, RefreshCw, Scale, Settings2, ShieldCheck, Store, Sun, Wallet, Wand2, X, CalendarDays, ListChecks, Users, Sparkles,
} from "lucide-react";
import { api } from "../api";
import { addMonth, dateTime, monthLabel, monthLong, thisMonth } from "../format";
import { useToast } from "./ui";
import { togglePrivate, usePrivacy } from "../privacy";
import { DEMO } from "../demo";

/** Janela de leitura: quantos meses terminando no mês escolhido ("ano" = do início do ano até ele). */
export type Win = "1" | "3" | "6" | "12" | "ano";
export const WINDOWS: [Win, string, string][] = [["1", "Mês", "só o mês"], ["3", "3m", "últimos 3 meses"],
  ["6", "6m", "últimos 6 meses"], ["12", "12m", "últimos 12 meses"], ["ano", "Ano", "do início do ano até o mês"]];
export const winMonths = (w: Win, month: string) => (w === "ano" ? Number(month.slice(5, 7)) : Number(w));

type PeriodState = { month: string; setMonth: (m: string) => void; win: Win; setWin: (w: Win) => void; months: number; start: string };
const MonthCtx = createContext<PeriodState>({ month: thisMonth(), setMonth: () => {}, win: "1", setWin: () => {}, months: 1, start: thisMonth() });
export const useMonth = () => useContext(MonthCtx);
export const usePeriod = useMonth;

const WIN_KEY = "cfo.janela";
function readWin(): Win {
  try { const v = localStorage.getItem(WIN_KEY); return WINDOWS.some(([k]) => k === v) ? (v as Win) : "1"; } catch { return "1"; }
}

export function MonthProvider({ children }: { children: ReactNode }) {
  const [month, setMonth] = useState(thisMonth());
  const [win, setWinState] = useState<Win>(readWin);
  const setWin = (w: Win) => { setWinState(w); try { localStorage.setItem(WIN_KEY, w); } catch { /* armazenamento indisponível */ } };
  const months = winMonths(win, month);
  return <MonthCtx.Provider value={{ month, setMonth, win, setWin, months, start: addMonth(month, -(months - 1)) }}>{children}</MonthCtx.Provider>;
}

type NavItem = { to: string; label: string; icon: any; badge?: boolean; hint?: string; color?: string };
type NavGroup = { group: string; items: NavItem[] };

/** Módulos da vida: o dia a dia fica no topo, sempre visível. */
const LIFE: NavItem[] = [
  { to: "/", label: "Hoje", icon: Sun, hint: "O dia inteiro numa tela: agenda, tarefas, dinheiro e missões", color: "#f59e0b" },
  { to: "/agenda", label: "Agenda", icon: CalendarDays, hint: "Compromissos, aniversários e vencimentos", color: "#4f46e5" },
  { to: "/tarefas", label: "Tarefas e rotinas", icon: ListChecks, hint: "Afazeres pontuais e rotinas da casa", color: "#0d9488" },
  { to: "/pessoas", label: "Pessoas", icon: Users, hint: "Aniversários e quem importa", color: "#db2777" },
];

/** Finanças: o CFO completo, recolhível. Ordem: o que pede ação, os números, a organização. */
const FINANCE: NavGroup[] = [
  { group: "Visão", items: [
    { to: "/painel", label: "Painel", icon: Gauge }, { to: "/revisao", label: "Revisão", icon: Inbox, badge: true },
    { to: "/gastos", label: "Gastos", icon: PieChart, hint: "Para onde vai o dinheiro: categorias, calendário, comerciantes" },
    { to: "/razao", label: "Lançamentos", icon: Layers }] },
  { group: "Resultados", items: [
    { to: "/dre", label: "Resultado do mês", icon: BookOpen, hint: "DRE: receitas menos despesas, mês a mês" },
    { to: "/dre-gerencial", label: "Resultado gerencial", icon: ClipboardList, hint: "DRE gerencial: mês contra média, orçamento e acumulado do ano" },
    { to: "/dfc", label: "Fluxo de caixa", icon: ArrowLeftRight, hint: "DFC: o dinheiro que entrou e saiu das contas" },
    { to: "/balanco", label: "Balanço", icon: Scale, hint: "O que você tem e o que deve, mês a mês" } ] },
  { group: "Patrimônio", items: [
    { to: "/patrimonio", label: "Patrimônio e bolsos", icon: Wallet, hint: "Onde está cada real, bolsos, de onde veio a variação e projeção" },
    { to: "/carteira", label: "Carteira", icon: LineChart }, { to: "/cartoes", label: "Cartões", icon: CreditCard },
    { to: "/planejamento", label: "Planejamento", icon: CalendarRange }, { to: "/imposto-de-renda", label: "Imposto de renda", icon: Receipt } ] },
  { group: "Organização", items: [
    { to: "/categorias", label: "Categorias e orçamento", icon: ListTree },
    { to: "/comerciantes", label: "Comerciantes", icon: Store }, { to: "/regras", label: "Regras", icon: Wand2 } ] },
];
const FINANCE_PATHS = new Set(FINANCE.flatMap((g) => g.items.map((i) => i.to)));

const SYSTEM: NavItem[] = [
  { to: "/conexoes", label: "Conexões", icon: PlugZap }, { to: "/saude", label: "Saúde dos dados", icon: ShieldCheck },
  { to: "/config", label: "Configurações", icon: Settings2 }];

/** Atalhos do celular: o dia a dia em quatro toques; o resto fica no menu "Mais". */
const TABBAR = [{ to: "/", label: "Hoje", icon: Sun }, { to: "/agenda", label: "Agenda", icon: CalendarDays },
  { to: "/tarefas", label: "Tarefas", icon: ListChecks }, { to: "/painel", label: "Finanças", icon: Wallet }];

const FIN_KEY = "lifeos.financas-aberto";

const TITLES: Record<string, string> = {
  "/": "Hoje", "/agenda": "Agenda", "/tarefas": "Tarefas e rotinas", "/pessoas": "Pessoas", "/painel": "Painel", "/gastos": "Gastos", "/dre": "Resultado do mês (DRE)", "/dre-gerencial": "Resultado gerencial", "/dfc": "Fluxo de caixa", "/balanco": "Balanço patrimonial",
  "/razao": "Lançamentos", "/categorias": "Categorias e orçamento", "/comerciantes": "Comerciantes", "/regras": "Regras de classificação",
  "/revisao": "Revisão", "/patrimonio": "Patrimônio e bolsos", "/carteira": "Carteira", "/cartoes": "Cartões", "/planejamento": "Planejamento",
  "/conexoes": "Conexões", "/config": "Configurações", "/saude": "Saúde dos dados", "/imposto-de-renda": "Imposto de renda",
};
/** Telas que leem uma janela de meses (as demais usam só o mês). */
const WINDOWED = new Set(["/gastos", "/razao"]);
const MONTHLESS = new Set(["/", "/agenda", "/tarefas", "/pessoas", "/patrimonio", "/balanco", "/regras", "/revisao", "/carteira", "/cartoes", "/planejamento", "/conexoes", "/config", "/comerciantes", "/saude", "/imposto-de-renda"]);

export function Layout() {
  const { month, setMonth, win, setWin, start } = useMonth();
  const loc = useLocation();
  const qc = useQueryClient();
  const toast = useToast();
  const reviews = useQuery({ queryKey: ["reviews-count"], queryFn: () => api<any[]>("/api/reviews"), refetchInterval: 60_000 });
  const reviewCount = reviewSummary(reviews.data).pending;
  const ob = useOnboarding();
  const [menuOpen, setMenuOpen] = useState(false);
  const inFinance = FINANCE_PATHS.has(loc.pathname);
  const [finOpen, setFinOpen] = useState<boolean>(() => { try { return localStorage.getItem(FIN_KEY) !== "0"; } catch { return true; } });
  const toggleFin = () => { const v = !finOpen; setFinOpen(v); try { localStorage.setItem(FIN_KEY, v ? "1" : "0"); } catch { /* sem armazenamento */ } };
  useEffect(() => setMenuOpen(false), [loc.pathname]);
  const noConnection = !!ob.data && ob.data.items === 0;
  const sync = useQuery({ queryKey: ["sync-status"], queryFn: () => api<any>("/api/sync/status"),
    refetchInterval: (q) => (q.state.data?.running ? 1500 : 30_000) });
  const startSync = useApiMutation({
    mutationFn: () => api<any>("/api/sync", { method: "POST", body: {} }),
    successMessage: (r) => (r.started ? "Sincronização iniciada" : "Já existe uma sincronização em andamento"),
    invalidate: [["sync-status"]],
  });
  const running = !!sync.data?.running;
  const was = useRef(running);
  useEffect(() => {
    if (was.current && !running) { qc.invalidateQueries(); toast(sync.data?.last_error ? `Sincronização terminou com erro: ${sync.data.last_error}` : "Sincronização concluída", !!sync.data?.last_error); }
    was.current = running;
  }, [running, qc, toast]);

  const hidden = usePrivacy();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === "p") { e.preventDefault(); togglePrivate(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const logout = async () => { await api("/api/auth/logout", { method: "POST" }); location.reload(); };
  const title = TITLES[loc.pathname] ?? "Life OS";
  const last = sync.data?.last_ok_at ?? null;
  const status = running ? `Sincronizando: ${sync.data?.step ?? ""}` : last ? `Atualizado ${dateTime(last)}` : noConnection ? "Nenhum banco conectado" : "Aguardando primeira sincronização";
  const bare = MONTHLESS.has(loc.pathname) && !WINDOWED.has(loc.pathname);
  const privacyBtn = (
    <button className="btn ghost" onClick={togglePrivate} aria-pressed={hidden} title={hidden ? "Mostrar valores (Shift+P)" : "Ocultar valores (Shift+P)"}
      aria-label={hidden ? "Mostrar valores" : "Ocultar valores"}>{hidden ? <EyeOff size={15} /> : <Eye size={15} />}</button>
  );
  const syncBtn = noConnection
    ? <NavLink className="btn primary" to="/conexoes" aria-label="Conectar banco"><PlugZap size={14} /> <span className="hide-sm">Conectar banco</span></NavLink>
    : <button className="btn" onClick={() => startSync.mutate()} disabled={running} title="Buscar novidades nos bancos agora" aria-label="Sincronizar">
        <RefreshCw size={14} className={running ? "spin" : ""} /> <span className="hide-sm">Sincronizar</span></button>;

  return (
    <div className={`shell ${menuOpen ? "menu-open" : ""}`}>
      <div className="mobilebar">
        <button className="btn ghost" onClick={() => setMenuOpen(true)} aria-label="Abrir menu" aria-expanded={menuOpen}><Menu size={18} /></button>
        <div className="mobile-title">
          <b>{title}</b>
          <span className="sync-line"><span className={`dot ${running ? "run" : noConnection ? "idle" : ""}`} />{status}</span>
        </div>
        {privacyBtn}
        {syncBtn}
      </div>
      {menuOpen && <div className="nav-backdrop" onClick={() => setMenuOpen(false)} />}
      <nav className="sidebar" aria-label="Navegação">
        <div className="brand"><span className="logo"><Sparkles size={16} /></span>
          <div><b>Life OS</b><small>vida, agenda e finanças</small></div>
          <button className="btn ghost sm nav-close" onClick={() => setMenuOpen(false)} aria-label="Fechar menu"><X size={16} /></button></div>
        <div className="nav-group">
          <h6>Meu dia</h6>
          {LIFE.map((it) => (
            <NavLink key={it.to} to={it.to} end={it.to === "/"} title={it.hint}>
              <span className="mod-dot" style={{ background: it.color }}><it.icon size={13} strokeWidth={2.2} /></span> {it.label}
            </NavLink>
          ))}
        </div>
        <div className="nav-group">
          <h6>Finanças</h6>
          <button className="nav-toggle" onClick={toggleFin} aria-expanded={finOpen || inFinance}>
            <span className="mod-dot" style={{ background: "#059669", color: "#fff", width: 22, height: 22, borderRadius: 7, display: "grid", placeItems: "center" }}><Landmark size={13} strokeWidth={2.2} /></span>
            CFO pessoal
            {reviewCount > 0 && !(finOpen || inFinance) && <span className="count" style={{ marginLeft: "auto" }}>{reviewCount}</span>}
            <ChevronRight size={14} className="chev" />
          </button>
        </div>
        {(finOpen || inFinance) && FINANCE.map((g) => (
          <div className="nav-group sub" key={g.group}>
            <h6>{g.group}</h6>
            {g.items.map((it) => (
              <NavLink key={it.to} to={it.to} title={it.hint}>
                <it.icon size={16} strokeWidth={1.8} /> {it.label}
                {it.badge && reviewCount > 0 && <span className="count" aria-label={`${reviewCount} pendentes`}>{reviewCount}</span>}
              </NavLink>
            ))}
          </div>
        ))}
        <div className="nav-group">
          <h6>Sistema</h6>
          {SYSTEM.map((it) => (
            <NavLink key={it.to} to={it.to} title={it.hint}><it.icon size={16} strokeWidth={1.8} /> {it.label}</NavLink>
          ))}
        </div>
        {DEMO ? <div className="sidebar-foot"><span>Demonstração com dados fictícios.</span></div> : <div className="sidebar-foot">
          <a href="/api/export.xlsx" className="soft" style={{ display: "flex", gap: 8, alignItems: "center", textDecoration: "none" }}>
            <FileSpreadsheet size={15} /> Exportar Excel</a>
          <a href="/api/export.csv" className="soft" style={{ display: "flex", gap: 8, alignItems: "center", textDecoration: "none" }}>
            <Download size={15} /> Exportar razão (CSV)</a>
          <button className="btn ghost sm" onClick={logout} style={{ justifyContent: "flex-start", padding: 0 }}><LogOut size={14} /> Sair</button>
        </div>}
      </nav>
      <div className="main">
        <header className={`topbar ${bare ? "bare" : ""}`}>
          <h1>{title}</h1>
          {!MONTHLESS.has(loc.pathname) && (
            <div className="segmented month-picker" role="group" aria-label="Mês">
              <button onClick={() => setMonth(addMonth(month, -1))} aria-label="Mês anterior"><ChevronLeft size={15} /></button>
              <button className="on" style={{ minWidth: 150 }} title="Voltar para o mês atual" onClick={() => setMonth(thisMonth())}>{monthLong(month)}</button>
              <button onClick={() => setMonth(addMonth(month, 1))} aria-label="Próximo mês" disabled={month >= thisMonth()}><ChevronRight size={15} /></button>
            </div>
          )}
          {WINDOWED.has(loc.pathname) && (
            <div className="segmented window-picker" role="group" aria-label="Janela de meses">
              {WINDOWS.map(([k, l, tip]) => <button key={k} className={win === k ? "on" : ""} aria-pressed={win === k} title={tip}
                onClick={() => setWin(k)}>{l}</button>)}
            </div>
          )}
          {WINDOWED.has(loc.pathname) && win !== "1" && <span className="sync-line range-line">{monthLabel(start)} a {monthLabel(month)}</span>}
          <div className="spacer" />
          <span className="sync-line top-status">
            <span className={`dot ${running ? "run" : noConnection ? "idle" : ""}`} />{status}
          </span>
          <span className="top-actions">{privacyBtn}{syncBtn}</span>
        </header>
        <main className="content" key={hidden ? "oculto" : "visivel"}>
          {DEMO && <div className="callout info demo-note" role="note"><div className="grow"><b>Demonstração.</b> Pessoa, banco e valores são fictícios.
            Navegue à vontade: botões de alterar respondem que nada é salvo.</div></div>}
          <Outlet />
        </main>
      </div>
      <nav className="tabbar" aria-label="Atalhos">
        {TABBAR.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === "/"}>
            <t.icon size={20} strokeWidth={1.8} />
            <span>{t.label}</span>
            {t.to === "/painel" && reviewCount > 0 && <b className="tab-count" aria-label={`${reviewCount} pendentes`}>{reviewCount}</b>}
          </NavLink>
        ))}
        <button onClick={() => setMenuOpen(true)} aria-label="Mais telas" aria-expanded={menuOpen}><Menu size={20} strokeWidth={1.8} /><span>Mais</span></button>
      </nav>
    </div>
  );
}

export { monthLabel, Landmark };
