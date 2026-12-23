import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import '../server/db.mjs';

test('parser timestamptz do pg aceita offsets curtos devolvidos pelo PostgreSQL', () => {
  const parse = pg.types.getTypeParser(1184);
  assert.equal(parse('2026-12-21 00:00:00+00'), '2026-12-21T00:00:00.000Z');
  assert.equal(parse('2026-12-21 00:00:00+00:00'), '2026-12-21T00:00:00.000Z');
  assert.equal(parse('2026-12-20 21:00:00-03'), '2026-12-21T00:00:00.000Z');
  assert.equal(parse('2026-12-21 05:30:00+05:30'), '2026-12-21T00:00:00.000Z');
  assert.equal(parse('2026-12-21 00:00:00.123456+00'), '2026-12-21T00:00:00.123Z');
});

test('parser timestamp sem fuso do pg assume UTC', () => {
  const parse = pg.types.getTypeParser(1114);
  assert.equal(parse('2026-12-21 00:00:00'), '2026-12-21T00:00:00.000Z');
});
