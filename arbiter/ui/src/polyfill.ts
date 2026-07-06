/**
 * Browser shims for the Node globals the Solana/Anchor stack expects. Imported
 * FIRST in main.tsx (before any SDK module) so `Buffer.from(...)` calls that run
 * at module-eval time in the SDK have a real Buffer available.
 */
import { Buffer } from "buffer";

const g = globalThis as unknown as {
  Buffer?: typeof Buffer;
  global?: typeof globalThis;
  process?: { env: Record<string, string | undefined> };
};

if (!g.Buffer) g.Buffer = Buffer;
if (!g.global) g.global = globalThis;
if (!g.process) g.process = { env: {} };
