import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { registerObmeRoutes } from "./obmeApi";
import { registerOAuthRoutes } from "./oauth";
import { publicPlatformScript } from "./publicConfig";
import { registerObmeExamRoutes } from "./obmeExamApi";
import { registerObmeDocumentRoutes } from "./obmeDocumentsApi";
import { registerObmePortalRoutes } from "./obmePortalApi";
import { isAdminPanelLocked } from "../../shared/obmeAdminAccess";

/** Build the shared HTTP application without binding a port. */
export function createApp() {
  const app = express();

  // Keep JSON/form limits conservative; PDF uploads use their route-specific raw parser.
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ limit: "1mb", extended: true }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });

  app.use("/api/obme/admin", (_req, res, next) => {
    if (isAdminPanelLocked()) return res.status(404).end();
    next();
  });

  registerOAuthRoutes(app);
  registerObmeDocumentRoutes(app);
  registerObmeRoutes(app);
  registerObmeExamRoutes(app);
  registerObmePortalRoutes(app);
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    }),
  );

  return app;
}
