import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import RBAC from '../src/index.js';

void describe('permission objects', () => {
  void it('reads name, operation and when once each, in that order', async () => {
    const reads: Array<string> = [];
    let operationReads = 0;
    const permission = {
      get name(): string {
        reads.push('name');
        return 'doc:secret';
      },
      get operation(): string | undefined {
        reads.push('operation');
        // a value that changes between reads must not split the decision
        return operationReads++ === 0 ? 'read' : undefined;
      },
      get when(): RBAC.WhenFn | undefined {
        reads.push('when');
        return reads.filter((r) => r === 'when').length === 1
          ? (): boolean => false
          : undefined;
      },
    };
    const rbac = new RBAC({ roles: { user: { can: [permission] } } });
    assert.deepStrictEqual(reads, ['name', 'operation', 'when']);
    assert.strictEqual(rbac.can('user', 'doc:secret', 'read'), true);
    assert.strictEqual(await rbac.can('user', 'doc:secret', 'read', {}), false);
    assert.strictEqual(rbac.can('user', 'doc', 'secret'), false);
  });

  void it('empty or non-string explicit operation grants nothing', () => {
    const rbac = new RBAC({
      roles: {
        user: {
          can: [
            { name: 'doc:read', operation: '' },
            { name: 'img:read', operation: null as unknown as string },
            { name: 'vid:read', operation: 1 as unknown as string },
            'ok:read',
          ],
        },
      },
    });
    for (const resource of ['doc', 'img', 'vid', 'doc:read']) {
      assert.strictEqual(rbac.can('user', resource, 'read'), false);
      assert.strictEqual(rbac.can('user', resource, ''), false);
      assert.strictEqual(rbac.can('user', resource, '1'), false);
    }
    assert.strictEqual(rbac.can('user', 'ok', 'read'), true);
  });

  void it('omitted operation still splits the name', () => {
    const rbac = new RBAC({
      roles: { user: { can: [{ name: 'doc:read' }, { name: 'img' }] } },
    });
    assert.strictEqual(rbac.can('user', 'doc', 'read'), true);
    // historical meaning of `{ name: 'img' }`
    assert.strictEqual(rbac.can('user', 'img', 'undefined'), true);
    assert.strictEqual(rbac.can('user', 'img', 'read'), false);
  });
});
