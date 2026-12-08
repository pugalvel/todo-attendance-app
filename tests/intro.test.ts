import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

test('intro: every frame file referenced exists and the list has 20 frames', () => {
  const src = readFileSync(join(__dirname, '../src/ui/introFrames.ts'), 'utf8');
  const files = [...src.matchAll(/require\('\.\.\/\.\.\/(assets\/intro\/f\d+\.jpg)'\)/g)].map((m) => m[1]);
  assert.equal(files.length, 20);
  for (const f of files) assert.ok(existsSync(join(__dirname, '..', f)), `missing ${f}`);
});
