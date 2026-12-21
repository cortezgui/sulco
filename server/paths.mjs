import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * Resolve a raiz do projeto de forma robusta.
 *
 * Localmente, `__dirname/../..` funciona, mas em ambiente serverless (Vercel)
 * o código é empacotado e `import.meta.url` aponta para o bundle — por isso
 * procuramos a raiz pelos arquivos marcadores (data/albums.json e
 * database/schema.sql), primeiro no cwd (raiz da função na Vercel), depois
 * ao redor/abaixo deste arquivo.
 */
function isProjectRoot(dir) {
  if (!dir) return false;
  try {
    return (
      fs.existsSync(path.join(dir, 'data', 'albums.json')) &&
      fs.existsSync(path.join(dir, 'database', 'schema.sql'))
    );
  } catch {
    return false;
  }
}

function resolveProjectRoot() {
  const candidates = [
    process.env.SULCO_ROOT,
    process.cwd(),
    here,
    path.resolve(here, '..'),
    path.resolve(here, '..', '..'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (isProjectRoot(candidate)) return candidate;
  }
  for (const start of [process.cwd(), here]) {
    let current = path.resolve(start);
    for (let i = 0; i < 8; i += 1) {
      if (isProjectRoot(current)) return current;
      const parent = path.dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }
  throw new Error(
    'Sulco: raiz do projeto não encontrada (esperava data/albums.json e database/schema.sql). Defina SULCO_ROOT.'
  );
}

export const ROOT = resolveProjectRoot();
