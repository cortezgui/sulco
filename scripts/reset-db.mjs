#!/usr/bin/env node
/**
 * Recria o banco SQLite do Sulco do zero:
 *   1. apaga database/sulco.db (e arquivos -wal/-shm/-journal);
 *   2. cria o esquema e importa data/albums.json (catálogo curado);
 *   3. grava data/catalog-report.json;
 *   4. popula os dados sociais sintéticos de demonstração (seed).
 *
 * Uso: node scripts/reset-db.mjs [--db=caminho.db] [--no-seed]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importCatalog, openCatalogDb } from './import-catalog.mjs';
import { DEMO_PASSWORD, seedSocial } from './seed-social.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const args = { seed: true };
  for (const raw of argv) {
    if (raw === '--no-seed') args.seed = false;
    else if (raw.startsWith('--db=')) args.db = raw.slice('--db='.length);
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const dbPath = args.db ? path.resolve(process.cwd(), args.db) : process.env.SULCO_DB_PATH || path.join(ROOT, 'database', 'sulco.db');
  const catalogPath = path.join(ROOT, 'data', 'albums.json');
  const reportPath = path.join(ROOT, 'data', 'catalog-report.json');

  if (!fs.existsSync(catalogPath)) {
    console.error(`Catálogo não encontrado: ${catalogPath}. Rode "npm run catalog:build" ou "node scripts/build-catalog.mjs".`);
    process.exit(1);
  }
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf-8'));

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const target = `${dbPath}${suffix}`;
    if (fs.existsSync(target)) fs.rmSync(target);
  }

  const db = openCatalogDb(dbPath);
  try {
    const result = importCatalog({ db, catalog, reportPath });
    if (!result.ok) {
      console.error('Importação do catálogo falhou:');
      for (const e of result.errors) console.error(`  ✗ ${e.slug}: ${e.message}`);
      for (const d of result.duplicates) console.error(`  ✗ duplicata: ${d.a} ↔ ${d.b} (${d.reasons.join('; ')})`);
      process.exit(1);
    }
    console.log(`Banco recriado em ${path.relative(ROOT, dbPath)}`);
    console.log(`  Catálogo: ${result.inserted} inseridos · ${result.updated} atualizados · ${result.unchanged} sem alteração (${catalog.length} álbuns)`);

    if (args.seed) {
      const seed = seedSocial(db, { force: true });
      const s = seed.stats;
      console.log(
        `  Seed social sintético: ${s.users} usuários · ${s.entries} audições (${s.reviews} resenhas) · ${s.favorites} favoritos · ${s.want} "quero ouvir" · ${s.lists} listas · ${s.follows} follows · ${s.entryLikes} curtidas em resenhas · ${s.listLikes} curtidas em listas`
      );
      if (seed.missingSlugs.length) console.log(`  Aviso: slugs do seed ausentes no catálogo: ${seed.missingSlugs.join(', ')}`);
      console.log(`  Conta demo: marina / ${DEMO_PASSWORD}`);
    } else {
      console.log('  Seed social ignorado (--no-seed).');
    }
  } finally {
    db.close();
  }
}

main();
