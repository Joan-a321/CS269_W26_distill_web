import { z } from "zod";

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  CLIENT_ORIGIN: z.string().default("http://localhost:5173"),
  SESSION_SECRET: z.string().min(16).default("dev_only_change_me_please"),

  GITHUB_CLIENT_ID: z.string().min(1).optional(),
  GITHUB_CLIENT_SECRET: z.string().min(1).optional(),
  GITHUB_CALLBACK_URL: z
    .string()
    .default("http://localhost:3001/auth/github/callback"),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(input: Record<string, unknown>): Env {
  return EnvSchema.parse(input);
}

