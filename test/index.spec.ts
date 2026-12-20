import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import RBAC from '../src/index.js';

void describe('rbac', () => {
  void describe('can', () => {
    const basic = new RBAC({
      roles: {
        guest: {
          can: ['foo:read'],
        },
        user: {
          can: [
            {
              name: 'foo:update',
            },
          ],
        },
        admin: {
          can: [
            {
              name: 'foo',
              operation: 'remove',
            },
          ],
        },
        superadmin: {
          can: [
            {
              name: 'foo',
              operation: 'create',
              when: (ctx: { userId: string; ownerId: string }) => {
                return Promise.resolve(ctx.userId === ctx.ownerId);
              },
            },
          ],
        },
      },
    });

    const wildcard = new RBAC({
      roles: {
        guest: {
          can: ['*:read'],
        },
        user: {
          can: ['foo:*'],
        },
        admin: {
          can: ['*'],
        },
      },
    });

    const wildcardNoMemo = new RBAC({
      roles: {
        user: {
          can: ['foo:*'],
        },
      },
      memoize: false,
    });

    const hierarchical = new RBAC({
      roles: {
        guest: {
          can: ['foo:read'],
        },
        anon: {
          can: [],
          inherits: ['guest'],
        },
        user: {
          can: [
            {
              name: 'foo:update',
            },
          ],
          inherits: ['guest'],
        },
        admin: {
          can: [
            {
              name: 'foo',
              operation: 'remove',
            },
          ],
          inherits: ['user'],
        },
        superadmin: {
          can: [
            {
              name: 'foo',
              operation: 'create',
              when: (ctx: { userId: string; ownerId: string }) => {
                return Promise.resolve(ctx.userId === ctx.ownerId);
              },
            },
          ],
          inherits: ['admin'],
        },
      },
    });

    void describe('basic', () => {
      void it('nonexist:can:false', () => {
        assert.deepStrictEqual(basic.can('somebody', 'foo', 'read'), false);
        assert.strictEqual(
          basic['_rulesCompiled']['somebody:foo:read'],
          undefined,
        );
      });
      void it('can:true', () => {
        assert.deepStrictEqual(basic.can('guest', 'foo', 'read'), true);
        assert.deepStrictEqual(basic['_rulesCompiled']['guest:foo:read'], true);
      });
      void it('can:false', () => {
        assert.deepStrictEqual(basic.can('guest', 'foo', 'update'), false);
        assert.strictEqual(
          basic['_rulesCompiled']['guest:foo:update'],
          undefined,
        );
      });
      void it('can:true', () => {
        assert.deepStrictEqual(basic.can('user', 'foo', 'update'), true);
        assert.deepStrictEqual(
          basic['_rulesCompiled']['user:foo:update'],
          true,
        );
      });
      void it('can:false', () => {
        assert.deepStrictEqual(basic.can('user', 'foo', 'remove'), false);
        assert.strictEqual(
          basic['_rulesCompiled']['user:foo:remove'],
          undefined,
        );
      });
      void it('can:true', () => {
        assert.deepStrictEqual(basic.can('admin', 'foo', 'remove'), true);
        assert.deepStrictEqual(
          basic['_rulesCompiled']['admin:foo:remove'],
          true,
        );
      });
      void it('can:false', () => {
        assert.deepStrictEqual(basic.can('admin', 'foo', 'create'), false);
        assert.strictEqual(
          basic['_rulesCompiled']['admin:foo:create'],
          undefined,
        );
      });
      void it('can:nowhen:true', () => {
        assert.deepStrictEqual(basic.can('superadmin', 'foo', 'create'), true);
        assert.notStrictEqual(
          basic['_rulesCompiled']['superadmin:foo:create'],
          undefined,
        );
      });
      void it('can:nowhen:false', () => {
        assert.deepStrictEqual(basic.can('superadmin', 'foo', 'read'), false);
        assert.strictEqual(
          basic['_rulesCompiled']['superadmin:foo:read'],
          undefined,
        );
      });
      void it('can:when:true', async () => {
        assert.deepStrictEqual(
          await basic.can('superadmin', 'foo', 'create', {
            userId: 1,
            ownerId: 1,
          }),
          true,
        );
        assert.notStrictEqual(
          basic['_rulesCompiled']['superadmin:foo:create'],
          undefined,
        );
      });
      void it('can:when:false', async () => {
        assert.deepStrictEqual(
          await basic.can('superadmin', 'foo', 'create', {
            userId: 1,
            ownerId: 2,
          }),
          false,
        );
        assert.notStrictEqual(
          basic['_rulesCompiled']['superadmin:foo:create'],
          undefined,
        );
      });
    });
    void describe('wildcard', () => {
      void it('can:true', () => {
        assert.deepStrictEqual(wildcard.can('guest', 'foo', 'read'), true);
        assert.deepStrictEqual(
          wildcard['_rulesCompiled']['guest:foo:read'],
          true,
        );
      });
      void it('can:false', () => {
        assert.deepStrictEqual(wildcard.can('guest', 'foo', 'update'), false);
        assert.strictEqual(
          wildcard['_rulesCompiled']['guest:foo:update'],
          undefined,
        );
      });
      void it('can:true', () => {
        assert.deepStrictEqual(wildcard.can('user', 'foo', 'read'), true);
        assert.deepStrictEqual(
          wildcard['_rulesCompiled']['user:foo:read'],
          true,
        );
      });
      void it('can:false', () => {
        assert.deepStrictEqual(wildcard.can('user', 'bar', 'update'), false);
        assert.strictEqual(
          wildcard['_rulesCompiled']['user:bar:update'],
          undefined,
        );
      });
      void it('can:true', () => {
        assert.deepStrictEqual(wildcard.can('admin', 'foo', 'read'), true);
        assert.deepStrictEqual(
          wildcard['_rulesCompiled']['admin:foo:read'],
          true,
        );
      });
      void it('can:noMemo:true', () => {
        assert.deepStrictEqual(wildcardNoMemo.can('user', 'foo', 'read'), true);
        assert.strictEqual(
          wildcardNoMemo['_rulesCompiled']['user:foo:read'],
          undefined,
        );
      });
    });
    void describe('hierarchical', () => {
      void it('can:nonexist:false', () => {
        assert.deepStrictEqual(
          hierarchical.can('somebody', 'foo', 'read'),
          false,
        );
        assert.strictEqual(
          hierarchical['_rulesCompiled']['somebody:foo:read'],
          undefined,
        );
      });
      void it('can:true', () => {
        assert.deepStrictEqual(hierarchical.can('guest', 'foo', 'read'), true);
        assert.deepStrictEqual(
          hierarchical['_rulesCompiled']['guest:foo:read'],
          true,
        );
      });
      void it('can:false', () => {
        assert.deepStrictEqual(
          hierarchical.can('guest', 'foo', 'update'),
          false,
        );
        assert.strictEqual(
          hierarchical['_rulesCompiled']['guest:foo:update'],
          undefined,
        );
      });
      void it('can:true', () => {
        assert.deepStrictEqual(hierarchical.can('anon', 'foo', 'read'), true);
        assert.deepStrictEqual(
          hierarchical['_rulesCompiled']['anon:foo:read'],
          true,
        );
      });
      void it('can:false', () => {
        assert.deepStrictEqual(
          hierarchical.can('anon', 'foo', 'update'),
          false,
        );
        assert.strictEqual(
          hierarchical['_rulesCompiled']['anon:foo:update'],
          undefined,
        );
      });
      void it('can:true', () => {
        assert.deepStrictEqual(hierarchical.can('user', 'foo', 'update'), true);
        assert.deepStrictEqual(hierarchical.can('user', 'foo', 'read'), true);
        assert.deepStrictEqual(
          hierarchical['_rulesCompiled']['user:foo:update'],
          true,
        );
        assert.deepStrictEqual(
          hierarchical['_rulesCompiled']['user:foo:read'],
          true,
        );
      });
      void it('can:false', () => {
        assert.deepStrictEqual(
          hierarchical.can('user', 'foo', 'remove'),
          false,
        );
        assert.strictEqual(
          hierarchical['_rulesCompiled']['user:foo:remove'],
          undefined,
        );
      });
      void it('can:true', () => {
        assert.deepStrictEqual(
          hierarchical.can('admin', 'foo', 'remove'),
          true,
        );
        assert.deepStrictEqual(hierarchical.can('admin', 'foo', 'read'), true);
        assert.deepStrictEqual(
          hierarchical.can('admin', 'foo', 'update'),
          true,
        );
        assert.deepStrictEqual(
          hierarchical['_rulesCompiled']['admin:foo:remove'],
          true,
        );
        assert.deepStrictEqual(
          hierarchical['_rulesCompiled']['admin:foo:read'],
          true,
        );
        assert.deepStrictEqual(
          hierarchical['_rulesCompiled']['admin:foo:update'],
          true,
        );
      });
      void it('can:false', () => {
        assert.deepStrictEqual(
          hierarchical.can('admin', 'foo', 'create'),
          false,
        );
        assert.strictEqual(
          hierarchical['_rulesCompiled']['admin:foo:create'],
          undefined,
        );
      });
      void it('can:nowhen:true', () => {
        assert.deepStrictEqual(
          hierarchical.can('superadmin', 'foo', 'create'),
          true,
        );
        assert.deepStrictEqual(
          hierarchical.can('superadmin', 'foo', 'remove'),
          true,
        );
        assert.deepStrictEqual(
          hierarchical.can('superadmin', 'foo', 'update'),
          true,
        );
        assert.deepStrictEqual(
          hierarchical.can('superadmin', 'foo', 'read'),
          true,
        );
        assert.notStrictEqual(
          hierarchical['_rulesCompiled']['superadmin:foo:create'],
          undefined,
        );
        assert.notStrictEqual(
          hierarchical['_rulesCompiled']['superadmin:foo:remove'],
          undefined,
        );
        assert.notStrictEqual(
          hierarchical['_rulesCompiled']['superadmin:foo:update'],
          undefined,
        );
        assert.notStrictEqual(
          hierarchical['_rulesCompiled']['superadmin:foo:read'],
          undefined,
        );
      });
      void it('can:nowhen:false', () => {
        assert.deepStrictEqual(
          hierarchical.can('superadmin', 'foo', 'restricted'),
          false,
        );
        assert.strictEqual(
          hierarchical['_rulesCompiled']['superadmin:foo:restricted'],
          undefined,
        );
      });
      void it('can:when:true', async () => {
        assert.deepStrictEqual(
          await hierarchical.can('superadmin', 'foo', 'create', {
            userId: 1,
            ownerId: 1,
          }),
          true,
        );
        assert.notStrictEqual(
          hierarchical['_rulesCompiled']['superadmin:foo:create'],
          undefined,
        );
      });
      void it('can:when:false', async () => {
        assert.deepStrictEqual(
          await hierarchical.can('superadmin', 'foo', 'create', {
            userId: 1,
            ownerId: 2,
          }),
          false,
        );
        assert.notStrictEqual(
          hierarchical['_rulesCompiled']['superadmin:foo:create'],
          undefined,
        );
      });
    });
  });

  void describe('add', () => {
    void it('basic:can:true', () => {
      const rbac = new RBAC();
      rbac.add('guest', 'foo', 'read');
      assert.deepStrictEqual(rbac.can('guest', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac['_rulesCompiled']['guest:foo:read'], true);
    });
    void it('wildcard:can:true', () => {
      const rbac = new RBAC();
      rbac.add('guest', 'foo', '*');
      assert.deepStrictEqual(rbac.can('guest', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac['_rulesCompiled']['guest:foo:read'], true);
    });
    void it('wildcard:can:true', () => {
      const rbac = new RBAC();
      rbac.add('guest', '*', 'read');
      assert.deepStrictEqual(rbac.can('guest', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac.can('guest', 'bar', 'read'), true);
      assert.deepStrictEqual(rbac['_rulesCompiled']['guest:foo:read'], true);
      assert.deepStrictEqual(rbac['_rulesCompiled']['guest:bar:read'], true);
    });
    void it('hierarchical:can:true', () => {
      const rbac = new RBAC({
        roles: {
          guest: {
            can: ['foo:read'],
          },
          user: {
            can: ['foo:update'],
            inherits: ['guest'],
          },
          admin: {
            can: ['foo:remove'],
            inherits: ['user'],
          },
        },
      });
      rbac.add('guest', 'foo', 'remove');
      rbac.add('user', 'foo', 'create', (ctx: { a: number; b: number }) => {
        return ctx.a === ctx.b;
      });

      assert.deepStrictEqual(rbac.can('guest', 'foo', 'remove'), true);
      assert.deepStrictEqual(rbac['_rulesCompiled']['guest:foo:remove'], true);
      assert.deepStrictEqual(rbac.can('user', 'foo', 'remove'), true);
      assert.deepStrictEqual(rbac['_rulesCompiled']['user:foo:remove'], true);
      assert.deepStrictEqual(rbac.can('admin', 'foo', 'create'), true);
      assert.notStrictEqual(
        rbac['_rulesCompiled']['admin:foo:create'],
        undefined,
      );
      assert.deepStrictEqual(
        rbac.can('admin', 'foo', 'create', { a: 1, b: 1 }),
        true,
      );
      assert.deepStrictEqual(
        rbac.can('admin', 'foo', 'create', { a: 1, b: 2 }),
        false,
      );
    });
  });
  void describe('remove', () => {
    void it('basic:can:false', () => {
      const rbac = new RBAC({
        roles: {
          guest: {
            can: ['foo:read'],
          },
        },
      });
      assert.deepStrictEqual(rbac.can('guest', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac['_rulesCompiled']['guest:foo:read'], true);
      rbac.remove('guest', 'foo', 'read');
      assert.deepStrictEqual(rbac.can('guest', 'foo', 'read'), false);
      assert.strictEqual(rbac['_rulesCompiled']['guest:foo:read'], undefined);
    });
    void it('wildcard:can:false', () => {
      const rbac = new RBAC({
        roles: {
          guest: {
            can: ['foo:read'],
          },
        },
      });
      assert.deepStrictEqual(rbac.can('guest', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac['_rulesCompiled']['guest:foo:read'], true);
      rbac.remove('guest', 'foo');
      assert.deepStrictEqual(rbac.can('guest', 'foo', 'read'), false);
      assert.strictEqual(rbac['_rulesCompiled']['guest:foo:read'], undefined);
    });
    void it('wldcard:can:false', () => {
      const rbac = new RBAC({
        roles: {
          guest: {
            can: ['foo:read'],
          },
        },
      });
      assert.deepStrictEqual(rbac.can('guest', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac['_rulesCompiled']['guest:foo:read'], true);
      rbac.remove('guest');
      assert.deepStrictEqual(rbac.can('guest', 'foo', 'read'), false);
      assert.strictEqual(rbac['_rulesCompiled']['guest:foo:read'], undefined);
    });
    void it('wldcard:can:false', () => {
      const rbac = new RBAC({
        roles: {
          guest: {
            can: ['foo:read'],
          },
        },
      });
      assert.deepStrictEqual(rbac.can('guest', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac['_rulesCompiled']['guest:foo:read'], true);
      rbac.remove('guest', '*', 'read');
      assert.deepStrictEqual(rbac.can('guest', 'foo', 'read'), false);
      assert.strictEqual(rbac['_rulesCompiled']['guest:foo:read'], undefined);
    });
    void it('wldcard:can:false', () => {
      const rbac = new RBAC({
        roles: {
          guest: {
            can: ['*:read'],
          },
        },
      });
      assert.deepStrictEqual(rbac.can('guest', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac['_rulesCompiled']['guest:foo:read'], true);
      rbac.remove('guest', '*', 'read');
      assert.deepStrictEqual(rbac.can('guest', 'foo', 'read'), false);
      assert.strictEqual(rbac['_rulesCompiled']['guest:foo:read'], undefined);
    });
    void it('hierarchical:can:false', () => {
      const rbac = new RBAC({
        roles: {
          guest: {
            can: ['foo:read'],
          },
          user: {
            can: ['foo:update'],
            inherits: ['guest'],
          },
        },
      });
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac['_rulesCompiled']['user:foo:read'], true);
      rbac.remove('guest', 'foo', 'read');
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read'), false);
      assert.strictEqual(rbac['_rulesCompiled']['user:foo:read'], undefined);
    });
  });
});
