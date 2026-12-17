import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Bold, Check, Italic, List, ListOrdered, Redo2, Save, Underline, Undo2 } from "lucide-react";
import { Link } from "wouter";
import { api, postJson, type ObmeUser } from "@/lib/obme-api";
import "./ProofEditor.css";

const HTML_MIME = "application/vnd.obme.proof-html";
type Edition = { id: string; name: string; active: boolean };
type Level = { id: string; name: string; active: boolean };
type Proof = { id: string; type: string; title: string; description: string | null; editionId: string; levelId: string; status: string; createdBy: string; fileName: string | null; mediaType: string | null; hasFile: boolean; updatedAt: string };
type Central = { editions: Edition[]; levels: Level[]; documents: Proof[]; maxFileBytes: number };

export default function ProofEditorPage({ user }: { user: ObmeUser }) {
  const [data, setData] = useState<Central | null>(null);
  const [proofId, setProofId] = useState("");
  const [title, setTitle] = useState("");
  const [editionId, setEditionId] = useState("");
  const [levelId, setLevelId] = useState("");
  const [description, setDescription] = useState("");
  const [html, setHtml] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const editor = useRef<HTMLDivElement>(null);

  const refresh = async () => setData(await api<Central>("/api/obme/document-central"));
  useEffect(() => { void refresh().catch((e: Error) => setError(e.message)); }, []);
  const ownProofs = (data?.documents ?? []).filter((doc) => doc.type === "proof" && (user.role === "rm_vision" || doc.createdBy === user.id) && doc.status !== "published");
  const selected = ownProofs.find((doc) => doc.id === proofId);

  const loadProof = async (id: string) => {
    setError(""); setNotice(""); setProofId(id);
    if (!id) { setTitle(""); setEditionId(""); setLevelId(""); setDescription(""); setHtml(""); if (editor.current) editor.current.innerHTML = ""; return; }
    const doc = ownProofs.find((item) => item.id === id);
    if (!doc) return;
    setTitle(doc.title); setEditionId(doc.editionId); setLevelId(doc.levelId); setDescription(doc.description ?? "");
    if (doc.mediaType === HTML_MIME) {
      try {
        const response = await fetch(`/api/obme/document-central/documents/${id}/file`, { credentials: "include", cache: "no-store" });
        if (!response.ok) throw new Error("Não foi possível abrir o rascunho selecionado.");
        const content = await response.text();
        setHtml(content);
        if (editor.current) editor.current.innerHTML = content;
      } catch (e) { setError((e as Error).message); }
    } else { setHtml(""); if (editor.current) editor.current.innerHTML = ""; }
  };

  const command = (cmd: string, value?: string) => { editor.current?.focus(); window.document.execCommand(cmd, false, value); setHtml(editor.current?.innerHTML ?? ""); };
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(""); setNotice(""); setBusy(true);
    try {
      const content = editor.current?.innerHTML ?? html;
      let id = proofId;
      if (id) {
        const response = await fetch(`/api/obme/document-central/documents/${id}`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, editionId, levelId, description }) });
        const body = await response.json(); if (!response.ok) throw new Error(body?.error || "Não foi possível salvar os dados da prova.");
      } else {
        id = (await postJson("/api/obme/document-central/documents", { type: "proof", title, editionId, levelId, description }) as { id: string }).id;
        setProofId(id);
      }
      const bytes = new Blob([content], { type: HTML_MIME });
      if (bytes.size > (data?.maxFileBytes ?? 4 * 1024 * 1024)) throw new Error("O conteúdo excede o limite de 4 MB.");
      const response = await fetch(`/api/obme/document-central/documents/${id}/file`, { method: "POST", credentials: "include", headers: { "Content-Type": HTML_MIME, "X-File-Name": encodeURIComponent(`${title.trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 100) || "prova"}.html`) }, body: bytes });
      const body = await response.json(); if (!response.ok) throw new Error(body?.error || "Não foi possível salvar o conteúdo da prova.");
      setHtml(content); setNotice("Rascunho salvo com segurança. A prova não foi publicada."); await refresh();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const editions = data?.editions.filter((item) => item.active || item.id === selected?.editionId) ?? [];
  const levels = data?.levels.filter((item) => item.active || item.id === selected?.levelId) ?? [];
  return <div className="proof-editor-page">
    <div className="proof-editor-heading"><div><span className="section-index">ÁREA DE ELABORAÇÃO · PRIVADA</span><h2>Editor de provas</h2><p>Redija e formate o conteúdo da prova. Salvar mantém o material como rascunho privado.</p></div><Link className="button button-outline" href="/admin/obme/documentos"><ArrowLeft size={16} />Central documental</Link></div>
    {error && <div className="alert alert-error" role="alert">{error}</div>}{notice && <div className="alert alert-success" role="status"><Check size={16} />{notice}</div>}
    <form onSubmit={save}>
      <section className="surface-card proof-meta-card"><div className="card-heading"><div><span className="section-index">IDENTIFICAÇÃO</span><h3>Prova e edição</h3></div><span className="status-pill status-draft">Rascunho privado</span></div>
        <div className="proof-meta-grid"><label className="proof-field-wide">Abrir rascunho existente<select value={proofId} onChange={(e) => void loadProof(e.target.value)}><option value="">Nova prova</option>{ownProofs.map((doc) => <option value={doc.id} key={doc.id}>{doc.title} · {doc.fileName ? "com conteúdo" : "sem conteúdo"}</option>)}</select></label>
          <label>Título da prova<input required maxLength={240} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Prova OBME — Nível 1" /></label>
          <label>Edição<select required value={editionId} onChange={(e) => setEditionId(e.target.value)}><option value="">Selecione uma edição</option>{editions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Nível<select required value={levelId} onChange={(e) => setLevelId(e.target.value)}><option value="">Selecione um nível</option>{levels.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="proof-field-wide">Instruções ou informações complementares<textarea rows={2} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Informação opcional para acompanhar o documento." /></label>
        </div>
      </section>
      <section className="surface-card word-editor-card"><div className="word-editor-title"><div><span className="section-index">CONTEÚDO DA PROVA</span><h3>Documento</h3></div><span>Formatação estilo Word</span></div>
        <div className="word-toolbar" role="toolbar" aria-label="Formatação do documento">
          <button type="button" title="Desfazer" aria-label="Desfazer" onClick={() => command("undo")}><Undo2 size={17} /></button><button type="button" title="Refazer" aria-label="Refazer" onClick={() => command("redo")}><Redo2 size={17} /></button><span className="toolbar-separator" />
          <select aria-label="Estilo de parágrafo" defaultValue="p" onChange={(e) => command("formatBlock", e.target.value)}><option value="p">Texto normal</option><option value="h1">Título 1</option><option value="h2">Título 2</option><option value="h3">Título 3</option><option value="blockquote">Citação</option></select>
          <button type="button" title="Negrito" aria-label="Negrito" onClick={() => command("bold")}><Bold size={17} /></button><button type="button" title="Itálico" aria-label="Itálico" onClick={() => command("italic")}><Italic size={17} /></button><button type="button" title="Sublinhado" aria-label="Sublinhado" onClick={() => command("underline")}><Underline size={17} /></button><span className="toolbar-separator" /><button type="button" title="Lista com marcadores" aria-label="Lista com marcadores" onClick={() => command("insertUnorderedList")}><List size={17} /></button><button type="button" title="Lista numerada" aria-label="Lista numerada" onClick={() => command("insertOrderedList")}><ListOrdered size={17} /></button>
        </div>
        <div ref={editor} className="word-page" contentEditable suppressContentEditableWarning role="textbox" aria-label="Conteúdo editável da prova" aria-multiline="true" data-placeholder="Comece a redigir a prova…" onInput={(e) => setHtml(e.currentTarget.innerHTML)} />
        <div className="word-editor-footnote">O conteúdo é higienizado no servidor, cifrado antes de ser gravado e não executa scripts.</div>
      </section>
      <div className="proof-editor-actions"><span>Este botão salva somente um rascunho; não existe publicação nesta página.</span><button type="submit" className="button button-dark" disabled={busy || !data || !editions.length || !levels.length}><Save size={17} />{busy ? "Salvando…" : "Salvar rascunho"}</button></div>
    </form>
  </div>;
}
