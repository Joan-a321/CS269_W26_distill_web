import passport from "passport";
import {
  Strategy as GoogleStrategy,
  type Profile as GoogleProfile,
} from "passport-google-oauth20";
import type { Express } from "express";
import type { Env } from "./config.js";
import { upsertUser } from "./db.js";

type GoogleDone = (error: Error | null, user?: Express.User | false) => void;

export function configurePassport(env: Env) {
  passport.serializeUser((user, done) => done(null, user));
  passport.deserializeUser((obj: Express.User, done) => done(null, obj));

  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    // Allow server to run without OAuth configured (API will still require auth).
    return;
  }

  passport.use(
    new GoogleStrategy(
      {
        clientID: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        callbackURL: env.GOOGLE_CALLBACK_URL,
      },
      (
        _accessToken: string,
        _refreshToken: string,
        profile: GoogleProfile,
        done: GoogleDone,
      ) => {
        const user: Express.User = {
          id: profile.id,
          provider: "google",
          displayName: profile.displayName ?? undefined,
          email: profile.emails?.[0]?.value,
          picture: profile.photos?.[0]?.value,
        };
        upsertUser(user)
          .then(() => done(null, user))
          .catch((error: unknown) => {
            done(error instanceof Error ? error : new Error("Failed to save user"));
          });
      },
    ),
  );
}

export function mountAuthRoutes(app: Express, env: Env) {
  app.get("/auth/me", (req, res) => {
    res.json({ user: req.user ?? null });
  });

  app.get("/auth/dev-login", (req, res, next) => {
    if (env.NODE_ENV === "production") {
      res.status(404).json({ error: "Not found" });
      return;
    }

    const devUser: Express.User = {
      id: "dev-user",
      provider: "google",
      displayName: "Dev User",
      email: "dev@example.com",
      picture: undefined,
    };

    req.login(devUser, (err) => {
      if (err) return next(err);
      upsertUser(devUser)
        .then(() => {
          res.redirect(env.CLIENT_ORIGIN);
        })
        .catch((error: unknown) => {
          next(error instanceof Error ? error : new Error("Failed to save user"));
        });
    });
  });

  app.post("/auth/logout", (req, res, next) => {
    req.logout((err) => {
      if (err) return next(err);
      req.session?.destroy(() => {
        res.json({ ok: true });
      });
    });
  });

  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    app.get("/auth/google", (_req, res) => {
      res
        .status(503)
        .json({ error: "OAuth not configured. Set GOOGLE_CLIENT_ID/SECRET." });
    });
    return;
  }

  app.get("/auth/google", passport.authenticate("google", { scope: ["profile", "email"] }));

  app.get(
    "/auth/google/callback",
    passport.authenticate("google", {
      failureRedirect: `${env.CLIENT_ORIGIN}/?error=oauth`,
    }),
    (_req, res) => res.redirect(env.CLIENT_ORIGIN),
  );
}
