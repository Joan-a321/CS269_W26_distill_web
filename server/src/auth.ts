import passport from "passport";
import { Strategy as GitHubStrategy } from "passport-github2";
import type { Express } from "express";
import type { Env } from "./config.js";

export function configurePassport(env: Env) {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    // Allow server to run without OAuth configured (API will still require auth).
    return;
  }

  passport.use(
    new GitHubStrategy(
      {
        clientID: env.GITHUB_CLIENT_ID,
        clientSecret: env.GITHUB_CLIENT_SECRET,
        callbackURL: env.GITHUB_CALLBACK_URL,
      },
      (_accessToken, _refreshToken, profile, done) => {
        const user: Express.User = {
          id: profile.id,
          provider: "github",
          username: profile.username ?? undefined,
          displayName: profile.displayName ?? undefined,
          profileUrl: profile.profileUrl ?? undefined,
        };
        done(null, user);
      },
    ),
  );

  passport.serializeUser((user, done) => done(null, user));
  passport.deserializeUser((obj: Express.User, done) => done(null, obj));
}

export function mountAuthRoutes(app: Express, env: Env) {
  app.get("/auth/me", (req, res) => {
    res.json({ user: req.user ?? null });
  });

  app.post("/auth/logout", (req, res, next) => {
    req.logout((err) => {
      if (err) return next(err);
      req.session?.destroy(() => {
        res.json({ ok: true });
      });
    });
  });

  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    app.get("/auth/github", (_req, res) => {
      res
        .status(503)
        .json({ error: "OAuth not configured. Set GITHUB_CLIENT_ID/SECRET." });
    });
    return;
  }

  app.get("/auth/github", passport.authenticate("github", { scope: ["read:user", "user:email"] }));

  app.get(
    "/auth/github/callback",
    passport.authenticate("github", {
      failureRedirect: `${env.CLIENT_ORIGIN}/?error=oauth`,
    }),
    (_req, res) => res.redirect(env.CLIENT_ORIGIN),
  );
}

