import express, { type Express } from "express";
import fs from "node:fs";
import path from "node:path";

const knownSpaRoutes = new Set([
  "/",
  "/inscricao",
  "/obme/edital",
  "/privacidade",
  "/termos",
  "/gabaritos",
  "/login",
  "/admin",
  "/admin/obme/banca",
  "/admin/obme/gabaritos",
  "/admin/obme/documentos",
  "/admin/obme/inscricoes",
  "/admin/obme/resultados",
  "/admin/ptpivation/567890/inscricao",
  "/admin/usuarios",
  "/admin/configuracoes",
  "/admin/seguranca",
]);

function isKnownSpaRoute(pathname: string) {
  if (knownSpaRoutes.has(pathname)) return true;
  if (/^\/obme\/prova\/nivel\/[123]$/.test(pathname)) return true;
  if (/^\/obme\/[a-z0-9-]{1,120}\/(?:gabaritos\/)?[a-z0-9-]{1,120}$/.test(pathname)) return true;
  if (/^\/gabaritos\/ano\/\d{4}$/.test(pathname)) return true;
  if (/^\/gabaritos\/[A-Za-z0-9_-]{1,128}$/.test(pathname)) return true;
  return false;
}

export function serveStatic(app: Express) {
  const distPath = process.env.VERCEL
    ? path.resolve(process.cwd(), "dist", "public")
    : process.env.NODE_ENV === "development"
      ? path.resolve(import.meta.dirname, "../..", "dist", "public")
      : path.resolve(import.meta.dirname, "public");

  if (!fs.existsSync(distPath)) {
    console.error(`Could not find the build directory: ${distPath}, make sure to build the client first`);
  }

  // Keep Google's verification file byte-for-byte intact and bypass HTML enrichment.
  app.get("/googlec98fea1d2118266f.html", (_req, res) => {
    res.status(200);
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    return res.send("google-site-verification: googlec98fea1d2118266f.html");
  });

  app.use(express.static(distPath));

  // A crawler must receive an actual not-found status and a non-indexable error page.
  app.get("/404", (_req, res) => {
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.status(404).sendFile(path.resolve(distPath, "404.html"));
  });

  // Known routes that rely on client-side data get the SPA shell, but must not be
  // mistaken for the homepage in search results. Public SEO routes are served above
  // from their pre-rendered HTML files.
  app.use("*", (req, res) => {
    let pathname = "/";
    try {
      pathname = decodeURIComponent(new URL(req.originalUrl, "http://localhost").pathname)
        .replace(/\/+$/, "") || "/";
    } catch {
      pathname = "";
    }
    if (isKnownSpaRoute(pathname)) {
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
      return res.sendFile(path.resolve(distPath, "index.html"));
    }

    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    return res.status(404).sendFile(path.resolve(distPath, "404.html"));
  });
}
