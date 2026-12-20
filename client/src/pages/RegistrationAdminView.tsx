import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Copy, Download, KeyRound, RefreshCw, Search, Trash2, X } from "lucide-react";

type RegistrationStatus = "received" | "pending" | "confirmed" | "cancelled";
type RegistrationRow = { id: string; editionSlug: string; protocol: string; fullName: string; schoolName: string; schoolLevel: string; state?: string; createdAt: string; status: RegistrationStatus };
type RegistrationDetail = { id: string; editionSlug: string; protocol: string; fullName: string; birthDate: string; schoolName: string; schoolLevel: string; state?: string; email: string; phone: string; privacyAccepted: boolean; privacyNoticeVersion: string; privacyAcceptedAt: string; termsVersion: string | null; termsAcceptedAt: string | null; createdAt: string; status: RegistrationStatus };
type PrivacyRequestStatus = "received" | "in_progress" | "completed";
type PrivacyRequestRow = { id: string; requestNumber: string; requestType: string; fullName: string; createdAt: string; status: PrivacyRequestStatus };
type PrivacyRequestDetail = PrivacyRequestRow & { email: string; protocol: string; message: string };
type Filters = { q: string; status: string; schoolLevel: string; school: string; from: string; to: string };
const FIRST_EDITION = "obme-edicao-1";
const SECOND_EDITION = "obme-edicao-2";
const statusLabels: Record<RegistrationStatus, string> = { received: "Recebida", pending: "Pendente", confirmed: "Confirmada", cancelled: "Cancelada" };

async function safeFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "include", cache: "no-store", headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers } });
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok) throw new Error(data?.error || (response.status === 401 || response.status === 403 ? "Acesso não autorizado. Entre com uma conta RM VISION ou administradora." : "Não foi possível concluir a solicitação."));
  if (data === null) throw new Error("O servidor retornou uma resposta inválida.");
  return data;
}
function dateLabel(value: string) { if (!value) return "—"; const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString("pt-BR"); }
function StatusBadge({ value }: { value: RegistrationStatus }) { return <span className={`status-pill status-${value}`}>{statusLabels[value] || value}</span>; }
function Field({ label, value }: { label: string; value: string | boolean | null | undefined }) { return <div className="registration-detail-field"><span>{label}</span><strong>{typeof value === "boolean" ? (value ? "Sim" : "Não") : value || "—"}</strong></div>; }

function AppsScriptTokenPanel() {
  const [available, setAvailable] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    void safeFetch<{ configured: boolean }>("/api/obme/admin/apps-script-token")
      .then((result) => { setConfigured(result.configured); setAvailable(true); })
      .catch(() => setAvailable(false));
  }, []);
  if (!available) return null;
  const issueToken = async () => {
    if (configured && !window.confirm("Gerar outro token revogará o token atual e interromperá a integração antiga. Continuar?")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await safeFetch<{ token: string }>("/api/obme/admin/apps-script-token", { method: "POST", body: JSON.stringify({}) });
      setToken(result.token); setConfigured(true); setNotice("Token criado. Copie-o agora; ele não será exibido novamente após sair desta tela.");
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const revokeToken = async () => {
    if (!window.confirm("Revogar o token interromperá a leitura de inscrições pelo Apps Script. Continuar?")) return;
    setBusy(true); setError(""); setNotice("");
    try { await safeFetch("/api/obme/admin/apps-script-token", { method: "DELETE" }); setConfigured(false); setToken(""); setNotice("Token revogado."); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const copyToken = async () => {
    try { await navigator.clipboard.writeText(token); setNotice("Token copiado. Guarde-o somente em Script Properties do Apps Script."); }
    catch { setNotice("Selecione e copie o token manualmente; não o cole no chat nem no código-fonte."); }
  };
  return <section className="surface-card" style={{ marginBottom: 18 }} aria-labelledby="apps-script-title">
    <div className="card-heading"><div><span className="section-index">INTEGRAÇÃO PRIVADA</span><h3 id="apps-script-title">Envio de provas pelo Apps Script</h3></div><KeyRound size={20} aria-hidden="true" /></div>
    <p>O Apps Script consulta somente protocolo, nome, e-mail e série das inscrições não canceladas. O token dá acesso a esses dados: guarde-o como propriedade de script `OBME_EXPORT_TOKEN`, nunca no código ou em mensagens; limite os editores do projeto Apps Script a pessoas autorizadas.</p>
    <p className="field-help">Estado: {configured ? "token ativo" : "nenhum token emitido"}. Um token novo substitui o anterior; revogue-o quando não for mais necessário.</p>
    {notice && <div className="alert alert-success" role="status">{notice}</div>}{error && <div className="alert alert-error" role="alert">{error}</div>}
    {token && <label className="registration-status-control">Token exibido uma única vez<input aria-label="Token do Apps Script" readOnly value={token} onFocus={(event) => event.currentTarget.select()} /></label>}
    <div className="modal-actions">
      <button className="button button-dark" type="button" disabled={busy} onClick={() => void issueToken()}><RefreshCw size={15} />{configured ? "Gerar / trocar token" : "Gerar token"}</button>
      {token && <button className="button button-outline" type="button" onClick={() => void copyToken()}><Copy size={15} />Copiar token</button>}
      {configured && <button className="button button-outline" type="button" disabled={busy} onClick={() => void revokeToken()}><Trash2 size={15} />Revogar</button>}
    </div>
  </section>;
}

export default function RegistrationAdminView() {
  const [edition, setEdition] = useState(FIRST_EDITION);
  const [filters, setFilters] = useState<Filters>({ q: "", status: "", schoolLevel: "", school: "", from: "", to: "" });
  const [applied, setApplied] = useState<Filters>(filters);
  const [items, setItems] = useState<RegistrationRow[]>([]);
  const [total, setTotal] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<RegistrationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async (targetPage: number, criteria: Filters, quiet = false) => {
    if (!quiet) { setLoading(true); setError(""); }
    const params = new URLSearchParams({ page: String(targetPage), pageSize: String(pageSize), edition });
    Object.entries(criteria).forEach(([key, value]) => { if (value.trim()) params.set(key, value.trim()); });
    try {
      const result = await safeFetch<{ items: RegistrationRow[]; total: number; page: number; pageSize: number }>(`/api/obme/admin/registrations?${params.toString()}`);
      setItems(Array.isArray(result.items) ? result.items : []); setTotal(Number(result.total) || 0); setPage(Number(result.page) || targetPage); setLastUpdated(new Date()); setError("");
    } catch (e) { if (!quiet) { setItems([]); setTotal(0); } setError((e as Error).message); }
    finally { if (!quiet) setLoading(false); }
  }, [pageSize, edition]);

  useEffect(() => {
    void load(page, applied);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(page, applied, true); }, 2_000);
    return () => window.clearInterval(timer);
  }, [load, page, applied]);
  const openDetails = async (id: string) => {
    setSelected(null); setDetailLoading(true); setError("");
    try { const result = await safeFetch<{ registration: RegistrationDetail }>(`/api/obme/admin/registrations/${encodeURIComponent(id)}`); setSelected(result.registration); }
    catch (e) { setError((e as Error).message); }
    finally { setDetailLoading(false); }
  };
  const updateStatus = async (status: RegistrationStatus) => {
    if (!selected || selected.status === status) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await safeFetch<{ registration?: RegistrationDetail }>(`/api/obme/admin/registrations/${encodeURIComponent(selected.id)}`, { method: "PATCH", body: JSON.stringify({ status }) });
      setSelected((current) => current ? { ...current, ...(result.registration || {}), status } : current);
      setNotice("Status da inscrição atualizado.");
      await load(page, applied);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const deleteRegistration = async () => {
    if (!selected) return;
    const confirmed = window.confirm(`Excluir permanentemente a inscrição ${selected.protocol} de ${selected.fullName}? Esta ação não pode ser desfeita.`);
    if (!confirmed) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await safeFetch(`/api/obme/admin/registrations/${encodeURIComponent(selected.id)}`, { method: "DELETE" });
      setSelected(null);
      setNotice(`Inscrição ${selected.protocol} excluída.`);
      await load(page, applied);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const maxPage = Math.max(1, Math.ceil(total / pageSize));
  const applyFilters = (event: React.FormEvent<HTMLFormElement>) => { event.preventDefault(); setPage(1); setApplied({ ...filters }); };
  const downloadReport = async () => {
    setExporting(true); setError(""); setNotice("");
    const params = new URLSearchParams({ edition });
    Object.entries(applied).forEach(([key, value]) => { if (value.trim()) params.set(key, value.trim()); });
    try {
      const response = await fetch(`/api/obme/admin/registrations/export.csv?${params.toString()}`, { credentials: "include", cache: "no-store", headers: { Accept: "text/csv" } });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error || "Não foi possível baixar o relatório.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = `obme-inscricoes-${edition}.csv`;
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
      setNotice("Relatório CSV baixado com os filtros aplicados.");
    } catch (e) { setError((e as Error).message); }
    finally { setExporting(false); }
  };

  return <>
    <div className="section-page-heading"><div><span className="section-index">INSCRIÇÕES OBME</span><h2>Gerenciamento de inscrições</h2><p>Alterne entre o arquivo da 1ª edição e as inscrições da 2ª edição.</p></div></div>
    <div className="registration-edition-switch" role="group" aria-label="Selecionar edição"><button type="button" className={`button ${edition === FIRST_EDITION ? "button-dark" : "button-outline"}`} aria-pressed={edition === FIRST_EDITION} onClick={() => { setPage(1); setSelected(null); setEdition(FIRST_EDITION); }}>1ª edição · arquivo</button><button type="button" className={`button ${edition === SECOND_EDITION ? "button-dark" : "button-outline"}`} aria-pressed={edition === SECOND_EDITION} onClick={() => { setPage(1); setSelected(null); setEdition(SECOND_EDITION); }}>2ª edição · inscrições</button></div>
    {notice && <div className="alert alert-success"><Check size={16} />{notice}<button onClick={() => setNotice("")} aria-label="Fechar"><X size={15} /></button></div>}
    {error && <div className="alert alert-error" role="alert">{error}<button onClick={() => setError("")} aria-label="Fechar"><X size={15} /></button></div>}
    <AppsScriptTokenPanel />
    <form className="surface-card registration-filters" onSubmit={applyFilters}>
      <div className="registration-filter-grid">
        <label className="search-field admin-search"><Search size={17} /><input value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} placeholder="Buscar nome ou protocolo" aria-label="Buscar nome ou protocolo" /></label>
        <label>Status<select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}><option value="">Todos os status</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Série / nível<input value={filters.schoolLevel} onChange={(e) => setFilters({ ...filters, schoolLevel: e.target.value })} placeholder="Ex.: 8º ano" /></label>
        <label>Escola<input value={filters.school} onChange={(e) => setFilters({ ...filters, school: e.target.value })} placeholder="Nome da escola" /></label>
        <label>De<input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} /></label>
        <label>Até<input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} /></label>
        <button className="button button-dark" type="submit"><Search size={16} /> Aplicar filtros</button>
      </div>
    </form>
    <div className="admin-toolbar"><span className="result-total" aria-live="polite">{total} inscrição{total === 1 ? "" : "ões"}</span><span className="field-help">Atualização automática a cada 2 segundos{lastUpdated ? ` · última às ${lastUpdated.toLocaleTimeString("pt-BR")}` : " · carregando"}</span><button className="button button-outline" type="button" onClick={() => void load(page, applied)}>Atualizar agora</button><button className="button button-dark" type="button" disabled={exporting} onClick={() => void downloadReport()}><Download size={16} />{exporting ? "Preparando CSV…" : "Baixar relatório CSV"}</button></div>
    <section className="surface-card table-surface"><div className="data-table-wrap"><table className="data-table"><thead><tr><th>Protocolo</th><th>Inscrito(a)</th><th>Escola</th><th>Série / nível</th><th>UF</th><th>Recebida em</th><th>Status</th></tr></thead><tbody>
      {loading ? <tr><td colSpan={7} className="table-empty">Carregando inscrições…</td></tr> : items.length ? items.map((item) => <tr key={item.id}><td><button className="table-text-action" onClick={() => void openDetails(item.id)}>{item.protocol || "Ver detalhes"}</button></td><td><button className="registration-name-button" onClick={() => void openDetails(item.id)}>{item.fullName}</button></td><td>{item.schoolName || "—"}</td><td>{item.schoolLevel || "—"}</td><td>{item.state || "—"}</td><td>{dateLabel(item.createdAt)}</td><td><StatusBadge value={item.status} /></td></tr>) : <tr><td colSpan={7} className="table-empty">{error ? "Não foi possível carregar as inscrições." : "Nenhuma inscrição encontrada para os filtros selecionados."}</td></tr>}
    </tbody></table></div></section>
    <div className="registration-pagination"><span className="result-total">Página {page} de {maxPage}</span><div><button className="button button-outline" disabled={loading || page <= 1} onClick={() => void load(page - 1, applied)}><ArrowLeft size={15} /> Anterior</button><button className="button button-outline" disabled={loading || page >= maxPage} onClick={() => void load(page + 1, applied)}>Próxima <ArrowRight size={15} /></button></div></div>

    {(selected || detailLoading) && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}><section className="form-modal registration-detail-modal" role="dialog" aria-modal="true" aria-labelledby="registration-detail-title"><div className="modal-heading"><div><span className="section-index">DADOS DA INSCRIÇÃO</span><h2 id="registration-detail-title">{detailLoading ? "Carregando registro…" : selected?.fullName}</h2></div><button className="icon-button" onClick={() => setSelected(null)} aria-label="Fechar"><X size={18} /></button></div>
      {detailLoading ? <div className="empty-inline">Carregando dados autorizados…</div> : selected && <><div className="registration-detail-grid"><Field label="Protocolo" value={selected.protocol} /><Field label="Status" value={statusLabels[selected.status]} /><Field label="Data de nascimento" value={selected.birthDate} /><Field label="E-mail" value={selected.email} /><Field label="Telefone" value={selected.phone} /><Field label="Escola" value={selected.schoolName} /><Field label="Série / nível" value={selected.schoolLevel} /><Field label="Estado (UF)" value={selected.state} /><Field label="Aviso de privacidade aceito" value={selected.privacyAccepted} /><Field label="Versão do aviso" value={selected.privacyNoticeVersion} /><Field label="Data do aceite do aviso" value={dateLabel(selected.privacyAcceptedAt)} /><Field label="Versão dos termos" value={selected.termsVersion} /><Field label="Data do aceite dos termos" value={dateLabel(selected.termsAcceptedAt || "")} /><Field label="Criada em" value={dateLabel(selected.createdAt)} /></div><label className="registration-status-control">Atualizar status<select value={selected.status} disabled={busy} onChange={(event) => void updateStatus(event.target.value as RegistrationStatus)}>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><div className="modal-actions"><button type="button" className="button button-outline" disabled={busy} onClick={() => void deleteRegistration()}><Trash2 size={15} />Excluir inscrição</button><button type="button" className="button button-outline" disabled={busy} onClick={() => setSelected(null)}>Fechar</button></div></>}
    </section></div>}
    <PrivacyRequestsAdminPanel />
  </>;
}

function PrivacyRequestsAdminPanel() {
  const [items, setItems] = useState<PrivacyRequestRow[]>([]);
  const [selected, setSelected] = useState<PrivacyRequestDetail | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setLoading(true); setError("");
    try { const result = await safeFetch<{ items: PrivacyRequestRow[] }>("/api/obme/admin/privacy-requests"); setItems(result.items); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  const open = async (id: string) => {
    setError("");
    try { const result = await safeFetch<{ request: PrivacyRequestDetail }>(`/api/obme/admin/privacy-requests/${encodeURIComponent(id)}`); setSelected(result.request); }
    catch (e) { setError((e as Error).message); }
  };
  const updateStatus = async (status: PrivacyRequestStatus) => {
    if (!selected || status === selected.status) return;
    setBusy(true); setError(""); setNotice("");
    try { await safeFetch(`/api/obme/admin/privacy-requests/${encodeURIComponent(selected.id)}`, { method: "PATCH", body: JSON.stringify({ status }) }); setSelected({ ...selected, status }); setNotice("Status do pedido atualizado."); await load(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const labels: Record<PrivacyRequestStatus, string> = { received: "Recebido", in_progress: "Em análise", completed: "Concluído" };
  const typeLabels: Record<string, string> = { access: "Acesso", correction: "Correção", deletion: "Exclusão", other: "Outra solicitação" };
  return <section className="surface-card table-surface" aria-labelledby="privacy-requests-title"><div className="card-heading"><div><span className="section-index">DIREITOS DE PRIVACIDADE</span><h3 id="privacy-requests-title">Pedidos recebidos pelo formulário público</h3></div><button className="button button-outline" type="button" onClick={() => void load()}>Atualizar</button></div><p>Os dados de contato ficam cifrados e só aparecem a operadores autorizados quando o pedido é aberto.</p>
    {notice && <div className="alert alert-success" role="status">{notice}</div>}{error && <div className="alert alert-error" role="alert">{error}</div>}
    <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Protocolo</th><th>Solicitante</th><th>Tipo</th><th>Data</th><th>Status</th></tr></thead><tbody>{loading ? <tr><td colSpan={5} className="table-empty">Carregando pedidos…</td></tr> : items.length ? items.map((item) => <tr key={item.id}><td><button className="table-text-action" onClick={() => void open(item.id)}>{item.requestNumber}</button></td><td>{item.fullName}</td><td>{typeLabels[item.requestType] || item.requestType}</td><td>{dateLabel(item.createdAt)}</td><td>{labels[item.status]}</td></tr>) : <tr><td colSpan={5} className="table-empty">Nenhum pedido recebido.</td></tr>}</tbody></table></div>
    {selected && <div className="registration-detail-grid"><Field label="Protocolo do pedido" value={selected.requestNumber} /><Field label="Nome" value={selected.fullName} /><Field label="E-mail para retorno" value={selected.email} /><Field label="Protocolo de inscrição" value={selected.protocol} /><Field label="Tipo" value={typeLabels[selected.requestType] || selected.requestType} /><Field label="Recebido em" value={dateLabel(selected.createdAt)} /><Field label="Mensagem" value={selected.message} /><label className="registration-status-control">Andamento<select value={selected.status} disabled={busy} onChange={(event) => void updateStatus(event.target.value as PrivacyRequestStatus)}>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>}
  </section>;
}
