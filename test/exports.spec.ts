import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { name } from '../package.json';
import module, { RBAC } from '../src/index';

void describe(name, () => {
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
