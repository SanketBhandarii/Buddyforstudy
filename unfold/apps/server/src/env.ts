// Local secrets come from apps/server/.env.local (git ignores it). This module must be imported before anything reads
// process.env. On Cloud Run there is no such file: the same names are set on the service.
// A worktree has no .env.local of its own, so LB_ENV_FILE can point at the one in the main checkout.
import fs from 'node:fs';
import path from 'node:path';

if (!process.env.VITEST) {
  const candidates = [process.env.LB_ENV_FILE, path.resolve(process.cwd(), '.env.local'), path.resolve(process.cwd(), 'apps/server/.env.local')];
  for (const file of candidates) {
    if (!file || !fs.existsSync(file)) continue;
    try { process.loadEnvFile(file); } catch (e: any) { console.warn(`[env] could not read ${file}: ${String(e?.message).slice(0, 80)}`); }
    break;
  }
}
