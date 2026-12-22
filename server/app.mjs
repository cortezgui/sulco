import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './paths.mjs';
import { parseCookies, attachUser } from './auth.mjs';
import { createApiRouter } from './api.mjs';

const API_ONLY_NOTICE =
  '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Sulco — API</title><body style="font-family:system-ui;background:#12110f;color:#f3ede2;padding:48px;line-height:1.6"><h1>Sulco · API em execução</h1><p>Esta função serve apenas a API em <code>/api/*</code>. O frontend é servido como arquivos estáticos — na Vercel ele vem direto da CDN, e localmente por <code>npm run build</code> + <code>npm start</code>.</p><p>API: <code>/api/health</code> · <code>/api/albums</code> · <code>/api/landing</code></p></body></html>';

/**
 * Origens aceitas explicitamente em mutações (complemento ao check de mesmo host).
 * Em desenvolvimento o Vite proxya /api mudando o Host (changeOrigin), então o
 * Origin do navegador (localhost:5173) precisa estar na lista.
 */
function extraAllowedOrigins() {
  return (process.env.SULCO_ALLOWED_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

const UNSAFE_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

/**
 * Anti-CSRF (defesa em profundidade, além do cookie SameSite=Lax):
 * mutações só são aceitas sem Origin (clientes não-browser) ou com Origin do
 * mesmo host / origem autorizada. Bloqueia POST cross-site forjado mesmo em
 * navegadores antigos que não respeitam SameSite.
 */
function sameOriginGuard(req, res, next) {
  if (!UNSAFE_METHODS.has(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next(); // curl, scripts de teste, apps sem Origin
  const host = req.headers.host;
  try {
    const originHost = new URL(origin).host;
    if ((host && originHost === host) || extraAllowedOrigins().includes(origin)) return next();
  } catch {
    /* Origin malformado cai no bloqueio abaixo. */
  }
  return res.status(403).json({ error: 'Origem não autorizada para esta operação.' });
}

function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' https://cdn-images.dzcdn.net https://*.supabase.co data:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self'; connect-src 'self'; media-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
  );
  // HSTS só faz sentido via HTTPS (produção); no dev local o header é inócuo.
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
}

/**
 * Cria a aplicação Express (API + estáticos quando disponíveis).
 *
 * Usada tanto pelo servidor local (server/index.mjs) quanto pela função
 * serverless da Vercel (api/index.mjs). O banco (PostgreSQL/Supabase) e o
 * Supabase Auth/Storage são acessados de forma lazy via variáveis de ambiente.
 *
 * @param {{ distDir?: string | null }} [options] Diretório de estáticos do build
 *   (padrão: <raiz>/dist quando existir; `null` força modo somente API).
 */
export function createApp(options = {}) {
  const distDir = options.distDir === undefined ? path.join(ROOT, 'dist') : options.distDir;
  const serveStatic = Boolean(distDir) && fs.existsSync(distDir);

  const app = express();
  app.disable('x-powered-by');
  // Na Vercel o tráfego passa por proxy: sem isso, req.ip seria sempre o
  // endereço interno da lambda (rate limiting não enxergaria clientes distintos).
  if (process.env.VERCEL) app.set('trust proxy', 1);
  app.use(express.json({ limit: '200kb' }));

  app.use(securityHeaders);
  app.use(parseCookies);
  app.use(attachUser());
  app.use('/api', sameOriginGuard);

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', createApiRouter());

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
    if (error?.isApiError) {
      return res.status(error.status || 400).json({ error: error.message, ...(error.extra ?? {}) });
    }
    if (error?.name === 'AuthServiceError') {
      return res.status(error.status || 400).json({ error: error.message, ...(error.code ? { code: error.code } : {}) });
    }
    if (error?.name === 'ConfigError' || error?.status === 503) {
      console.error('[Sulco] Serviço não configurado:', error?.message ?? error);
      return res.status(503).json({ error: 'Serviço temporariamente indisponível. Tente novamente em instantes.' });
    }
    console.error('[Sulco] Erro não tratado:', error?.message ?? error);
    if (req.path.startsWith('/api')) return res.status(500).json({ error: 'Erro interno do servidor.' });
    return res.status(500).type('text').send('Erro interno do servidor.');
  });

  return app;
}
