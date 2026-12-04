import express from "express";
import { createApp } from "./app";
import { serveStatic } from "./static";

const app = express();
app.use(createApp());
serveStatic(app);

export default app;
