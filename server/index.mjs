import { ROOT: _ROOT } from './paths.mjs';
import { createApp } from './app.mjs';
import { isDatabaseConfigured, pingDatabase, closePool } from './db.mjs';

const PORT = Number(process.env.PORT) || 8787;

const app = createApp();
const server = app.listen(PORT, () => {
  console.log(`[Sulco] API + site em http://localhost:${PORT}`);
  if (isDatabaseConfigured()) {
    pingDatabase()
      .then((ok) => console.log(`[Sulco] PostgreSQL: ${ok ? 'conectado' : 'sem resposta'}`))
      .catch((error) => console.warn('[Sulco] Falha ao conectar no PostgreSQL:', error?.message ?? error));
  } else {
    console.warn('[Sulco] SUPABASE_DB_URL ausente. Configure .env.local (veja .env.example e DEPLOYMENT.md).');
  }
});
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`[Sulco] A porta ${PORT} já está em uso. Defina PORT no .env.local ou encerre o processo existente.`);
  } else {
    console.error('[Sulco] Falha ao iniciar servidor:', error);
  }
  process.exitCode = 1;
});

function shutdown() {
  server.close(() => {
    closePool()
      .catch(() => {})
      .finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
