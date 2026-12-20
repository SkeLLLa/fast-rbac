import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import RBAC from '../src/index';

describe('inheritance', () => {
  describe('inherit-only role with wildcard (advisory)', () => {
    const roles = {
      user: { can: ['cat:create', 'dog:*'] },
      pro: { can: ['cat:update'], inherits: ['user'] },
      editor: { can: [], inherits: ['pro'] },
    };

    test('wildcard check through inherit-only role does not throw', () => {
      const rbac = new RBAC({ roles });
      assert.equal(rbac.can('editor', 'dog', 'read'), true);
      // memoized result is served on the second call
      assert.equal(rbac['_rulesCompiled']['editor:dog:read'], true);
      assert.equal(rbac.can('editor', 'dog', 'read'), true);
    });

    test('wildcard check without memoization', () => {
      const rbac = new RBAC({ roles, memoize: false });
      assert.equal(rbac.can('editor', 'dog', 'read'), true);
      assert.equal(rbac['_rulesCompiled']['editor:dog:read'], undefined);
    });

    test('controls', () => {
      const rbac = new RBAC({ roles });
      assert.equal(rbac.can('editor', 'cat', 'create'), true);
      assert.equal(rbac.can('editor', 'cat', 'update'), true);
      assert.equal(rbac.can('pro', 'dog', 'read'), true);
      assert.equal(rbac.can('user', 'cat', 'delete'), false);
      assert.equal(rbac.can('editor', 'cat', 'delete'), false);
      assert.equal(rbac.can('editor', 'bird', 'read'), false);
    });

    test('wildcard denial through inherit-only role is not memoized', () => {
      const rbac = new RBAC({ roles });
      assert.equal(rbac.can('editor', 'bird', 'read'), false);
      assert.equal(rbac['_rulesCompiled']['editor:bird:read'], undefined);
    });

    test('inherit-only role without `can` at all', () => {
      const rbac = new RBAC({
        roles: {
          user: { can: ['dog:*'] },
          editor: { inherits: ['user'] } as unknown as RBAC.RulesObject,
        },
      });
      assert.equal(rbac.can('editor', 'dog', 'read'), true);
      assert.equal(rbac.can('editor', 'cat', 'read'), false);
    });
  });

  describe('declaration order (advisory)', () => {
    test('README example order constructs and resolves parents', async () => {
      const rbac = new RBAC({
        roles: {
          user: {
            can: ['cat:create', 'dog:*', { name: 'foo', operation: 'read' }],
          },
          prouser: { can: ['cat:update'], inherits: ['user', 'reader'] },
          admin: { can: ['*'] },
          reader: { can: ['*:read'], inherits: ['anon'] },
          anon: {
            can: [
              {
                name: '*:read',
                when: (ctx: { color: string }) =>
                  Promise.resolve(ctx.color === 'red'),
              },
            ],
          },
        },
      });
      assert.equal(rbac.can('user', 'dog', 'read'), true);
      assert.equal(
        await rbac.can('anon', 'cat', 'read', { color: 'red' }),
        true
      );
      assert.equal(
        await rbac.can('anon', 'cat', 'read', { color: 'blue' }),
        false
      );
      // reader's own `*:read` overrides the conditional one from anon
      assert.equal(
        await rbac.can('reader', 'cat', 'read', { color: 'blue' }),
        true
      );
      // prouser gets parents defined after it
      assert.equal(rbac.can('prouser', 'bird', 'read'), true);
      assert.equal(rbac.can('prouser', 'dog', 'delete'), true);
      assert.equal(rbac.can('prouser', 'cat', 'update'), true);
      assert.equal(rbac.can('prouser', 'cat', 'delete'), false);
      assert.equal(rbac.can('admin', 'anything', 'delete'), true);
    });

    test('result does not depend on declaration order', () => {
      const parent = { can: ['doc:read', 'img:*'] };
      const child = { can: ['doc:update'], inherits: ['parent'] };
      const grandchild = { can: [], inherits: ['child'] };
      const orders = [
        { parent, child, grandchild },
        { grandchild, child, parent },
        { child, grandchild, parent },
      ];
      for (const roles of orders) {
        const rbac = new RBAC({ roles });
        assert.equal(rbac.can('grandchild', 'doc', 'read'), true);
        assert.equal(rbac.can('grandchild', 'doc', 'update'), true);
        assert.equal(rbac.can('grandchild', 'img', 'delete'), true);
        assert.equal(rbac.can('grandchild', 'doc', 'delete'), false);
        assert.equal(rbac.can('parent', 'doc', 'update'), false);
      }
    });

    test('own rules override inherited ones', async () => {
      const rbac = new RBAC({
        roles: {
          admin: { can: ['foo:read'], inherits: ['user'] },
          user: { can: [{ name: 'foo:read', when: () => false }] },
        },
      });
      assert.equal(await rbac.can('user', 'foo', 'read', {}), false);
      assert.equal(await rbac.can('admin', 'foo', 'read', {}), true);
    });
  });

  describe('malformed inheritance fails closed', () => {
    test('cycle does not throw and grants only declared rules', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['x:read'], inherits: ['b'] },
          b: { can: ['y:read'], inherits: ['a'] },
          c: { can: ['z:read'] },
        },
      });
      assert.equal(rbac.can('a', 'y', 'read'), true);
      assert.equal(rbac.can('b', 'x', 'read'), true);
      assert.equal(rbac.can('a', 'z', 'read'), false);
      assert.equal(rbac.can('b', 'z', 'read'), false);
      assert.equal(rbac.can('a', 'x', 'delete'), false);
    });

    test('longer cycle through an inherit-only role', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['x:*'], inherits: ['c'] },
          b: { can: [], inherits: ['a'] },
          c: { can: [], inherits: ['b'] },
        },
      });
      assert.equal(rbac.can('c', 'x', 'read'), true);
      assert.equal(rbac.can('b', 'x', 'read'), true);
      assert.equal(rbac.can('c', 'y', 'read'), false);
    });

    test('self inheritance is ignored', () => {
      const rbac = new RBAC({
        roles: { a: { can: ['x:read'], inherits: ['a'] } },
      });
      assert.equal(rbac.can('a', 'x', 'read'), true);
      assert.equal(rbac.can('a', 'x', 'write'), false);
    });

    test('unknown parent contributes nothing', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['x:read'], inherits: ['ghost'] },
          b: { can: [], inherits: ['ghost'] },
        },
      });
      assert.equal(rbac.can('a', 'x', 'read'), true);
      assert.equal(rbac.can('a', 'y', 'read'), false);
      assert.equal(rbac.can('b', 'x', 'read'), false);
    });

    test('non-array `inherits` is ignored, not iterated per character', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['secret:read'] },
          u: { can: ['x:read'], inherits: 'admin' as unknown as string[] },
        },
      });
      assert.equal(rbac.can('u', 'secret', 'read'), false);
      assert.equal(rbac.can('u', 'x', 'read'), true);
    });

    test('non-string entries in `inherits` are ignored', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['x:read'] },
          u: { can: [], inherits: [null, 1, 'a'] as unknown as string[] },
        },
      });
      assert.equal(rbac.can('u', 'x', 'read'), true);
    });
  });

  describe('changes after construction', () => {
    test('rules added to a parent are inherited', () => {
      const rbac = new RBAC({
        roles: {
          user: { can: ['foo:read'] },
          editor: { can: [], inherits: ['user'] },
        },
      });
      rbac.add('user', 'bar', '*');
      assert.equal(rbac.can('editor', 'bar', 'delete'), true);
    });

    test('rules added to a not yet defined parent are inherited', () => {
      const rbac = new RBAC({
        roles: { editor: { can: [], inherits: ['user'] } },
      });
      assert.equal(rbac.can('editor', 'foo', 'read'), false);
      rbac.add('user', 'foo', 'read');
      assert.equal(rbac.can('editor', 'foo', 'read'), true);
    });

    test('rules added to an inherit-only role', () => {
      const rbac = new RBAC({
        roles: {
          user: { can: ['foo:read'] },
          editor: { can: [], inherits: ['user'] },
        },
      });
      rbac.add('editor', 'bar', '*');
      assert.equal(rbac.can('editor', 'bar', 'write'), true);
      assert.equal(rbac.can('editor', 'foo', 'read'), true);
      assert.equal(rbac.can('user', 'bar', 'write'), false);
    });

    test('removing a parent revokes inherited rules', () => {
      const rbac = new RBAC({
        roles: {
          guest: { can: ['foo:read'] },
          user: { can: ['bar:read'], inherits: ['guest'] },
          editor: { can: [], inherits: ['user'] },
        },
      });
      assert.equal(rbac.can('editor', 'foo', 'read'), true);
      rbac.remove('guest');
      assert.equal(rbac.can('guest', 'foo', 'read'), false);
      assert.equal(rbac.can('user', 'foo', 'read'), false);
      assert.equal(rbac.can('editor', 'foo', 'read'), false);
      assert.equal(rbac.can('editor', 'bar', 'read'), true);
    });

    test('removing a role drops its inherited rules too', () => {
      const rbac = new RBAC({
        roles: {
          guest: { can: ['foo:read'] },
          user: { can: ['bar:read'], inherits: ['guest'] },
          editor: { can: [], inherits: ['guest'] },
        },
      });
      rbac.remove('user');
      assert.equal(rbac.can('user', 'foo', 'read'), false);
      assert.equal(rbac.can('user', 'bar', 'read'), false);
      rbac.remove('editor');
      assert.equal(rbac.can('editor', 'foo', 'read'), false);
      assert.equal(rbac.can('guest', 'foo', 'read'), true);
    });

    test('memoized inherited wildcard is dropped when the parent loses it', () => {
      const rbac = new RBAC({
        roles: {
          guest: { can: ['*:read'] },
          user: { can: ['bar:update'], inherits: ['guest'] },
          editor: { can: [], inherits: ['user'] },
        },
      });
      assert.equal(rbac.can('user', 'foo', 'read'), true);
      assert.equal(rbac.can('editor', 'foo', 'read'), true);
      rbac.remove('guest', '*', 'read');
      assert.equal(rbac.can('user', 'foo', 'read'), false);
      assert.equal(rbac.can('editor', 'foo', 'read'), false);
      assert.equal(rbac.can('user', 'bar', 'update'), true);
    });

    test('memoized wildcard is dropped when the role loses it', () => {
      const rbac = new RBAC({ roles: { user: { can: ['foo:*', 'bar:*'] } } });
      assert.equal(rbac.can('user', 'foo', 'read'), true);
      rbac.remove('user', 'foo');
      assert.equal(rbac.can('user', 'foo', 'read'), false);
      assert.equal(rbac.can('user', 'bar', 'read'), true);
    });
  });
});
