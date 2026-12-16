import "server-only";

import { parseEnv } from "./env-schema";

// The only file allowed to read process.env.
export const env = parseEnv(process.env);
