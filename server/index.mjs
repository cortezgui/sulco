import path from 'node:path';
import { openDb, ROOT, getMeta } from './db.mjs';
import { createApp } from './app.mjs';

const PORT = Number(process.env.PORT) || 8787;
const DB_PATH = process.env.SULCO_DB_PATH || path.join(ROOT, 'database', 'sulco.db');

const db = openDb(DB_PATH);

// Banner de diagnóstico: banco vazio? Avisa sem derrubar o servidor.
const albumCount = Number(db.prepare('SELECT COUNT(*) AS c FROM albums').get().c || 0);
if (albumCount === 0) {
  console.warn('[Sulco] Banco sem álbuns. Rode "npm run db:reset" para importar o catálogo e o seed de demonstração.');
}
if (!getMeta(db, 'catalog_imported_at')) {
  console.warn('[Sulco] Nenhuma importação de catálogo registrada em meta. Rode "npm run catalog:import".');
}

const app = createApp(db);
const server = app.listen(PORT, () => {
  console.log(`[Sulco] API + site em http://localhost:${PORT}`);
  console.log(`[Sulco] Banco: ${DB_PATH}`);
});
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`[Sulco] A porta ${PORT} já está em uso. Defina PORT no .env ou encerre o processo existente.`);
  } else {
    console.error('[Sulco] Falha ao iniciar servidor:', error);
  }
  process.exitCode = 1;
});

function shutdown() {
  server.close(() => {
    try {
      db.close();
    } catch {
      /* noop */
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
