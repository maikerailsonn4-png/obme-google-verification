import { ArrowDownToLine, ArrowRight, ExternalLink, FileText, Search, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { api, type Answer, type Category, type SiteMode, type ObmeUser, formatDate } from "@/lib/obme-api";

const LOGO = "/assets/obme-logo-2026.png";

function Brand({ compact = false }: { compact?: boolean }) {
  return <Link href="/" className={`brand ${compact ? "brand-compact" : ""}`} aria-label="OBME — página inicial">
    <span className="brand-mark"><img src={LOGO} alt="Logo OBME" /></span>
    <span className="brand-text"><strong>OBME</strong><small>Olimpíada Brasileira<br />de Matemática e Exatas</small></span>
  </Link>;
}

function Footer() {
  return <footer className="site-footer">
    <div><strong>OBME</strong><span>© OBME — Todos os direitos reservados.</span></div>
    <div><span>Desenvolvido por RM VISION.</span><span>Todos os direitos do site reservados à RM VISION / OBME.</span></div>
  </footer>;
}

function PublicHeader() {
  return <header className="public-header wrap"><Brand compact /><nav aria-label="Navegação principal"><Link href="/gabaritos">Gabaritos</Link></nav></header>;
}

function useSiteMode() {
  const [mode, setMode] = useState<SiteMode>("building");
  const [ready, setReady] = useState(false);
  useEffect(() => { api<{ mode: SiteMode }>("/api/obme/public").then((v) => setMode(v.mode)).catch(() => setMode("building")).finally(() => setReady(true)); }, []);
  return { mode, ready };
}

export function Home() {
  const { mode, ready } = useSiteMode();
  const title = mode === "maintenance" ? "ESTAMOS EM MANUTENÇÃO" : "ESTAMOS CONSTRUINDO ALGO EXTRAORDINÁRIO!";
  const description = mode === "maintenance" ? "Estamos atualizando nossa plataforma. Em breve, o acesso aos gabaritos estará disponível novamente." : "A plataforma OBME está em desenvolvimento. Em breve, disponibilizaremos um ambiente organizado para acesso aos gabaritos das provas da Olimpíada Brasileira de Matemática e Exatas.";
  return <div className="page-shell">
    <PublicHeader />
    <main className="landing wrap">
      <section className="landing-copy">
        <div className="eyebrow"><span className="status-dot" /> OLIMPÍADA BRASILEIRA DE MATEMÁTICA E EXATAS</div>
        <h1>{title}</h1>
        <p className="landing-lead">{description}</p>
        {mode !== "published" ? <p className="landing-note">Aguarde novidades.</p> : <Link className="button button-dark" href="/gabaritos">Consultar gabaritos <ArrowRight size={17} /></Link>}
        <div className="landing-meta"><span>Conhecimento que transforma.</span><span>{ready ? "Plataforma OBME" : "Carregando"}</span></div>
      </section>
      <aside className="landing-brand-panel" aria-label="Identidade visual OBME">
        <div className="panel-caption">MATEMÁTICA · CIÊNCIAS EXATAS</div>
        <img className="hero-logo" src={LOGO} alt="OBME — Olimpíada Brasileira de Matemática e Exatas" />
        <div className="panel-bottom"><span>Rigor. Curiosidade. Excelência.</span><span>BRASIL</span></div>
      </aside>
    </main>
    <section className="landing-footnote wrap"><span>Uma nova experiência para a comunidade acadêmica.</span></section>
    <Footer />
  </div>;
}

function ClosedCatalog({ mode }: { mode: SiteMode }) {
  return <div className="closed-notice"><div className="closed-symbol">Σ</div><p className="eyebrow">CONSULTA PÚBLICA</p><h1>{mode === "maintenance" ? "Área em manutenção" : "Estamos preparando a consulta pública"}</h1><p>{mode === "maintenance" ? "Os gabaritos estarão disponíveis novamente em breve." : "A consulta dos gabaritos será liberada quando a plataforma for publicada oficialmente."}</p><Link href="/" className="text-link">Voltar ao início <ArrowRight size={16} /></Link></div>;
}

export function Catalog() {
  const [yearRoute, routeParams] = useRoute<{ year: string }>("/gabaritos/ano/:year");
  const { mode, ready } = useSiteMode();
  const [items, setItems] = useState<Answer[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [years, setYears] = useState<number[]>([]);
  const [query, setQuery] = useState("");
  const [year, setYear] = useState(yearRoute ? routeParams.year : "");
  const [category, setCategory] = useState("");
  const [type, setType] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => { if (yearRoute && routeParams?.year) setYear(routeParams.year); }, [yearRoute, routeParams?.year]);
  useEffect(() => {
    if (mode !== "published") { setLoading(false); return; }
    api<Category[]>("/api/obme/categories").then(setCategories).catch(() => setCategories([]));
    api<number[]>("/api/obme/years").then(setYears).catch(() => setYears([]));
  }, [mode]);
  useEffect(() => {
    if (mode !== "published") return;
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (year) params.set("year", year);
    if (category) params.set("category", category);
    if (type) params.set("type", type);
    setLoading(true); setError("");
    api<{ items: Answer[] }>(`/api/obme/answers?${params}`).then((result) => setItems(result.items)).catch((e: Error) => setError(e.message)).finally(() => setLoading(false));
  }, [mode, query, year, category, type]);

  return <div className="page-shell"><PublicHeader /><main className="catalog-page wrap">
    {!ready ? <>
      <div className="breadcrumb"><Link href="/">OBME</Link><span>/</span><span>Gabaritos</span></div>
      <section className="catalog-heading"><div><p className="eyebrow">ARQUIVO OFICIAL · OBME</p><h1>Gabaritos das provas</h1><p>Consulte os gabaritos oficiais publicados pela Olimpíada Brasileira de Matemática e Exatas e encontre materiais por edição.</p></div></section>
      <div className="empty-state"><strong>Carregando o acervo oficial</strong><span>As publicações disponíveis serão exibidas nesta página.</span></div>
    </> : mode !== "published" ? <ClosedCatalog mode={mode} /> : <>
      <div className="breadcrumb"><Link href="/">OBME</Link><span>/</span><span>Gabaritos</span></div>
      <section className="catalog-heading"><div><p className="eyebrow">ARQUIVO OFICIAL · OBME</p><h1>Gabaritos das provas</h1><p>Consulte os gabaritos das edições da Olimpíada Brasileira de Matemática e Exatas.</p></div><div className="edition-count"><strong>{items.length.toString().padStart(2, "0")}</strong><span>materiais<br />nesta página</span></div></section>
      <section className="year-section"><div className="section-heading"><div><span className="section-index">01 / EDIÇÕES</span><h2>Consultar por ano</h2></div>{year && <button className="clear-button" onClick={() => setYear("")}>Limpar seleção</button>}</div>
        {years.length ? <div className="year-list">{years.map((edition) => <button key={edition} onClick={() => setYear(String(edition))} className={`year-card ${String(edition) === year ? "selected" : ""}`}><span>{edition}</span><ArrowRight size={17} /></button>)}</div> : <p className="muted">Nenhum ano publicado ainda.</p>}
      </section>
      <section className="all-section"><div className="section-heading"><div><span className="section-index">02 / ACERVO</span><h2>Todos os gabaritos</h2></div><span className="result-total">{items.length} resultado{items.length === 1 ? "" : "s"}</span></div>
        <div className="filter-bar"><label className="search-field"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Pesquise um gabarito…" aria-label="Pesquise um gabarito" /></label>
          <select value={year} onChange={(event) => setYear(event.target.value)} aria-label="Filtrar por ano"><option value="">Todos os anos</option>{years.map((edition) => <option key={edition} value={edition}>{edition}</option>)}</select>
          <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filtrar por categoria"><option value="">Todas as categorias</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          <select value={type} onChange={(event) => setType(event.target.value)} aria-label="Filtrar por tipo"><option value="">Todos os formatos</option><option value="pdf">PDF</option><option value="link">Link</option><option value="both">PDF e link</option></select>
        </div>
        {error && <div className="alert alert-error">{error}</div>}
        {loading ? <div className="empty-state">Carregando gabaritos…</div> : items.length === 0 ? <div className="empty-state"><FileText size={27} /><strong>Nenhum gabarito encontrado</strong><span>Ajuste os filtros ou tente outra busca.</span></div> : <div className="answer-list">{items.map((item) => <AnswerCard key={item.id} answer={item} />)}</div>}
      </section>
    </>}
  </main><Footer /></div>;
}

function AnswerCard({ answer }: { answer: Answer }) {
  return <article className="answer-card"><div className="answer-year">{answer.year}</div><div className="answer-content"><div className="answer-tags"><span>{answer.categoryName || "Categoria"}</span><span>{answer.publicationType === "pdf" ? "PDF" : answer.publicationType === "link" ? "Link externo" : "PDF + Link"}</span></div><Link href={`/gabaritos/${answer.id}`} className="answer-title">{answer.title}</Link><p>{answer.description || "Gabarito oficial da edição."}</p><span className="answer-date">Publicado em {formatDate(answer.publishedAt)}</span></div><Link className="answer-open" href={`/gabaritos/${answer.id}`} aria-label={`Abrir ${answer.title}`}><ArrowRight size={20} /></Link></article>;
}

export function AnswerDetail() {
  const [, params] = useRoute<{ id: string }>("/gabaritos/:id");
  const [, setLocation] = useLocation();
  const [item, setItem] = useState<(Answer & { categoryName: string | null }) | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { if (params?.id) api<Answer & { categoryName: string | null }>(`/api/obme/answers/${params.id}`).then(setItem).catch((e: Error) => setError(e.message)); }, [params?.id]);
  const goBack = () => setLocation("/gabaritos");
  return <div className="page-shell"><PublicHeader /><main className="detail-page wrap"><div className="breadcrumb"><Link href="/">OBME</Link><span>/</span><Link href="/gabaritos">Gabaritos</Link><span>/</span><span>Publicação</span></div>
    {error ? <div className="empty-state"><strong>Publicação indisponível</strong><span>{error}</span><button onClick={goBack} className="text-link">Voltar ao acervo</button></div> : !item ? <div className="loading-line">Carregando publicação…</div> : <article className="detail-card"><div className="detail-overline">GABARITO OFICIAL <span>·</span> OBME</div><h1>{item.title}</h1><div className="detail-meta"><span>{item.year}</span><span>{item.categoryName}</span><span>Publicado em {formatDate(item.publishedAt)}</span></div><p className="detail-description">{item.description || "Gabarito oficial da prova OBME."}</p><div className="detail-actions">{item.hasPdf && <><a className="button button-dark" href={`/api/obme/answers/${item.id}/pdf`} target="_blank" rel="noreferrer"><FileText size={17} /> Visualizar PDF</a><a className="button button-outline" href={`/api/obme/answers/${item.id}/pdf?download=1`}><ArrowDownToLine size={17} /> Baixar PDF</a></>}{item.externalUrl && <a className="button button-outline" href={item.externalUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={17} /> Acessar link externo</a>}</div></article>}
  </main><Footer /></div>;
}

export function Login() {
  const [, setLocation] = useLocation();
  const [bootstrap, setBootstrap] = useState<{ needed: boolean; enabled: boolean } | null>(null);
  const [setupMode, setSetupMode] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<{ needed: boolean; enabled: boolean }>("/api/obme/bootstrap").then(setBootstrap).catch((e: Error) => setError(e.message)); }, []);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(""); setBusy(true);
    const data = new FormData(event.currentTarget);
    try {
      if (setupMode) {
        await api("/api/obme/bootstrap", { method: "POST", body: JSON.stringify({ fullName: data.get("fullName"), username: data.get("username"), password: data.get("password") }) });
      } else {
        await api<{ user: ObmeUser }>("/api/obme/login", { method: "POST", body: JSON.stringify({ username: data.get("username"), password: data.get("password") }) });
      }
      setLocation("/admin");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const canSetup = Boolean(bootstrap?.needed && bootstrap.enabled);
  return <div className="login-page"><header className="login-top wrap"><Brand compact /><Link href="/" className="text-link">Voltar ao site <ArrowRight size={15} /></Link></header><main className="login-layout wrap"><section className="login-intro"><p className="eyebrow">ACESSO RESTRITO · OBME</p><h1>Central de controle</h1><p>Ambiente administrativo para publicação e gestão dos gabaritos oficiais da olimpíada.</p><div className="login-trust"><ShieldCheck size={18} /><span>Acesso protegido e verificado no servidor.</span></div></section><section className="auth-card"><div className="auth-card-head"><span className="auth-symbol">Σ</span><div><span className="section-index">{setupMode ? "CONFIGURAÇÃO INICIAL" : "PORTAL ADMINISTRATIVO"}</span><h2>{setupMode ? "Criar conta RM VISION" : "Entrar na plataforma"}</h2></div></div>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    <form onSubmit={submit} className="form-stack">
      {setupMode && <><label>Nome completo<input required name="fullName" autoComplete="name" defaultValue="RM VISION" /></label><label>Usuário principal<input required name="username" defaultValue="rmvision" autoComplete="username" minLength={3} maxLength={48} /></label></>}
      {!setupMode && <label>Usuário ou e-mail<input required name="username" autoComplete="username" autoCapitalize="none" /></label>}
      <label>{setupMode ? "Senha forte" : "Senha"}<input required name="password" type="password" autoComplete={setupMode ? "new-password" : "current-password"} minLength={setupMode ? 14 : undefined} /></label>
      {setupMode && <p className="field-help">Use pelo menos 14 caracteres e três tipos de caracteres. A senha é protegida e nunca poderá ser consultada depois.</p>}
      <button className="button button-dark button-full" type="submit" disabled={busy}>{busy ? "Aguarde…" : setupMode ? "Criar conta RM VISION" : "Entrar"}<ArrowRight size={16} /></button>
    </form>
    {canSetup && <button className="switch-auth" onClick={() => { setSetupMode(!setupMode); setError(""); }}>{setupMode ? "Já existe uma conta? Entrar" : "Configuração inicial RM VISION"}</button>}
    {!bootstrap?.needed && <p className="field-help">Esqueceu sua senha? A recuperação por e-mail exige configuração do serviço de envio pela organização.</p>}
  </section></main><Footer /></div>;
}
