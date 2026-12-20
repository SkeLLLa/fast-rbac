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
    test('inheritance inside a cycle is ignored', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['x:read'], inherits: ['b', 'ext'] },
          b: { can: ['y:read'], inherits: ['a'] },
          ext: { can: ['e:read'] },
          c: { can: ['z:read'] },
          d: { can: [], inherits: ['a'] },
        },
      });
      expect(rbac.can('a', 'x', 'read')).toEqual(true);
      expect(rbac.can('b', 'y', 'read')).toEqual(true);
      expect(rbac.can('a', 'y', 'read')).toEqual(false);
      expect(rbac.can('b', 'x', 'read')).toEqual(false);
      expect(rbac.can('a', 'z', 'read')).toEqual(false);
      expect(rbac.can('b', 'z', 'read')).toEqual(false);
      expect(rbac.can('a', 'x', 'delete')).toEqual(false);
      // parents outside the cycle still apply
      expect(rbac.can('a', 'e', 'read')).toEqual(true);
      expect(rbac.can('b', 'e', 'read')).toEqual(false);
      // a role inheriting a cycle member gets that member's rules only
      expect(rbac.can('d', 'x', 'read')).toEqual(true);
      expect(rbac.can('d', 'e', 'read')).toEqual(true);
      expect(rbac.can('d', 'y', 'read')).toEqual(false);
    });

    test('cycle result does not depend on declaration order', () => {
      const a = { can: ['x:read'], inherits: ['b'] };
      const b = { can: ['y:read'], inherits: ['a'] };
      for (const roles of [
        { a, b },
        { b, a },
      ]) {
        const rbac = new RBAC({ roles });
        expect(rbac.can('a', 'y', 'read')).toEqual(false);
        expect(rbac.can('b', 'x', 'read')).toEqual(false);
      }
    });

    test('longer cycle through an inherit-only role', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['x:*'], inherits: ['c'] },
          b: { can: [], inherits: ['a'] },
          c: { can: [], inherits: ['b'] },
          top: { can: [], inherits: ['c'] },
        },
      });
      expect(rbac.can('a', 'x', 'read')).toEqual(true);
      expect(rbac.can('c', 'x', 'read')).toEqual(false);
      expect(rbac.can('b', 'x', 'read')).toEqual(false);
      expect(rbac.can('c', 'y', 'read')).toEqual(false);
      expect(rbac.can('top', 'x', 'read')).toEqual(false);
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

    test('empty `inherits` or only invalid entries', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['x:read'], inherits: [] },
          b: { can: ['y:read'], inherits: [null] as unknown as string[] },
        },
      });
      expect(rbac.can('a', 'x', 'read')).toEqual(true);
      expect(rbac.can('b', 'y', 'read')).toEqual(true);
      expect(rbac['_inherits']['a']).toBeUndefined();
      expect(rbac['_inherits']['b']).toBeUndefined();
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

    test('removing a role keeps the rules it inherits', () => {
      const rbac = new RBAC({
        roles: {
          guest: { can: ['foo:read'] },
          user: { can: ['bar:read'], inherits: ['guest'] },
          editor: { can: [], inherits: ['guest'] },
        },
      });
      rbac.remove('user');
      expect(rbac.can('user', 'foo', 'read')).toEqual(true);
      expect(rbac.can('user', 'bar', 'read')).toEqual(false);
      rbac.remove('editor');
      expect(rbac.can('editor', 'foo', 'read')).toEqual(true);
      expect(rbac.can('guest', 'foo', 'read')).toEqual(true);
    });

    test('rules re-added to a removed parent are inherited', () => {
      const rbac = new RBAC({
        roles: {
          guest: { can: ['foo:read'] },
          user: { can: ['bar:read'], inherits: ['guest'] },
        },
      });
      rbac.remove('guest');
      rbac.add('guest', 'baz', 'read');
      expect(rbac.can('user', 'foo', 'read')).toEqual(false);
      expect(rbac.can('user', 'baz', 'read')).toEqual(true);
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

  describe('precedence (same as 2.0.1)', () => {
    const deny = (): boolean => false;

    test('shared ancestor is merged once per path', async () => {
      const rbac = new RBAC({
        roles: {
          base: { can: [{ name: 'doc:read', when: deny }] },
          left: { can: ['doc:read'], inherits: ['base'] },
          right: { can: ['other:read'], inherits: ['base'] },
          child: { can: ['x:y'], inherits: ['left', 'right'] },
          flipped: { can: ['x:y'], inherits: ['right', 'left'] },
        },
      });
      // base is merged again after left (through right), so its rule wins
      expect(await rbac.can('child', 'doc', 'read', {})).toEqual(false);
      expect(await rbac.can('flipped', 'doc', 'read', {})).toEqual(true);
      expect(await rbac.can('left', 'doc', 'read', {})).toEqual(true);
      expect(await rbac.can('right', 'doc', 'read', {})).toEqual(false);
    });

    test('deep diamond graph compiles quickly', async () => {
      const layers = 30;
      const roles: RBAC.Options['roles'] = {
        'l0-a': { can: [{ name: 'doc:read', when: deny }, 'a:*'] },
        'l0-b': { can: ['doc:read', 'b:*'] },
      };
      for (let i = 1; i < layers; i++) {
        const below = [`l${i - 1}-a`, `l${i - 1}-b`];
        roles[`l${i}-a`] = { can: [`a${i}:read`], inherits: below };
        roles[`l${i}-b`] = { can: [], inherits: below };
      }
      const started = Date.now();
      const rbac = new RBAC({ roles });
      rbac.add('l0-b', 'late', 'read');
      expect(Date.now() - started).toBeLessThan(1000);
      const top = `l${layers - 1}-a`;
      expect(rbac.can(top, 'a', 'x')).toEqual(true);
      expect(rbac.can(top, 'b', 'x')).toEqual(true);
      expect(rbac.can(top, 'a1', 'read')).toEqual(true);
      expect(rbac.can(top, 'late', 'read')).toEqual(true);
      expect(rbac.can(top, 'c', 'x')).toEqual(false);
      // l0-b is merged after l0-a, so its grant wins
      expect(await rbac.can(top, 'doc', 'read', {})).toEqual(true);
    });

    test('later parents override earlier ones', async () => {
      const rbac = new RBAC({
        roles: {
          a: { can: [{ name: 'doc:read', when: deny }] },
          b: { can: ['doc:read'] },
          ab: { can: ['x:y'], inherits: ['a', 'b'] },
          ba: { can: ['x:y'], inherits: ['b', 'a'] },
          aba: { can: ['x:y'], inherits: ['a', 'b', 'a'] },
        },
      });
      expect(await rbac.can('ab', 'doc', 'read', {})).toEqual(true);
      expect(await rbac.can('ba', 'doc', 'read', {})).toEqual(false);
      // duplicates keep their first position
      expect(await rbac.can('aba', 'doc', 'read', {})).toEqual(true);
    });

    test('integer-like parent names come first, in ascending order', async () => {
      const rbac = new RBAC({
        roles: {
          '1': { can: ['doc:read'] },
          '2': { can: [{ name: 'doc:read', when: deny }] },
          'child': { can: ['x:y'], inherits: ['2', '1'] },
        },
      });
      // parents are enumerated as ['1', '2'], so role 2 wins
      expect(await rbac.can('child', 'doc', 'read', {})).toEqual(false);
    });

    test('own rules of all roles override inherited rules on key collision', async () => {
      for (const order of ['own-first', 'own-last']) {
        const own = { can: [{ name: 'c', operation: 'd', when: deny }] };
        const p = { can: [{ name: 'b:c', operation: 'd' }] };
        const a = { can: ['z:z'], inherits: ['p'] };
        const roles: RBAC.Options['roles'] =
          order === 'own-first' ? { 'a:b': own, p, a } : { p, a, 'a:b': own };
        const rbac = new RBAC({ roles });
        // 'a' + 'b:c' + 'd' and 'a:b' + 'c' + 'd' share the key a:b:c:d
        expect(await rbac.can('a', 'b:c', 'd', {})).toEqual(false);
      }
    });
  });
});
