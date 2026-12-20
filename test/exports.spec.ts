import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import pkg from '../package.json' with { type: 'json' };
import module, { RBAC } from '../src/index.js';

void describe(pkg.name, () => {
  void it('module exported', () => {
    assert.notStrictEqual(module, undefined);
  });

  void it('interface exported', () => {
    assert.strictEqual(typeof module.prototype.can, 'function');
    assert.strictEqual(typeof module.prototype.add, 'function');
    assert.strictEqual(typeof module.prototype.remove, 'function');
  });

  void it('named export is the default export', () => {
    assert.strictEqual(RBAC, module);
  });
});
