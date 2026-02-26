import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3001),
  CLIENT_ORIGIN: z.string().default("http://localhost:5173"),
  SESSION_SECRET: z.string().min(16).default("dev_only_change_me_please"),

  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  GOOGLE_CALLBACK_URL: z
    .string()
    .default("http://localhost:3001/auth/google/callback"),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(input: Record<string, unknown>): Env {
  const normalizedInput = {
    ...input,
    GOOGLE_CLIENT_ID: input.GOOGLE_CLIENT_ID ?? input.OAUTH_CLIENT_ID,
    GOOGLE_CLIENT_SECRET:
      input.GOOGLE_CLIENT_SECRET ?? input.OAUTH_CLIENT_SECRET,
    GOOGLE_CALLBACK_URL:
      input.GOOGLE_CALLBACK_URL ?? input.OAUTH_CALLBACK_URL,
  };

  return EnvSchema.parse(normalizedInput);
}

