import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { getSeoMetadata, SEO_ORIGIN, SEO_PRERENDER_PATHS } from "../shared/seo";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputRoot = path.join(projectRoot, "dist", "public");
const baseHtml = await readFile(path.join(outputRoot, "index.html"), "utf8");
const vite = await createServer({
  configFile: path.join(projectRoot, "vite.config.ts"),
  server: { middlewareMode: true },
  appType: "custom",
});

function escapeAttribute(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function jsonLd(pathname: string) {
  if (pathname !== "/") return "";
  const data = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "name": "Olimpíada Brasileira de Matemática e Exatas",
        "alternateName": "OBME",
        "url": `${SEO_ORIGIN}/`,
        "logo": `${SEO_ORIGIN}/assets/obme-logo.jpg`,
      },
      {
        "@type": "WebSite",
        "name": "OBME — Olimpíada Brasileira de Matemática e Exatas",
        "url": `${SEO_ORIGIN}/`,
        "inLanguage": "pt-BR",
      },
    ],
  };
  return `<script type="application/ld+json">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>`;
}

function withMetadata(html: string, pathname: string) {
  const metadata = getSeoMetadata(pathname);
  const canonical = `${SEO_ORIGIN}${metadata.path}`;
  const indexable = metadata.robots.startsWith("index");
  const removeTags = /<meta\s+(?:name|property)="(?:description|keywords|robots|og:[^"]+|twitter:[^"]+)"[^>]*\/?\s*>/gi;
  const tags = [
    `<meta name="description" content="${escapeAttribute(metadata.description)}" />`,
    `<meta name="keywords" content="${escapeAttribute(metadata.keywords)}" />`,
    `<meta name="robots" content="${escapeAttribute(metadata.robots)}" />`,
    indexable ? `<link rel="canonical" href="${escapeAttribute(canonical)}" />` : "",
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="OBME — Olimpíada Brasileira de Matemática e Exatas" />`,
    `<meta property="og:title" content="${escapeAttribute(metadata.title)}" />`,
    `<meta property="og:description" content="${escapeAttribute(metadata.description)}" />`,
    indexable ? `<meta property="og:url" content="${escapeAttribute(canonical)}" />` : "",
    `<meta property="og:image" content="${SEO_ORIGIN}/assets/obme-logo.jpg" />`,
    `<meta property="og:image:alt" content="Logo da Olimpíada Brasileira de Matemática e Exatas — OBME" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<meta name="twitter:title" content="${escapeAttribute(metadata.title)}" />`,
    `<meta name="twitter:description" content="${escapeAttribute(metadata.description)}" />`,
    `<meta name="twitter:image" content="${SEO_ORIGIN}/assets/obme-logo.jpg" />`,
  ].join("\n    ");
  let result = html.replace(removeTags, "");
  result = result.replace(/<link\s+rel="canonical"[^>]*\/?\s*>/gi, "");
  result = result.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeAttribute(metadata.title)}</title>`);
  result = result.replace("</head>", `    ${tags}\n    ${jsonLd(pathname)}\n  </head>`);
  return result;
}

try {
  const { default: App } = await vite.ssrLoadModule("/src/App.tsx");
  for (const pathname of SEO_PRERENDER_PATHS) {
    const markup = renderToStaticMarkup(React.createElement(App, { initialPath: pathname }));
    const html = withMetadata(baseHtml, pathname).replace('<div id="root"></div>', `<div id="root">${markup}</div>`);
    const relative = pathname === "/" ? "index.html" : path.join(pathname.slice(1), "index.html");
    const destination = path.join(outputRoot, relative);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, html, "utf8");
  }

  const notFoundPath = "/404";
  const notFoundMarkup = renderToStaticMarkup(React.createElement(App, { initialPath: notFoundPath }));
  const notFoundHtml = withMetadata(baseHtml, notFoundPath)
    .replace('<div id="root"></div>', `<div id="root">${notFoundMarkup}</div>`);
  await writeFile(path.join(outputRoot, "404.html"), notFoundHtml, "utf8");

  const today = new Date().toISOString().slice(0, 10);
  const sitemap = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...SEO_PRERENDER_PATHS.map((route) => `  <url><loc>${SEO_ORIGIN}${route}</loc><lastmod>${today}</lastmod></url>`),
    "</urlset>",
  ].join("\n");
  await writeFile(path.join(outputRoot, "sitemap.xml"), `${sitemap}\n`, "utf8");
  await writeFile(path.join(outputRoot, "robots.txt"), [
    "User-agent: *",
    "Allow: /",
    "Disallow: /api/",
    "Disallow: /admin",
    "Disallow: /login",
    "Disallow: /obme/prova/",
    `Sitemap: ${SEO_ORIGIN}/sitemap.xml`,
    "",
  ].join("\n"), "utf8");
  console.log(`Pré-renderizadas ${SEO_PRERENDER_PATHS.length} páginas públicas de SEO.`);
} finally {
  await vite.close();
}
