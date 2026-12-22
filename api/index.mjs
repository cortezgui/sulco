/**
 * Função serverless da Vercel — entrypoint único para toda a API (/api/*).
 *
 * Não há banco local nem seed em cold start: os dados vivem no PostgreSQL do
 * Supabase (SUPABASE_DB_URL), a autenticação no Supabase Auth e os avatares no
 * Storage. As conexões são criadas de forma lazy (pool pequeno, compatível com
 * o pooler de transação do Supabase) e reutilizadas enquanto a instância está
 * quente. As migrações SQL ficam em supabase/migrations/ e são aplicadas no
 * projeto Supabase (veja DEPLOYMENT.md).
 *
 * As rotas /api/* chegam aqui por rewrite preservando o caminho original.
 */
import { createApp } from '../server/app.mjs';

export default createApp({ distDir: null });
