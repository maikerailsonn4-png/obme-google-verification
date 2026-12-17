import { useEffect, useState } from "react";
import { Download, Search, ClipboardList, X } from "lucide-react";
import { api, formatDate } from "@/lib/obme-api";

type ExamResult = {
  id: string; fullName: string; email: string; level: string; startedAt: string;
  deadlineAt: string; submittedAt: string | null; answeredCount: number;
  correctCount: number; incorrectCount: number; unansweredCount: number;
  totalQuestions: number; points: number; maxPoints: number; percentage: number;
};
type CalculationFile = { id: string; questionNumber: number | null; fileName: string; mediaType: string; byteSize: number; createdAt: string };
type GradedQuestion = { questionNumber: number; selectedIndex: number | null; correctIndex: number; status: "correct" | "incorrect" | "unanswered" };
type ExamGrade = { correctCount: number; incorrectCount: number; unansweredCount: number; totalQuestions: number; points: number; maxPoints: number; percentage: number; questions: GradedQuestion[] };
type ResultDetail = Omit<ExamResult, "answeredCount" | "correctCount" | "incorrectCount" | "unansweredCount" | "totalQuestions" | "points" | "maxPoints" | "percentage"> & { answers: Record<string, number>; grading: ExamGrade; calculations: CalculationFile[] };
type ExportQuestion = readonly [number, number | null, number, "correct" | "incorrect" | "unanswered"];
type ExportResult = {
  id: string; fullName: string; email: string; level: string; startedAt: string; submittedAt: string | null;
  correctCount: number; incorrectCount: number; unansweredCount: number; points: number; maxPoints: number;
  percentage: number; questions: ExportQuestion[];
};
const levelNames: Record<string, string> = { "1": "Nível 1 · 6º e 7º anos", "2": "Nível 2 · 8º e 9º anos", "3": "Nível 3 · Ensino Médio" };
const choiceLetter = (index: number | null) => index === null ? "—" : String.fromCharCode(65 + index);
const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);

function buildPrintableReport(items: ExportResult[], generatedAt: string) {
  const rows = items.map((item) => {
    const questions = item.questions.map(([number, selected, correct, status]) => {
      const marker = status === "correct" ? "OK" : status === "incorrect" ? "X" : "—";
      const statusClass = status === "correct" ? "correct" : status === "incorrect" ? "incorrect" : "blank";
      return `<div class="question ${statusClass}"><span>Q${String(number).padStart(2, "0")}</span><strong>${choiceLetter(selected)} / ${choiceLetter(correct)}</strong><b>${marker}</b></div>`;
    }).join("");
    return `<article class="result"><header><div><h2>${escapeHtml(item.fullName)}</h2><p>${escapeHtml(item.email)}</p></div><span class="level">${escapeHtml(levelNames[item.level] ?? `Nível ${item.level}`)}</span></header><div class="stats"><span><b>${item.points}/${item.maxPoints}</b> pontos (${item.percentage}%)</span><span><b>${item.correctCount}</b> acertos</span><span><b>${item.incorrectCount}</b> erros</span><span><b>${item.unansweredCount}</b> em branco</span><span>${item.submittedAt ? "Entregue" : "Em andamento"} · ${escapeHtml(formatDate(item.startedAt))}</span></div><div class="questions">${questions}</div></article>`;
  }).join("");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Relatório completo de resultados OBME</title><style>
    @page{size:A4;margin:12mm}*{box-sizing:border-box}body{font:9pt Arial,sans-serif;color:#18231c;margin:0}.report-head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #254c34;padding-bottom:8px;margin-bottom:12px}.report-head h1{font-size:17pt;margin:0 0 4px}.report-head p{margin:0;color:#58635b}.result{border:1px solid #cbd4cd;border-radius:5px;padding:8px;margin:0 0 8px;break-inside:avoid}.result header{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}.result h2{font-size:10pt;margin:0 0 2px}.result p{font-size:8pt;color:#59645c;margin:0}.level{font-size:8pt;font-weight:bold;white-space:nowrap}.stats{display:flex;flex-wrap:wrap;gap:4px 14px;margin:6px 0;font-size:7.5pt}.questions{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:3px}.question{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:3px;border:1px solid #e0e5e1;border-radius:3px;padding:3px 4px;font-size:7pt}.question span{color:#536056}.question strong{font-size:7.3pt;text-align:center}.question b{font-size:7pt}.correct b{color:#176238}.incorrect b{color:#a52925}.blank b{color:#737b75}.empty{padding:25px;text-align:center;border:1px solid #ddd}.note{margin:8px 0 12px;color:#57625a;font-size:8pt}@media screen{body{max-width:900px;margin:24px auto;padding:18px}.print-action{position:sticky;top:0;float:right;margin-bottom:12px;padding:9px 15px;border:0;border-radius:5px;background:#183d2b;color:#fff;font-weight:bold;cursor:pointer}}@media print{.print-action{display:none}.result{page-break-inside:avoid}}
    </style></head><body><button class="print-action" onclick="window.print()">Imprimir / Salvar como PDF</button><div class="report-head"><div><h1>OBME · Relatório de resultados</h1><p>${items.length} tentativa(s) · todos os níveis · correção por questão</p></div><small>Gerado em ${escapeHtml(new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(generatedAt)))}</small></div><p class="note">Em cada questão: resposta marcada / gabarito · OK = correta, X = incorreta, — = sem resposta. Relatório administrativo confidencial.</p>${rows || '<div class="empty">Nenhuma tentativa registrada.</div>'}</body></html>`;
}

export default function ExamResultsAdmin() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<ExamResult[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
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

  async function exportAllToPdf() {
    const printWindow = window.open("", "_blank");
    if (!printWindow) { setError("Permita abrir uma nova aba para gerar o relatório PDF."); return; }
    printWindow.document.write("<!doctype html><title>Preparando relatório…</title><p style='font:16px Arial;padding:24px'>Preparando o relatório completo…</p>");
    printWindow.opener = null;
    setExporting(true); setError("");
    try {
      const result = await api<{ items: ExportResult[]; total: number; generatedAt: string }>("/api/obme/admin/exam-results/export");
      printWindow.document.open();
      printWindow.document.write(buildPrintableReport(result.items, result.generatedAt));
      printWindow.document.close();
      window.setTimeout(() => { if (!printWindow.closed) { printWindow.focus(); printWindow.print(); } }, 500);
    } catch (reason) {
      printWindow.close();
      setError((reason as Error).message);
    } finally { setExporting(false); }
  }

  function submitSearch(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); setPage(1); setSearch(query.trim()); }
  const pageCount = Math.max(1, Math.ceil(total / 25));
  const calculationGroups = detail ? Object.entries(detail.calculations.reduce<Record<string, CalculationFile[]>>((groups, file) => {
    const label = file.questionNumber === null ? "Anexos sem questão identificada" : `Questão ${file.questionNumber}`;
    (groups[label] ??= []).push(file);
    return groups;
  }, {})).sort(([a], [b]) => {
    if (a.startsWith("Anexos sem")) return 1;
    if (b.startsWith("Anexos sem")) return -1;
    return Number(a.replace("Questão ", "")) - Number(b.replace("Questão ", ""));
  }) : [];

  return <>
    <div className="section-page-heading"><div><span className="section-index">PROVAS OBME</span><h2>Central de Resultados</h2><p>Consulte tentativas e correções por participante, e-mail e nível. As tentativas já registradas também são corrigidas automaticamente. O acesso é restrito a RM VISION e administradores autorizados.</p></div><span className="result-total"><ClipboardList size={16} /> {total} resultado{total === 1 ? "" : "s"}</span></div>
    <form className="admin-toolbar" onSubmit={submitSearch}>
      <label className="search-field admin-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nome ou e-mail" /></label>
      <select aria-label="Filtrar por nível" value={level} onChange={(event) => { setLevel(event.target.value); setPage(1); }}><option value="">Todos os níveis</option><option value="1">Nível 1</option><option value="2">Nível 2</option><option value="3">Nível 3</option></select>
      <button className="button button-dark" type="submit">Pesquisar</button>
      <button className="button button-outline" type="button" onClick={() => void exportAllToPdf()} disabled={exporting || loading}><Download size={16} /> {exporting ? "Preparando PDF…" : "Salvar todos em PDF"}</button>
    </form>
    <p className="field-help">O PDF inclui todas as tentativas registradas, em todos os níveis, independentemente dos filtros; cada questão mostra a resposta marcada, o gabarito e OK/X/—. Na janela de impressão, escolha “Salvar como PDF”.</p>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    <section className="surface-card table-surface"><div className="data-table-wrap"><table className="data-table"><thead><tr><th>Participante</th><th>E-mail</th><th>Nível</th><th>Respostas</th><th>Acertos / erros</th><th>Nota</th><th>Início</th><th>Status</th><th>Detalhes</th></tr></thead><tbody>
      {loading ? <tr><td colSpan={9} className="table-empty">Carregando resultados…</td></tr> : items.length ? items.map((item) => <tr key={item.id}><td><strong>{item.fullName}</strong></td><td>{item.email}</td><td>{levelNames[item.level] ?? `Nível ${item.level}`}</td><td>{item.answeredCount}/{item.totalQuestions}</td><td><strong>{item.correctCount} acertos</strong><br /><span>{item.incorrectCount} erros · {item.unansweredCount} em branco</span></td><td><strong>{item.points}/{item.maxPoints}</strong><br /><span>{item.percentage}%</span></td><td>{formatDate(item.startedAt)}</td><td><span className={`status-pill ${item.submittedAt ? "status-active" : "status-draft"}`}>{item.submittedAt ? "Entregue" : "Em andamento"}</span></td><td><button className="table-text-action" onClick={() => void openDetail(item.id)} disabled={detailBusy}>Ver correção</button></td></tr>) : <tr><td colSpan={9} className="table-empty">Nenhum resultado encontrado.</td></tr>}
    </tbody></table></div></section>
    <div className="admin-toolbar"><span className="field-help">A correção e o gabarito são visíveis somente nesta central administrativa.</span><div><button className="button button-outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Anterior</button> <span className="result-total">Página {page} de {pageCount}</span> <button className="button button-outline" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)}>Próxima</button></div></div>
    {detail && <div className="modal-backdrop" role="presentation"><section className="form-modal" role="dialog" aria-modal="true" aria-labelledby="exam-result-detail-title"><div className="modal-heading"><div><span className="section-index">{levelNames[detail.level] ?? `Nível ${detail.level}`}</span><h2 id="exam-result-detail-title">{detail.fullName}</h2><p>{detail.email}</p></div><button className="icon-button" onClick={() => setDetail(null)} aria-label="Fechar"><X size={18} /></button></div>
      <p className="field-help">Início: {formatDate(detail.startedAt)} · {detail.submittedAt ? `Entregue: ${formatDate(detail.submittedAt)}` : "Tentativa em andamento"}</p>
      <section className="surface-card" aria-label="Resumo da correção"><strong>Nota: {detail.grading.points}/{detail.grading.maxPoints} ({detail.grading.percentage}%)</strong><p>{detail.grading.correctCount} acertos · {detail.grading.incorrectCount} erros · {detail.grading.unansweredCount} em branco</p></section>
      <h3 className="calculation-admin-heading">Correção por questão</h3>
      <div className="summary-lines">{detail.grading.questions.map((question) => <div key={question.questionNumber}><span>Questão {question.questionNumber}</span><span>Marcada: <strong>{choiceLetter(question.selectedIndex)}</strong> · Gabarito: <strong>{choiceLetter(question.correctIndex)}</strong></span><strong aria-label={question.status === "correct" ? "Correta" : question.status === "incorrect" ? "Errada" : "Sem resposta"}>{question.status === "correct" ? "OK" : question.status === "incorrect" ? "X" : "—"}</strong></div>)}</div>
      <h3 className="calculation-admin-heading">Cálculos anexados ({detail.calculations.length})</h3>{calculationGroups.length ? <div className="calculation-question-groups">{calculationGroups.map(([label, files]) => <section className="calculation-question-group" key={label}><h4>{label}</h4><ul className="exam-calculation-list">{files.map((file) => <li key={file.id}><span>{file.fileName} · {(file.byteSize / (1024 * 1024)).toFixed(1)} MB</span><a className="table-text-action" href={`/api/obme/admin/exam-results/${encodeURIComponent(detail.id)}/calculations/${encodeURIComponent(file.id)}`} target="_blank" rel="noreferrer">Visualizar</a></li>)}</ul></section>)}</div> : <p className="empty-inline">Nenhum cálculo enviado nesta tentativa.</p>}
      <div className="modal-actions"><button className="button button-dark" onClick={() => setDetail(null)}>Fechar</button></div></section></div>}
  </>;
}
