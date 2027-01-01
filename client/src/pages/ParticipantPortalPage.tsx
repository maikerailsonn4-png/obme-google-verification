import { useEffect, useState } from "react";
import { ArrowRight, Check, LockKeyhole, LogOut, ShieldCheck, X } from "lucide-react";
import { Link, useLocation } from "wouter";
import { api, postJson } from "@/lib/obme-api";
import type { ObmeUser } from "@/lib/obme-api";
import "./ParticipantPortal.css";
import { isPortalPasswordSetupOpen } from "../../../shared/obmePortalSchedule";

type PortalUser = Pick<ObmeUser, "id" | "name" | "role" | "mustChangePassword"> & { canSetupPasswordNow: boolean };
type Question = { questionNumber: number; selectedIndex: number | null; correctIndex: number; status: "correct" | "incorrect" | "unanswered" };
type PortalResult = { resultsVisible: boolean; lessonAccess: boolean; result?: { year: number; fullName: string; level: string; levelLabel: string; rank: number; score: number; maxScore: number; medal: string; correctionState: "available" | "not_found" | "ambiguous"; correction: null | { correctCount: number; incorrectCount: number; unansweredCount: number; points: number; maxPoints: number; percentage: number; questions: Question[] } } };
const choice = (value: number | null) => value === null ? "—" : String.fromCharCode(65 + value);
const medalClass: Record<string, string> = { Ouro: "gold", Prata: "silver", Bronze: "bronze", "Menção honrosa": "honorable", Participação: "participation" };

export default function ParticipantPortalPage() {
  const [, setLocation] = useLocation();
  const [user, setUser] = useState<PortalUser | null>(null);
  const [adminSession, setAdminSession] = useState(false);
  const [result, setResult] = useState<PortalResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showPasswordHelp, setShowPasswordHelp] = useState(false);

  async function loadResult() {
    setError("");
    try { setResult(await api<PortalResult>("/api/obme/portal/results")); }
    catch (reason) { setError((reason as Error).message); }
  }
  useEffect(() => {
    let active = true;
    api<{ user: ObmeUser | null }>("/api/obme/me").then(async ({ user: current }) => {
      if (!active || !current) return;
      if (current.role !== "participant") { setAdminSession(true); return; }
      const response = await api<{ user: PortalUser }>("/api/obme/portal/me");
      if (!active) return;
      setUser(response.user);
      if (!response.user.mustChangePassword) await loadResult();
    }).catch(() => {}).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const login = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError("");
    const data = new FormData(event.currentTarget);
    try {
      const response = await postJson("/api/obme/portal/login", { fullName: data.get("fullName"), password: data.get("password") }) as { user: PortalUser };
      setUser(response.user);
      if (!response.user.mustChangePassword) await loadResult();
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  };
  const changePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    const data = new FormData(event.currentTarget);
    if (data.get("newPassword") !== data.get("confirmPassword")) { setError("As senhas não coincidem."); setBusy(false); return; }
    try {
      await postJson("/api/obme/portal/password", { newPassword: data.get("newPassword") });
      setUser((current) => current ? { ...current, mustChangePassword: false } : current);
      setNotice("Senha atualizada. Agora você pode consultar seu resultado.");
      await loadResult();
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  };
  const logout = async () => { try { await postJson("/api/obme/logout", {}); } finally { setUser(null); setResult(null); setLocation("/obme/plataforma/portal/"); } };

  return <main className="participant-portal-shell">
    <header className="participant-portal-header"><Link href="/" className="brand brand-compact"><span className="brand-mark"><img src="/assets/obme-logo-2026.png" alt="Logo OBME" /></span><span className="brand-text"><strong>OBME</strong><small>Portal do participante</small></span></Link>{user && <button className="portal-logout" onClick={() => void logout()}><LogOut size={15} /> Sair</button>}</header>
    <div className="participant-portal-wrap">
      <div className="portal-overline"><ShieldCheck size={15} /> CONSULTA PRIVADA · OBME 2026</div>
      {loading ? <section className="portal-card portal-state">Carregando acesso seguro…</section> : adminSession ? <section className="portal-card portal-state"><LockKeyhole size={24} /><h1>Sessão administrativa</h1><p>Você já está autenticado como administrador. Use a central de controle para administrar contas.</p><Link className="button button-dark" href="/admin">Abrir central administrativa <ArrowRight size={16} /></Link></section> : !user ? <section className="portal-card portal-login-card"><div className="portal-card-heading"><span className="portal-icon"><LockKeyhole size={20} /></span><div><span className="section-index">ACESSO INDIVIDUAL</span><h1>Consultar resultado</h1></div></div><p>Entre com o nome completo exatamente como aparece na classificação e a senha temporária recebida.</p>{error && <div className="alert alert-error" role="alert">{error}</div>}<form className="form-stack" onSubmit={login}><label>Nome completo<input name="fullName" autoComplete="name" maxLength={180} required /></label><label>Senha do portal<input name="password" type="password" autoComplete="current-password" required /></label><button className="button button-dark button-full" disabled={busy}>{busy ? "Verificando…" : "Entrar no meu portal"}<ArrowRight size={16} /></button></form>{!isPortalPasswordSetupOpen() && <div className="portal-first-access-window" role="status"><strong>Primeiro acesso</strong><span>A criação da senha pessoal abre em 15 de dezembro de 2026. Quem já criou sua senha pode entrar normalmente.</span></div>}<button className="portal-forgot-password" type="button" aria-expanded={showPasswordHelp} onClick={() => setShowPasswordHelp((visible) => !visible)}>Esqueci minha senha</button>{showPasswordHelp && <div className="portal-password-help" role="status"><strong>Recuperação segura</strong><span>A senha antiga não pode ser recuperada nem redefinida apenas informando seu nome. Peça à organização responsável uma nova senha temporária. Depois de entrar com ela, você poderá criar sua senha pessoal novamente.</span></div>}<p className="portal-privacy-note">Os resultados não são públicos. No primeiro acesso, use a senha temporária recebida para criar sua senha pessoal.</p><Link className="portal-back-link" href="/">Voltar ao site OBME</Link></section> : user.mustChangePassword ? <section className="portal-card"><div className="portal-card-heading"><span className="portal-icon"><ShieldCheck size={20} /></span><div><span className="section-index">PRIMEIRO ACESSO</span><h1>Crie sua senha pessoal</h1></div></div><p>Por segurança, a senha temporária precisa ser trocada antes da consulta do resultado.</p>{error && <div className="alert alert-error" role="alert">{error}</div>}{user.canSetupPasswordNow ? <form className="form-stack" onSubmit={changePassword}><label>Nova senha<input name="newPassword" type="password" minLength={14} autoComplete="new-password" required /></label><label>Confirme a nova senha<input name="confirmPassword" type="password" minLength={14} autoComplete="new-password" required /></label><p className="field-help">Use no mínimo 14 caracteres e três tipos de caracteres: maiúsculas, minúsculas, números ou símbolos.</p><button className="button button-dark button-full" disabled={busy}>{busy ? "Salvando…" : "Salvar senha pessoal"}<ArrowRight size={16} /></button></form> : <div className="portal-first-access-window" role="status"><strong>Ainda não está liberado</strong><span>Sua conta poderá criar a senha pessoal a partir de 15 de dezembro de 2026. Antes disso, o acesso antecipado é limitado a contas autorizadas.</span></div>}</section> : <>
        {error && <div className="alert alert-error" role="alert">{error}<button onClick={() => setError("")} aria-label="Fechar"><X size={14} /></button></div>}{notice && <div className="alert alert-success" role="status"><Check size={15} />{notice}</div>}
        {!result ? <section className="portal-card portal-state">Buscando seu resultado…</section> : !result.resultsVisible ? <section className="portal-card portal-state"><h1>Notas ainda não liberadas</h1><p>Esta conta tem acesso ao portal, mas a organização ainda não liberou a consulta de notas.</p></section> : result.result && <>
          <section className="portal-result-card"><div className="portal-result-top"><div><span className="section-index">CLASSIFICAÇÃO OFICIAL · {result.result.year}</span><h1>{result.result.fullName}</h1><p>{result.result.levelLabel} · classificação {result.result.rank}</p></div><span className={`portal-medal portal-medal-large ${medalClass[result.result.medal] || "participation"}`}>{result.result.medal}</span></div><div className="portal-score-strip"><span>Nota oficial</span><strong>{result.result.score}<small> / {result.result.maxScore}</small></strong></div></section>
          <section className="portal-card portal-correction"><div className="portal-correction-heading"><div><span className="section-index">PROVA DIGITAL</span><h2>Correção da sua prova</h2></div>{result.result.correctionState === "available" && <span className="portal-status-ok">Tentativa vinculada</span>}</div>
            {result.result.correctionState === "available" && result.result.correction ? <><div className="portal-correction-stats"><div><strong>{result.result.correction.correctCount}</strong><span>Acertos</span></div><div><strong>{result.result.correction.incorrectCount}</strong><span>Erros</span></div><div><strong>{result.result.correction.unansweredCount}</strong><span>Em branco</span></div><div><strong>{result.result.correction.points}/{result.result.correction.maxPoints}</strong><span>Nota calculada</span></div></div><p className="field-help">A classificação e a medalha acima vêm do resultado oficial. Esta correção corresponde à tentativa entregue no site.</p><div className="portal-question-list">{result.result.correction.questions.map((question) => <div className={`portal-question ${question.status}`} key={question.questionNumber}><span>Questão {question.questionNumber}</span><span>Marcada <strong>{choice(question.selectedIndex)}</strong><i>/</i> gabarito <strong>{choice(question.correctIndex)}</strong></span><b aria-label={question.status === "correct" ? "Correta" : question.status === "incorrect" ? "Errada" : "Sem resposta"}>{question.status === "correct" ? "OK" : question.status === "incorrect" ? "X" : "—"}</b></div>)}</div></> : result.result.correctionState === "ambiguous" ? <p className="portal-no-attempt">Não foi possível associar a correção com segurança a uma única tentativa. A nota e a medalha oficiais permanecem acima; solicite à organização uma conferência individual.</p> : <p className="portal-no-attempt">Não encontramos uma tentativa entregue no site que corresponda ao seu nome e nível. Conforme a classificação oficial, aqui ficam disponíveis sua nota e medalha.</p>}
          </section>
          <section className="portal-card portal-lessons"><div><span className="section-index">CONTEÚDO DA PLATAFORMA</span><h2>Aulas</h2><p>{result.lessonAccess ? "A permissão de aulas está liberada para esta conta, mas o conteúdo didático ainda não está disponível no portal." : "Aulas ainda não liberadas para esta conta."}</p></div><span className="portal-lessons-state">{result.lessonAccess ? "Permissão concedida" : "Sem acesso"}</span></section>
        </>}
      </>}
    </div>
    <footer className="participant-portal-footer">© OBME — Todos os direitos reservados. · Desenvolvido por RM VISION.</footer>
  </main>;
}
