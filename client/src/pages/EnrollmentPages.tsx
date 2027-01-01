import { useEffect, useState, type FormEvent, type ChangeEvent } from "react";
import { Link } from "wouter";
import { ArrowDown, ArrowRight, BookOpen, Brain, Lightbulb, Menu, Target, X } from "lucide-react";
import { OBME_TERMS_VERSION_LABEL } from "../../../shared/obmePrivacy";
import { BRAZIL_STATES } from "../../../shared/brazilStates";
import { getCountdownParts } from "../../../shared/registrationCountdown";
import { REGISTRATION_OPENS_AT } from "../../../shared/obmeRegistrationSchedule";

const LOGO = "/assets/obme-logo-2026.png";

type EnrollmentOptions = { enabled: boolean; windowState?: "scheduled" | "open" | "closed"; opensAt?: number; closesAt?: number; editionSlug?: string; privacyNotice: string; schoolLevels: string[]; formToken: string };
type RegistrationResult = { protocol: string; receivedAt: string; status: string };
type RegistrationPayload = {
  fullName: string; birthDate: string; schoolName: string; schoolLevel: string; state: string;
  email: string; phone: string; termsAccepted: boolean; privacyAccepted: boolean; website: string;
};

function maskPhone(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 2) return digits ? `(${digits}` : "";
  return digits.length <= 10 ? digits.replace(/(\d{2})(\d{4})(\d{0,4})/, (_, a, b, c) => `(${a}) ${b}${c ? `-${c}` : ""}`) : digits.replace(/(\d{2})(\d{5})(\d{0,4})/, (_, a, b, c) => `(${a}) ${b}${c ? `-${c}` : ""}`);
}
async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers } });
  let result: unknown;
  try { result = await response.json(); } catch { result = null; }
  if (!response.ok) {
    const body = result as { message?: string; error?: string } | null;
    throw new Error(body?.message || body?.error || `A solicitação falhou (${response.status}).`);
  }
  return result as T;
}

function RegistrationCountdown({ opensAt = REGISTRATION_OPENS_AT, windowState, variant }: { opensAt?: number; windowState?: EnrollmentOptions["windowState"]; variant: "home" | "registration" }) {
  const [now, setNow] = useState(() => Date.now());
  const started = now >= opensAt;
  useEffect(() => {
    if (started) return;
    const interval = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= opensAt) window.clearInterval(interval);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [opensAt, started]);

  const countdown = getCountdownParts(now, opensAt);
  const openingDate = new Date(opensAt);
  const dateLabel = openingDate.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
  const timeLabel = openingDate.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  const values = [
    { label: "Dias", value: countdown.days },
    { label: "Horas", value: countdown.hours },
    { label: "Minutos", value: countdown.minutes },
    { label: "Segundos", value: countdown.seconds },
  ];

  return <section className={`registration-countdown registration-countdown--${variant}`} aria-labelledby={`registration-countdown-title-${variant}`}>
    <h2 className="registration-countdown__title" id={`registration-countdown-title-${variant}`}>{started ? "Abertura das inscrições" : "Contagem regressiva para as inscrições"}</h2>
    {!started && <div className="registration-countdown__grid" role="timer" aria-live="off" aria-label={`${countdown.days} dias, ${countdown.hours} horas, ${countdown.minutes} minutos e ${countdown.seconds} segundos`}>
      {values.map(({ label, value }) => <div className="registration-countdown__unit" key={label}><strong className="registration-countdown__value">{String(value).padStart(2, "0")}</strong><span className="registration-countdown__label">{label}</span></div>)}
    </div>}
    <p className="registration-countdown__copy">{started ? windowState === "closed" ? "O período de inscrições da 2ª edição foi encerrado." : "O horário programado chegou. Consulte a disponibilidade no formulário." : <>Abertura em <time dateTime={openingDate.toISOString()}>{dateLabel} às {timeLabel}</time>, horário de Brasília.</>}</p>
  </section>;
}

const features = [
  { icon: Brain, title: "DESENVOLVIMENTO DO RACIOCÍNIO", body: "Estimular o pensamento lógico e a capacidade de resolução de problemas." },
  { icon: BookOpen, title: "CONHECIMENTO", body: "Incentivar o aprendizado da matemática e das ciências exatas." },
  { icon: Target, title: "DESAFIO", body: "Proporcionar aos estudantes uma experiência de superação acadêmica." },
  { icon: Lightbulb, title: "OPORTUNIDADE", body: "Valorizar o esforço, a dedicação e o interesse pelo conhecimento." },
];

function EnrollBrand() {
  return <Link href="/" className="enroll-brand" aria-label="OBME — página inicial"><img src={LOGO} alt="Logo OBME" /><span><strong>OBME</strong><small>Olimpíada Brasileira de Matemática e Exatas</small></span></Link>;
}
function EnrollFooter() {
  return <footer className="enroll-footer"><EnrollBrand /><nav aria-label="Links do rodapé"><a href="/#sobre">Sobre</a><a href="/#como-funciona">Como funciona</a><a href="/#inscricoes">Inscrições</a><Link href="/obme/edital">Edital 2026</Link><Link href="/gabaritos">Gabaritos</Link><Link href="/termos">Termos de Uso</Link><Link href="/privacidade">Privacidade e LGPD</Link></nav><span>Pedidos de privacidade: use o formulário público em Privacidade e LGPD.</span></footer>;
}

export function HomeInstitutional() {
  const [introState, setIntroState] = useState<"idle" | "show" | "leave">("idle");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  useEffect(() => {
    try {
      if (sessionStorage.getItem("obme-intro-seen") || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    } catch { return; }
    setIntroState("show");
    const leave = window.setTimeout(() => setIntroState("leave"), 1050);
    const finish = window.setTimeout(() => { try { sessionStorage.setItem("obme-intro-seen", "1"); } catch { /* storage may be disabled */ } setIntroState("idle"); }, 1400);
    return () => { window.clearTimeout(leave); window.clearTimeout(finish); };
  }, []);
  function skipIntro() { try { sessionStorage.setItem("obme-intro-seen", "1"); } catch { /* storage may be disabled */ } setIntroState("leave"); window.setTimeout(() => setIntroState("idle"), 220); }
  return <div className="enroll-page enroll-home">
    {introState !== "idle" && <div className={`obme-intro-screen ${introState === "leave" ? "is-leaving" : ""}`} role="status" aria-label="Carregando a página inicial da OBME"><div className="obme-intro-orbit" aria-hidden="true" /><img className="obme-intro-logo" src={LOGO} alt="" /><strong>OBME</strong><span>Conhecimento que transforma.</span><button type="button" onClick={skipIntro}>Pular animação</button></div>}
    <header className="enroll-header"><EnrollBrand /><nav className="enroll-main-nav" aria-label="Navegação principal"><a href="#inicio">Início</a><a href="#sobre">Sobre</a><a href="#como-funciona">Como funciona</a><a href="#inscricoes">Inscrições</a><a href="#contato">Contato</a></nav><Link className="enroll-answer-link" href="/gabaritos">Gabaritos</Link><button className="enroll-menu-toggle" type="button" aria-label={mobileMenuOpen ? "Fechar menu" : "Abrir menu"} aria-expanded={mobileMenuOpen} aria-controls="enroll-mobile-menu" onClick={() => setMobileMenuOpen((open) => !open)}>{mobileMenuOpen ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}</button>{mobileMenuOpen && <nav className="enroll-mobile-menu" id="enroll-mobile-menu" aria-label="Menu do site"><a href="#inicio" onClick={() => setMobileMenuOpen(false)}>Início</a><a href="#sobre" onClick={() => setMobileMenuOpen(false)}>Sobre a OBME</a><a href="#como-funciona" onClick={() => setMobileMenuOpen(false)}>Como participar</a><Link href="/inscricao" onClick={() => setMobileMenuOpen(false)}>Inscrição pública</Link><Link href="/gabaritos" onClick={() => setMobileMenuOpen(false)}>Gabaritos</Link><Link href="/obme/edital" onClick={() => setMobileMenuOpen(false)}>Edital 2026</Link><Link href="/termos" onClick={() => setMobileMenuOpen(false)}>Termos de Uso</Link><Link href="/privacidade" onClick={() => setMobileMenuOpen(false)}>Privacidade e LGPD</Link></nav>}</header>
    <main>
      <section className="enroll-hero" id="inicio" aria-labelledby="enroll-hero-title"><div className="enroll-hero-copy"><p className="enroll-eyebrow">OLIMPÍADA BRASILEIRA DE MATEMÁTICA E EXATAS</p><h1 id="enroll-hero-title">O CONHECIMENTO TRANSFORMA O FUTURO.</h1><p className="enroll-hero-subtitle">Participe da OBME — Olimpíada Brasileira de Matemática e Exatas.</p><p>Uma oportunidade para estudantes desenvolverem seus conhecimentos, colocarem suas habilidades à prova e vivenciarem uma experiência acadêmica desafiadora.</p><div className="enroll-hero-actions"><Link className="enroll-button enroll-button-light" href="/inscricao">INSCREVA-SE AGORA <ArrowRight size={16} aria-hidden="true" /></Link><a className="enroll-button enroll-button-ghost" href="#sobre">CONHEÇA A OLIMPÍADA <ArrowDown size={16} aria-hidden="true" /></a></div></div><div className="enroll-hero-image"><img src={LOGO} alt="Logo da Olimpíada Brasileira de Matemática e Exatas" /></div></section>
      <section className="enroll-section enroll-about" id="sobre" aria-labelledby="enroll-about-title"><p className="enroll-eyebrow">SOBRE A OLIMPÍADA</p><h2 id="enroll-about-title">O QUE É A OBME?</h2><div className="enroll-about-copy"><p>A Olimpíada Brasileira de Matemática e Exatas (OBME) é uma iniciativa voltada à valorização do conhecimento, do raciocínio lógico e do desenvolvimento acadêmico dos estudantes.</p><p>Por meio de uma experiência de competição educacional, a OBME busca incentivar o aprendizado, despertar o interesse pelas ciências exatas e proporcionar aos participantes a oportunidade de demonstrar seus conhecimentos.</p></div><div className="enroll-feature-grid">{features.map(({ icon: Icon, title, body }) => <article className="enroll-feature-card" key={title}><Icon size={25} aria-hidden="true" /><h3>{title}</h3><p>{body}</p></article>)}</div></section>
      <section className="enroll-section enroll-steps" id="como-funciona" aria-labelledby="enroll-steps-title"><div><p className="enroll-eyebrow">COMO PARTICIPAR</p><h2 id="enroll-steps-title">Quatro passos para participar.</h2></div><ol>{["Acesse a plataforma.", "Preencha seus dados de inscrição.", "Confira suas informações e envie seu cadastro.", "Acompanhe as informações da Olimpíada pelos canais oficiais."].map((text, index) => <li key={text}><span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><p><strong>{String(index + 1).padStart(2, "0")} —</strong> {text}</p></li>)}</ol><Link className="enroll-button" href="/inscricao">QUERO PARTICIPAR <ArrowRight size={17} aria-hidden="true" /></Link></section>
      <section className="enroll-signup" id="inscricoes"><p className="enroll-eyebrow">INSCRIÇÕES</p><h2>Participe da OBME.</h2><RegistrationCountdown variant="home" /><Link className="enroll-button enroll-button-light" href="/inscricao">INSCREVA-SE AGORA <ArrowRight size={17} aria-hidden="true" /></Link></section>
    </main><div id="contato"><EnrollFooter /></div>
  </div>;
}

export function PrivacyPage() {
  const [notice, setNotice] = useState("");
  const [loadError, setLoadError] = useState("");
  const [requestError, setRequestError] = useState("");
  const [requestNumber, setRequestNumber] = useState("");
  const [sending, setSending] = useState(false);
  useEffect(() => { requestJson<EnrollmentOptions>("/api/obme/enrollment/options").then((result) => setNotice(result.privacyNotice)).catch((reason: Error) => setLoadError(reason.message)); }, []);
  async function submitPrivacyRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setRequestError(""); setRequestNumber(""); setSending(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const result = await requestJson<{ requestNumber: string }>("/api/obme/privacy-requests", { method: "POST", body: JSON.stringify({ requestType: form.get("requestType"), fullName: form.get("fullName"), email: form.get("email"), protocol: form.get("protocol"), message: form.get("message"), website: form.get("website") }) });
      setRequestNumber(result.requestNumber); formElement.reset();
    } catch (reason) { setRequestError((reason as Error).message || "Não foi possível registrar o pedido."); }
    finally { setSending(false); }
  }
  return <div className="enroll-page"><header className="enroll-header enroll-registration-header"><EnrollBrand /><Link className="enroll-answer-link" href="/">Voltar ao início</Link></header><main className="enroll-form-layout">
    <p className="enroll-eyebrow">OBME · DADOS PESSOAIS</p><h1>Aviso de Privacidade e LGPD</h1>
    <section className="enroll-privacy-notice"><h2>Quem trata os dados</h2><p>A equipe organizadora da OBME administra os dados enviados pela plataforma. Os cadastros de inscrição são consultados apenas por usuários autorizados na área administrativa.</p>
      <h2>Dados e finalidade</h2><p>O formulário de inscrição solicita nome, data de nascimento, escola, nível escolar, e-mail e telefone para organizar a participação e tratar assuntos operacionais da Olimpíada. O formulário não solicita CPF. O cadastro aceita participantes de todas as idades, conforme orientação da organização.</p>
      <h2>Segurança e guarda</h2><p>Os dados pessoais da inscrição e os pedidos enviados por esta página são cifrados no armazenamento do servidor e o acesso administrativo é restrito por autenticação. São medidas de proteção para reduzir riscos, não uma garantia absoluta contra incidentes. Os dados devem ser mantidos somente pelo tempo necessário à organização da Olimpíada e a obrigações legais aplicáveis; solicitações de revisão, correção ou eliminação podem ser enviadas abaixo.</p>
      {notice && <><h2>Aviso vigente para a inscrição</h2><p>{notice}</p></>}{loadError && <p role="alert">Não foi possível carregar o aviso operacional: {loadError}</p>}
      <p>Este texto descreve as medidas e o uso informado pela OBME; não é certificação nem garantia jurídica de conformidade. A organização deve revisar periodicamente suas práticas e este aviso.</p>
    </section>
    <section className="surface-card settings-card" aria-labelledby="privacy-request-title"><p className="enroll-eyebrow">CANAL DE SOLICITAÇÕES</p><h2 id="privacy-request-title">Acesso, correção ou exclusão de dados</h2><p>Envie o pedido por este formulário. Ele será guardado de forma cifrada e ficará visível somente a operadores autorizados em Admin → Inscrições → Pedidos de privacidade. Informe um e-mail para que a equipe possa responder.</p>
      {requestNumber ? <div className="enroll-success" role="status"><h3>Pedido recebido</h3><p>Guarde este protocolo: <strong>{requestNumber}</strong>. A equipe OBME consultará a solicitação na área administrativa.</p></div> : <form className="enroll-form" onSubmit={submitPrivacyRequest}>
        <label htmlFor="privacy-request-type">Tipo de solicitação</label><select id="privacy-request-type" name="requestType" defaultValue="access" required><option value="access">Acesso aos meus dados</option><option value="correction">Correção de dados</option><option value="deletion">Exclusão de dados</option><option value="other">Outra solicitação</option></select>
        <label htmlFor="privacy-request-name">Nome completo</label><input id="privacy-request-name" name="fullName" autoComplete="name" minLength={3} maxLength={180} required />
        <label htmlFor="privacy-request-email">E-mail para retorno</label><input id="privacy-request-email" name="email" type="email" autoComplete="email" maxLength={320} required />
        <label htmlFor="privacy-request-protocol">Protocolo da inscrição (se tiver)</label><input id="privacy-request-protocol" name="protocol" maxLength={40} placeholder="OBME-…" />
        <label htmlFor="privacy-request-message">Detalhes (opcional)</label><textarea id="privacy-request-message" name="message" rows={4} maxLength={1200} />
        <div className="enroll-honeypot" aria-hidden="true"><label htmlFor="privacy-request-website">Website</label><input id="privacy-request-website" name="website" tabIndex={-1} autoComplete="off" /></div>
        {requestError && <div className="enroll-alert" role="alert">{requestError}</div>}
        <button className="enroll-button" type="submit" disabled={sending}>{sending ? "Enviando pedido…" : "Enviar pedido"} <ArrowRight size={17} aria-hidden="true" /></button>
      </form>}
    </section>
    <p className="field-help">Confira também os <Link href="/termos">Termos de Uso</Link>. As solicitações não são processadas automaticamente; a equipe autorizada deverá analisá-las e responder pelo e-mail informado.</p>
  </main><EnrollFooter /></div>;
}

function TermsBody() {
  return <section className="enroll-privacy-notice"><h2>Uso do site</h2><p>Ao usar o site e enviar uma inscrição, você concorda em usar a plataforma para fins relacionados à Olimpíada, fornecer informações verdadeiras e não tentar acessar áreas ou dados sem autorização.</p>
    <h2>Inscrições</h2><p>O envio do formulário gera um protocolo de recebimento. O envio, por si só, não representa confirmação de participação, premiação ou resultado. Guarde o protocolo e acompanhe as informações oficiais da OBME.</p>
    <h2>Dados pessoais</h2><p>O tratamento dos dados necessários ao cadastro é descrito no <Link href="/privacidade">Aviso de Privacidade e LGPD</Link>. A equipe organizadora deve limitar o acesso administrativo e tratar os pedidos de titulares recebidos pelo formulário de privacidade.</p>
    <h2>Atualizações</h2><p>Estes termos podem ser atualizados quando a plataforma ou as regras da Olimpíada mudarem. A versão vigente será publicada nesta página. Estes termos não substituem um regulamento oficial da competição.</p>
  </section>;
}

export function TermsPage() {
  return <div className="enroll-page"><header className="enroll-header enroll-registration-header"><EnrollBrand /><Link className="enroll-answer-link" href="/">Voltar ao início</Link></header><main className="enroll-form-layout"><p className="enroll-eyebrow">OBME · PLATAFORMA</p><h1>Termos de Uso</h1><p className="field-help">Versão vigente: {OBME_TERMS_VERSION_LABEL}.</p>
    <TermsBody /></main><EnrollFooter /></div>;
}

export function RegistrationPage() {
  const [options, setOptions] = useState<EnrollmentOptions | null>(null);
  const [optionsError, setOptionsError] = useState("");
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<{ fullName: string } & RegistrationResult | null>(null);
  const [phone, setPhone] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);

  useEffect(() => {
    let active = true;
    requestJson<EnrollmentOptions>("/api/obme/enrollment/options").then((data) => { if (active) setOptions(data); })
      .catch((reason: Error) => { if (active) setOptionsError(reason.message || "Não foi possível carregar as opções de inscrição."); })
      .finally(() => { if (active) setLoadingOptions(false); });
    return () => { active = false; };
  }, []);

  const updatePhone = (event: ChangeEvent<HTMLInputElement>) => setPhone(maskPhone(event.target.value));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setSubmitting(true);
    const data = new FormData(event.currentTarget);
    const payload: RegistrationPayload = {
      fullName: String(data.get("fullName") || ""), birthDate: String(data.get("birthDate") || ""),
      schoolName: String(data.get("schoolName") || ""), schoolLevel: String(data.get("schoolLevel") || ""), state: String(data.get("state") || ""),
      email: String(data.get("email") || ""), phone, termsAccepted: data.get("termsAccepted") === "on",
      privacyAccepted: data.get("privacyAccepted") === "on",
      website: String(data.get("website") || ""),
    };
    try {
      const result = await requestJson<RegistrationResult>("/api/obme/registrations", { method: "POST", body: JSON.stringify(payload) });
      setSuccess({ fullName: payload.fullName, ...result });
    } catch (reason) { setError((reason as Error).message || "Não foi possível enviar a inscrição."); }
    finally { setSubmitting(false); }
  }

  return <div className="enroll-page enroll-registration"><header className="enroll-header enroll-registration-header"><EnrollBrand /><Link className="enroll-answer-link" href="/">Voltar ao início</Link></header><main className="enroll-form-layout"><div className="enroll-form-intro"><p className="enroll-eyebrow">OBME · INSCRIÇÕES</p><h1>Inscrição na Olimpíada</h1><p>Inscrições da 2ª edição · de 20/12/2026 a 01/02/2027.</p></div>
    <RegistrationCountdown opensAt={options?.opensAt ?? REGISTRATION_OPENS_AT} windowState={options?.windowState} variant="registration" />
    {loadingOptions ? <p className="enroll-state" role="status" aria-live="polite">Carregando opções de inscrição…</p> : optionsError ? <div className="enroll-alert" role="alert"><strong>Não foi possível carregar as opções de inscrição.</strong><p>{optionsError}</p></div> : success ? <section className="enroll-success" role="status" aria-live="polite"><h2>INSCRIÇÃO RECEBIDA!</h2><p>Sua inscrição na OBME foi registrada com sucesso.</p><p>Guarde seu protocolo para futuras consultas.</p><dl><dt>Participante</dt><dd>{success.fullName}</dd><dt>Protocolo</dt><dd>{success.protocol}</dd><dt>Data da inscrição</dt><dd>{new Date(success.receivedAt).toLocaleString("pt-BR")}</dd><dt>Status</dt><dd>{success.status === "received" ? "Recebida" : success.status}</dd></dl></section> : <>
      {options && !options.enabled && options.windowState !== "scheduled" && <p className="enroll-state" role="status">{options.windowState === "closed" ? "O período de inscrições da 2ª edição foi encerrado." : "As inscrições não estão disponíveis no momento."}</p>}
      {error && <div className="enroll-alert" role="alert">{error}</div>}
      <form className="enroll-form" onSubmit={submit} aria-label="Formulário de inscrição">
        <fieldset disabled={!options?.enabled || submitting}><legend>Dados do participante</legend>
          <label htmlFor="enroll-full-name">Nome completo</label><input id="enroll-full-name" name="fullName" autoComplete="name" required />
          <label htmlFor="enroll-birth-date">Data de nascimento</label><input id="enroll-birth-date" name="birthDate" type="date" autoComplete="bday" required />
          <label htmlFor="enroll-school">Nome da escola</label><input id="enroll-school" name="schoolName" autoComplete="organization" required />
          <label htmlFor="enroll-level">Nível escolar</label><select id="enroll-level" name="schoolLevel" required defaultValue=""><option value="" disabled>Selecione</option>{options?.schoolLevels.map((level) => <option key={level} value={level}>{level}</option>)}</select>
          <label htmlFor="enroll-state">Estado (UF)</label><select id="enroll-state" name="state" required defaultValue=""><option value="" disabled>Selecione o estado</option>{BRAZIL_STATES.map(({ code, name }) => <option key={code} value={code}>{name} ({code})</option>)}</select>
          <div className="enroll-field-grid"><div><label htmlFor="enroll-email">E-mail</label><input id="enroll-email" name="email" type="email" autoComplete="email" required /></div><div><label htmlFor="enroll-phone">Telefone</label><input id="enroll-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={updatePhone} placeholder="(00) 00000-0000" required /></div></div>
        </fieldset>
        <fieldset className="enroll-consents" disabled={!options?.enabled || submitting}><legend>Confirmação</legend>
          <label className="enroll-checkbox"><input name="termsAccepted" type="checkbox" required checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} /> <span>Li e aceito os Termos de Uso.</span></label>
          <details className="enroll-policy-disclosure"><summary>Ver Termos de Uso</summary><div className="enroll-consent-detail" id="enroll-terms-detail"><p className="field-help">Versão vigente: {OBME_TERMS_VERSION_LABEL}.</p><TermsBody /><p><Link href="/termos">Abrir a página completa dos Termos de Uso</Link></p></div></details>
          <label className="enroll-checkbox"><input name="privacyAccepted" type="checkbox" required checked={privacyAccepted} onChange={(event) => setPrivacyAccepted(event.target.checked)} /> <span>Li e aceito o Aviso de Privacidade e LGPD.</span></label>
          <details className="enroll-policy-disclosure"><summary>Ver Aviso de Privacidade e LGPD</summary><div className="enroll-consent-detail" id="enroll-privacy-detail"><p>{options?.privacyNotice}</p><p>Este aviso menciona a Lei nº 13.709/2018 (LGPD) e não é certificação de conformidade jurídica.</p><p><Link href="/privacidade">Abrir o aviso completo e o canal de solicitações</Link></p></div></details>
        </fieldset>
        <div className="enroll-honeypot" aria-hidden="true"><label htmlFor="enroll-website">Website</label><input id="enroll-website" name="website" tabIndex={-1} autoComplete="off" /></div>
        <button className="enroll-button" type="submit" disabled={!options?.enabled || submitting}>{submitting ? "Enviando inscrição…" : "Enviar inscrição"} {!submitting && <ArrowRight size={17} aria-hidden="true" />}</button>
      </form>
    </>}
  </main><EnrollFooter /></div>;
}
