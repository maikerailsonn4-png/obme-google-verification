import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "wouter";
import "./ExamPage.css";

type ExamQuestion = { number: number; prompt: string; options: string[] };
type ExamSession = { attemptId: string; level: string; startedAt: string; deadlineAt: string; remainingMs: number; answers: Record<string, number>; lockedAnswers?: Record<string, number>; printScreenSignalCount?: number; captureBlocked?: boolean; submitted: boolean };
type CalculationFile = { id: string; questionNumber: number | null; fileName: string; mediaType: string; byteSize: number; createdAt: string };
type LevelData = { level: number; title: string; questions: ExamQuestion[] };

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
function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours}h${rest ? String(rest).padStart(2, "0") : ""}` : `${rest} min`;
}

export default function ExamPage() {
  const levelNumber = Number(window.location.pathname.split("/").filter(Boolean).at(-1));
  const [exam, setExam] = useState<LevelData | null>(null);
  const [examDurationMinutes, setExamDurationMinutes] = useState(150);
  const [examClosesAt, setExamClosesAt] = useState<string | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [session, setSession] = useState<ExamSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [lockedAnswers, setLockedAnswers] = useState<Record<string, number>>({});
  const [current, setCurrent] = useState(0);
  const [remaining, setRemaining] = useState(2 * 60 * 60 * 1000 + 30 * 60 * 1000);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [calculationFiles, setCalculationFiles] = useState<CalculationFile[]>([]);
  const [selectedFilesByQuestion, setSelectedFilesByQuestion] = useState<Record<string, File[]>>({});
  const [uploadingCalculations, setUploadingCalculations] = useState(false);
  const [calculationError, setCalculationError] = useState("");
  const autoSubmitStarted = useRef(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const answerSavePromise = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    let active = true;
    request<{ exam: LevelData; administrator: boolean; examOpen: boolean; durationMinutes?: number; closesAt?: string | null }>(`/api/obme/exam/catalog/${levelNumber}`)
      .then(({ exam: loadedExam, administrator, examOpen, durationMinutes, closesAt }) => {
        if (!active) return;
        setExam(loadedExam);
        setExamDurationMinutes(durationMinutes ?? 150);
        setExamClosesAt(closesAt ?? null);
        if (administrator && !examOpen) setPreviewMode(true);
      })
      .catch((reason: Error) => { if (active) setCatalogError(reason.message); })
      .finally(() => { if (active) setCatalogLoading(false); });
    request<{ session: ExamSession }>("/api/obme/exam/session").then(({ session: currentSession }) => {
      if (!active || currentSession.level !== String(levelNumber)) return;
      autoSubmitStarted.current = false;
      setSession(currentSession);
      setAnswers(currentSession.answers ?? {});
      setLockedAnswers(currentSession.lockedAnswers ?? {});
      setRemaining(currentSession.remainingMs);
      setSubmitted(currentSession.submitted);
    }).catch(() => {}).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [levelNumber]);

  useEffect(() => {
    if (!session || submitted) return;
    request<{ files: CalculationFile[] }>("/api/obme/exam/calculations")
      .then(({ files }) => setCalculationFiles(files))
      .catch((reason: Error) => setCalculationError(reason.message));
  }, [session, submitted]);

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
    const timer = window.setInterval(refresh, 250);
    return () => window.clearInterval(timer);
  }, [session, submitted, answers]);

  useEffect(() => {
    if (!session || submitted) return;
    setAutoSaving(true);
    const timer = window.setTimeout(() => {
      const savePromise = request<{ lockedAnswers: Record<string, number> }>("/api/obme/exam/answers", { method: "PUT", body: JSON.stringify({ answers }) })
        .then((result) => { setLockedAnswers(result.lockedAnswers ?? {}); return true; })
        .catch((reason: Error) => { if (!reason.message.includes("Sessão de prova")) setError(reason.message); return false; })
        .finally(() => {
          setAutoSaving(false);
          if (answerSavePromise.current === savePromise) answerSavePromise.current = null;
        });
      answerSavePromise.current = savePromise;
    }, 650);
    return () => window.clearTimeout(timer);
  }, [answers, session, submitted]);

  useEffect(() => {
    if (!session || submitted || remaining <= 0) return;
    const warn = () => setNotice("Mudança de foco detectada. Retorne à prova para continuar.");
    const onVisibility = () => { if (document.visibilityState !== "visible") warn(); };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "PrintScreen") {
        event.preventDefault();
        setNotice("O navegador sinalizou a tecla PrintScreen. Isso não confirma uma captura; capturas feitas pelos botões do celular podem não ser detectadas.");
        request<{ printScreenSignalCount: number; blocked: boolean }>("/api/obme/exam/capture-signal", { method: "POST", body: JSON.stringify({}) })
          .then(({ printScreenSignalCount, blocked }) => {
            setSession((previous) => previous ? { ...previous, printScreenSignalCount, captureBlocked: blocked } : previous);
            if (blocked) { autoSubmitStarted.current = true; setSubmitted(true); setError("Tentativa encerrada após três sinais da tecla PrintScreen detectados pelo navegador. Isso não confirma capturas do sistema operacional."); }
          }).catch((reason: Error) => setError(reason.message));
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") { event.preventDefault(); setNotice("A impressão está desativada nesta página."); }
    };
    const onContextMenu = (event: MouseEvent) => { event.preventDefault(); setNotice("O menu de contexto está desativado durante a tentativa."); };
    const onCopy = (event: ClipboardEvent) => { event.preventDefault(); setNotice("A cópia do texto está desativada durante a tentativa."); };
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("copy", onCopy);
    window.addEventListener("blur", warn);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("visibilitychange", onVisibility); document.removeEventListener("contextmenu", onContextMenu); document.removeEventListener("copy", onCopy); window.removeEventListener("blur", warn); window.removeEventListener("keydown", onKey); };
  }, [session, submitted, remaining]);

  const answeredCount = useMemo(() => Object.keys(answers).length, [answers]);

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setLoading(true);
    try {
      const result = await request<{ session: ExamSession }>("/api/obme/exam/start", { method: "POST", body: JSON.stringify({ level: levelNumber, fullName, email }) });
      autoSubmitStarted.current = false;
      setSession(result.session); setAnswers({}); setLockedAnswers({}); setSubmitted(false); setRemaining(result.session.remainingMs); setCalculationFiles([]); setSelectedFilesByQuestion({});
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

  async function goToQuestion(index: number) {
    if (index <= current) { setCurrent(index); return; }
    const activeQuestion = exam?.questions[current];
    if (!activeQuestion) return;
    const key = String(activeQuestion.number);
    if (answers[key] !== undefined && lockedAnswers[key] === undefined) {
      setSaving(true); setError("");
      try {
        const pendingSave = answerSavePromise.current;
        if (pendingSave && !(await pendingSave)) throw new Error("Não foi possível salvar a resposta. Tente novamente antes de avançar.");
        const result = await request<{ lockedAnswers: Record<string, number> }>("/api/obme/exam/answers", { method: "PUT", body: JSON.stringify({ answers, lockQuestion: activeQuestion.number }) });
        setLockedAnswers(result.lockedAnswers ?? {});
        setCurrent(index);
      } catch (reason) { setError((reason as Error).message); }
      finally { setSaving(false); }
      return;
    }
    setCurrent(index);
  }

  async function uploadCalculations(questionNumber: number) {
    const questionKey = String(questionNumber);
    const selectedFiles = selectedFilesByQuestion[questionKey] ?? [];
    if (!selectedFiles.length || uploadingCalculations) return;
    const currentBytes = calculationFiles.reduce((sum, file) => sum + file.byteSize, 0);
    const selectedBytes = selectedFiles.reduce((sum, file) => sum + file.size, 0);
    if (currentBytes + selectedBytes > 1024 * 1024 * 1024) { setCalculationError("O limite total de anexos por tentativa é 1 GB."); return; }
    setUploadingCalculations(true); setCalculationError("");
    try {
      for (const file of selectedFiles) {
        const response = await fetch("/api/obme/exam/calculations", {
          method: "POST", credentials: "include", cache: "no-store",
          headers: { "Content-Type": "application/octet-stream", "X-File-Type": file.type, "X-Question-Number": questionKey },
          body: file,
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || `Não foi possível enviar ${file.name}.`);
      }
      const result = await request<{ files: CalculationFile[] }>("/api/obme/exam/calculations");
      setCalculationFiles(result.files);
      setSelectedFilesByQuestion((previous) => ({ ...previous, [questionKey]: [] }));
    } catch (reason) { setCalculationError((reason as Error).message); }
    finally { setUploadingCalculations(false); }
  }

  if (catalogLoading) return <main className="exam-screen"><section className="exam-card"><h1>Verificando acesso à prova…</h1></section></main>;
  if (catalogError) return <main className="exam-screen"><section className="exam-card"><h1>Acesso à prova encerrado</h1><p>{catalogError}</p><p>Administradores podem entrar na conta autorizada em <Link href="/login">/login</Link> e depois consultar a prova.</p><Link href="/">Voltar ao início</Link></section></main>;
  if (!exam) return <main className="exam-screen"><section className="exam-card"><h1>Nível de prova inválido</h1><Link href="/">Voltar ao início</Link></section></main>;
  if (session && !submitted && remaining <= 0) return <main className="exam-screen"><section className="exam-card"><h1>Prazo da tentativa encerrado</h1><p>As questões não podem mais ser alteradas. O sistema está finalizando a tentativa com as respostas já salvas.</p>{error && <p className="exam-error" role="alert">{error}</p>}</section></main>;
  const question = exam.questions[current];
  const questionKey = String(question.number);
  const lockedChoice = lockedAnswers[questionKey];
  const questionFiles = calculationFiles.filter((file) => file.questionNumber === question.number);
  const selectedFiles = selectedFilesByQuestion[questionKey] ?? [];

  if (previewMode) return <div className="exam-page">
    <header className="exam-header"><Link href="/" className="exam-brand"><img src="/assets/obme-logo-2026.png" alt="OBME" /><span><strong>OBME</strong><small>Pré-visualização · {exam.title.split(" - ").slice(-1)[0]}</small></span></Link><button type="button" className="exam-secondary" onClick={() => setPreviewMode(false)}>Sair da prévia</button></header>
    <main className="exam-main"><section className="exam-workspace exam-preview-workspace"><p className="exam-kicker">MODO DE CONFERÊNCIA · RM VISION</p><h1 className="exam-preview-title">{exam.title}</h1><div className="exam-notice"><strong>Pré-visualização administrativa somente para leitura</strong><span>Acesso liberado após validação da sessão administrativa no servidor. Esta visualização não inicia cronômetro, não salva respostas e não cria tentativa de participante.</span></div>
      {exam.questions.map((item) => <article className="exam-question-card exam-preview-question" key={item.number}><p className="exam-question-label">QUESTÃO {item.number}</p><h2>{item.prompt}</h2><ol className="exam-preview-options" type="A">{item.options.map((option, index) => <li key={`${item.number}-${index}`}>{option}</li>)}</ol></article>)}
    </section></main><footer className="exam-footer">© OBME · Olimpíada Brasileira de Matemática e Exatas</footer>
  </div>;

  return <div className="exam-page">
    <header className="exam-header"><Link href="/" className="exam-brand"><img src="/assets/obme-logo-2026.png" alt="OBME" /><span><strong>OBME</strong><small>Prova digital · {exam.title.split(" - ").slice(-1)[0]}</small></span></Link>{session && !submitted && <div className={`exam-clock ${remaining < 30 * 60 * 1000 ? "exam-clock-low" : ""}`} aria-live="polite"><small>TEMPO RESTANTE</small><strong>{formatTime(remaining)}</strong></div>}</header>
    <main className="exam-main">
      {!session ? <section className="exam-card exam-entry"><p className="exam-kicker">OLIMPÍADA BRASILEIRA DE MATEMÁTICA E EXATAS</p><h1>{exam.title}</h1><p>Cada participante faz sua própria tentativa, informando o nome completo e e-mail. Cada sessão salva separadamente as respostas e tem duração de {formatDuration(examDurationMinutes)}. O período oficial termina {examClosesAt ? `em ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(examClosesAt))}` : "na data definida por RM VISION"}, horário de Brasília. Depois do encerramento, participantes não podem iniciar ou continuar; administradores autorizados podem consultar a prova.</p><p>Em cada questão há um botão para enviar fotos ou arquivos dos cálculos. Você pode enviar quantos arquivos precisar, até 4 MB cada e 1 GB no total da tentativa; os anexos ficam vinculados à questão para consulta pela administração autorizada.</p><div className="exam-notice"><strong>Antes de começar</strong><span>Suas respostas serão salvas automaticamente. O envio dos cálculos é opcional, e os arquivos são cifrados e armazenados de forma privada.</span></div>
        <form className="exam-form" onSubmit={start}><label>Nome completo<input name="fullName" autoComplete="name" minLength={3} maxLength={180} required value={fullName} onChange={(event) => setFullName(event.target.value)} /></label><label>E-mail<input name="email" type="email" autoComplete="email" maxLength={320} required value={email} onChange={(event) => setEmail(event.target.value)} /></label>{error && <p className="exam-error" role="alert">{error}</p>}<button className="exam-primary" type="submit" disabled={loading}>{loading ? "Carregando…" : "Entrar na prova"}</button></form>
      </section> : submitted ? <section className="exam-card exam-finished"><p className="exam-kicker">PROVA FINALIZADA</p><h1>Suas respostas foram registradas.</h1><p>A tentativa do Nível {levelNumber} foi encerrada. Você respondeu {answeredCount} de {exam.questions.length} questões.</p>{error && <p className="exam-error" role="alert">{error}</p>}<Link className="exam-primary" href="/">Voltar ao site</Link></section> : <section className="exam-workspace">
        <div className="exam-topline"><div><p className="exam-kicker">NÍVEL {levelNumber} · {exam.questions.length} QUESTÕES</p><h1>{exam.title}</h1></div><div className="exam-save-state" aria-live="polite">{saving || autoSaving ? "Salvando…" : "Progresso salvo"}</div></div>
        {notice && <div className="exam-notice" role="status"><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Fechar aviso">×</button></div>}
        {error && <p className="exam-error" role="alert">{error}</p>}
        <div className="exam-progress"><div><span>Questão {current + 1} de {exam.questions.length}</span><span>{answeredCount} respondidas</span></div><div className="exam-progress-track"><span style={{ width: `${(answeredCount / exam.questions.length) * 100}%` }} /></div></div>
        <div className="exam-layout"><nav className="exam-question-nav" aria-label="Navegar pelas questões">{exam.questions.map((item, index) => <button type="button" key={item.number} className={`${index === current ? "selected" : ""} ${answers[String(item.number)] !== undefined ? "answered" : ""}`} onClick={() => void goToQuestion(index)} disabled={saving} aria-label={`Questão ${item.number}${lockedAnswers[String(item.number)] !== undefined ? ", resposta travada" : answers[String(item.number)] !== undefined ? ", respondida" : ", sem resposta"}`}>{item.number}</button>)}</nav>
        <article className="exam-question-card"><p className="exam-question-label">QUESTÃO {question.number}</p><h2>{question.prompt}</h2>{lockedChoice !== undefined && <p className="exam-locked-answer-note" role="status">Resposta confirmada ao avançar; não pode mais ser alterada.</p>}<div className="exam-options">{question.options.map((option, index) => <label className={`exam-option ${answers[questionKey] === index ? "chosen" : ""}`} key={`${question.number}-${index}`}><input type="radio" name={`question-${question.number}`} checked={answers[questionKey] === index} disabled={lockedChoice !== undefined || saving || autoSaving} onChange={() => setAnswers((previous) => ({ ...previous, [questionKey]: index }))} /><span className="exam-option-letter">{String.fromCharCode(65 + index)}</span><span>{option}</span></label>)}</div>
          <section className="exam-question-calculations" aria-label={`Cálculos da questão ${question.number}`}><div><p className="exam-question-label">FOTOS DOS CÁLCULOS</p><h3>Anexar à questão {question.number}</h3><p>Envie fotos JPG/PNG ou um PDF, de até 4 MB cada. Cada arquivo ficará associado à questão {question.number} e à sua tentativa; não há limite de quantidade de arquivos por questão; cada arquivo pode ter até 4 MB, respeitando 1 GB no total da tentativa.</p></div><div className="exam-calculation-actions"><label className="exam-file-picker">Selecionar fotos ou PDF<input type="file" accept="application/pdf,image/jpeg,image/png" multiple disabled={uploadingCalculations} onChange={(event) => { const selectedFiles = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ""; setSelectedFilesByQuestion((previous) => ({ ...previous, [questionKey]: selectedFiles })); }} /></label><button type="button" className="exam-secondary" onClick={() => void uploadCalculations(question.number)} disabled={!selectedFiles.length || uploadingCalculations}>{uploadingCalculations ? "Enviando…" : "Enviar cálculos desta questão"}</button></div>{selectedFiles.length > 0 && <ul className="exam-selected-files">{selectedFiles.map((file) => <li key={`${file.name}-${file.size}`}>{file.name} · {(file.size / (1024 * 1024)).toFixed(1)} MB</li>)}</ul>}{calculationError && <p className="exam-error" role="alert">{calculationError}</p>}<div className="exam-calculation-count">{questionFiles.length} arquivo(s) nesta questão · {(calculationFiles.reduce((sum, file) => sum + file.byteSize, 0) / (1024 * 1024)).toFixed(1)} MB de 1024 MB usados na tentativa</div>{questionFiles.length > 0 ? <ul className="exam-calculation-list">{questionFiles.map((file) => <li key={file.id}><span>{file.fileName}</span><span>{(file.byteSize / (1024 * 1024)).toFixed(1)} MB</span></li>)}</ul> : <p className="empty-inline">Nenhum cálculo enviado para esta questão.</p>}</section>
          <div className="exam-question-actions"><button className="exam-secondary" type="button" onClick={() => setCurrent((value) => Math.max(0, value - 1))} disabled={current === 0 || saving}>Anterior</button><button className="exam-secondary" type="button" onClick={() => void goToQuestion(Math.min(exam.questions.length - 1, current + 1))} disabled={current === exam.questions.length - 1 || saving}>Próxima</button></div>
        </article></div>{calculationFiles.some((file) => file.questionNumber === null) && <p className="exam-legacy-calculations">Há anexos enviados anteriormente sem questão identificada. Eles continuam associados à sua tentativa e podem ser consultados pela administração.</p>}<div className="exam-submit-row"><span>Prazo final: {new Date(session.deadlineAt).toLocaleString("pt-BR")}</span><button type="button" className="exam-primary" onClick={finish} disabled={saving || uploadingCalculations}>Entregar prova</button></div>
      </section>}
    </main>
    <footer className="exam-footer">© OBME · Olimpíada Brasileira de Matemática e Exatas</footer>
  </div>;
}
