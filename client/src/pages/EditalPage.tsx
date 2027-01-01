import { ArrowLeft, ArrowRight, Award, BookOpenCheck, CalendarDays, Clock3, FileText, GraduationCap, ShieldCheck, Target } from "lucide-react";
import { Link } from "wouter";
import "./EditalPage.css";

const levels = [
  { name: "Nível 1", audience: "6º e 7º anos", detail: "Ensino Fundamental" },
  { name: "Nível 2", audience: "8º e 9º anos", detail: "Ensino Fundamental" },
  { name: "Nível 3", audience: "1º, 2º e 3º anos", detail: "Ensino Médio" },
];

const irregularities = [
  "Utilizar inteligência artificial para responder, resolver ou produzir respostas das provas durante sua realização;",
  "Solicitar a terceiros ou permitir que terceiros realizem, total ou parcialmente, a prova em nome do participante;",
  "Compartilhar, comercializar, divulgar ou receber respostas, gabaritos ou conteúdos sigilosos antes da autorização oficial;",
  "Publicar indevidamente questões, respostas, provas, gabaritos ou materiais restritos em grupos, redes sociais, comunidades digitais ou outros canais, quando isso comprometer a igualdade entre os participantes ou violar orientações de confidencialidade da organização;",
  "Apresentar cálculos, fotografias, documentos ou arquivos falsificados, adulterados ou produzidos artificialmente para simular uma resolução manuscrita;",
  "Utilizar dados de terceiros, falsificar identidade ou realizar inscrição em nome de outra pessoa;",
  "Manipular registros, explorar falhas da plataforma ou praticar qualquer ação destinada a alterar resultados ou obter vantagem indevida;",
  "Tentar interferir no sistema de avaliação, na apuração dos resultados ou no funcionamento da competição.",
];

const legalReferences = [
  "Art. 171 do Código Penal: trata do crime de estelionato, relacionado à obtenção de vantagem ilícita, em prejuízo alheio, mediante fraude e indução ou manutenção de alguém em erro. Sua aplicação depende da presença dos elementos previstos no próprio dispositivo legal;",
  "Art. 298 do Código Penal: trata da falsificação de documento particular, no todo ou em parte, ou da alteração de documento particular verdadeiro;",
  "Art. 299 do Código Penal: trata da falsidade ideológica, relacionada à omissão ou inserção de declaração falsa em documento público ou particular, nas condições previstas na lei;",
  "Art. 304 do Código Penal: trata do uso de documento falso ou alterado, conforme os documentos indicados nos artigos correspondentes.",
];

const awards = ["Medalha de Ouro", "Medalha de Prata", "Medalha de Bronze", "Menção Honrosa"];

function Clause({ number, children }: { number: string; children: React.ReactNode }) {
  return <div className="edital-clause"><span className="edital-clause-number">{number}</span><div>{children}</div></div>;
}

export default function EditalPage() {
  return <div className="edital-page" id="top">
    <header className="edital-header">
      <Link href="/" className="edital-brand" aria-label="Voltar à página inicial OBME"><img src="/assets/obme-logo-2026.png" alt="" /><span><strong>OBME</strong><small>Olimpíada Brasileira de Matemática e Exatas</small></span></Link>
      <nav aria-label="Navegação do edital"><Link href="/">Início</Link><Link href="/inscricao" className="edital-nav-cta">Inscreva-se <ArrowRight size={15} /></Link></nav>
    </header>

    <main>
      <section className="edital-hero">
        <div className="edital-hero-glow" aria-hidden="true" />
        <div className="edital-hero-inner">
          <Link href="/" className="edital-back"><ArrowLeft size={15} /> Página inicial</Link>
          <div className="edital-kicker"><FileText size={15} /> DOCUMENTO OFICIAL · EDIÇÃO 2026</div>
          <h1>Edital nº <span>02/2026</span></h1>
          <p className="edital-hero-title">2ª Edição da Olimpíada Brasileira de Matemática e Exatas — OBME 2026</p>
          <p className="edital-hero-summary">Leia as regras, os procedimentos e as condições de participação da olimpíada.</p>
          <Link className="edital-primary-button" href="/inscricao">Acessar inscrição <ArrowRight size={17} /></Link>
          <p className="edital-free-note"><ShieldCheck size={14} /> Participação gratuita</p>
        </div>
      </section>

      <section className="edital-highlights" aria-label="Datas principais">
        <article className="edital-highlight-card"><span className="edital-highlight-icon"><CalendarDays size={19} /></span><div><small>INSCRIÇÕES</small><strong>20 dez 2026 — 1 fev 2027</strong><span>Conforme o período previsto neste edital</span></div></article>
        <article className="edital-highlight-card"><span className="edital-highlight-icon"><Clock3 size={19} /></span><div><small>REALIZAÇÃO DAS PROVAS</small><strong>10 a 12 de fevereiro de 2027</strong><span>Datas e horários conforme cronograma oficial</span></div></article>
        <article className="edital-highlight-card"><span className="edital-highlight-icon"><BookOpenCheck size={19} /></span><div><small>FORMATO</small><strong>Duas fases · plataforma oficial</strong><span>Classificação para a segunda fase conforme critérios divulgados</span></div></article>
      </section>

      <div className="edital-content-wrap">
        <aside className="edital-side-note"><span className="edital-side-icon"><GraduationCap size={22} /></span><strong>Quem pode participar?</strong><p>Estudantes regularmente matriculados do 6º ano do Ensino Fundamental ao Ensino Médio, distribuídos em três níveis.</p><a href="#participacao">Ver níveis <ArrowRight size={14} /></a></aside>
        <article className="edital-document">
          <div className="edital-document-top"><div><span className="edital-document-label">EDITAL Nº 02/2026</span><h2>Regras da Olimpíada</h2></div><span className="edital-document-mark"><Target size={20} /></span></div>
          <p className="edital-clause edital-clause-mandatory"><strong>AVISO IMPORTANTE — LEITURA OBRIGATÓRIA</strong></p>
          <p className="edital-clause edital-clause-mandatory">A leitura integral deste edital é obrigatória para todos os participantes, responsáveis e instituições de ensino envolvidos na 2ª edição da Olimpíada Brasileira de Matemática e Exatas – OBME 2026.</p>
          <p className="edital-clause edital-clause-mandatory">Ao realizar a inscrição, o participante declara que leu, compreendeu e aceita integralmente todas as regras, condições, exigências e disposições estabelecidas neste documento.</p>
          <p className="edital-clause edital-clause-mandatory">O desconhecimento das normas aqui estabelecidas não será aceito como justificativa para o descumprimento das regras da competição. É responsabilidade do participante conhecer previamente as condições de participação, realização das provas, envio dos cálculos, critérios de avaliação e regras de conduta.</p>

          <section className="edital-section" id="disposicoes"><div className="edital-section-heading"><span>01</span><div><small>CAPÍTULO 1</small><h3>Disposições preliminares</h3></div></div>
            <Clause number="1.1">A 2ª edição da Olimpíada Brasileira de Matemática e Exatas – OBME 2026 é uma competição acadêmica de abrangência nacional, destinada a estudantes regularmente matriculados do 6º ao 9º ano do Ensino Fundamental e do Ensino Médio.</Clause>
            <Clause number="1.2">A olimpíada tem como objetivo estimular o raciocínio lógico, o pensamento científico, a capacidade de resolução de problemas e o desenvolvimento de talentos nas áreas de Matemática e Ciências Exatas.</Clause>
            <Clause number="1.3">A participação na OBME 2026 será totalmente gratuita, não sendo cobrada qualquer taxa de inscrição ou participação.</Clause>
            <Clause number="1.4">A competição será realizada em duas fases, conforme o calendário e as orientações divulgadas oficialmente pela organização.</Clause>
            <Clause number="1.5">A participação na olimpíada implica a aceitação integral deste edital e das orientações complementares publicadas pela comissão organizadora.</Clause>
            <Clause number="1.6">A organização poderá divulgar comunicados oficiais para esclarecer procedimentos, horários, orientações técnicas e demais informações necessárias à execução da competição.</Clause>
          </section>

          <section className="edital-section" id="participacao"><div className="edital-section-heading"><span>02</span><div><small>CAPÍTULO 2</small><h3>Das inscrições</h3></div></div>
            <Clause number="2.1">As inscrições para a 2ª edição da OBME 2026 estarão abertas no período de 20 de dezembro de 2026 a 1º de fevereiro de 2027.</Clause>
            <Clause number="2.2">As inscrições deverão ser realizadas exclusivamente por meio do site oficial da OBME, utilizando o formulário e os procedimentos disponibilizados na plataforma.</Clause>
            <Clause number="2.3">Não serão reconhecidas inscrições realizadas por mensagens, redes sociais, aplicativos de conversa, e-mails ou qualquer outro meio que não seja o sistema oficial de inscrição.</Clause>
            <Clause number="2.4">O participante deverá preencher corretamente todas as informações solicitadas, responsabilizando-se pela veracidade dos dados fornecidos.</Clause>
            <Clause number="2.5">A identificação de informações falsas, inscrições duplicadas, utilização indevida de dados de terceiros ou qualquer tentativa de obter vantagem irregular poderá resultar no cancelamento da inscrição e na aplicação das medidas previstas neste edital.</Clause>
            <Clause number="2.6">A organização não se responsabilizará por inscrições não concluídas em razão de falhas de conexão, preenchimento incorreto, indisponibilidade do dispositivo utilizado ou outros problemas técnicos externos à plataforma oficial.</Clause>
            <Clause number="2.7">Ao concluir a inscrição, o participante confirma que está ciente das regras da competição e se compromete a cumpri-las integralmente.</Clause>
          </section>

          <section className="edital-section" id="provas"><div className="edital-section-heading"><span>03</span><div><small>CAPÍTULO 3</small><h3>Da estrutura e aplicação das provas</h3></div></div>
            <Clause number="3.1">A OBME 2026 será organizada em duas fases, com provas realizadas por meio da plataforma oficial da olimpíada.</Clause>
            <Clause number="3.2">A primeira fase será destinada à participação dos inscritos, observadas as orientações, os horários e as condições estabelecidas pela organização.</Clause>
            <Clause number="3.3">A segunda fase será destinada aos participantes classificados conforme os critérios definidos pela comissão organizadora, que serão comunicados pelos canais oficiais da OBME.</Clause>
            <Clause number="3.4">O período de realização das provas será de 10 a 12 de fevereiro de 2027, conforme o cronograma e os horários disponibilizados na plataforma oficial.</Clause>
            <Clause number="3.5"><strong>Os participantes serão distribuídos nos seguintes níveis:</strong></Clause>
            <div className="edital-level-grid">{levels.map((level, index) => <div className="edital-level-card" key={level.name}><span className="edital-level-index">0{index + 1}</span><strong>{level.name}</strong><span>{level.audience}</span><small>{level.detail}</small></div>)}</div>
            <Clause number="3.6">As provas poderão conter questões de Matemática, raciocínio lógico e demais áreas relacionadas às Ciências Exatas, de acordo com o nível de escolaridade do participante.</Clause>
            <Clause number="3.7">Durante a realização das provas, é expressamente proibido utilizar ferramentas de inteligência artificial, sistemas automatizados de resolução, assistentes virtuais ou qualquer recurso externo destinado a produzir respostas ou interferir na realização individual da avaliação.</Clause>
            <Clause number="3.8">Também é proibido solicitar que terceiros resolvam questões, compartilhar respostas durante o período de prova, utilizar respostas de outros participantes ou recorrer a qualquer mecanismo destinado a obter vantagem indevida.</Clause>
            <Clause number="3.9">O participante deverá realizar a prova de maneira individual, autêntica e independente, respeitando as orientações apresentadas na plataforma.</Clause>
            <Clause number="3.10">A utilização indevida de inteligência artificial, a colaboração não autorizada, a manipulação de respostas ou qualquer tentativa comprovada de fraude poderá resultar na anulação da prova, desclassificação do participante e impedimento de continuar na edição vigente da OBME.</Clause>
            <Clause number="3.11">A comissão organizadora poderá analisar registros da plataforma, arquivos enviados, informações técnicas disponíveis e demais elementos pertinentes para apurar possíveis irregularidades, assegurando ao participante a oportunidade de apresentar esclarecimentos antes de uma decisão definitiva.</Clause>
          </section>

          <section className="edital-section" id="calculos"><div className="edital-section-heading"><span>04</span><div><small>CAPÍTULO 4</small><h3>Do envio dos cálculos e dos procedimentos de correção</h3></div></div>
            <Clause number="4.1">Os participantes deverão desenvolver os cálculos e procedimentos de resolução das questões manualmente, utilizando papel e caneta, de forma individual e compatível com as respostas apresentadas na prova.</Clause>
            <Clause number="4.2">Quando solicitado ou disponibilizado pela plataforma oficial, o participante deverá anexar os registros manuscritos dos cálculos realizados durante a resolução das questões.</Clause>
            <Clause number="4.3"><strong>Serão aceitos como arquivos de comprovação:</strong><ul><li>Arquivo PDF contendo a digitalização real dos cálculos manuscritos pelo participante.</li><li>Fotografias reais, legíveis e completas dos cálculos manuscritos realizados pelo próprio participante.</li></ul></Clause>
            <Clause number="4.4">Os arquivos enviados deverão apresentar os cálculos de maneira clara, legível e compatível com as respostas registradas na plataforma. A organização poderá solicitar esclarecimentos ou desconsiderar arquivos que não permitam verificar adequadamente o desenvolvimento da resolução.</Clause>
            <Clause number="4.5">Não serão aceitos cálculos, fotografias, documentos ou arquivos produzidos, recriados, simulados, manipulados ou gerados por inteligência artificial com a finalidade de substituir a comprovação manuscrita exigida. Arquivos identificados como artificiais ou manipulados poderão ser considerados inválidos, e a respectiva prova poderá não ser encaminhada para correção.</Clause>
            <Clause number="4.6">A ausência do anexo solicitado, o envio de arquivo ilegível, incompleto, incompatível com as respostas ou que não corresponda aos cálculos realizados pelo participante poderá comprometer a avaliação e resultar na não correção das questões afetadas, conforme as exigências da plataforma e os critérios da comissão organizadora.</Clause>
            <Clause number="4.7">A comissão organizadora poderá verificar a autenticidade e a coerência dos materiais enviados. A apresentação de documentos falsos, adulterados ou atribuídos indevidamente ao participante poderá ser tratada como irregularidade grave.</Clause>
            <Clause number="4.8">A correção das provas será realizada conforme os critérios acadêmicos estabelecidos pela comissão organizadora, respeitando o nível de escolaridade e as regras de avaliação da competição.</Clause>
          </section>

          <section className="edital-section" id="premiacao"><div className="edital-section-heading"><span>05</span><div><small>CAPÍTULO 5</small><h3>Das premiações e dos certificados</h3></div></div>
            <Clause number="5.1">Os participantes com desempenho de destaque poderão receber premiações de acordo com os resultados oficiais e os critérios definidos pela comissão organizadora.</Clause>
            <Clause number="5.2"><strong>As categorias de premiação da 2ª edição da OBME 2026 serão:</strong></Clause>
            <div className="edital-award-grid">{awards.map((award, index) => <div className="edital-award-item" key={award}><span className={`edital-award-medal medal-${index + 1}`}><Award size={16} /></span><span>{award}</span></div>)}</div>
            <Clause number="5.3">A categoria Medalha de Rubi não fará parte das premiações desta edição.</Clause>
            <Clause number="5.4">A distribuição das premiações observará o desempenho dos participantes, os critérios de classificação e os resultados homologados pela comissão organizadora.</Clause>
            <Clause number="5.5">Os certificados e demais documentos de reconhecimento serão disponibilizados pelos canais oficiais da OBME, conforme as orientações divulgadas após a conclusão da competição.</Clause>
            <Clause number="5.6">A concessão de medalhas, menções honrosas e certificados dependerá da confirmação dos resultados e da regularidade da participação do estudante.</Clause>
          </section>

          <section className="edital-section" id="irregularidades"><div className="edital-section-heading"><span>06</span><div><small>CAPÍTULO 6</small><h3>Das fraudes, irregularidades e disposições legais</h3></div></div>
            <Clause number="6.1">É expressamente proibida qualquer prática que comprometa a autenticidade, a igualdade de condições, a segurança ou a integridade acadêmica da OBME 2026.</Clause>
            <Clause number="6.2"><strong>Serão consideradas condutas irregulares, entre outras:</strong><ol type="I">{irregularities.map((item) => <li key={item}>{item}</li>)}</ol></Clause>
            <Clause number="6.3">A utilização de inteligência artificial em desacordo com as regras deste edital será considerada violação das normas de integridade acadêmica da competição. A organização poderá anular a prova, desclassificar o participante e impedir sua continuidade na edição vigente, observada a apuração dos fatos.</Clause>
            <Clause number="6.4">A divulgação indevida de provas, questões, respostas ou gabaritos poderá resultar na retirada do conteúdo, anulação de avaliações afetadas, desclassificação dos envolvidos e adoção das demais medidas administrativas cabíveis.</Clause>
            <Clause number="6.5">As condutas que ultrapassarem o descumprimento das regras internas da olimpíada e apresentarem indícios de ilícito poderão ser encaminhadas às autoridades competentes, para análise conforme a legislação brasileira.</Clause>
            <Clause number="6.6"><strong>Conforme a natureza e as circunstâncias concretas do fato, poderão ser examinadas as disposições do Código Penal, especialmente:</strong><ol type="I">{legalReferences.map((item) => <li key={item}>{item}</li>)}</ol></Clause>
            <Clause number="6.7">Além das disposições penais eventualmente aplicáveis, atos que causem danos a terceiros ou violem direitos poderão ser analisados à luz dos artigos 186, 187 e 927 do Código Civil, que tratam dos atos ilícitos, do abuso de direito e da obrigação de reparar danos.</Clause>
            <Clause number="6.8">A simples violação de uma regra da competição não configura automaticamente os crimes mencionados. A eventual responsabilização criminal ou civil dependerá da análise dos fatos e do preenchimento dos requisitos previstos na legislação aplicável.</Clause>
            <Clause number="6.9">As medidas internas da OBME poderão incluir advertência, invalidação de arquivos, anulação de questões ou da prova, desclassificação, cancelamento da participação e impedimento de continuidade na edição vigente, conforme a gravidade e a comprovação da irregularidade.</Clause>
            <Clause number="6.10">Nenhuma medida definitiva de desclassificação por suspeita de fraude será aplicada sem análise dos elementos disponíveis e oportunidade de manifestação do participante, respeitadas as particularidades do caso.</Clause>
          </section>

          <section className="edital-section" id="disposicoes-finais"><div className="edital-section-heading"><span>07</span><div><small>CAPÍTULO 7</small><h3>Das disposições finais</h3></div></div>
            <Clause number="7.1">A comissão organizadora é responsável pela administração, execução, fiscalização e divulgação dos resultados da 2ª edição da OBME 2026.</Clause>
            <Clause number="7.2">Os comunicados, avisos, alterações de cronograma e demais informações oficiais serão publicados nos canais institucionais da olimpíada.</Clause>
            <Clause number="7.3">A organização poderá realizar ajustes operacionais necessários ao bom andamento da competição, desde que sejam comunicados oficialmente aos participantes.</Clause>
            <Clause number="7.4">Os casos omissos neste edital serão analisados e resolvidos pela comissão organizadora, observadas as normas da competição e a legislação vigente.</Clause>
            <Clause number="7.5">A inscrição e a participação na OBME 2026 representam a ciência e a aceitação integral de todas as disposições deste edital.</Clause>
            <Clause number="7.6">Este edital entra em vigor na data de sua publicação e aplica-se a todos os participantes da 2ª edição da Olimpíada Brasileira de Matemática e Exatas – OBME 2026.</Clause>
          </section>

          <div className="edital-section edital-final-signature"><p>COMISSÃO ORGANIZADORA</p><strong>2ª EDIÇÃO DA OLIMPÍADA BRASILEIRA DE MATEMÁTICA E EXATAS – OBME 2026</strong><small>Documento oficial – Edital nº 02/2026</small></div>
          <footer className="edital-document-footer"><span>OBME 2026 <i>·</i> Edital nº 02/2026</span><a href="#top" onClick={(event) => { event.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Voltar ao início ↑</a></footer>
        </article>
      </div>
      <section className="edital-bottom-cta"><div><span>OBME 2026 · EDITAL Nº 02/2026</span><h2>Leia o edital antes de se inscrever</h2><p>As inscrições são realizadas pelo site oficial da OBME, durante o período previsto.</p></div><Link href="/inscricao" className="edital-primary-button">Ir para inscrição <ArrowRight size={17} /></Link></section>
    </main>
    <footer className="edital-footer"><Link href="/">OBME · Início</Link><Link href="/inscricao">Inscrição</Link><Link href="/termos">Termos de Uso</Link><Link href="/privacidade">Privacidade e LGPD</Link><span>Olimpíada Brasileira de Matemática e Exatas</span></footer>
  </div>;
}
