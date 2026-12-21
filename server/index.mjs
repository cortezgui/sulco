import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { openDb, ROOT, getMeta } from './db.mjs';
import { parseCookies, attachUser } from './auth.mjs';
import { createApiRouter } from './api.mjs';

const PORT = Number(process.env.PORT) || 8787;
const DB_PATH = process.env.SULCO_DB_PATH || path.join(ROOT, 'database', 'sulco.db');
const DIST = path.join(ROOT, 'dist');

const db = openDb(DB_PATH);

// Banner de diagnóstico: banco vazio? Avisa sem derrubar o servidor.
const albumCount = Number(db.prepare('SELECT COUNT(*) AS c FROM albums').get().c || 0);
if (albumCount === 0) {
  console.warn('[Sulco] Banco sem álbuns. Rode "npm run db:reset" para importar o catálogo e o seed de demonstração.');
}
if (!getMeta(db, 'catalog_imported_at')) {
  console.warn('[Sulco] Nenhuma importação de catálogo registrada em meta. Rode "npm run catalog:import".');
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '200kb' }));

// Cabeçalhos básicos de segurança sem dependências externas.
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});

app.use(parseCookies);
app.use(attachUser(db));

app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use('/api', createApiRouter(db));

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'sulco' }));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

// Arquivos estáticos do build de produção (quando existir).
if (fs.existsSync(DIST)) {
  app.use(express.static(DIST, { index: false, maxAge: '1h' }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const indexPath = path.join(DIST, 'index.html');
    if (!fs.existsSync(indexPath)) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexPath);
  });
} else {
  app.get('/', (_req, res) => {
    res
      .status(200)
      .type('html')
      .send(
        '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Sulco — API</title><body style="font-family:system-ui;background:#12110f;color:#f3ede2;padding:48px;line-height:1.6"><h1>Sulco · API em execução</h1><p>O frontend ainda não foi compilado. Rode <code>npm run dev</code> (Vite em <code>http://localhost:5173</code>) ou <code>npm run build</code> para gerar o build de produção.</p><p>API: <code>/api/health</code> · <code>/api/albums</code> · <code>/api/landing</code></p></body></html>'
      );
  });
}

// Handler de erros.
app.use((error, req, res, _next) => {
  if (error?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON inválido no corpo da requisição.' });
  }
  if (error?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Corpo da requisição muito grande.' });
  }
  console.error('[Sulco] Erro não tratado:', error);
  if (req.path.startsWith('/api')) return res.status(500).json({ error: 'Erro interno do servidor.' });
  return res.status(500).type('text').send('Erro interno do servidor.');
});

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
