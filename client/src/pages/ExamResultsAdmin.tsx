import { useEffect, useState } from "react";
import { Search, ClipboardList, X } from "lucide-react";
import { api, formatDate } from "@/lib/obme-api";

type ExamResult = { id: string; fullName: string; email: string; level: string; startedAt: string; deadlineAt: string; submittedAt: string | null; answeredCount: number };
type CalculationFile = { id: string; fileName: string; mediaType: string; byteSize: number; createdAt: string };
type ResultDetail = Omit<ExamResult, "answeredCount"> & { answers: Record<string, number>; calculations: CalculationFile[] };
const levelNames: Record<string, string> = { "1": "Nível 1 · 6º e 7º anos", "2": "Nível 2 · 8º e 9º anos", "3": "Nível 3 · Ensino Médio" };

export default function ExamResultsAdmin() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<ExamResult[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<ResultDetail | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    const params = new URLSearchParams({ page: String(page), pageSize: "25" });
    if (level) params.set("level", level);
    if (search) params.set("q", search);
    api<{ items: ExamResult[]; total: number }>(`/api/obme/admin/exam-results?${params}`)
      .then((result) => { if (active) { setItems(result.items); setTotal(result.total); } })
      .catch((reason: Error) => { if (active) setError(reason.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [level, search, page]);

  async function openDetail(id: string) {
    setDetailBusy(true); setError("");
    try { const result = await api<{ item: ResultDetail }>(`/api/obme/admin/exam-results/${encodeURIComponent(id)}`); setDetail(result.item); }
    catch (reason) { setError((reason as Error).message); }
    finally { setDetailBusy(false); }
  }

  function submitSearch(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); setPage(1); setSearch(query.trim()); }
  const pageCount = Math.max(1, Math.ceil(total / 25));

  return <>
    <div className="section-page-heading"><div><span className="section-index">PROVAS OBME</span><h2>Central de Resultados</h2><p>Consulte tentativas por participante, e-mail e nível. O acesso é restrito a RM VISION e administradores autorizados.</p></div><span className="result-total"><ClipboardList size={16} /> {total} resultado{total === 1 ? "" : "s"}</span></div>
    <form className="admin-toolbar" onSubmit={submitSearch}>
      <label className="search-field admin-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nome ou e-mail" /></label>
      <select aria-label="Filtrar por nível" value={level} onChange={(event) => { setLevel(event.target.value); setPage(1); }}><option value="">Todos os níveis</option><option value="1">Nível 1</option><option value="2">Nível 2</option><option value="3">Nível 3</option></select>
      <button className="button button-dark" type="submit">Pesquisar</button>
    </form>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    <section className="surface-card table-surface"><div className="data-table-wrap"><table className="data-table"><thead><tr><th>Participante</th><th>E-mail</th><th>Nível</th><th>Respostas</th><th>Início</th><th>Status</th><th>Detalhes</th></tr></thead><tbody>
      {loading ? <tr><td colSpan={7} className="table-empty">Carregando resultados…</td></tr> : items.length ? items.map((item) => <tr key={item.id}><td><strong>{item.fullName}</strong></td><td>{item.email}</td><td>{levelNames[item.level] ?? `Nível ${item.level}`}</td><td>{item.answeredCount}</td><td>{formatDate(item.startedAt)}</td><td><span className={`status-pill ${item.submittedAt ? "status-active" : "status-draft"}`}>{item.submittedAt ? "Entregue" : "Em andamento"}</span></td><td><button className="table-text-action" onClick={() => void openDetail(item.id)} disabled={detailBusy}>Ver respostas</button></td></tr>) : <tr><td colSpan={7} className="table-empty">Nenhum resultado encontrado.</td></tr>}
    </tbody></table></div></section>
    <div className="admin-toolbar"><span className="field-help">Respostas exibidas para conferência manual; não há correção automática configurada nesta tela.</span><div><button className="button button-outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Anterior</button> <span className="result-total">Página {page} de {pageCount}</span> <button className="button button-outline" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)}>Próxima</button></div></div>
      {detail && <div className="modal-backdrop" role="presentation"><section className="form-modal" role="dialog" aria-modal="true" aria-labelledby="exam-result-detail-title"><div className="modal-heading"><div><span className="section-index">{levelNames[detail.level] ?? `Nível ${detail.level}`}</span><h2 id="exam-result-detail-title">{detail.fullName}</h2><p>{detail.email}</p></div><button className="icon-button" onClick={() => setDetail(null)} aria-label="Fechar"><X size={18} /></button></div><p className="field-help">Início: {formatDate(detail.startedAt)} · {detail.submittedAt ? `Entregue: ${formatDate(detail.submittedAt)}` : "Tentativa em andamento"}</p><div className="summary-lines">{Object.keys(detail.answers).length ? Object.entries(detail.answers).sort(([a], [b]) => Number(a) - Number(b)).map(([number, choice]) => <div key={number}><span>Questão {number}</span><strong>{String.fromCharCode(65 + choice)}</strong></div>) : <EmptyAnswers />}</div><h3 className="calculation-admin-heading">Cálculos anexados ({detail.calculations.length})</h3>{detail.calculations.length ? <ul className="exam-calculation-list">{detail.calculations.map((file) => <li key={file.id}><span>{file.fileName} · {(file.byteSize / (1024 * 1024)).toFixed(1)} MB</span><a className="table-text-action" href={`/api/obme/admin/exam-results/${encodeURIComponent(detail.id)}/calculations/${encodeURIComponent(file.id)}`} target="_blank" rel="noreferrer">Visualizar</a></li>)}</ul> : <p className="empty-inline">Nenhum cálculo enviado nesta tentativa.</p>}<div className="modal-actions"><button className="button button-dark" onClick={() => setDetail(null)}>Fechar</button></div></section></div>}
  </>;
}
function EmptyAnswers() { return <p className="empty-inline">Ainda não há respostas salvas nesta tentativa.</p>; }
