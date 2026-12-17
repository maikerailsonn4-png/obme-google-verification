export type SeoMetadata = {
  title: string;
  description: string;
  path: string;
  keywords: string;
  robots: string;
};

const publicPages: Record<string, SeoMetadata> = {
  "/": {
    title: "OBME 2026 | Olimpíada Brasileira de Matemática e Exatas",
    description: "Participe da OBME 2026: Olimpíada Brasileira de Matemática e Exatas. Acesse o edital, conheça os níveis e consulte informações oficiais.",
    path: "/",
    keywords: "OBME, Olimpíada Brasileira de Matemática e Exatas, olimpíada de matemática, matemática escolar, OBME 2026",
    robots: "index,follow",
  },
  "/inscricao": {
    title: "Inscrição OBME 2026 | Olimpíada de Matemática",
    description: "Faça a inscrição na Olimpíada Brasileira de Matemática e Exatas 2026. Confira os dados e as regras oficiais antes de enviar o cadastro.",
    path: "/inscricao",
    keywords: "inscrição OBME, olimpíada de matemática, olimpíada estudantil, matemática escolar, OBME 2026",
    robots: "index,follow",
  },
  "/obme/edital": {
    title: "Edital OBME 2026 | Olimpíada de Matemática e Exatas",
    description: "Leia o Edital nº 02/2026 da 2ª edição da OBME: regras, níveis, período de inscrições, cronograma de provas e premiações.",
    path: "/obme/edital",
    keywords: "edital OBME, edital olimpíada de matemática, OBME 2026, prova de matemática, olimpíada estudantil",
    robots: "index,follow",
  },
  "/gabaritos": {
    title: "Gabaritos OBME | Olimpíada de Matemática",
    description: "Consulte os gabaritos oficiais publicados pela Olimpíada Brasileira de Matemática e Exatas e encontre materiais por edição.",
    path: "/gabaritos",
    keywords: "gabarito OBME, gabarito olimpíada de matemática, OBME 2026, provas de matemática, olimpíada estudantil",
    robots: "index,follow",
  },
  "/privacidade": {
    title: "Aviso de Privacidade e LGPD da OBME",
    description: "Leia o aviso de privacidade da OBME, entenda como os dados do cadastro são tratados e envie pedidos de acesso, correção ou exclusão.",
    path: "/privacidade",
    keywords: "privacidade OBME, LGPD, dados pessoais, olimpíada de matemática",
    robots: "index,follow",
  },
  "/termos": {
    title: "Termos de Uso da OBME | Olimpíada 2026",
    description: "Consulte os Termos de Uso da plataforma da Olimpíada Brasileira de Matemática e Exatas e as regras para envio de inscrições.",
    path: "/termos",
    keywords: "termos de uso OBME, regras de inscrição, olimpíada de matemática, OBME 2026",
    robots: "index,follow",
  },
};

export const SEO_ORIGIN = "https://obmeoli.online";
export const SEO_ROUTES = Object.keys(publicPages);
export const SEO_PRERENDER_PATHS = SEO_ROUTES;

export function getSeoMetadata(pathname: string): SeoMetadata {
  const normalized = pathname.replace(/\/$/, "") || "/";
  if (normalized === "/obme/plataforma/portal") {
    return { title: "Portal do participante | OBME", description: "Acesso privado aos resultados OBME.", path: "/obme/plataforma/portal/", keywords: "OBME, portal do participante", robots: "noindex,nofollow" };
  }
  const exact = publicPages[normalized];
  if (exact) return exact;

  const documentRoute = normalized.match(/^\/obme\/([a-z0-9-]{1,120})\/(gabaritos\/)?([a-z0-9-]{1,120})$/);
  if (documentRoute) {
    const edition = documentRoute[1].replace(/-/g, " ");
    const level = documentRoute[3].replace(/-/g, " ");
    const kind = documentRoute[2] ? "Gabarito" : "Prova";
    return {
      title: `${kind} ${level} | OBME ${edition}`,
      description: `Material oficial publicado da OBME — ${kind.toLowerCase()} ${level}, ${edition}.`,
      path: normalized,
      keywords: `OBME, ${kind.toLowerCase()}, ${level}, ${edition}, matemática`,
      robots: "noindex,follow",
    };
  }

  return {
    title: "Página não encontrada | OBME",
    description: "A página solicitada não foi encontrada no site da OBME.",
    path: normalized,
    keywords: "OBME, olimpíada de matemática",
    robots: "noindex,nofollow",
  };
}
