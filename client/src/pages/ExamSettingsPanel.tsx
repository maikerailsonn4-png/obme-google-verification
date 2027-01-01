import { useEffect, useState } from "react";
import { Check, Clock3, ShieldCheck } from "lucide-react";
import { api, patchJson } from "@/lib/obme-api";

type AuthorizedAdmin = { id: string; name: string; email: string; enabled: boolean };
type ExamSettings = { opensAt: string; closesAt: string; durationMinutes: number; authorizedAdmins: AuthorizedAdmin[] };
type ExamSettingsResponse = ExamSettings;

// datetime-local values are wall-clock times in the browser timezone; keep this
// explicit instead of relying on Date parsing of implementation-dependent strings.
function toLocalInput(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.valueOf())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
function localInputToIso(value: string) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.valueOf())) throw new Error("Informe uma data e hora válidas para abertura e encerramento.");
  return date.toISOString();
}
function brasiliaDate(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.valueOf()) ? "—" : new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(date);
}

export default function ExamSettingsPanel() {
  const [settings, setSettings] = useState<ExamSettings | null>(null);
  const [opensAt, setOpensAt] = useState("");
  const [closesAt, setClosesAt] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(150);
  const [authorizedAdmins, setAuthorizedAdmins] = useState<AuthorizedAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    api<ExamSettingsResponse>("/api/obme/admin/exam-settings")
      .then((value) => {
        if (!active) return;
        setSettings(value);
        setOpensAt(toLocalInput(value.opensAt));
        setClosesAt(toLocalInput(value.closesAt));
        setDurationMinutes(value.durationMinutes ?? 150);
        setAuthorizedAdmins(value.authorizedAdmins ?? []);
      })
      .catch((reason: Error) => { if (active) setError(reason.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setNotice("");
    if (!settings) return;
    if (durationMinutes < 30 || durationMinutes > 480) { setError("A duração deve estar entre 30 e 480 minutos."); return; }
    let openIso: string;
    let closeIso: string;
    try { openIso = localInputToIso(opensAt); closeIso = localInputToIso(closesAt); }
    catch (reason) { setError((reason as Error).message); return; }
    if (new Date(closeIso) <= new Date(openIso)) { setError("O encerramento deve ocorrer depois da abertura."); return; }
    setSaving(true);
    try {
      const updated = await patchJson("/api/obme/admin/exam-settings", {
        opensAt: openIso,
        closesAt: closeIso,
        durationMinutes,
        authorizedAdminIds: authorizedAdmins.filter((admin) => admin.enabled).map((admin) => admin.id),
      }) as ExamSettingsResponse;
      setSettings(updated);
      setOpensAt(toLocalInput(updated.opensAt)); setClosesAt(toLocalInput(updated.closesAt));
      setDurationMinutes(updated.durationMinutes); setAuthorizedAdmins(updated.authorizedAdmins ?? []);
      setNotice("Configurações da prova salvas.");
    } catch (reason) { setError((reason as Error).message); }
    finally { setSaving(false); }
  }

  return <>
    <div className="section-page-heading"><div><span className="section-index">ADMINISTRAÇÃO DA PROVA</span><h2>Datas e acesso à prova</h2><p>Configure o período de realização, a duração e quais administradores ativos podem consultar os resultados.</p></div></div>
    <div className="alert alert-warning" role="note"><ShieldCheck size={17} /> Somente RM VISION pode alterar estas configurações. Administradores autorizados recebem apenas acesso de prévia/consulta; essa concessão não permite iniciar uma tentativa como participante.</div>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {notice && <div className="alert alert-success" role="status"><Check size={16} />{notice}</div>}
    {loading ? <section className="surface-card"><div className="empty-inline">Carregando configurações da prova…</div></section> : settings ? <form className="surface-card settings-card form-grid" onSubmit={save}>
      <div className="card-heading field-wide"><div><span className="section-index">PERÍODO E TEMPO</span><h3>Disponibilidade da prova</h3></div><Clock3 size={18} /></div>
      <label>Abertura da prova<input type="datetime-local" value={opensAt} onChange={(event) => setOpensAt(event.target.value)} required /><small>Horário local do dispositivo: {settings.opensAt ? `${brasiliaDate(settings.opensAt)} (horário de Brasília)` : "—"}. O valor será convertido para ISO ao salvar.</small></label>
      <label>Encerramento da prova<input type="datetime-local" value={closesAt} onChange={(event) => setClosesAt(event.target.value)} required /><small>Horário local do dispositivo: {settings.closesAt ? `${brasiliaDate(settings.closesAt)} (horário de Brasília)` : "—"}. O valor será convertido para ISO ao salvar.</small></label>
      <label>Duração da tentativa (minutos)<input type="number" min={30} max={480} step={1} value={durationMinutes} onChange={(event) => setDurationMinutes(Number(event.target.value))} required /><small>De 30 a 480 minutos. Padrão: 150 minutos.</small></label>
      <section className="field-wide"><div className="card-heading"><div><span className="section-index">CONSULTA ADMINISTRATIVA</span><h3>Administradores autorizados</h3></div></div><p className="field-help">Selecione administradores ativos para prévia e consulta de resultados. Esta permissão não concede acesso à realização de provas por participantes.</p>
        {authorizedAdmins.length ? <div className="summary-lines">{authorizedAdmins.map((admin) => <label key={admin.id} className="settings-check"><input type="checkbox" checked={admin.enabled} onChange={(event) => setAuthorizedAdmins((current) => current.map((item) => item.id === admin.id ? { ...item, enabled: event.target.checked } : item))} /><span><strong>{admin.name}</strong><br /><small>{admin.email}</small></span></label>)}</div> : <p className="empty-inline">Nenhum outro administrador ativo disponível.</p>}
      </section>
      <div className="modal-actions field-wide"><button className="button button-dark" type="submit" disabled={saving}>{saving ? "Salvando…" : "Salvar configurações"}</button></div>
    </form> : null}
  </>;
}
