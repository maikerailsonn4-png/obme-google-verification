import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "wouter";
import examData from "../../../shared/obmeExams.json";
import "./ExamPage.css";

type ExamQuestion = { number: number; prompt: string; options: string[] };
type ExamSession = { attemptId: string; level: string; startedAt: string; deadlineAt: string; remainingMs: number; answers: Record<string, number>; submitted: boolean };
type CalculationFile = { id: string; fileName: string; mediaType: string; byteSize: number; createdAt: string };
type LevelData = { level: number; title: string; questions: ExamQuestion[] };
const levels = examData.levels as LevelData[];

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "include", cache: "no-store", headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Não foi possível acessar a prova.");
  return body as T;
}
function formatTime(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function ExamPage() {
  const levelNumber = Number(window.location.pathname.split("/").filter(Boolean).at(-1));
  const exam = levels.find((item) => item.level === levelNumber);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [session, setSession] = useState<ExamSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [current, setCurrent] = useState(0);
  const [remaining, setRemaining] = useState(7 * 60 * 60 * 1000);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [calculationFiles, setCalculationFiles] = useState<CalculationFile[]>([]);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadingCalculations, setUploadingCalculations] = useState(false);
  const [calculationError, setCalculationError] = useState("");
  const autoSubmitStarted = useRef(false);

  const isRmPreviewName = false;

  useEffect(() => {
    let active = true;
    request<{ session: ExamSession }>("/api/obme/exam/session").then(({ session: currentSession }) => {
      if (!active || currentSession.level !== String(levelNumber)) return;
      autoSubmitStarted.current = false;
      setSession(currentSession);
      setAnswers(currentSession.answers ?? {});
      setSubmitted(currentSession.submitted);
    }).catch(() => {}).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [levelNumber]);

  useEffect(() => {
    if (!session) return;
    request<{ files: CalculationFile[] }>("/api/obme/exam/calculations")
      .then(({ files }) => setCalculationFiles(files))
      .catch((reason: Error) => setCalculationError(reason.message));
  }, [session]);

  useEffect(() => {
    if (!session || submitted) return;
    const refresh = () => {
      const time = Math.max(0, new Date(session.deadlineAt).getTime() - Date.now());
      setRemaining(time);
      if (time <= 0 && !autoSubmitStarted.current) {
        autoSubmitStarted.current = true;
        setSaving(true);
        request<{ ok: boolean }>("/api/obme/exam/submit", { method: "POST", body: JSON.stringify({ answers }) })
          .then(() => setSubmitted(true))
          .catch((reason: Error) => { autoSubmitStarted.current = false; setError(reason.message); })
          .finally(() => setSaving(false));
      }
    };
    refresh();
    const timer = window.setInterval(refresh, 1000);
    return () => window.clearInterval(timer);
  }, [session, submitted, answers]);

  useEffect(() => {
    if (!session || submitted) return;
    setSaving(true);
    const timer = window.setTimeout(() => {
      request("/api/obme/exam/answers", { method: "PUT", body: JSON.stringify({ answers }) })
        .then(() => setSaving(false)).catch((reason: Error) => { setSaving(false); if (!reason.message.includes("Sessão de prova")) setError(reason.message); });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [answers, session, submitted]);

  useEffect(() => {
    if (!session || submitted) return;
    const warn = () => setNotice("Mudança de foco detectada. Retorne à prova para continuar.");
    const onVisibility = () => { if (document.visibilityState !== "visible") warn(); };
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") { event.preventDefault(); setNotice("A impressão está desativada nesta página."); }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", warn);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("visibilitychange", onVisibility); window.removeEventListener("blur", warn); window.removeEventListener("keydown", onKey); };
  }, [session, submitted]);

  const answeredCount = useMemo(() => Object.keys(answers).length, [answers]);

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setLoading(true);
    if (isRmPreviewName) { setPreviewMode(true); setLoading(false); return; }
    try {
      const result = await request<{ session: ExamSession }>("/api/obme/exam/start", { method: "POST", body: JSON.stringify({ level: levelNumber, fullName, email }) });
      autoSubmitStarted.current = false;
      setSession(result.session); setAnswers({}); setSubmitted(false); setRemaining(result.session.remainingMs);
    } catch (reason) { setError((reason as Error).message); }
    finally { setLoading(false); }
  }

  async function finish() {
    if (!session || submitted) return;
    if (!window.confirm("Deseja entregar sua prova agora? Depois da entrega, as respostas não poderão ser alteradas.")) return;
    setError(""); setSaving(true);
    try { await request("/api/obme/exam/submit", { method: "POST", body: JSON.stringify({ answers }) }); setSubmitted(true); }
    catch (reason) { setError((reason as Error).message); }
    finally { setSaving(false); }
  }

  async function uploadCalculations() {
    if (!selectedFiles.length || uploadingCalculations) return;
    setUploadingCalculations(true); setCalculationError("");
    try {
      for (const file of selectedFiles) {
        const response = await fetch("/api/obme/exam/calculations", { method: "POST", credentials: "include", cache: "no-store", headers: { "Content-Type": "application/octet-stream", "X-File-Type": file.type }, body: file });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || `Não foi possível enviar ${file.name}.`);
      }
      const result = await request<{ files: CalculationFile[] }>("/api/obme/exam/calculations");
      setCalculationFiles(result.files); setSelectedFiles([]);
    } catch (reason) { setCalculationError((reason as Error).message); }
    finally { setUploadingCalculations(false); }
  }

  if (!exam) return <main className="exam-screen"><section className="exam-card"><h1>Nível de prova inválido</h1><Link href="/">Voltar ao início</Link></section></main>;
  const question = exam.questions[current];
  const questionKey = String(question.number);

  if (previewMode) return <div className="exam-page">
    <header className="exam-header"><Link href="/" className="exam-brand"><img src="/assets/obme-logo.jpg" alt="OBME" /><span><strong>OBME</strong><small>Pré-visualização · {exam.title.split(" - ").slice(-1)[0]}</small></span></Link><button type="button" className="exam-secondary" onClick={() => setPreviewMode(false)}>Sair da prévia</button></header>
    <main className="exam-main"><section className="exam-workspace exam-preview-workspace"><p className="exam-kicker">MODO DE CONFERÊNCIA · RM VISION</p><h1 className="exam-preview-title">{exam.title}</h1><div className="exam-notice"><strong>Pré-visualização somente para leitura</strong><span>Esta visualização não inicia cronômetro, não salva respostas e não cria tentativa de participante. O nome digitado não é uma autenticação; qualquer pessoa que o conheça pode abrir esta prévia.</span></div>
      {exam.questions.map((item) => <article className="exam-question-card exam-preview-question" key={item.number}><p className="exam-question-label">QUESTÃO {item.number}</p><h2>{item.prompt}</h2><ol className="exam-preview-options" type="A">{item.options.map((option, index) => <li key={`${item.number}-${index}`}>{option}</li>)}</ol></article>)}
    </section></main><footer className="exam-footer">© OBME · Olimpíada Brasileira de Matemática e Exatas</footer>
  </div>;

  return <div className="exam-page">
    <header className="exam-header"><Link href="/" className="exam-brand"><img src="/assets/obme-logo.jpg" alt="OBME" /><span><strong>OBME</strong><small>Prova digital · {exam.title.split(" - ").slice(-1)[0]}</small></span></Link>{session && !submitted && <div className={`exam-clock ${remaining < 30 * 60 * 1000 ? "exam-clock-low" : ""}`} aria-live="polite"><small>TEMPO RESTANTE</small><strong>{formatTime(remaining)}</strong></div>}</header>
    <main className="exam-main">
      {!session ? <section className="exam-card exam-entry"><p className="exam-kicker">OLIMPÍADA BRASILEIRA DE MATEMÁTICA E EXATAS</p><h1>{exam.title}</h1><p>Informe somente seu nome completo e e-mail para iniciar. O tempo de 7 horas começa quando a tentativa for aberta e é controlado pelo servidor. Durante a prova, você poderá anexar seus cálculos em PDF, JPG ou PNG; somente a administração autorizada poderá visualizá-los.</p><div className="exam-notice"><strong>Antes de começar</strong><span>Suas respostas serão salvas automaticamente. O envio dos cálculos é opcional, e os arquivos são cifrados e armazenados de forma privada.</span></div>
        <form className="exam-form" onSubmit={start}><label>Nome completo<input name="fullName" autoComplete="name" minLength={3} maxLength={180} required value={fullName} onChange={(event) => setFullName(event.target.value)} /></label>{isRmPreviewName ? <p className="exam-preview-hint">Nome reconhecido para abrir a prévia sem e-mail e sem registrar tentativa.</p> : <label>E-mail<input name="email" type="email" autoComplete="email" maxLength={320} required value={email} onChange={(event) => setEmail(event.target.value)} /></label>}{error && <p className="exam-error" role="alert">{error}</p>}<button className="exam-primary" type="submit" disabled={loading}>{loading ? "Carregando…" : isRmPreviewName ? "Visualizar prova" : "Entrar na prova"}</button></form>
      </section> : submitted ? <section className="exam-card exam-finished"><p className="exam-kicker">PROVA FINALIZADA</p><h1>Suas respostas foram registradas.</h1><p>A tentativa do Nível {levelNumber} foi encerrada. Você respondeu {answeredCount} de {exam.questions.length} questões.</p><Link className="exam-primary" href="/">Voltar ao site</Link></section> : <section className="exam-workspace">
        <div className="exam-topline"><div><p className="exam-kicker">NÍVEL {levelNumber} · {exam.questions.length} QUESTÕES</p><h1>{exam.title}</h1></div><div className="exam-save-state" aria-live="polite">{saving ? "Salvando…" : "Progresso salvo"}</div></div>
        {notice && <div className="exam-notice" role="status"><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Fechar aviso">×</button></div>}
        {error && <p className="exam-error" role="alert">{error}</p>}
        <div className="exam-progress"><div><span>Questão {current + 1} de {exam.questions.length}</span><span>{answeredCount} respondidas</span></div><div className="exam-progress-track"><span style={{ width: `${(answeredCount / exam.questions.length) * 100}%` }} /></div></div>
        <div className="exam-layout"><nav className="exam-question-nav" aria-label="Navegar pelas questões">{exam.questions.map((item, index) => <button type="button" key={item.number} className={`${index === current ? "selected" : ""} ${answers[String(item.number)] !== undefined ? "answered" : ""}`} onClick={() => setCurrent(index)} aria-label={`Questão ${item.number}${answers[String(item.number)] !== undefined ? ", respondida" : ", sem resposta"}`}>{item.number}</button>)}</nav>
        <article className="exam-question-card"><p className="exam-question-label">QUESTÃO {question.number}</p><h2>{question.prompt}</h2><div className="exam-options">{question.options.map((option, index) => <label className={`exam-option ${answers[questionKey] === index ? "chosen" : ""}`} key={`${question.number}-${index}`}><input type="radio" name={`question-${question.number}`} checked={answers[questionKey] === index} onChange={() => setAnswers((previous) => ({ ...previous, [questionKey]: index }))} /><span className="exam-option-letter">{String.fromCharCode(65 + index)}</span><span>{option}</span></label>)}</div>
          <div className="exam-question-actions"><button className="exam-secondary" type="button" onClick={() => setCurrent((value) => Math.max(0, value - 1))} disabled={current === 0}>Anterior</button><button className="exam-secondary" type="button" onClick={() => setCurrent((value) => Math.min(exam.questions.length - 1, value + 1))} disabled={current === exam.questions.length - 1}>Próxima</button></div>
        </article></div><section className="exam-calculations"><div><p className="exam-question-label">ANEXOS DA PROVA</p><h2>Envie seus cálculos</h2><p>Você pode anexar até 10 arquivos PDF, JPG ou PNG, de até 5 MB cada. Os anexos são privados, cifrados e ficam associados a esta tentativa para consulta pela administração autorizada.</p></div><label className="exam-file-picker">Selecionar arquivos<input type="file" accept="application/pdf,image/jpeg,image/png" multiple disabled={uploadingCalculations || calculationFiles.length >= 10} onChange={(event) => setSelectedFiles(Array.from(event.target.files ?? []))} /></label>{selectedFiles.length > 0 && <div className="exam-selected-files">{selectedFiles.map((file) => <span key={`${file.name}-${file.size}`}>{file.name} · {(file.size / (1024 * 1024)).toFixed(1)} MB</span>)}</div>}{calculationError && <p className="exam-error" role="alert">{calculationError}</p>}<div className="exam-calculation-actions"><span>{calculationFiles.length} de 10 arquivo(s) enviado(s)</span><button type="button" className="exam-secondary" onClick={() => void uploadCalculations()} disabled={!selectedFiles.length || uploadingCalculations || calculationFiles.length >= 10}>{uploadingCalculations ? "Enviando…" : "Enviar cálculos"}</button></div>{calculationFiles.length > 0 && <ul className="exam-calculation-list">{calculationFiles.map((file) => <li key={file.id}>{file.fileName} <span>{(file.byteSize / (1024 * 1024)).toFixed(1)} MB</span></li>)}</ul>}</section><div className="exam-submit-row"><span>Prazo final: {new Date(session.deadlineAt).toLocaleString("pt-BR")}</span><button type="button" className="exam-primary" onClick={finish} disabled={saving || uploadingCalculations}>Entregar prova</button></div>
      </section>}
    </main>
    <footer className="exam-footer">© OBME · Olimpíada Brasileira de Matemática e Exatas</footer>
  </div>;
}
