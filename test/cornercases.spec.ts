import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import RBAC from '../src/index.js';

void describe('rbac', () => {
  void describe('hierarchical', () => {
    const rbac = new RBAC({
      roles: {
        user: {
          can: [
            {
              name: 'foo',
              operation: 'read',
              when: () => {
                return false;
              },
            },
          ],
        },
        admin: {
          can: [
            {
              name: 'foo',
              operation: 'read',
            },
          ],
          inherits: ['user'],
        },
        superadmin: {
          can: [],
          inherits: ['admin'],
        },
      },
    });
    void it('extend:overrrides', () => {
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read', {}), false);
      assert.deepStrictEqual(rbac.can('admin', 'foo', 'read', {}), true);
      assert.deepStrictEqual(rbac.can('superadmin', 'foo', 'read', {}), true);
    });
  });
});
