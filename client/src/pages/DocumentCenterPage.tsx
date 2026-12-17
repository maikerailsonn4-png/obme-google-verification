import {
  ArrowRight, BookOpen, Check, Copy, ExternalLink, FileText, FolderKanban,
  Plus, Search, Settings2, ShieldCheck, Trash2, Upload, X,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api, formatDate, patchJson, postJson, type ObmeUser } from "@/lib/obme-api";
import "./DocumentCenter.css";

type DocumentKind = "proof" | "answer_key";
type DocumentState = "draft" | "published" | "unpublished";
type Edition = { id: string; name: string; slug: string; active: boolean };
type Level = { id: string; name: string; slug: string; sortOrder: number; active: boolean };
type DocumentItem = {
  id: string;
  type: DocumentKind;
  editionId: string;
  levelId: string;
  title: string;
  description: string | null;
  fileName: string | null;
  mediaType: string | null;
  byteSize: number | null;
  status: DocumentState;
  publishedAt: string | null;
  publishedBy: string | null;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
  editionName: string;
  editionSlug: string;
  levelName: string;
  levelSlug: string;
  hasFile: boolean;
  publicPath: string | null;
};
type CentralData = {
  editions: Edition[];
  levels: Level[];
  documents: DocumentItem[];
  canManageConfiguration: boolean;
  canPublish: boolean;
  encryptionConfigured: boolean;
  maxFileBytes: number;
};
type Tab = "proof" | "answer_key" | "saved";

const kindNames: Record<DocumentKind, string> = { proof: "Prova", answer_key: "Gabarito" };
const statusNames: Record<DocumentState, string> = { draft: "Rascunho", published: "Publicada", unpublished: "Despublicada" };

function formatBytes(value: number | null) {
  if (!value) return "—";
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(value / 1024) + " KB";
}

function mayEdit(user: ObmeUser, data: CentralData, item: DocumentItem) {
  if (user.role === "rm_vision") return true;
  return user.role === "banca" && user.permissions.documentsAccess === true &&
    item.createdBy === user.id && (item.status !== "published" || data.canPublish);
}

function mayDelete(user: ObmeUser, item: DocumentItem) {
  return user.role === "rm_vision" ||
    (user.role === "banca" && item.createdBy === user.id && item.status !== "published");
}

export default function DocumentCenterPage({ user }: { user: ObmeUser }) {
  const [data, setData] = useState<CentralData | null>(null);
  const [tab, setTab] = useState<Tab>("proof");
  const [statusFilter, setStatusFilter] = useState<DocumentState | "all">("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<DocumentItem | null>(null);
  const [formKind, setFormKind] = useState<DocumentKind | null>(null);
  const [editionName, setEditionName] = useState("");
  const [levelName, setLevelName] = useState("");
  const [levelOrder, setLevelOrder] = useState("0");
  const [busyConfig, setBusyConfig] = useState(false);

  const refresh = async () => {
    setLoading(true);
    setError("");
    try { setData(await api<CentralData>("/api/obme/document-central")); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  };

  useEffect(() => { void refresh(); }, []);

  const filteredDocuments = useMemo(() => {
    const items = data?.documents ?? [];
    return items.filter((item) => {
      const matchesTab = tab === "saved" || item.type === tab;
      const matchesStatus = statusFilter === "all" || item.status === statusFilter;
      const text = `${item.title} ${item.editionName} ${item.levelName} ${item.fileName ?? ""}`.toLocaleLowerCase("pt-BR");
      return matchesTab && matchesStatus && text.includes(query.trim().toLocaleLowerCase("pt-BR"));
    });
  }, [data, query, statusFilter, tab]);

  const proofCount = data?.documents.filter((item) => item.type === "proof").length ?? 0;
  const answerKeyCount = data?.documents.filter((item) => item.type === "answer_key").length ?? 0;

  const openCreate = (kind: DocumentKind | null) => {
    setEditing(null);
    setFormKind(kind);
    setShowForm(true);
  };

  const setDocumentStatus = async (item: DocumentItem, action: "publish" | "unpublish") => {
    const message = action === "publish" ? `Publicar “${item.title}”? A página pública ficará acessível pelo link gerado.` : `Despublicar “${item.title}”? O arquivo será mantido, mas o link público deixará de exibi-lo.`;
    if (!window.confirm(message)) return;
    setError("");
    setNotice("");
    try {
      const result = await postJson(`/api/obme/document-central/documents/${item.id}/${action}`, {}) as { publicPath?: string };
      setNotice(action === "publish" && result.publicPath ? `Publicado: ${window.location.origin}${result.publicPath}` : "Arquivo despublicado; o conteúdo foi mantido no acervo privado.");
      await refresh();
    } catch (e) { setError((e as Error).message); }
  };

  const removeDocument = async (item: DocumentItem) => {
    if (!window.confirm(`Excluir permanentemente “${item.title}”? Esta ação não pode ser desfeita.`)) return;
    setError("");
    try {
      await api(`/api/obme/document-central/documents/${item.id}`, { method: "DELETE" });
      setNotice("Arquivo excluído.");
      await refresh();
    } catch (e) { setError((e as Error).message); }
  };

  const copyLink = async (item: DocumentItem) => {
    if (!item.publicPath) return;
    const fullUrl = `${window.location.origin}${item.publicPath}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setNotice("Link público copiado.");
    } catch {
      window.prompt("Copie o link público:", fullUrl);
    }
  };

  const saveEdition = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusyConfig(true);
    setError("");
    try {
      await postJson("/api/obme/document-central/editions", { name: editionName });
      setEditionName("");
      setNotice("Edição cadastrada.");
      await refresh();
    } catch (e) { setError((e as Error).message); }
    finally { setBusyConfig(false); }
  };

  const saveLevel = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusyConfig(true);
    setError("");
    try {
      await postJson("/api/obme/document-central/levels", { name: levelName, sortOrder: Number(levelOrder) || 0 });
      setLevelName("");
      setLevelOrder("0");
      setNotice("Nível cadastrado.");
      await refresh();
    } catch (e) { setError((e as Error).message); }
    finally { setBusyConfig(false); }
  };

  const toggleConfig = async (kind: "editions" | "levels", item: Edition | Level) => {
    const label = kind === "editions" ? "edição" : "nível";
    try {
      await patchJson(`/api/obme/document-central/${kind}/${item.id}`, { active: !item.active });
      setNotice(`${label[0].toUpperCase()}${label.slice(1)} ${item.active ? "desativada" : "reativada"}. Os links já publicados permanecem disponíveis.`);
      await refresh();
    } catch (e) { setError((e as Error).message); }
  };

  const pageTitle = tab === "proof" ? "Central de Provas" : tab === "answer_key" ? "Central de Gabaritos" : "Arquivos Salvos e Publicados";
  const createLabel = tab === "proof" ? "Nova prova" : tab === "answer_key" ? "Novo gabarito" : "Novo arquivo";

  return <div className="document-center">
    <div className="document-center-intro">
      <div>
        <span className="section-index">GESTÃO DOCUMENTAL · OBME</span>
        <h2>Central de Provas e Gabaritos</h2>
        <p>Prepare arquivos por edição e nível. Rascunhos ficam privados; só uma publicação ativa ocupa cada link oficial.</p>
      </div>
      <div className={`document-encryption ${data?.encryptionConfigured ? "is-ready" : "is-pending"}`}>
        <ShieldCheck size={17} />
        <span>Criptografia de arquivos: <strong>{data?.encryptionConfigured ? "ativa" : "pendente"}</strong></span>
      </div>
    </div>

    {error && <div className="alert alert-error" role="alert">{error}<button onClick={() => setError("")} aria-label="Fechar"><X size={15} /></button></div>}
    {notice && <div className="alert alert-success" role="status"><Check size={16} />{notice}<button onClick={() => setNotice("")} aria-label="Fechar"><X size={15} /></button></div>}

    {!data?.encryptionConfigured && <div className="document-warning">A chave do servidor ainda não foi confirmada. O sistema não aceitará ou publicará arquivos sem cifragem.</div>}

    <div className="document-tabs" role="tablist" aria-label="Áreas da central">
      <button role="tab" aria-selected={tab === "proof"} className={tab === "proof" ? "selected" : ""} onClick={() => setTab("proof")}><FileText size={17} /><span>Provas</span><b>{proofCount}</b></button>
      <button role="tab" aria-selected={tab === "answer_key"} className={tab === "answer_key" ? "selected" : ""} onClick={() => setTab("answer_key")}><BookOpen size={17} /><span>Gabaritos</span><b>{answerKeyCount}</b></button>
      <button role="tab" aria-selected={tab === "saved"} className={tab === "saved" ? "selected" : ""} onClick={() => setTab("saved")}><FolderKanban size={17} /><span>Arquivos salvos</span><b>{data?.documents.length ?? 0}</b></button>
    </div>

    <section className="document-list-section">
      <div className="document-list-heading">
        <div><span className="section-index">ACERVO PERSISTENTE</span><h3>{pageTitle}</h3><p>Os documentos e estados ficam salvos no banco e continuam disponíveis após sair e entrar novamente.</p></div>
        <button className="button button-dark" onClick={() => openCreate(tab === "saved" ? null : tab)}><Plus size={17} />{createLabel}</button>
      </div>

      <div className="document-toolbar">
        <label className="search-field document-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar título, edição, nível ou nome do arquivo" /></label>
        <label className="document-status-filter"><span>Status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as DocumentState | "all")}><option value="all">Todos</option><option value="draft">Rascunho</option><option value="published">Publicada</option><option value="unpublished">Despublicada</option></select></label>
        <span className="result-total">{filteredDocuments.length} arquivo{filteredDocuments.length === 1 ? "" : "s"}</span>
      </div>

      <div className="document-card-list">
        {loading ? <div className="surface-card document-empty">Carregando arquivos salvos…</div> : filteredDocuments.length ? filteredDocuments.map((item) => <article className="surface-card document-item" key={item.id}>
          <div className="document-item-main">
            <span className="document-file-icon">{item.type === "proof" ? <FileText size={19} /> : <BookOpen size={19} />}</span>
            <div className="document-item-copy">
              <div className="document-item-title-row"><span className="document-kind-label">{kindNames[item.type]}</span><span className={`status-pill document-status-${item.status}`}>{statusNames[item.status]}</span></div>
              <h4>{item.title}</h4>
              <p>{item.description || "Sem descrição complementar."}</p>
              <div className="document-metadata"><span>{item.editionName}</span><span>{item.levelName}</span><span>Criado em {formatDate(item.createdAt)}</span>{item.publishedAt && <span>Publicação {formatDate(item.publishedAt)}</span>}</div>
              <div className="document-file-line"><span>{item.fileName || "Nenhum arquivo anexado"}</span><span>{formatBytes(item.byteSize)}</span></div>
            </div>
          </div>
          <div className="document-item-actions">
            {item.hasFile && <button className="button button-outline button-small" onClick={() => window.open(`/api/obme/document-central/documents/${item.id}/file`, "_blank", "noopener,noreferrer")}><ExternalLink size={15} />{item.mediaType?.includes("pdf") ? "Visualizar" : "Baixar prévia"}</button>}
            {mayEdit(user, data!, item) && <button className="button button-outline button-small" onClick={() => { setEditing(item); setFormKind(item.type); setShowForm(true); }}><Settings2 size={15} />Editar</button>}
            {item.status === "published" && item.publicPath && <>
              <button className="button button-outline button-small" onClick={() => void copyLink(item)}><Copy size={15} />Copiar link</button>
              <a className="button button-outline button-small" href={item.publicPath} target="_blank" rel="noreferrer"><ExternalLink size={15} />Ver página</a>
            </>}
            {data?.canPublish && item.status !== "published" && item.hasFile && <button className="button button-dark button-small" onClick={() => void setDocumentStatus(item, "publish")}><Check size={15} />Publicar</button>}
            {data?.canPublish && item.status === "published" && <button className="button button-outline button-small" onClick={() => void setDocumentStatus(item, "unpublish")}><X size={15} />Despublicar</button>}
            {user.role === "banca" && item.status !== "published" && !data?.canPublish && <span className="document-publish-pending">Aguarda liberação de RM VISION</span>}
            {mayDelete(user, item) && <button className="button button-danger button-small" onClick={() => void removeDocument(item)}><Trash2 size={15} />Excluir</button>}
          </div>
        </article>) : <div className="surface-card document-empty"><FileText size={25} /><strong>Nenhum arquivo nesta área</strong><span>Cadastre edições e níveis e salve um documento para começar. Não há documentos demonstrativos.</span></div>}
      </div>
    </section>

    {data?.canManageConfiguration && <section className="surface-card document-config-section">
      <div className="document-config-heading"><div><span className="section-index">CONFIGURAÇÃO COMPARTILHADA</span><h3>Edições e níveis</h3><p>As mesmas opções são usadas por provas e gabaritos. Desativar uma opção não apaga arquivos nem invalida links publicados.</p></div></div>
      <div className="document-config-grid">
        <div className="document-config-block">
          <h4>Edições da olimpíada</h4>
          <form className="document-config-form" onSubmit={saveEdition}><label><span className="sr-only">Nova edição</span><input value={editionName} onChange={(event) => setEditionName(event.target.value)} maxLength={120} required placeholder="Ex.: 1ª Edição — OBME 2026" /></label><button className="button button-outline button-small" disabled={busyConfig}><Plus size={15} />Adicionar</button></form>
          <div className="document-config-list">{data.editions.map((edition) => <div className="document-config-row" key={edition.id}><div><strong>{edition.name}</strong><small>/{edition.slug}</small></div><button className={`document-config-state ${edition.active ? "active" : ""}`} onClick={() => void toggleConfig("editions", edition)}>{edition.active ? "Ativa · desativar" : "Inativa · reativar"}</button></div>)}{!data.editions.length && <p className="document-config-empty">Nenhuma edição cadastrada.</p>}</div>
        </div>
        <div className="document-config-block">
          <h4>Níveis de prova</h4>
          <form className="document-config-form document-level-form" onSubmit={saveLevel}><label><span className="sr-only">Novo nível</span><input value={levelName} onChange={(event) => setLevelName(event.target.value)} maxLength={100} required placeholder="Ex.: Nível 1" /></label><label className="document-order-input"><span className="sr-only">Ordem</span><input type="number" value={levelOrder} onChange={(event) => setLevelOrder(event.target.value)} aria-label="Ordem de exibição" /></label><button className="button button-outline button-small" disabled={busyConfig}><Plus size={15} />Adicionar</button></form>
          <div className="document-config-list">{data.levels.map((level) => <div className="document-config-row" key={level.id}><div><strong>{level.name}</strong><small>/{level.slug} · ordem {level.sortOrder}</small></div><button className={`document-config-state ${level.active ? "active" : ""}`} onClick={() => void toggleConfig("levels", level)}>{level.active ? "Ativo · desativar" : "Inativo · reativar"}</button></div>)}{!data.levels.length && <p className="document-config-empty">Nenhum nível cadastrado.</p>}</div>
        </div>
      </div>
    </section>}

    {showForm && <DocumentForm
      document={editing}
      initialKind={formKind}
      editions={data?.editions ?? []}
      levels={data?.levels ?? []}
      maxFileBytes={data?.maxFileBytes ?? 4 * 1024 * 1024}
      onClose={() => { setShowForm(false); setEditing(null); }}
      onSaved={async () => { setShowForm(false); setEditing(null); setNotice("Rascunho e alterações salvos."); await refresh(); }}
    />}
  </div>;
}

function DocumentForm({
  document,
  initialKind,
  editions,
  levels,
  maxFileBytes,
  onClose,
  onSaved,
}: {
  document: DocumentItem | null;
  initialKind: DocumentKind | null;
  editions: Edition[];
  levels: Level[];
  maxFileBytes: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [kind, setKind] = useState<DocumentKind>(document?.type ?? initialKind ?? "proof");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [createdId, setCreatedId] = useState(document?.id ?? "");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    const values = new FormData(event.currentTarget);
    const file = values.get("file") as File | null;
    const title = String(values.get("title") || "");
    const editionId = String(values.get("editionId") || "");
    const levelId = String(values.get("levelId") || "");
    const description = String(values.get("description") || "");
    try {
      let id = createdId;
      if (id) {
        await patchJson(`/api/obme/document-central/documents/${id}`, { title, editionId, levelId, description });
      } else {
        const created = await postJson("/api/obme/document-central/documents", { type: kind, title, editionId, levelId, description }) as { id: string };
        id = created.id;
        setCreatedId(id);
      }
      if (file?.size && id) {
        if (file.size > maxFileBytes) throw new Error(`O arquivo excede ${Math.floor(maxFileBytes / 1024 / 1024)} MB.`);
        const mediaType = file.name.toLowerCase().endsWith(".docx")
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          : "application/pdf";
        await api(`/api/obme/document-central/documents/${id}/file`, {
          method: "POST",
          headers: { "Content-Type": mediaType, "X-File-Name": encodeURIComponent(file.name) },
          body: file,
        });
      }
      await onSaved();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const activeEditions = editions.filter((item) => item.active || item.id === document?.editionId);
  const activeLevels = levels.filter((item) => item.active || item.id === document?.levelId);
  const title = document ? `Editar ${kindNames[document.type].toLocaleLowerCase("pt-BR")}` : kind === "proof" ? "Nova prova" : "Novo gabarito";

  return <div className="modal-backdrop document-modal-backdrop" role="presentation">
    <section className="form-modal document-form-modal" role="dialog" aria-modal="true" aria-labelledby="document-form-title">
      <div className="modal-heading"><div><span className="section-index">ARQUIVO OBME · RASCUNHO</span><h2 id="document-form-title">{title}</h2></div><button className="icon-button" onClick={onClose} aria-label="Fechar"><X size={18} /></button></div>
      {error && <div className="alert alert-error">{error}</div>}
      {document?.status === "published" && <div className="document-warning">Este arquivo já está publicado. Alterações autorizadas atualizam a página pública imediatamente.</div>}
      {(!activeEditions.length || !activeLevels.length) && <div className="document-warning">Cadastre ao menos uma edição e um nível antes de salvar arquivos.</div>}
      <form className="form-grid" onSubmit={submit}>
        {!document && <label>Categoria<select value={kind} onChange={(event) => setKind(event.target.value as DocumentKind)}><option value="proof">Prova</option><option value="answer_key">Gabarito</option></select></label>}
        <label className={document ? "field-wide" : ""}>Edição<select name="editionId" required defaultValue={document?.editionId ?? ""}><option value="" disabled>Selecione uma edição</option>{activeEditions.map((item) => <option key={item.id} value={item.id}>{item.name}{!item.active ? " (inativa)" : ""}</option>)}</select></label>
        <label>Nível<select name="levelId" required defaultValue={document?.levelId ?? ""}><option value="" disabled>Selecione um nível</option>{activeLevels.map((item) => <option key={item.id} value={item.id}>{item.name}{!item.active ? " (inativo)" : ""}</option>)}</select></label>
        <label className="field-wide">Título<input name="title" required maxLength={240} defaultValue={document?.title ?? ""} placeholder={kind === "proof" ? "Prova oficial — OBME" : "Gabarito oficial — OBME"} /></label>
        <label className="field-wide">Descrição e informações complementares<textarea name="description" rows={3} maxLength={5000} defaultValue={document?.description ?? ""} placeholder="Informações que serão exibidas junto ao documento publicado." /></label>
        <label className="field-wide upload-field document-upload-field"><span>Arquivo PDF ou Word (.docx) <small>(máximo {Math.floor(maxFileBytes / 1024 / 1024)} MB; cifrado no servidor)</small></span><span className="upload-control"><Upload size={17} /><span>{document?.fileName ? `Atual: ${document.fileName} · selecione para substituir` : "Selecionar arquivo PDF ou DOCX"}</span><input name="file" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" /></span></label>
        <div className="document-form-note field-wide">Salvar cria ou atualiza um rascunho. A publicação é uma ação separada e depende da permissão da conta.</div>
        <div className="modal-actions field-wide"><button type="button" className="button button-outline" onClick={onClose}>Cancelar</button><button className="button button-dark" disabled={busy || !activeEditions.length || !activeLevels.length}>{busy ? "Salvando…" : "Salvar rascunho"}<ArrowRight size={16} /></button></div>
      </form>
    </section>
  </div>;
}
