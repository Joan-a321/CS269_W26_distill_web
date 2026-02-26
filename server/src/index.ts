import "dotenv/config";

import cors from "cors";
import express from "express";
import session from "express-session";
import passport from "passport";
import { z } from "zod";
import { mountAuthRoutes, configurePassport } from "./auth.js";
import { loadEnv } from "./config.js";
import { articleToMarkdown } from "./articleToMarkdown.js";

const env = loadEnv(process.env);

configurePassport(env);

const app = express();

app.set("trust proxy", 1);

app.use(
  cors({
    origin: env.CLIENT_ORIGIN,
    credentials: true,
  }),
);

app.use(express.json({ limit: "1mb" }));

app.use(
  session({
    name: "distill.sid",
    secret: env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: env.NODE_ENV === "production" ? "none" : "lax",
      secure: env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  }),
);

app.use(passport.initialize());
app.use(passport.session());

mountAuthRoutes(app, env);

app.get("/health", (_req, res) => res.json({ ok: true }));

function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  if (req.isAuthenticated?.() && req.user) return next();
  res.status(401).json({ error: "Unauthenticated" });
}

const ArticleRequestSchema = z.object({
  url: z
    .string()
    .url()
    .refine((u) => u.startsWith("http://") || u.startsWith("https://"), {
      message: "URL must start with http:// or https://",
    }),
});

app.post("/api/article-to-markdown", requireAuth, async (req, res, next) => {
  try {
    const { url } = ArticleRequestSchema.parse(req.body);
    const markdown = await articleToMarkdown(url);
    res.json({ markdown });
  } catch (err) {
    next(err);
  }
});

app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: "Invalid request", details: err.issues });
      return;
    }

    const message = err instanceof Error ? err.message : "Unknown error";
    res.status(500).json({ error: message });
  },
);

app.listen(env.PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`Server listening on http://localhost:${env.PORT}`);
});

