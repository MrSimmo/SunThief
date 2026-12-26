import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// There is no build step to catch a typo, so every script the site serves is parsed here.
test('every script in app/ parses', () => {
  const root = fileURLToPath(new URL('../../app/', import.meta.url));
  const files = [...readdirSync(join(root, 'src'), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => join(root, 'src', f)), join(root, 'sw.js'), join(root, 'precache.js')];
  assert.ok(files.length > 20);
  for (const f of files) assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }), f);
});
