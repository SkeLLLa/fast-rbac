import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import RBAC from '../src/index.js';

void describe('rule keys', () => {
  void it('a `:` in a resource does not grant another role', () => {
    const rbac = new RBAC();
    rbac.add('a', 'b:c', 'd');
    assert.strictEqual(rbac.can('a', 'b:c', 'd'), true);
    assert.strictEqual(rbac.can('a:b', 'c', 'd'), false);
    assert.strictEqual(rbac.can('a', 'b', 'c:d'), false);
  });

  void it('a `:` in a role or operation does not grant another tuple', () => {
    const rbac = new RBAC({
      roles: {
        'a:b': { can: [{ name: 'c', operation: 'd' }] },
        'x': { can: [{ name: 'y', operation: 'z:w' }] },
      },
    });
    assert.strictEqual(rbac.can('a:b', 'c', 'd'), true);
    assert.strictEqual(rbac.can('a', 'b:c', 'd'), false);
    assert.strictEqual(rbac.can('a', 'b', 'c:d'), false);
    assert.strictEqual(rbac.can('x', 'y', 'z:w'), true);
    assert.strictEqual(rbac.can('x', 'y:z', 'w'), false);
    assert.strictEqual(rbac.can('x:y', 'z', 'w'), false);
  });

  void it('memoized wildcard matches stay with their own tuple', () => {
    const rbac = new RBAC({
      roles: { a: { can: ['x:*'] }, ax: { can: [] } },
    });
    // memoized under role 'a', resource 'x', operation 'y:z'
    assert.strictEqual(rbac.can('a', 'x', 'y:z'), true);
    assert.strictEqual(rbac.can('a:x', 'y', 'z'), false);
    assert.strictEqual(rbac.can('a', 'x:y', 'z'), false);
  });

  void it('names with `\\` are escaped too', () => {
    const rbac = new RBAC();
    rbac.add('a\\', 'b', 'c');
    rbac.add('d', '\\:e', 'f');
    assert.strictEqual(rbac.can('a\\', 'b', 'c'), true);
    assert.strictEqual(rbac.can('a', '\\:b', 'c'), false);
    assert.strictEqual(rbac.can('a\\:b', 'c', ''), false);
    assert.strictEqual(rbac.can('d', '\\:e', 'f'), true);
    assert.strictEqual(rbac.can('d:\\', 'e', 'f'), false);
    assert.strictEqual(rbac.can('d', '\\', 'e:f'), false);
  });

  void it('wildcards still apply to names with `:`', () => {
    const rbac = new RBAC();
    rbac.add('a', 'b:c', '*');
    rbac.add('a', '*', 'r:w');
    assert.strictEqual(rbac.can('a', 'b:c', 'anything'), true);
    assert.strictEqual(rbac.can('a', 'other', 'r:w'), true);
    assert.strictEqual(rbac.can('a', 'b', 'c'), false);
    assert.strictEqual(rbac.can('a', 'other', 'r'), false);
  });

  void it('plain names keep their flat keys', () => {
    const rbac = new RBAC({ roles: { user: { can: ['foo:read'] } } });
    assert.strictEqual(rbac['_rulesCompiled']['user:foo:read'], true);
    rbac.add('a', 'b:c', 'd');
    assert.strictEqual(rbac['_rulesCompiled']['a:b\\:c:d'], true);
  });

  void it('omitted or non-string operation converts like before', () => {
    const rbac = new RBAC({ roles: { user: { can: ['foo:*', '1:2'] } } });
    assert.strictEqual(rbac.can('user', 'foo'), true);
    assert.strictEqual(rbac.can('user', 'bar'), false);
    assert.strictEqual(
      rbac.can('user', 1 as unknown as string, 2 as unknown as string),
      true,
    );
  });
});
