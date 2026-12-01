import 'dotenv/config';
import { z } from 'zod';

const env = z
  .object({
    DATABASE_URL: z
      .string()
      .url()
      .default('postgres://integrateflow:local-demo@127.0.0.1:5432/integrateflow'),
    APP_PORT: z.coerce.number().int().min(0).max(65535).default(4173),
    SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
    PW_WORKERS: z.coerce.number().int().positive().default(4),
    PW_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  })
  .parse(process.env);

export const config = { ...env, baseURL: `http://127.0.0.1:${env.APP_PORT}` };
