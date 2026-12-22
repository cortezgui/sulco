import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let loaded = false;

function parseLine(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  const eq = trimmed.indexOf('=');
  if (eq <= 0) return null;
  const key = trimmed.slice(0, eq).trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return null;
  let value = trimmed.slice(eq + 1).trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  return [key, value];
}

/**
 * Carrega variáveis de .env.local / .env para execução local (Node direto).
 * Nunca sobrescreve variáveis já presentes no ambiente e nunca imprime valores.
 */
export function loadEnv() {
  if (loaded) return;
  loaded = true;
  if (process.env.VERCEL) return;
  for (const name of ['.env.local', '.env']) {
    const file = path.join(ROOT, name);
    if (!fs.existsSync(file)) continue;
    let content;
    try {
      content = fs.readFileSync(file, 'utf-8');
    } catch {
      continue;
    }
    for (const line of content.split(/\r?\n/)) {
      const pair = parseLine(line);
      if (!pair) continue;
      const [key, value] = pair;
      if (process.env[key] === undefined) process.env[key] = value;
    }
  }
}

export { ROOT };
