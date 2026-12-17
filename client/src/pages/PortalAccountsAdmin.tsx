import { useEffect, useMemo, useState } from "react";
import { Ban, Check, Copy, Download, LockKeyhole, RotateCcw, Search, Shield, Users, X } from "lucide-react";
import { api, formatDate, patchJson, postJson } from "@/lib/obme-api";

type PortalAccount = { id: string; name: string; username: string; level: string; levelLabel: string; year: number; rank: number; score: number; medal: string; status: string; mustChangePassword: boolean; permissions: { portalAccess: boolean; viewResults: boolean; viewLessons: boolean }; credentialAvailable: boolean; createdAt: string; lastSignedIn: string | null };
type ResetSecret = { name: string; password: string };
const medalStyle: Record<string, string> = { Ouro: "gold", Prata: "silver", Bronze: "bronze", "Menção honrosa": "honorable", Participação: "participation" };

export default function PortalAccountsAdmin() {
  const [items, setItems] = useState<PortalAccount[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [resetSecret, setResetSecret] = useState<ResetSecret | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = async () => {
    setLoading(true); setError("");
    try { const data = await api<{ items: PortalAccount[] }>("/api/obme/admin/portal-accounts"); setItems(data.items); }
    catch (reason) { setError((reason as Error).message); }
    finally { setLoading(false); }
  };
  useEffect(() => { void refresh(); }, []);
  const visible = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("pt-BR");
    return items.filter((item) => !normalized || `${item.name} ${item.levelLabel} ${item.medal}`.toLocaleLowerCase("pt-BR").includes(normalized));
  }, [items, query]);

  const setStatus = async (account: PortalAccount) => {
    const status = account.status === "active" ? "banned" : "active";
    if (!window.confirm(`${status === "banned" ? "Banir" : "Reativar"} a conta de ${account.name}? Sessões ativas serão encerradas.`)) return;
    setBusyId(account.id); setError("");
    try { await patchJson(`/api/obme/admin/portal-accounts/${account.id}`, { status }); setNotice(status === "banned" ? "Conta banida; sessões revogadas." : "Conta reativada."); await refresh(); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusyId(""); }
  };
  const setPermission = async (account: PortalAccount, key: keyof PortalAccount["permissions"], value: boolean) => {
    const permissions = { ...account.permissions, [key]: value };
    if (!permissions.portalAccess) { permissions.viewResults = false; permissions.viewLessons = false; }
    setBusyId(account.id); setError("");
    try { await patchJson(`/api/obme/admin/portal-accounts/${account.id}`, { permissions }); setNotice("Permissões atualizadas."); await refresh(); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusyId(""); }
  };
  const resetPassword = async (account: PortalAccount) => {
    if (!window.confirm(`Gerar uma nova senha temporária para ${account.name}? A senha atual será revogada e todas as sessões encerradas.`)) return;
    setBusyId(account.id); setError(""); setResetSecret(null);
    try { const result = await postJson(`/api/obme/admin/portal-accounts/${account.id}/reset-password`, {}) as { temporaryPassword: string }; setResetSecret({ name: account.name, password: result.temporaryPassword }); setNotice("Nova senha temporária gerada. Ela será removida da exportação depois da troca pelo participante."); await refresh(); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusyId(""); }
  };
  const downloadPdf = async () => {
    setError(""); setNotice("");
    try {
      const response = await fetch("/api/obme/admin/portal-accounts/credentials.pdf", { credentials: "include", cache: "no-store" });
      if (!response.ok) { const problem = await response.json().catch(() => null); throw new Error(problem?.error || `Não foi possível baixar o PDF (${response.status}).`); }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = "obme-2026-credenciais-confidenciais.pdf"; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setNotice("PDF confidencial baixado. As senhas são temporárias e deixam de aparecer no arquivo após a troca.");
    } catch (reason) { setError((reason as Error).message); }
  };
  const copyPassword = async () => {
    if (!resetSecret) return;
    try { await navigator.clipboard.writeText(resetSecret.password); setCopied(true); window.setTimeout(() => setCopied(false), 1800); }
    catch { setError("Não foi possível copiar automaticamente. Selecione a senha exibida."); }
  };

  return <>
    <div className="section-page-heading"><div><span className="section-index">RM VISION · ACESSO INDIVIDUAL</span><h2>Contas do portal de participantes</h2><p>Gerencie a entrada dos participantes e quais áreas podem acessar. Cada pessoa vê somente o próprio resultado.</p></div><button className="button button-dark" onClick={() => void downloadPdf()} disabled={!items.length}><Download size={16} /> Baixar credenciais temporárias em PDF</button></div>
    <div className="alert alert-warning"><LockKeyhole size={16} /> O PDF contém senhas temporárias confidenciais. Compartilhe cada credencial somente com a pessoa correspondente; o sistema exige troca no primeiro acesso. Depois que a senha for trocada, ela não poderá mais ser recuperada nem reaparecer no PDF.</div>
    {error && <div className="alert alert-error" role="alert">{error}<button onClick={() => setError("")} aria-label="Fechar"><X size={15} /></button></div>}
    {notice && <div className="alert alert-success" role="status"><Check size={16} />{notice}<button onClick={() => setNotice("")} aria-label="Fechar"><X size={15} /></button></div>}
    {resetSecret && <section className="surface-card portal-reset-secret"><div><span className="section-index">SENHA EXIBIDA UMA ÚNICA VEZ</span><h3>{resetSecret.name}</h3><code>{resetSecret.password}</code><p>Entregue diretamente a essa pessoa. Ela deve definir sua própria senha ao entrar.</p></div><div className="portal-reset-actions"><button className="button button-outline" onClick={() => void copyPassword()}><Copy size={16} />{copied ? "Copiada" : "Copiar senha"}</button><button className="icon-button" aria-label="Fechar" onClick={() => setResetSecret(null)}><X size={17} /></button></div></section>}
    <div className="admin-toolbar"><label className="search-field admin-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar participante, nível ou medalha" /></label><span className="result-total"><Users size={15} /> {items.length} contas</span></div>
    <section className="surface-card table-surface"><div className="data-table-wrap"><table className="data-table portal-account-table"><thead><tr><th>Participante</th><th>Resultado oficial</th><th>Status</th><th>Permissões individuais</th><th>Último acesso</th><th>Ações</th></tr></thead><tbody>
      {loading ? <tr><td colSpan={6} className="table-empty">Carregando contas…</td></tr> : visible.length ? visible.map((account) => <tr key={account.id}>
        <td><strong>{account.name}</strong><small className="table-subline">{account.levelLabel} · classificação {account.rank}</small></td>
        <td><strong>{account.score}/20</strong><br /><span className={`portal-medal ${medalStyle[account.medal] || "participation"}`}>{account.medal}</span></td>
        <td><span className={`status-pill ${account.status === "active" ? "status-active" : "status-blocked"}`}>{account.status === "active" ? "Ativa" : "Banida / bloqueada"}</span><small className="table-subline">{account.credentialAvailable ? "Senha temporária ativa" : account.mustChangePassword ? "Troca de senha pendente" : "Senha pessoal definida"}</small></td>
        <td><div className="portal-permission-controls">
          <label><input type="checkbox" checked={account.permissions.portalAccess} disabled={busyId === account.id} onChange={(event) => void setPermission(account, "portalAccess", event.target.checked)} />Portal</label>
          <label><input type="checkbox" checked={account.permissions.viewResults} disabled={busyId === account.id || !account.permissions.portalAccess} onChange={(event) => void setPermission(account, "viewResults", event.target.checked)} />Notas/correção</label>
          <label><input type="checkbox" checked={account.permissions.viewLessons} disabled={busyId === account.id || !account.permissions.portalAccess} onChange={(event) => void setPermission(account, "viewLessons", event.target.checked)} />Aulas</label>
        </div></td>
        <td>{formatDate(account.lastSignedIn)}</td>
        <td><div className="table-actions"><button title={account.status === "active" ? "Banir conta" : "Reativar conta"} aria-label={account.status === "active" ? "Banir conta" : "Reativar conta"} disabled={busyId === account.id} onClick={() => void setStatus(account)}>{account.status === "active" ? <Ban size={15} /> : <Check size={15} />}</button><button title="Redefinir senha" aria-label="Redefinir senha" disabled={busyId === account.id} onClick={() => void resetPassword(account)}><RotateCcw size={15} /></button></div></td>
      </tr>) : <tr><td colSpan={6} className="table-empty">{items.length ? "Nenhuma conta corresponde à pesquisa." : "Nenhuma conta cadastrada."}</td></tr>}
    </tbody></table></div></section>
    <section className="surface-card portal-permission-note"><Shield size={17} /><div><strong>Permissões de conteúdo</strong><p>O controle “Aulas” já pode ser concedido individualmente, mas o módulo didático ainda não existe nesta plataforma. “Notas/correção” controla a nota oficial, medalha e eventual correção por questão.</p></div></section>
  </>;
}
