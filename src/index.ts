import express from "express";
// @ts-ignore The ESM bundle is generated before Vercel type-checks this entrypoint.
import appBundle from "../dist/vercel-app.mjs";

const app = express();
app.use(appBundle);

export default app;
