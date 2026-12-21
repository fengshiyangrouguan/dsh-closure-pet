import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { computePeriod } from '../sidecars/closure_pet/period.js';
import { buildClientBundle } from '../sidecars/closure_pet/stage_injector.mjs';

test('client bundle is built and injectable', () => {
  assert.ok(existsSync(new URL('../client/client.js', import.meta.url)));
  const { code, hash } = buildClientBundle(1, 'http://127.0.0.1:1');
  assert.match(code, /__AGY_CLOSURE_BASE__/);
  assert.equal(hash.length, 16);
});
test('period is peak or valley', () => assert.ok(['peak', 'valley'].includes(computePeriod())));
