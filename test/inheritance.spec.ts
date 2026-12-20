import { describe, test, expect } from '@jest/globals';
import RBAC from '../src/index';

describe('inheritance', () => {
  describe('inherit-only role with wildcard', () => {
    const roles = {
      user: { can: ['cat:create', 'dog:*'] },
      pro: { can: ['cat:update'], inherits: ['user'] },
      editor: { can: [], inherits: ['pro'] },
    };

    test('wildcard check through inherit-only role does not throw', () => {
      const rbac = new RBAC({ roles });
      expect(rbac.can('editor', 'dog', 'read')).toEqual(true);
      // memoized result is served on the second call
      expect(rbac['_rulesCompiled']['editor:dog:read']).toEqual(true);
      expect(rbac.can('editor', 'dog', 'read')).toEqual(true);
    });

    test('wildcard check without memoization', () => {
      const rbac = new RBAC({ roles, memoize: false });
      expect(rbac.can('editor', 'dog', 'read')).toEqual(true);
      expect(rbac['_rulesCompiled']['editor:dog:read']).toBeUndefined();
    });

    test('controls', () => {
      const rbac = new RBAC({ roles });
      expect(rbac.can('editor', 'cat', 'create')).toEqual(true);
      expect(rbac.can('editor', 'cat', 'update')).toEqual(true);
      expect(rbac.can('pro', 'dog', 'read')).toEqual(true);
      expect(rbac.can('user', 'cat', 'delete')).toEqual(false);
      expect(rbac.can('editor', 'cat', 'delete')).toEqual(false);
      expect(rbac.can('editor', 'bird', 'read')).toEqual(false);
    });

    test('wildcard denial through inherit-only role is not memoized', () => {
      const rbac = new RBAC({ roles });
      expect(rbac.can('editor', 'bird', 'read')).toEqual(false);
      expect(rbac['_rulesCompiled']['editor:bird:read']).toBeUndefined();
    });

    test('inherit-only role without `can` at all', () => {
      const rbac = new RBAC({
        roles: {
          user: { can: ['dog:*'] },
          editor: { inherits: ['user'] } as unknown as RBAC.RulesObject,
        },
      });
      expect(rbac.can('editor', 'dog', 'read')).toEqual(true);
      expect(rbac.can('editor', 'cat', 'read')).toEqual(false);
    });
  });

  describe('declaration order', () => {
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
      expect(rbac.can('user', 'dog', 'read')).toEqual(true);
      expect(await rbac.can('anon', 'cat', 'read', { color: 'red' })).toEqual(
        true
      );
      expect(await rbac.can('anon', 'cat', 'read', { color: 'blue' })).toEqual(
        false
      );
      // reader's own `*:read` overrides the conditional one from anon
      expect(
        await rbac.can('reader', 'cat', 'read', { color: 'blue' })
      ).toEqual(true);
      // prouser gets parents defined after it
      expect(rbac.can('prouser', 'bird', 'read')).toEqual(true);
      expect(rbac.can('prouser', 'dog', 'delete')).toEqual(true);
      expect(rbac.can('prouser', 'cat', 'update')).toEqual(true);
      expect(rbac.can('prouser', 'cat', 'delete')).toEqual(false);
      expect(rbac.can('admin', 'anything', 'delete')).toEqual(true);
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
        expect(rbac.can('grandchild', 'doc', 'read')).toEqual(true);
        expect(rbac.can('grandchild', 'doc', 'update')).toEqual(true);
        expect(rbac.can('grandchild', 'img', 'delete')).toEqual(true);
        expect(rbac.can('grandchild', 'doc', 'delete')).toEqual(false);
        expect(rbac.can('parent', 'doc', 'update')).toEqual(false);
      }
    });

    test('own rules override inherited ones', async () => {
      const rbac = new RBAC({
        roles: {
          admin: { can: ['foo:read'], inherits: ['user'] },
          user: { can: [{ name: 'foo:read', when: () => false }] },
        },
      });
      expect(await rbac.can('user', 'foo', 'read', {})).toEqual(false);
      expect(await rbac.can('admin', 'foo', 'read', {})).toEqual(true);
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
      expect(rbac.can('a', 'y', 'read')).toEqual(true);
      expect(rbac.can('b', 'x', 'read')).toEqual(true);
      expect(rbac.can('a', 'z', 'read')).toEqual(false);
      expect(rbac.can('b', 'z', 'read')).toEqual(false);
      expect(rbac.can('a', 'x', 'delete')).toEqual(false);
    });

    test('longer cycle through an inherit-only role', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['x:*'], inherits: ['c'] },
          b: { can: [], inherits: ['a'] },
          c: { can: [], inherits: ['b'] },
        },
      });
      expect(rbac.can('c', 'x', 'read')).toEqual(true);
      expect(rbac.can('b', 'x', 'read')).toEqual(true);
      expect(rbac.can('c', 'y', 'read')).toEqual(false);
    });

    test('self inheritance is ignored', () => {
      const rbac = new RBAC({
        roles: { a: { can: ['x:read'], inherits: ['a'] } },
      });
      expect(rbac.can('a', 'x', 'read')).toEqual(true);
      expect(rbac.can('a', 'x', 'write')).toEqual(false);
    });

    test('unknown parent contributes nothing', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['x:read'], inherits: ['ghost'] },
          b: { can: [], inherits: ['ghost'] },
        },
      });
      expect(rbac.can('a', 'x', 'read')).toEqual(true);
      expect(rbac.can('a', 'y', 'read')).toEqual(false);
      expect(rbac.can('b', 'x', 'read')).toEqual(false);
    });

    test('non-array `inherits` is ignored, not iterated per character', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['secret:read'] },
          u: { can: ['x:read'], inherits: 'admin' as unknown as string[] },
        },
      });
      expect(rbac.can('u', 'secret', 'read')).toEqual(false);
      expect(rbac.can('u', 'x', 'read')).toEqual(true);
    });

    test('non-string entries in `inherits` are ignored', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['x:read'] },
          u: { can: [], inherits: [null, 1, 'a'] as unknown as string[] },
        },
      });
      expect(rbac.can('u', 'x', 'read')).toEqual(true);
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
      expect(rbac.can('editor', 'bar', 'delete')).toEqual(true);
    });

    test('rules added to a not yet defined parent are inherited', () => {
      const rbac = new RBAC({
        roles: { editor: { can: [], inherits: ['user'] } },
      });
      expect(rbac.can('editor', 'foo', 'read')).toEqual(false);
      rbac.add('user', 'foo', 'read');
      expect(rbac.can('editor', 'foo', 'read')).toEqual(true);
    });

    test('rules added to an inherit-only role', () => {
      const rbac = new RBAC({
        roles: {
          user: { can: ['foo:read'] },
          editor: { can: [], inherits: ['user'] },
        },
      });
      rbac.add('editor', 'bar', '*');
      expect(rbac.can('editor', 'bar', 'write')).toEqual(true);
      expect(rbac.can('editor', 'foo', 'read')).toEqual(true);
      expect(rbac.can('user', 'bar', 'write')).toEqual(false);
    });

    test('removing a parent revokes inherited rules', () => {
      const rbac = new RBAC({
        roles: {
          guest: { can: ['foo:read'] },
          user: { can: ['bar:read'], inherits: ['guest'] },
          editor: { can: [], inherits: ['user'] },
        },
      });
      expect(rbac.can('editor', 'foo', 'read')).toEqual(true);
      rbac.remove('guest');
      expect(rbac.can('guest', 'foo', 'read')).toEqual(false);
      expect(rbac.can('user', 'foo', 'read')).toEqual(false);
      expect(rbac.can('editor', 'foo', 'read')).toEqual(false);
      expect(rbac.can('editor', 'bar', 'read')).toEqual(true);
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
      expect(rbac.can('user', 'foo', 'read')).toEqual(false);
      expect(rbac.can('user', 'bar', 'read')).toEqual(false);
      rbac.remove('editor');
      expect(rbac.can('editor', 'foo', 'read')).toEqual(false);
      expect(rbac.can('guest', 'foo', 'read')).toEqual(true);
    });

    test('memoized inherited wildcard is dropped when the parent loses it', () => {
      const rbac = new RBAC({
        roles: {
          guest: { can: ['*:read'] },
          user: { can: ['bar:update'], inherits: ['guest'] },
          editor: { can: [], inherits: ['user'] },
        },
      });
      expect(rbac.can('user', 'foo', 'read')).toEqual(true);
      expect(rbac.can('editor', 'foo', 'read')).toEqual(true);
      rbac.remove('guest', '*', 'read');
      expect(rbac.can('user', 'foo', 'read')).toEqual(false);
      expect(rbac.can('editor', 'foo', 'read')).toEqual(false);
      expect(rbac.can('user', 'bar', 'update')).toEqual(true);
    });

    test('memoized wildcard is dropped when the role loses it', () => {
      const rbac = new RBAC({ roles: { user: { can: ['foo:*', 'bar:*'] } } });
      expect(rbac.can('user', 'foo', 'read')).toEqual(true);
      rbac.remove('user', 'foo');
      expect(rbac.can('user', 'foo', 'read')).toEqual(false);
      expect(rbac.can('user', 'bar', 'read')).toEqual(true);
    });
  });
});
