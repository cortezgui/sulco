import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './paths.mjs';
import { parseCookies, attachUser } from './auth.mjs';
import { createApiRouter } from './api.mjs';

const API_ONLY_NOTICE =
  '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Sulco — API</title><body style="font-family:system-ui;background:#12110f;color:#f3ede2;padding:48px;line-height:1.6"><h1>Sulco · API em execução</h1><p>Esta função serve apenas a API em <code>/api/*</code>. O frontend é servido como arquivos estáticos — na Vercel ele vem direto da CDN, e localmente por <code>npm run build</code> + <code>npm start</code>.</p><p>API: <code>/api/health</code> · <code>/api/albums</code> · <code>/api/landing</code></p></body></html>';

/**
 * Cria a aplicação Express (API + estáticos quando disponíveis).
 *
 * Usada tanto pelo servidor local (server/index.mjs) quanto pela função
 * serverless da Vercel (api/index.mjs).
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ distDir?: string | null }} [options] Diretório de estáticos do build
 *   (padrão: <raiz>/dist quando existir; `null` força modo somente API).
 */
export function createApp(db, options = {}) {
  const distDir = options.distDir === undefined ? path.join(ROOT, 'dist') : options.distDir;
  const serveStatic = Boolean(distDir) && fs.existsSync(distDir);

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
  if (serveStatic) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      const indexPath = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexPath)) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexPath);
    });
  } else {
    app.get('/', (_req, res) => {
      res.status(200).type('html').send(API_ONLY_NOTICE);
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

  return app;
}
