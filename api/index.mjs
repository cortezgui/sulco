/**
 * Função serverless da Vercel — entrypoint único para toda a API (/api/*).
 *
 * Como o plano gratuito (Hobby) tem sistema de arquivos efêmero, o banco
 * SQLite vive em /tmp e é reconstruído a cada cold start a partir dos
 * arquivos versionados: database/schema.sql + data/albums.json (catálogo
 * curado) + seed social sintético (a conta demo `marina / sulco1234`
 * sempre funciona). Enquanto a instância permanece quente, dados criados
 * por usuários (cadastros, listas, audições) persistem; quando a função
 * é reciclada, tudo volta ao estado de demonstração.
 *
 * Os arquivos de dados entram no pacote da função via `includeFiles` no
 * vercel.json; as rotas /api/* chegam aqui por rewrite preservando o
 * caminho original.
 */
import fs from 'node:fs';
import path from 'node:path';
import { openDb, ROOT } from '../server/db.mjs';
import { createApp } from '../server/app.mjs';
import { importCatalog } from '../scripts/import-catalog.mjs';
import { seedSocial } from '../scripts/seed-social.mjs';

const DB_PATH =
  process.env.SULCO_DB_PATH || (process.env.VERCEL ? '/tmp/sulco.db' : path.join(ROOT, 'database', 'sulco.db'));

/** Reconstrói catálogo + seed de demonstração se o banco estiver vazio. */
function ensureData(db) {
  const albumCount = Number(db.prepare('SELECT COUNT(*) AS c FROM albums').get().c || 0);
  if (albumCount > 0) return;

  const catalogPath = path.join(ROOT, 'data', 'albums.json');
  if (!fs.existsSync(catalogPath)) {
    throw new Error(`Catálogo não encontrado em ${catalogPath}. Verifique o includeFiles do vercel.json.`);
  }
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf-8'));

  // Em serverless o diretório do projeto é somente leitura: o relatório vai para /tmp.
  const reportPath = process.env.VERCEL ? '/tmp/catalog-report.json' : null;
  const result = importCatalog({ db, catalog, reportPath });
  if (!result.ok) {
    const detail = result.errors.map((e) => `${e.slug}: ${e.message}`).join(' | ');
    const dup = result.duplicates.map((d) => `${d.a} ↔ ${d.b}`).join(' | ');
    throw new Error(`Importação do catálogo falhou${detail ? `: ${detail}` : ''}${dup ? ` · duplicatas: ${dup}` : ''}`);
  }

  const seed = seedSocial(db, { force: false });
  console.log(
    `[Sulco] Cold start: catálogo importado (${result.inserted} álbuns) · seed social (${seed.stats.users} usuários).`
  );
}

const db = openDb(DB_PATH);
ensureData(db);

export default createApp(db, { distDir: null });
