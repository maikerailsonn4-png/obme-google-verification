import { ArrowLeft, Download, ExternalLink, FileText, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { api } from "@/lib/obme-api";
import "./DocumentCenter.css";

type DocumentKind = "proof" | "answer_key";
type PublicDocument = {
  id: string;
  type: DocumentKind;
  title: string;
  description: string | null;
  fileName: string;
  mediaType: string;
  byteSize: number;
  createdAt: string;
  publishedAt: string | null;
  editionName: string;
  editionSlug: string;
  levelName: string;
  levelSlug: string;
  fileUrl: string;
};

export default function PublicDocumentsPage({ kind, editionSlug, levelSlug }: { kind: DocumentKind; editionSlug: string; levelSlug: string }) {
  const [document, setDocument] = useState<PublicDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const label = kind === "proof" ? "Prova" : "Gabarito";

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setDocument(null);
    api<PublicDocument>(`/api/obme/public-documents/${kind}/${encodeURIComponent(editionSlug)}/${encodeURIComponent(levelSlug)}`)
      .then((item) => {
        if (cancelled) return;
        setDocument(item);
        window.document.title = `${item.title} | OBME`;
        const robots = window.document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
        if (robots) robots.content = "index,follow";
        let canonical = window.document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
        if (!canonical) {
          canonical = window.document.createElement("link");
          canonical.rel = "canonical";
          window.document.head.appendChild(canonical);
        }
        canonical.href = `${window.location.origin}${window.location.pathname}`;
      })
      .catch(() => {
        if (cancelled) return;
        setNotFound(true);
        const robots = window.document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
        if (robots) robots.content = "noindex,nofollow";
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [kind, editionSlug, levelSlug]);

  const pdf = document?.mediaType === "application/pdf";
  const htmlProof = kind === "proof" && document?.mediaType === "application/vnd.obme.proof-html";
  const fileUrl = document?.fileUrl ?? "";

  return <main className="public-document-page">
    <header className="public-document-header"><Link href="/" className="public-document-brand"><span className="public-document-mark"><img src="/assets/obme-logo-2026.png" alt="" /></span><span><strong>OBME</strong><small>Olimpíada Brasileira de Matemática e Exatas</small></span></Link><Link href="/" className="public-document-back"><ArrowLeft size={16} />Página inicial</Link></header>
    <div className="public-document-content">
      {loading ? <section className="public-document-state"><span className="document-loader" /><p>Carregando material publicado…</p></section> : notFound || !document ? <section className="public-document-state public-document-not-found"><FileText size={30} /><span className="section-index">MATERIAL NÃO DISPONÍVEL</span><h1>{label} não encontrada</h1><p>Este documento não existe, não foi publicado ou foi despublicado.</p><Link className="button button-dark" href="/"><ArrowLeft size={16} />Voltar ao site</Link></section> : <>
        <section className="public-document-title-card">
          <span className="section-index"><ShieldCheck size={14} /> MATERIAL OFICIAL PUBLICADO</span>
          <h1>{document.title}</h1>
          <div className="public-document-meta"><span>{document.editionName}</span><span>{document.levelName}</span><span>{label}</span></div>
          {document.description && <p>{document.description}</p>}
          <div className="public-document-file-info"><FileText size={17} /><span>{document.fileName}</span><span>{Math.max(1, Math.round(document.byteSize / 1024))} KB</span></div>
          {!htmlProof && <a className="button button-dark" href={fileUrl} target="_blank" rel="noreferrer"><ExternalLink size={16} />{pdf ? "Abrir arquivo" : "Baixar documento"}</a>}
        </section>
        {pdf ? <section className="public-document-viewer"><div className="public-document-viewer-heading"><div><span className="section-index">VISUALIZAÇÃO</span><h2>{document.fileName}</h2></div><a href={fileUrl} className="button button-outline" target="_blank" rel="noreferrer"><Download size={15} />Baixar</a></div><iframe src={fileUrl} title={`${label}: ${document.title}`} loading="lazy" /></section> : htmlProof ? <section className="public-document-viewer"><div className="public-document-viewer-heading"><div><span className="section-index">VISUALIZAÇÃO DA PROVA</span><h2>{document.title}</h2></div></div><iframe src={fileUrl} title={`${label}: ${document.title}`} loading="lazy" sandbox="" referrerPolicy="no-referrer" /></section> : <section className="public-document-download-note"><Download size={20} /><div><strong>Documento pronto para baixar</strong><span>O formato DOCX não pode ser exibido diretamente em todos os navegadores.</span></div><a className="button button-outline" href={fileUrl} download><Download size={15} />Baixar arquivo</a></section>}
      </>}
    </div>
    <footer className="public-document-footer">© OBME — Material oficialmente publicado pela organização.</footer>
  </main>;
}
