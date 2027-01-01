import {
  Activity, ArrowRight, BookOpen, Check, ChevronDown, CircleAlert, Clock3, FileText,
  FolderKanban, Gauge, Layers3, LogOut, Plus, Search, Settings2, Shield,
  ShieldCheck, Upload, Users, X, ClipboardList,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { api, formatDate, patchJson, postJson, roleLabel, type Answer, type Category, type ObmeUser, type SiteMode } from "@/lib/obme-api";
import RegistrationAdminView from "@/pages/RegistrationAdminView";
import ExamResultsAdmin from "@/pages/ExamResultsAdmin";
import DocumentCenterPage from "@/pages/DocumentCenterPage";
import ProofEditorPage from "@/pages/ProofEditorPage";
import PortalAccountsAdmin from "@/pages/PortalAccountsAdmin";
import ExamSettingsPanel from "@/pages/ExamSettingsPanel";
import { DEFAULT_OBME_PRIVACY_NOTICE, OBME_PRIVACY_CHANNEL } from "../../../shared/obmePrivacy";
import { ADMIN_PANEL_LOCK_UNTIL, isAdminPanelLocked } from "../../../shared/obmeAdminAccess";

const nav = [
  { label: "Visão geral", href: "/admin", icon: Gauge, roles: ["rm_vision", "admin"] },
  { label: "Publicações", href: "/admin/obme/banca", icon: FileText, roles: ["rm_vision", "admin", "banca"] },
  { label: "Provas e gabaritos", href: "/admin/obme/documentos", icon: FolderKanban, roles: ["rm_vision", "banca"] },
  { label: "Elaborar prova", href: "/admin/obme/documentos/fase-de-prova", icon: FileText, roles: ["rm_vision", "banca"] },
  { label: "Gabaritos", href: "/admin/obme/gabaritos", icon: BookOpen, roles: ["rm_vision", "admin"] },
  { label: "Categorias", href: "/admin/obme/gabaritos", icon: Layers3, roles: ["rm_vision", "admin"] },
  { label: "Inscrições", href: "/admin/ptpivation/567890/inscricao", icon: Users, roles: ["rm_vision", "admin"] },
  { label: "Resultados das provas", href: "/admin/obme/resultados", icon: ClipboardList, roles: ["rm_vision", "admin"] },
  { label: "Datas da prova", href: "/admin/obme/prova", icon: Clock3, roles: ["rm_vision"] },
  { label: "Contas do portal", href: "/admin/obme/portal", icon: Users, roles: ["rm_vision"] },
  { label: "Usuários", href: "/admin/usuarios", icon: Users, roles: ["rm_vision"] },
  { label: "Segurança", href: "/admin/seguranca", icon: Shield, roles: ["rm_vision"] },
  { label: "Configurações", href: "/admin/configuracoes", icon: Settings2, roles: ["rm_vision"] },
];

function routeTitle(path: string, role: string) {
  if (path === "/admin/obme/prova") return "Datas e acesso à prova";
  if (path === "/admin/obme/documentos/fase-de-prova") return "Elaboração de prova";
  if (path.includes("/usuarios")) return "Gerenciamento de usuários";
  if (path.includes("/configuracoes")) return "Configurações do sistema";
  if (path.includes("/seguranca")) return "Segurança e atividades";
  if (path.includes("/inscricoes") || path === "/admin/ptpivation/567890/inscricao") return "Gerenciamento de inscrições";
  if (path.includes("/resultados")) return "Central de Resultados";
  if (path.includes("/portal")) return "Contas do portal de participantes";
  if (path.includes("/documentos")) return "Provas e gabaritos";
  if (path.includes("/gabaritos")) return "Gabaritos e categorias";
  if (path.includes("/banca")) return role === "banca" ? "Central de publicação" : "Publicações OBME";
  return "Visão geral";
}

export default function AdminPage() {
  const [path, setLocation] = useLocation();
  const [panelLocked, setPanelLocked] = useState(() => isAdminPanelLocked());
  const [user, setUser] = useState<ObmeUser | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (panelLocked) return;
    api<{ user: ObmeUser | null }>("/api/obme/me").then((result) => {
      if (!result.user) { setLocation("/login"); return; }
      setUser(result.user);
      if (result.user.role === "participant") setLocation("/obme/plataforma/portal/");
    }).catch((error: Error) => { setErr(error.message); }).finally(() => setLoaded(true));
  }, [setLocation, panelLocked]);
  useEffect(() => {
    if (!panelLocked) return;
    const timer = window.setTimeout(() => setPanelLocked(false), Math.max(0, ADMIN_PANEL_LOCK_UNTIL - Date.now()));
    return () => window.clearTimeout(timer);
  }, [panelLocked]);
  if (panelLocked) return null;
  const logout = async () => { try { await postJson("/api/obme/logout", {}); } finally { setLocation("/login"); } };
  if (!loaded) return <div className="app-loading"><span className="loader-mark">Σ</span><span>Preparando a central de controle</span></div>;
  if (!user) return <div className="app-loading"><span>{err || "Redirecionando para autenticação…"}</span><Link href="/login">Ir para o login</Link></div>;
  if (user.role === "participant") return <div className="app-loading"><span>Esta é uma conta de participante.</span><Link href="/obme/plataforma/portal/">Abrir meu portal</Link></div>;
  if (user.mustChangePassword) return <ForcePasswordChange user={user} onDone={() => setUser({ ...user, mustChangePassword: false })} />;
  const title = routeTitle(path, user.role);
  return <div className="admin-shell">
    <aside className={`admin-sidebar ${menuOpen ? "open" : ""}`}>
      <div className="admin-brand-row"><Link href="/admin" className="brand brand-compact"><span className="brand-mark"><img src="/assets/obme-logo-2026.png" alt="" /></span><span className="brand-text"><strong>OBME</strong><small>Central administrativa</small></span></Link><button className="sidebar-close mobile-only" onClick={() => setMenuOpen(false)} aria-label="Fechar menu"><X size={18} /></button></div>
      <div className="workspace-label"><span className="workspace-dot" /> RM VISION · ADMINISTRAÇÃO</div>
      <nav className="admin-nav" aria-label="Menu administrativo">
        {nav.filter((item) => item.roles.includes(user.role) && (item.href !== "/admin/obme/documentos" && item.href !== "/admin/obme/documentos/fase-de-prova" || user.role === "rm_vision" || user.permissions.documentsAccess === true)).map(({ label, href, icon: Icon }) => <Link key={label} href={href} className={`admin-nav-link ${path === href || (href === "/admin/ptpivation/567890/inscricao" && path === "/admin/obme/inscricoes") || (href !== "/admin" && path.startsWith(href) && href !== "/admin/obme/documentos") ? "active" : ""}`} onClick={() => setMenuOpen(false)}><Icon size={17} strokeWidth={1.8} /><span>{label}</span>{label === "Publicações" && user.role === "banca" && <span className="nav-arrow"><ArrowRight size={14} /></span>}</Link>)}
      </nav>
      <div className="sidebar-bottom"><Link href="/" className="sidebar-site-link"><span>Visualizar site</span><ArrowRight size={14} /></Link><div className="sidebar-user"><div className="avatar-initial">{user.name.slice(0, 1).toUpperCase()}</div><div className="sidebar-user-copy"><strong>{user.name}</strong><span>{roleLabel(user.role)}</span></div><button title="Sair" aria-label="Sair" onClick={logout} className="logout-button"><LogOut size={16} /></button></div><div className="admin-credit">Desenvolvido por RM VISION</div></div>
    </aside>
    {menuOpen && <button className="sidebar-backdrop mobile-only" aria-label="Fechar menu" onClick={() => setMenuOpen(false)} />}
    <main className="admin-main"><header className="admin-topbar"><button className="menu-toggle mobile-only" onClick={() => setMenuOpen(true)} aria-label="Abrir menu"><span /><span /><span /></button><div><span className="admin-breadcrumb">CENTRAL DE CONTROLE <span>/</span> {title.toUpperCase()}</span><h1>{title}</h1></div><div className="topbar-right"><span className="secure-indicator"><span /> Sessão segura</span><div className="topbar-initial">{user.name.slice(0, 1).toUpperCase()}</div></div></header><div className="admin-content">
      {path === "/admin/obme/prova" ? user.role === "rm_vision" ? <ExamSettingsPanel /> : <div className="surface-card"><h2>Acesso não autorizado</h2><p>Somente RM VISION pode alterar as datas da prova e os administradores autorizados.</p></div> : path.includes("/documentos") ? user.role === "rm_vision" || (user.role === "banca" && user.permissions.documentsAccess === true) ? path === "/admin/obme/documentos/fase-de-prova" ? <ProofEditorPage user={user} /> : <DocumentCenterPage user={user} /> : <div className="surface-card"><h2>Acesso não autorizado</h2><p>RM VISION precisa conceder acesso à central documental.</p></div> : path.includes("/portal") && user.role === "rm_vision" ? <PortalAccountsAdmin /> : path.includes("/usuarios") && user.role === "rm_vision" ? <UsersView /> : path.includes("/configuracoes") && user.role === "rm_vision" ? <SettingsView /> : path.includes("/seguranca") && user.role === "rm_vision" ? <SecurityView /> : path.includes("/resultados") && user.role !== "banca" ? <ExamResultsAdmin /> : (path.includes("/inscricoes") || path === "/admin/ptpivation/567890/inscricao") && user.role !== "banca" ? <RegistrationAdminView /> : path.includes("/gabaritos") ? <AnswersView user={user} /> : path.includes("/banca") || user.role === "banca" ? <AnswersView user={user} /> : <Overview user={user} />}
    </div><footer className="admin-footer"><span>© OBME — Todos os direitos reservados.</span><span>Desenvolvido por RM VISION. · Todos os direitos do site reservados à RM VISION / OBME.</span></footer></main>
  </div>;
}

function ForcePasswordChange({ user, onDone }: { user: ObmeUser; onDone: () => void }) {
  const [error, setError] = useState(""); const [done, setDone] = useState(false);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError("");
    const data = new FormData(event.currentTarget);
    try { await postJson("/api/obme/password", { newPassword: data.get("newPassword") }); setDone(true); onDone(); }
    catch (e) { setError((e as Error).message); }
  };
  return <main className="password-gate"><div className="auth-card"><div className="auth-card-head"><span className="auth-symbol"><ShieldCheck /></span><div><span className="section-index">PRIMEIRO ACESSO</span><h2>Atualize sua senha</h2></div></div><p>Olá, {user.name}. Por segurança, defina uma senha pessoal para continuar.</p>{error && <div className="alert alert-error">{error}</div>}{done ? <button className="button button-dark" onClick={() => window.location.reload()}>Continuar</button> : <form className="form-stack" onSubmit={submit}><label>Nova senha<input name="newPassword" type="password" minLength={14} required autoComplete="new-password" /></label><p className="field-help">Mínimo de 14 caracteres, com letras maiúsculas, minúsculas e números.</p><button className="button button-dark button-full">Salvar nova senha <ArrowRight size={16} /></button></form>}</div></main>;
}

type Summary = { accounts: { role: string; status: string; total: number }[]; answers: { status: string; total: number; pdfs: number; links: number }[]; categories: number; years: number; recent: Answer[]; activity: { id: string; action: string; createdAt: string }[] };
function Overview({ user }: { user: ObmeUser }) {
  const [data, setData] = useState<Summary | null>(null); const [error, setError] = useState("");
  useEffect(() => { api<Summary>("/api/obme/admin/summary").then(setData).catch((e: Error) => setError(e.message)); }, []);
  const countAccounts = (status?: string) => (data?.accounts ?? []).filter((row) => !status || row.status === status).reduce((sum, row) => sum + Number(row.total), 0);
  const countAnswers = (status: string) => Number(data?.answers.find((row) => row.status === status)?.total ?? 0);
  const published = countAnswers("published");
  return <>
    <div className="welcome-strip"><div><span className="section-index">CENTRAL DE CONTROLE — RM VISION</span><h2>Olá, {user.name.split(" ")[0]}.</h2><p>Acompanhe as publicações e a operação da plataforma OBME.</p></div><div className="welcome-badge"><ShieldCheck size={16} /><span>{roleLabel(user.role)}</span></div></div>
    {error && <div className="alert alert-warning">{error}</div>}
    <div className="metric-grid"><Metric icon={Users} label="Contas ativas" value={countAccounts("active")} note={`${countAccounts()} cadastradas`} /><Metric icon={FileText} label="Gabaritos publicados" value={published} note={`${countAnswers("draft")} rascunhos`} /><Metric icon={FolderKanban} label="Categorias" value={data?.categories ?? "—"} note={`${data?.years ?? "—"} anos disponíveis`} /><Metric icon={Activity} label="Arquivos e links" value={Number(data?.answers.reduce((sum, row) => sum + Number(row.pdfs || 0) + Number(row.links || 0), 0) ?? 0)} note="Materiais cadastrados" /></div>
    <div className="dashboard-columns"><section className="surface-card"><div className="card-heading"><div><span className="section-index">ACERVO</span><h3>Últimas publicações</h3></div><Link href="/admin/obme/banca" className="text-link">Ver todas <ArrowRight size={15} /></Link></div>{!data ? <LoadingRows /> : data.recent.length ? <div className="compact-list">{data.recent.map((item) => <div className="compact-row" key={item.id}><div className="file-tile"><FileText size={17} /></div><div className="compact-copy"><strong>{item.title}</strong><span>{item.year} · {item.categoryName}</span></div><Status status={item.status} /></div>)}</div> : <Empty text="Ainda não há publicações." />}</section>
      <section className="surface-card"><div className="card-heading"><div><span className="section-index">VISÃO OPERACIONAL</span><h3>Resumo do acervo</h3></div></div><div className="summary-lines"><div><span>Publicados</span><strong>{published}</strong></div><div><span>Rascunhos</span><strong>{countAnswers("draft")}</strong></div><div><span>Despublicados</span><strong>{countAnswers("unpublished")}</strong></div><div><span>Contas bloqueadas</span><strong>{countAccounts("blocked")}</strong></div></div><Link href="/admin/configuracoes" className="summary-link">Configurar estado do site <ArrowRight size={15} /></Link></section></div>
  </>;
}
function Metric({ icon: Icon, label, value, note }: { icon: typeof Users; label: string; value: number | string; note: string }) { return <section className="metric-card"><div className="metric-top"><span>{label}</span><Icon size={18} /></div><strong className="metric-value">{value}</strong><span className="metric-note">{note}</span></section>; }
function LoadingRows() { return <div className="empty-inline">Carregando dados persistidos…</div>; }
function Empty({ text }: { text: string }) { return <div className="empty-inline">{text}</div>; }
function Status({ status }: { status: string }) { const label = status === "published" ? "Publicado" : status === "unpublished" ? "Retirado" : status === "active" ? "Ativo" : status === "blocked" ? "Bloqueado" : "Rascunho"; return <span className={`status-pill status-${status}`}>{label}</span>; }

function AnswersView({ user }: { user: ObmeUser }) {
  const [items, setItems] = useState<Answer[]>([]); const [categories, setCategories] = useState<Category[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [query, setQuery] = useState(""); const [showForm, setShowForm] = useState(false); const [editing, setEditing] = useState<Answer | null>(null);
  const [categoryName, setCategoryName] = useState(""); const [categoryError, setCategoryError] = useState("");
  const isBanca = user.role === "banca";
  const refresh = async () => {
    setLoading(true);
    try { const [list, cats] = await Promise.all([api<{ items: Answer[] }>(`/api/obme/answers?${new URLSearchParams(query ? { q: query } : {})}`), api<Category[]>("/api/obme/categories")]); setItems(list.items); setCategories(cats); }
    catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  };
  useEffect(() => { void refresh(); }, [query]);
  const filtered = useMemo(() => items, [items]);
  const setStatus = async (item: Answer, status: string) => { if (!window.confirm(`${status === "published" ? "Publicar" : "Retirar do ar"} “${item.title}”?`)) return; try { await patchJson(`/api/obme/answers/${item.id}`, { status }); setNotice("Status atualizado."); await refresh(); } catch (e) { setError((e as Error).message); } };
  const remove = async (item: Answer) => { if (!window.confirm(`Excluir permanentemente “${item.title}”?`)) return; try { await api(`/api/obme/answers/${item.id}`, { method: "DELETE" }); setNotice("Publicação excluída."); await refresh(); } catch (e) { setError((e as Error).message); } };
  const saveCategory = async (event: React.FormEvent<HTMLFormElement>) => { event.preventDefault(); setCategoryError(""); try { await postJson("/api/obme/categories", { name: categoryName }); setCategoryName(""); setNotice("Categoria cadastrada."); await refresh(); } catch (e) { setCategoryError((e as Error).message); } };
  const title = isBanca ? "Central de publicação — Gabaritos OBME" : "Gabaritos e categorias";
  return <><div className="section-page-heading"><div><span className="section-index">MÓDULO DE GABARITOS</span><h2>{title}</h2><p>{isBanca ? "Publique materiais oficiais e acompanhe o status dos seus envios." : "Organize as publicações oficiais, os anos e as categorias."}</p></div><button className="button button-dark" onClick={() => { setEditing(null); setShowForm(true); }}><Plus size={17} /> Publicar novo gabarito</button></div>
    {notice && <div className="alert alert-success"><Check size={16} />{notice}<button onClick={() => setNotice("")} aria-label="Fechar"><X size={15} /></button></div>}{error && <div className="alert alert-error">{error}<button onClick={() => setError("")}><X size={15} /></button></div>}
    {showForm && <AnswerForm categories={categories} answer={editing} onClose={() => setShowForm(false)} onSaved={async () => { setShowForm(false); setNotice("Publicação salva com sucesso."); await refresh(); }} />}
    <div className="admin-toolbar"><label className="search-field admin-search"><Search size={17} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar título, ano ou categoria" /></label><span className="result-total">{items.length} publicação{items.length === 1 ? "" : "ões"}</span></div>
    <section className="surface-card table-surface"><div className="data-table-wrap"><table className="data-table"><thead><tr><th>Publicação</th><th>Edição</th><th>Categoria</th><th>Formato</th><th>Status</th><th>Data</th><th><span className="sr-only">Ações</span></th></tr></thead><tbody>{loading ? <tr><td colSpan={7} className="table-empty">Carregando publicações…</td></tr> : filtered.length ? filtered.map((item) => <tr key={item.id}><td><div className="table-title"><span className="file-tile"><FileText size={16} /></span><div><strong>{item.title}</strong><small>{item.description || "Sem descrição"}</small></div></div></td><td>{item.year}</td><td>{item.categoryName || "—"}</td><td>{item.hasPdf ? "PDF" : "Link"}{item.hasPdf && item.externalUrl ? " + link" : ""}</td><td><Status status={item.status} /></td><td>{formatDate(item.publishedAt || item.createdAt)}</td><td><div className="table-actions"><button title="Editar" onClick={() => { setEditing(item); setShowForm(true); }}><Settings2 size={15} /></button>{item.status !== "published" ? <button title="Publicar" onClick={() => setStatus(item, "published")}><Check size={15} /></button> : <button title="Retirar do ar" onClick={() => setStatus(item, "unpublished")}><X size={15} /></button>}<button title="Excluir" onClick={() => remove(item)} className="danger-icon"><X size={15} /></button></div></td></tr>) : <tr><td colSpan={7} className="table-empty">Nenhuma publicação encontrada. Cadastre um gabarito para começar.</td></tr>}</tbody></table></div></section>
    <section className="surface-card category-manager"><div className="card-heading"><div><span className="section-index">ORGANIZAÇÃO</span><h3>Categorias e níveis</h3></div><span className="result-total">{categories.length} categorias</span></div><div className="category-chips">{categories.map((category) => <span className="category-chip" key={category.id}>{category.name}</span>)}{categories.length === 0 && <span className="muted">Nenhuma categoria cadastrada.</span>}</div><form className="category-add" onSubmit={saveCategory}><label><span className="sr-only">Nome da categoria</span><input value={categoryName} onChange={(e) => setCategoryName(e.target.value)} placeholder="Nova categoria (ex.: Nível 1)" required /></label><button className="button button-outline" type="submit"><Plus size={16} /> Adicionar</button></form>{categoryError && <p className="inline-error">{categoryError}</p>}</section>
  </>;
}

function AnswerForm({ categories, answer, onClose, onSaved }: { categories: Category[]; answer: Answer | null; onClose: () => void; onSaved: () => void }) {
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [kind, setKind] = useState<"pdf" | "link" | "both">(answer?.publicationType ?? "pdf");
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError("");
    const form = event.currentTarget; const values = new FormData(form); const pdf = values.get("pdf") as File | null;
    const hasExistingPdf = Boolean(answer?.hasPdf);
    if (["pdf", "both"].includes(kind) && !pdf?.size && !hasExistingPdf) { setError("Selecione o arquivo PDF antes de salvar."); setBusy(false); return; }
    if (["link", "both"].includes(kind) && !String(values.get("externalUrl") || "")) { setError("Informe um endereço HTTPS seguro."); setBusy(false); return; }
    try {
      let id = answer?.id;
      const payload = { title: values.get("title"), year: Number(values.get("year")), categoryId: values.get("categoryId"), description: values.get("description"), publicationType: kind, externalUrl: values.get("externalUrl") || null, status: answer?.status ?? "draft" };
      if (answer) await patchJson(`/api/obme/answers/${answer.id}`, payload);
      else id = (await postJson("/api/obme/answers", { ...payload, status: "draft" }) as { id: string }).id;
      if (pdf?.size && id) {
        if (pdf.type !== "application/pdf" && !pdf.name.toLowerCase().endsWith(".pdf")) throw new Error("Selecione um arquivo com extensão PDF.");
        const response = await fetch(`/api/obme/answers/${id}/pdf`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/pdf", "X-File-Name": encodeURIComponent(pdf.name) }, body: pdf });
        const data = await response.json(); if (!response.ok) throw new Error(data?.error || "Não foi possível enviar o PDF.");
      }
      if (values.get("status") === "published" && id) await patchJson(`/api/obme/answers/${id}`, { status: "published" });
      await onSaved();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return <div className="modal-backdrop" role="presentation"><section className="form-modal" role="dialog" aria-modal="true" aria-labelledby="answer-form-title"><div className="modal-heading"><div><span className="section-index">PUBLICAÇÃO OFICIAL</span><h2 id="answer-form-title">{answer ? "Editar gabarito" : "Novo gabarito"}</h2></div><button className="icon-button" onClick={onClose} aria-label="Fechar"><X size={18} /></button></div>
    {error && <div className="alert alert-error">{error}</div>}
    <form onSubmit={save} className="form-grid"><label className="field-wide">Título do gabarito<input name="title" required maxLength={200} defaultValue={answer?.title ?? ""} placeholder="Gabarito Oficial — OBME 2026" /></label><label>Ano da prova<input name="year" type="number" min={2000} max={2100} defaultValue={answer?.year ?? new Date().getFullYear()} required /></label><label>Categoria<select name="categoryId" required defaultValue={answer?.categoryId ?? ""}><option value="" disabled>Selecione uma categoria</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label className="field-wide">Descrição<textarea name="description" maxLength={5000} rows={3} defaultValue={answer?.description ?? ""} placeholder="Informações sobre a edição e o material." /></label><label>Tipo de publicação<select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}><option value="pdf">Arquivo PDF</option><option value="link">Link externo</option><option value="both">PDF e link externo</option></select></label><label>Status<select name="status" defaultValue={answer?.status === "published" ? "published" : "draft"}><option value="draft">Salvar como rascunho</option><option value="published">Publicar</option></select></label>{["link", "both"].includes(kind) && <label className="field-wide">Link externo (HTTPS)<input name="externalUrl" type="url" pattern="https://.*" defaultValue={answer?.externalUrl ?? ""} placeholder="https://…" /></label>}{["pdf", "both"].includes(kind) && <label className="field-wide upload-field"><span>Arquivo PDF <small>(máximo 10 MB; cifrado antes de persistir)</small></span><span className="upload-control"><Upload size={17} /><span>{answer?.hasPdf ? `${answer.fileName || "PDF atual"} · substituir opcionalmente` : "Selecionar arquivo PDF"}</span><input name="pdf" type="file" accept="application/pdf,.pdf" /></span></label>}
    <div className="modal-actions field-wide"><button type="button" className="button button-outline" onClick={onClose}>Cancelar</button><button className="button button-dark" disabled={busy}>{busy ? "Salvando…" : answer ? "Salvar alterações" : "Salvar gabarito"}<ArrowRight size={16} /></button></div></form></section></div>;
}

function UsersView() {
  const [users, setUsers] = useState<ObmeUser[]>([]); const [showForm, setShowForm] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const refresh = () => api<ObmeUser[]>("/api/obme/admin/users").then(setUsers).catch((e: Error) => setError(e.message));
  useEffect(() => { void refresh(); }, []);
  const create = async (event: React.FormEvent<HTMLFormElement>) => { event.preventDefault(); setError(""); const data = new FormData(event.currentTarget); try { await postJson("/api/obme/admin/users", { fullName: data.get("fullName"), email: data.get("email"), role: data.get("role"), password: data.get("password") }); setShowForm(false); setNotice("Conta criada. O usuário entra com o e-mail e a senha definidos."); await refresh(); } catch (e) { setError((e as Error).message); } };
  const changeStatus = async (target: ObmeUser) => { const status = target.status === "active" ? "blocked" : "active"; if (!window.confirm(`${status === "blocked" ? "Bloquear" : "Desbloquear"} ${target.name}?`)) return; try { await patchJson(`/api/obme/admin/users/${target.id}`, { status }); await refresh(); } catch (e) { setError((e as Error).message); } };
  const changeDocumentPermission = async (target: ObmeUser, key: "documentsAccess" | "documentsPublish", value: boolean) => {
    const documentPermissions = { documentsAccess: target.permissions.documentsAccess === true, documentsPublish: target.permissions.documentsPublish === true, [key]: value };
    if (!documentPermissions.documentsAccess) documentPermissions.documentsPublish = false;
    setError("");
    try { await patchJson(`/api/obme/admin/users/${target.id}`, { documentPermissions }); setNotice("Permissões da Central de Provas e Gabaritos atualizadas."); await refresh(); }
    catch (e) { setError((e as Error).message); }
  };
  return <><div className="section-page-heading"><div><span className="section-index">ACESSO À PLATAFORMA</span><h2>Gerenciamento de usuários</h2><p>Cadastre e controle as contas da Banca e dos administradores operacionais.</p></div><button className="button button-dark" onClick={() => setShowForm(!showForm)}><Plus size={17} /> Cadastrar usuário</button></div>{error && <div className="alert alert-error">{error}</div>}{notice && <div className="alert alert-warning">{notice}<button onClick={() => setNotice("")}><X size={15} /></button></div>}
    {showForm && <section className="surface-card user-create-card"><div className="card-heading"><div><span className="section-index">NOVA CONTA</span><h3>Dados do usuário</h3></div><button className="icon-button" onClick={() => setShowForm(false)}><X size={18} /></button></div><form onSubmit={create} className="form-grid"><label>Nome completo<input name="fullName" required /></label><label>E-mail para login<input name="email" type="email" required maxLength={320} autoCapitalize="none" /></label><label>Função<select name="role"><option value="banca">Banca</option><option value="admin">Administrador</option></select></label><label className="field-wide">Senha de acesso<input type="password" name="password" required minLength={8} autoComplete="new-password" /><small>8+ caracteres e pelo menos dois tipos de caracteres. O usuário poderá entrar imediatamente.</small></label><div className="modal-actions field-wide"><span className="field-help">Nenhum e-mail é enviado automaticamente.</span><button className="button button-dark">Criar conta</button></div></form></section>}
    <section className="surface-card table-surface"><div className="data-table-wrap"><table className="data-table"><thead><tr><th>Usuário</th><th>Função</th><th>E-mail</th><th>Status</th><th>Último acesso</th><th>Ação / permissões documentais</th></tr></thead><tbody>{users.map((user) => <tr key={user.id}><td><strong>{user.name}</strong><small className="table-subline">@{user.username}</small></td><td>{roleLabel(user.role)}</td><td>{user.email || "—"}</td><td><Status status={user.status} /></td><td>{formatDate(user.lastSignedIn)}</td><td>{user.role === "banca" ? <div className="document-rbac-controls"><label><input type="checkbox" checked={user.permissions.documentsAccess === true} onChange={(event) => void changeDocumentPermission(user, "documentsAccess", event.target.checked)} />Acessar central</label><label><input type="checkbox" checked={user.permissions.documentsPublish === true} disabled={user.permissions.documentsAccess !== true} onChange={(event) => void changeDocumentPermission(user, "documentsPublish", event.target.checked)} />Publicar documentos</label><button className="table-text-action" onClick={() => changeStatus(user)}>{user.status === "active" ? "Bloquear" : "Desbloquear"}</button></div> : user.role !== "rm_vision" && <button className="table-text-action" onClick={() => changeStatus(user)}>{user.status === "active" ? "Bloquear" : "Desbloquear"}</button>}</td></tr>)}{!users.length && <tr><td colSpan={6} className="table-empty">Nenhuma conta registrada.</td></tr>}</tbody></table></div></section>
  </>;
}

function SettingsView() {
  const [settings, setSettings] = useState<{ siteMode: SiteMode; maxPdfBytes: number; pdfEncryptionConfigured: boolean; setupTokenConfigured: boolean } | null>(null); const [error, setError] = useState(""); const [notice, setNotice] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { api<typeof settings>("/api/obme/admin/settings").then((value) => setSettings(value as NonNullable<typeof settings>)).catch((e: Error) => setError(e.message)); }, []);
  const change = async (siteMode: SiteMode) => { setBusy(true); setError(""); try { const result = await patchJson("/api/obme/admin/settings", { siteMode }) as { siteMode: SiteMode }; setSettings((current) => current ? { ...current, siteMode: result.siteMode } : current); setNotice("Modo de funcionamento atualizado."); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return <><div className="section-page-heading"><div><span className="section-index">CONFIGURAÇÃO GERAL</span><h2>Modo de funcionamento do site</h2><p>O painel autorizado permanece acessível em qualquer modo público.</p></div></div>{error && <div className="alert alert-error">{error}</div>}{notice && <div className="alert alert-success"><Check size={16} />{notice}</div>}
    <section className="surface-card settings-card"><div className="card-heading"><div><span className="section-index">ESTADO PÚBLICO</span><h3>Disponibilidade da plataforma</h3></div><span className="status-pill status-active">{settings?.siteMode === "published" ? "Publicado" : settings?.siteMode === "maintenance" ? "Manutenção" : "Em construção"}</span></div><p>Escolha o que os visitantes veem ao acessar o domínio principal e a área de consulta.</p><div className="mode-options">{([ ["building", "Em construção", "Página institucional de desenvolvimento."], ["maintenance", "Em manutenção", "Aviso temporário para os visitantes."], ["published", "Publicado", "Libera a consulta pública de gabaritos." ] ] as [SiteMode, string, string][]).map(([mode, label, description]) => <button key={mode} className={`mode-option ${settings?.siteMode === mode ? "selected" : ""}`} disabled={busy} onClick={() => change(mode)}><span className="radio-dot" /><span><strong>{label}</strong><small>{description}</small></span>{settings?.siteMode === mode && <Check size={17} />}</button>)}</div><div className="config-health"><span><ShieldCheck size={17} /> PDF criptografado: <strong>{settings?.pdfEncryptionConfigured ? "configurado" : "aguardando segredo de implantação"}</strong></span><span><CircleAlert size={17} /> Token de primeiro acesso: <strong>{settings?.setupTokenConfigured ? "configurado" : "não configurado"}</strong></span></div></section>
    <EnrollmentSettings />
  </>;
}

type EnrollmentConfig = { enabled: boolean; presentation: string; privacyNotice: string; privacyContact: string; privacyReviewed: boolean; participantNotice: string; schoolLevels: string[]; piiEncryptionConfigured: boolean; active: boolean };
function EnrollmentSettings() {
  const [settings, setSettings] = useState<EnrollmentConfig | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<EnrollmentConfig>("/api/obme/admin/registration-settings").then(setSettings).catch((e: Error) => setError(e.message)); }, []);
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!settings) return;
    const form = new FormData(event.currentTarget);
    const schoolLevels = String(form.get("schoolLevels") || "").split("\n").map((level) => level.trim()).filter(Boolean);
    setBusy(true); setError(""); setNotice("");
    try {
      const updated = await patchJson("/api/obme/admin/registration-settings", {
        enabled: form.get("enabled") === "on", presentation: form.get("presentation"), privacyNotice: form.get("privacyNotice"),
        privacyContact: form.get("privacyContact"), participantNotice: form.get("participantNotice"), privacyReviewed: form.get("privacyReviewed") === "on", schoolLevels,
      }) as EnrollmentConfig;
      setSettings(updated); setNotice("Configurações de inscrição salvas.");
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return <section className="surface-card settings-card enrollment-admin-settings"><div className="card-heading"><div><span className="section-index">MÓDULO DE PARTICIPANTES</span><h3>Inscrições OBME</h3></div><span className={`status-pill ${settings?.active ? "status-active" : "status-draft"}`}>{settings?.active ? "Aberta" : "Fechada"}</span></div>
    <p>As inscrições ficam fechadas até que o aviso e o canal oficial de privacidade estejam preenchidos e revisados. Os dados serão cifrados no servidor.</p>
    {error && <div className="alert alert-error" role="alert">{error}</div>}{notice && <div className="alert alert-success" role="status">{notice}</div>}
    {!settings ? <LoadingRows /> : <form className="form-grid enrollment-settings-form" onSubmit={save}>
      <label className="field-wide">Apresentação do formulário<textarea name="presentation" rows={3} defaultValue={settings.presentation} maxLength={3000} /></label>
      <label className="field-wide">Aviso de privacidade / finalidade / uso e retenção<textarea name="privacyNotice" rows={5} defaultValue={settings.privacyNotice || DEFAULT_OBME_PRIVACY_NOTICE} maxLength={8000} required /></label>
      <label className="field-wide">Canal para solicitações de privacidade<input name="privacyContact" defaultValue={settings.privacyContact || OBME_PRIVACY_CHANNEL} maxLength={1000} required /><small>O formulário público /privacidade é o canal disponível para envio dos pedidos.</small></label>
      <label className="field-wide">Aviso aos participantes<textarea name="participantNotice" rows={2} defaultValue={settings.participantNotice} maxLength={1000} /></label>
      <label className="field-wide">Séries escolares (uma opção por linha)<textarea name="schoolLevels" rows={7} defaultValue={settings.schoolLevels.join("\n")} required /></label>
      <label className="settings-check field-wide"><input type="checkbox" name="privacyReviewed" defaultChecked={settings.privacyReviewed} /> Confirmo que o aviso e o canal foram revisados e que os procedimentos para participantes de todas as idades, inclusive crianças e adolescentes, foram avaliados antes da abertura.</label>
      <label className="settings-check field-wide"><input type="checkbox" name="enabled" defaultChecked={settings.enabled} /> Abrir inscrições após salvar</label>
      <div className="config-health field-wide"><span><ShieldCheck size={17} /> Cifra exclusiva de dados pessoais: <strong>{settings.piiEncryptionConfigured ? "configurada" : "pendente"}</strong></span></div>
      <div className="modal-actions field-wide"><button className="button button-dark" disabled={busy}>{busy ? "Salvando…" : "Salvar configurações"}<ArrowRight size={16} /></button></div>
    </form>}
  </section>;
}

function SecurityView() {
  const [activity, setActivity] = useState<{ activity: { id: string; action: string; entityType: string; entityId: string | null; createdAt: string; details: string | null }; username: string | null; fullName: string | null }[]>([]);
  const [security, setSecurity] = useState<{ sessions: { id: string; createdAt: string; lastSeenAt: string; expiresAt: string }[]; encryptionConfigured: boolean; loginThrottle: string } | null>(null); const [error, setError] = useState("");
  useEffect(() => { Promise.all([api<typeof activity>("/api/obme/admin/activity"), api<typeof security>("/api/obme/admin/security")]).then(([a, s]) => { setActivity(a); setSecurity(s); }).catch((e: Error) => setError(e.message)); }, []);
  const revoke = async (id: string) => { if (!window.confirm("Encerrar esta sessão?")) return; try { await postJson(`/api/obme/admin/sessions/${id}/revoke`, {}); setSecurity((value) => value ? { ...value, sessions: value.sessions.filter((s) => s.id !== id) } : value); } catch (e) { setError((e as Error).message); } };
  return <><div className="section-page-heading"><div><span className="section-index">AUDITORIA E CONTROLE</span><h2>Segurança e atividades</h2><p>Atividades de auditoria e sessões ativas da conta RM VISION.</p></div></div>{error && <div className="alert alert-error">{error}</div>}<div className="security-grid"><section className="surface-card"><div className="card-heading"><div><span className="section-index">SESSÕES</span><h3>Dispositivos conectados</h3></div><Shield size={17} /></div>{security?.sessions.map((s) => <div className="session-row" key={s.id}><div><strong>Sessão administrativa</strong><span>Iniciada em {formatDate(s.createdAt)}</span></div><button className="table-text-action danger-text" onClick={() => revoke(s.id)}>Encerrar</button></div>)}{security && !security.sessions.length && <Empty text="Nenhuma sessão ativa encontrada." />}<p className="field-help">Limite de login: {security?.loginThrottle || "Carregando…"}</p><p className="field-help">Cifragem de PDF: {security?.encryptionConfigured ? "ativa" : "segredo necessário ainda não configurado"}</p></section><section className="surface-card"><div className="card-heading"><div><span className="section-index">REGISTRO IMUTÁVEL POR APLICAÇÃO</span><h3>Atividades recentes</h3></div><Activity size={18} /></div>{activity.slice(0, 20).map(({ activity: item, fullName, username }) => <div className="activity-row" key={item.id}><div className="activity-mark" /><div><strong>{item.action.replaceAll(".", " · ")}</strong><span>{fullName || username || "Sistema"} · {formatDate(item.createdAt)}</span></div></div>)}{!activity.length && <Empty text="Nenhuma atividade registrada." />}</section></div></>;
}
