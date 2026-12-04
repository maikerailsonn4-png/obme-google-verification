import { ArrowLeft, ArrowRight, Award, BookOpenCheck, CalendarDays, Clock3, FileText, GraduationCap, ShieldCheck, Target } from "lucide-react";
import { Link } from "wouter";
import "./EditalPage.css";

const levels = [
  { name: "Nível 1", audience: "6º e 7º anos", detail: "Ensino Fundamental" },
  { name: "Nível 2", audience: "8º e 9º anos", detail: "Ensino Fundamental" },
  { name: "Nível 3", audience: "1º, 2º e 3º anos", detail: "Ensino Médio" },
];

const objectives = [
  "Aprimorar os conhecimentos matemáticos e das demais disciplinas relacionadas às Ciências Exatas.",
  "Estimular o raciocínio lógico, a capacidade de resolução de problemas e o pensamento científico.",
  "Identificar e reconhecer talentos estudantis.",
  "Incentivar o interesse pela Matemática e pelas áreas científicas.",
];

const awards = ["Medalha de Ouro e Certificado", "Medalha de rubi e certificado", "Medalha de Prata e Certificado", "Medalha de Bronze e Certificado", "Menção Honrosa e Certificado de Menção Honrosa"];

function Clause({ number, children }: { number: string; children: React.ReactNode }) {
  return <div className="edital-clause"><span className="edital-clause-number">{number}</span><div>{children}</div></div>;
}

export default function EditalPage() {
  return <div className="edital-page">
    <header className="edital-header">
      <Link href="/" className="edital-brand" aria-label="Voltar à página inicial OBME"><img src="/assets/obme-logo.jpg" alt="" /><span><strong>OBME</strong><small>Olimpíada Brasileira de Matemática e Exatas</small></span></Link>
      <nav aria-label="Navegação do edital"><Link href="/">Início</Link><Link href="/inscricao" className="edital-nav-cta">Inscreva-se <ArrowRight size={15} /></Link></nav>
    </header>

    <main>
      <section className="edital-hero">
        <div className="edital-hero-glow" aria-hidden="true" />
        <div className="edital-hero-inner">
          <Link href="/" className="edital-back"><ArrowLeft size={15} /> Página inicial</Link>
          <div className="edital-kicker"><FileText size={15} /> DOCUMENTO OFICIAL · EDIÇÃO 2026</div>
          <h1>Edital nº <span>11/2026</span></h1>
          <p className="edital-hero-title">1ª Edição da Olimpíada Brasileira de Matemática e Exatas — OBME 2026</p>
          <p className="edital-hero-summary">Confira os critérios de participação, o cronograma e as regras da edição.</p>
          <a className="edital-primary-button" href="https://forms.gle/fF3patnAfPqSoHLA6" target="_blank" rel="noopener noreferrer">Acessar formulário de inscrição <ArrowRight size={17} /></a>
          <p className="edital-free-note"><ShieldCheck size={14} /> Participação gratuita</p>
        </div>
      </section>

      <section className="edital-highlights" aria-label="Datas principais">
        <article className="edital-highlight-card"><span className="edital-highlight-icon"><CalendarDays size={19} /></span><div><small>INSCRIÇÕES</small><strong>29 nov — 4 dez 2026</strong><span>Somente dentro do período previsto</span></div></article>
        <article className="edital-highlight-card"><span className="edital-highlight-icon"><Clock3 size={19} /></span><div><small>APLICAÇÃO DA PROVA</small><strong>5 e 6 de dezembro de 2026</strong><span>Das 08h00 às 23h59 · horário de Brasília</span></div></article>
        <article className="edital-highlight-card"><span className="edital-highlight-icon"><BookOpenCheck size={19} /></span><div><small>FORMATO</small><strong>Fase única · on-line</strong><span>20 questões objetivas · 5 alternativas</span></div></article>
      </section>

      <div className="edital-content-wrap">
        <aside className="edital-side-note"><span className="edital-side-icon"><GraduationCap size={22} /></span><strong>Quem pode participar?</strong><p>Estudantes do 6º ao 9º ano do Ensino Fundamental e estudantes do Ensino Médio, conforme o nível escolar.</p><a href="#participacao">Ver níveis <ArrowRight size={14} /></a></aside>
        <article className="edital-document">
          <div className="edital-document-top"><div><span className="edital-document-label">EDITAL Nº 11/2026</span><h2>Regras da Olimpíada</h2></div><span className="edital-document-mark"><Target size={20} /></span></div>

          <section className="edital-section" id="disposicoes"><div className="edital-section-heading"><span>01</span><div><small>CAPÍTULO 1</small><h3>Das disposições preliminares</h3></div></div>
            <Clause number="1.1"><strong>Da realização.</strong> A 1ª Olimpíada Brasileira de Matemática e Exatas (OBME 2026) é uma iniciativa organizada por estudantes, com o propósito de incentivar o conhecimento científico, o raciocínio lógico e o desenvolvimento acadêmico nas áreas de Matemática e Ciências Exatas.</Clause>
            <Clause number="1.2"><strong>Da abrangência.</strong> A 1ª OBME 2026 possui abrangência nacional e destina-se aos estudantes do 6º ao 9º ano do Ensino Fundamental e aos estudantes do Ensino Médio.</Clause>
            <Clause number="1.3"><strong>Dos objetivos.</strong> São objetivos da 1ª Olimpíada Brasileira de Matemática e Exatas:</Clause>
            <ol className="edital-objectives">{objectives.map((item, index) => <li key={item}><span>{["I", "II", "III", "IV"][index]}</span>{item}</li>)}</ol>
          </section>

          <section className="edital-section" id="participacao"><div className="edital-section-heading"><span>02</span><div><small>CAPÍTULO 2</small><h3>Das inscrições</h3></div></div>
            <Clause number="2.1">Poderão participar da olimpíada os estudantes regularmente matriculados no Ensino Fundamental, do 6º ao 9º ano, ou no Ensino Médio.</Clause>
            <Clause number="2.2">As inscrições deverão ser realizadas exclusivamente por meio do formulário eletrônico disponibilizado pela organização, através do seguinte endereço: <a className="edital-inline-link" href="https://forms.gle/fF3patnAfPqSoHLA6" target="_blank" rel="noopener noreferrer">forms.gle/fF3patnAfPqSoHLA6 <ArrowRight size={13} /></a></Clause>
            <Clause number="2.3">A participação na olimpíada será inteiramente gratuita, não sendo cobrada qualquer taxa de inscrição.</Clause>
            <Clause number="2.4"><strong>Do público-alvo e da organização dos níveis.</strong> Os participantes serão distribuídos em três níveis, conforme o ano escolar em que estiverem matriculados:</Clause>
            <div className="edital-level-grid">{levels.map((level, index) => <div className="edital-level-card" key={level.name}><span className="edital-level-index">0{index + 1}</span><strong>{level.name}</strong><span>{level.audience}</span><small>{level.detail}</small><Link className="edital-inline-link" href={`/obme/prova/nivel/${index + 1}`}>Acessar prova <ArrowRight size={13} /></Link></div>)}</div>
            <Clause number="2.5"><strong>Do cronograma.</strong></Clause>
            <Clause number="2.5.1"><strong>Período de inscrições.</strong> As inscrições estarão abertas de 29 de novembro de 2026 a 4 de dezembro de 2026, sendo consideradas válidas somente aquelas realizadas dentro desse período.</Clause>
            <Clause number="2.5.2"><strong>Aplicação das provas.</strong> A avaliação será realizada nos dias 5 e 6 de dezembro de 2026, com disponibilidade de acesso das 08h00 às 23h59, conforme o horário de Brasília.</Clause>
          </section>

          <section className="edital-section" id="provas"><div className="edital-section-heading"><span>03</span><div><small>CAPÍTULO 3</small><h3>Da estrutura e da aplicação das provas</h3></div></div>
            <Clause number="3.1">A 1ª OBME 2026 será realizada em fase única, sendo a avaliação digital composta por 20 (vinte) questões objetivas de múltipla escolha, cada uma contendo 5 (cinco) alternativas de resposta, identificadas pelas letras A, B, C, D e E.</Clause>
            <Clause number="3.2">A aplicação ocorrerá integralmente em formato on-line. As informações e instruções de acesso à avaliação serão encaminhadas ao endereço de e-mail informado pelo participante no ato da inscrição.</Clause>
            <Clause number="3.3">Durante a realização da prova, será expressamente proibida a utilização de ferramentas de Inteligência Artificial (IA), bem como a consulta a materiais externos, plataformas digitais ou qualquer outro recurso não autorizado pela organização.</Clause>
            <Clause number="3.4">O participante que não realizar a avaliação dentro do período estabelecido no cronograma será considerado ausente e, consequentemente, desclassificado da edição.</Clause>
          </section>

          <section className="edital-section" id="premiacao"><div className="edital-section-heading"><span>04</span><div><small>CAPÍTULO 4</small><h3>Das premiações e dos certificados</h3></div></div>
            <Clause number="4.1"><strong>Das premiações.</strong> A classificação dos participantes será realizada individualmente, conforme o desempenho obtido na avaliação. Serão concedidas, em cada nível, as seguintes premiações:</Clause>
            <div className="edital-award-grid">{awards.map((award, index) => <div className="edital-award-item" key={award}><span className={`edital-award-medal medal-${index + 1}`}><Award size={16} /></span><span>{award}</span></div>)}</div>
            <Clause number="4.2"><strong>Dos certificados.</strong> Todos os participantes que obtiverem classificação em alguma das categorias de premiação receberão um certificado digital correspondente ao seu resultado, devidamente identificado conforme a distinção conquistada (Ouro, Prata, Bronze ou Menção Honrosa). Os certificados serão disponibilizados em formato digital, permitindo seu download e impressão.</Clause>
            <Clause number="4.3"><strong>Das medalhas físicas.</strong></Clause>
            <Clause number="4.3.1">Os participantes interessados em adquirir a medalha física deverão comunicar sua intenção à organização da OBME, informando sua classificação, para que seja providenciada a aquisição correspondente à premiação conquistada.</Clause>
            <Clause number="4.3.2">A aquisição da medalha física será facultativa, não constituindo condição para o recebimento do certificado digital ou para o reconhecimento da premiação obtida.</Clause>
          </section>

          <footer className="edital-document-footer"><span>OBME 2026 <i>·</i> Edital nº 11/2026</span><a href="#top" onClick={(event) => { event.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Voltar ao início ↑</a></footer>
        </article>
      </div>
      <section className="edital-bottom-cta"><div><span>OBME 2026</span><h2>Pronto para participar?</h2><p>Confira o edital e realize sua inscrição pelo formulário oficial.</p></div><a href="https://forms.gle/fF3patnAfPqSoHLA6" target="_blank" rel="noopener noreferrer" className="edital-primary-button">Ir para inscrição <ArrowRight size={17} /></a></section>
    </main>
    <footer className="edital-footer"><Link href="/">OBME · Início</Link><Link href="/inscricao">Inscrição</Link><Link href="/termos">Termos de Uso</Link><Link href="/privacidade">Privacidade e LGPD</Link><span>Olimpíada Brasileira de Matemática e Exatas</span></footer>
  </div>;
}
