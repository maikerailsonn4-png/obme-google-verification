import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch, Router as WouterRouter, useLocation } from "wouter";
import { useEffect, useState } from "react";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import AdminPage from "./pages/AdminPage";
import { AnswerDetail, Catalog, Login } from "./pages/PublicPages";
import { HomeInstitutional, PrivacyPage, RegistrationPage, TermsPage } from "./pages/EnrollmentPages";
import EditalPage from "@/pages/EditalPage";
import ExamPage from "@/pages/ExamPage";
import ExamResultsAdmin from "@/pages/ExamResultsAdmin";
import DocumentCenterPage from "@/pages/DocumentCenterPage";
import PublicDocumentsPage from "@/pages/PublicDocumentsPage";
import ParticipantPortalPage from "@/pages/ParticipantPortalPage";
import { getSeoMetadata, SEO_ORIGIN } from "../../shared/seo";
import { ADMIN_PANEL_LOCK_UNTIL, isAdminPanelLocked } from "../../shared/obmeAdminAccess";

function SyncRouteMetadata() {
  const [pathname] = useLocation();
  useEffect(() => {
    const metadata = getSeoMetadata(pathname);
    const canonicalUrl = `${SEO_ORIGIN}${metadata.path}`;
    document.title = metadata.title;
    const setMeta = (key: string, value: string, attribute: "name" | "property" = "name") => {
      let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
      if (!element) {
        element = document.createElement("meta");
        element.setAttribute(attribute, key);
        document.head.appendChild(element);
      }
      element.content = value;
    };
    setMeta("description", metadata.description);
    setMeta("keywords", metadata.keywords);
    setMeta("robots", metadata.robots);
    setMeta("og:type", "website", "property");
    setMeta("og:site_name", "OBME — Olimpíada Brasileira de Matemática e Exatas", "property");
    setMeta("og:title", metadata.title, "property");
    setMeta("og:description", metadata.description, "property");
    setMeta("og:url", canonicalUrl, "property");
    setMeta("og:image", `${SEO_ORIGIN}/assets/obme-logo-2026.png`, "property");
    setMeta("twitter:card", "summary", "name");
    setMeta("twitter:title", metadata.title);
    setMeta("twitter:description", metadata.description);
    setMeta("twitter:image", `${SEO_ORIGIN}/assets/obme-logo-2026.png`);
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (metadata.robots.startsWith("index")) {
      if (!canonical) {
        canonical = document.createElement("link");
        canonical.rel = "canonical";
        document.head.appendChild(canonical);
      }
      canonical.href = canonicalUrl;
    } else {
      canonical?.remove();
    }
  }, [pathname]);
  return null;
}

function Router({ initialPath }: { initialPath?: string }) {
  return <WouterRouter ssrPath={initialPath}><RouteContent /></WouterRouter>;
}

function RouteContent() {
  const [pathname] = useLocation();
  const normalizedPath = pathname.toLowerCase().replace(/\/+$/, "") || "/";
  const isAdminPath = normalizedPath === "/admin" || normalizedPath.startsWith("/admin/");
  return (
    <>
    <SyncRouteMetadata />
    {isAdminPath ? <AdminPage /> : normalizedPath === "/login" ? <AdminLoginGate /> :
    <Switch>
      <Route path="/" component={HomeInstitutional} />
      <Route path="/inscricao" component={RegistrationPage} />
      <Route path="/obme/edital" component={EditalPage} />
      <Route path="/obme/plataforma/portal/" component={ParticipantPortalPage} />
      <Route path="/obme/plataforma/portal" component={ParticipantPortalPage} />
      <Route path="/obme/:edition/gabaritos/:level">{(params) => <PublicDocumentsPage kind="answer_key" editionSlug={params.edition} levelSlug={params.level} />}</Route>
      <Route path="/obme/:edition/:level">{(params) => <PublicDocumentsPage kind="proof" editionSlug={params.edition} levelSlug={params.level} />}</Route>
      <Route path="/obme/prova/nivel/:level" component={ExamPage} />
      <Route path="/privacidade" component={PrivacyPage} />
      <Route path="/termos" component={TermsPage} />
      <Route path="/gabaritos" component={Catalog} />
      <Route path="/gabaritos/ano/:year" component={Catalog} />
      <Route path="/gabaritos/:id" component={AnswerDetail} />
      <Route path="/login" component={Login} />
      <Route path="/admin" component={AdminPage} />
      <Route path="/admin/obme/banca" component={AdminPage} />
      <Route path="/admin/obme/gabaritos" component={AdminPage} />
      <Route path="/admin/obme/documentos" component={AdminPage} />
      <Route path="/admin/obme/documentos/fase-de-prova" component={AdminPage} />
      <Route path="/admin/obme/portal" component={AdminPage} />
      <Route path="/admin/obme/inscricoes" component={AdminPage} />
      <Route path="/admin/obme/resultados" component={AdminPage} />
      <Route path="/admin/obme/prova" component={AdminPage} />
      <Route path="/admin/ptpivation/567890/inscricao" component={AdminPage} />
      <Route path="/admin/usuarios" component={AdminPage} />
      <Route path="/admin/configuracoes" component={AdminPage} />
      <Route path="/admin/seguranca" component={AdminPage} />
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>}
    </>
  );
}

function AdminLoginGate() {
  const [locked, setLocked] = useState(() => isAdminPanelLocked());
  useEffect(() => {
    if (!locked) return;
    const timer = window.setTimeout(() => setLocked(false), Math.max(0, ADMIN_PANEL_LOCK_UNTIL - Date.now()));
    return () => window.clearTimeout(timer);
  }, [locked]);
  return locked ? null : <Login />;
}

export default function App({ initialPath }: { initialPath?: string } = {}) {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster />
          <Router initialPath={initialPath} />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
