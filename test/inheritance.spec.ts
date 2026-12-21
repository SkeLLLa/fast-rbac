import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import RBAC from '../src/index.js';

const deny = (): boolean => false;

void describe('inheritance', () => {
  void describe('inherit-only role with wildcard', () => {
    const roles = {
      user: { can: ['cat:create', 'dog:*'] },
      pro: { can: ['cat:update'], inherits: ['user'] },
      editor: { can: [], inherits: ['pro'] },
    };

    void it('wildcard check through inherit-only role does not throw', () => {
      const rbac = new RBAC({ roles });
      assert.deepStrictEqual(rbac.can('editor', 'dog', 'read'), true);
      // memoized result is served on the second call
      assert.deepStrictEqual(rbac['_rulesCompiled']['editor:dog:read'], true);
      assert.deepStrictEqual(rbac.can('editor', 'dog', 'read'), true);
    });

    void it('wildcard check without memoization', () => {
      const rbac = new RBAC({ roles, memoize: false });
      assert.deepStrictEqual(rbac.can('editor', 'dog', 'read'), true);
      assert.strictEqual(rbac['_rulesCompiled']['editor:dog:read'], undefined);
    });

    void it('controls', () => {
      const rbac = new RBAC({ roles });
      assert.deepStrictEqual(rbac.can('editor', 'cat', 'create'), true);
      assert.deepStrictEqual(rbac.can('editor', 'cat', 'update'), true);
      assert.deepStrictEqual(rbac.can('pro', 'dog', 'read'), true);
      assert.deepStrictEqual(rbac.can('user', 'cat', 'delete'), false);
      assert.deepStrictEqual(rbac.can('editor', 'cat', 'delete'), false);
      assert.deepStrictEqual(rbac.can('editor', 'bird', 'read'), false);
    });

    void it('wildcard denial through inherit-only role is not memoized', () => {
      const rbac = new RBAC({ roles });
      assert.deepStrictEqual(rbac.can('editor', 'bird', 'read'), false);
      assert.strictEqual(rbac['_rulesCompiled']['editor:bird:read'], undefined);
    });

    void it('inherit-only role without `can` at all', () => {
      const rbac = new RBAC({
        roles: {
          user: { can: ['dog:*'] },
          editor: { inherits: ['user'] } as unknown as RBAC.RulesObject,
        },
      });
      assert.deepStrictEqual(rbac.can('editor', 'dog', 'read'), true);
      assert.deepStrictEqual(rbac.can('editor', 'cat', 'read'), false);
    });
  });

  void describe('declaration order', () => {
    void it('README example order constructs and resolves parents', async () => {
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
      assert.deepStrictEqual(rbac.can('user', 'dog', 'read'), true);
      assert.deepStrictEqual(
        await rbac.can('anon', 'cat', 'read', { color: 'red' }),
        true,
      );
      assert.deepStrictEqual(
        await rbac.can('anon', 'cat', 'read', { color: 'blue' }),
        false,
      );
      // reader's own `*:read` overrides the conditional one from anon
      assert.deepStrictEqual(
        await rbac.can('reader', 'cat', 'read', { color: 'blue' }),
        true,
      );
      // prouser gets parents defined after it
      assert.deepStrictEqual(rbac.can('prouser', 'bird', 'read'), true);
      assert.deepStrictEqual(rbac.can('prouser', 'dog', 'delete'), true);
      assert.deepStrictEqual(rbac.can('prouser', 'cat', 'update'), true);
      assert.deepStrictEqual(rbac.can('prouser', 'cat', 'delete'), false);
      assert.deepStrictEqual(rbac.can('admin', 'anything', 'delete'), true);
    });

    void it('result does not depend on declaration order', () => {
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
        assert.deepStrictEqual(rbac.can('grandchild', 'doc', 'read'), true);
        assert.deepStrictEqual(rbac.can('grandchild', 'doc', 'update'), true);
        assert.deepStrictEqual(rbac.can('grandchild', 'img', 'delete'), true);
        assert.deepStrictEqual(rbac.can('grandchild', 'doc', 'delete'), false);
        assert.deepStrictEqual(rbac.can('parent', 'doc', 'update'), false);
      }
    });

    void it('own rules override inherited ones', async () => {
      const rbac = new RBAC({
        roles: {
          admin: { can: ['foo:read'], inherits: ['user'] },
          user: { can: [{ name: 'foo:read', when: () => false }] },
        },
      });
      assert.deepStrictEqual(await rbac.can('user', 'foo', 'read', {}), false);
      assert.deepStrictEqual(await rbac.can('admin', 'foo', 'read', {}), true);
    });
  });

  void describe('malformed inheritance fails closed', () => {
    void it('cycle is rejected with the roles in it', () => {
      const a = { can: ['x:read'], inherits: ['b', 'ext'] };
      const b = { can: ['y:read'], inherits: ['a'] };
      const ext = { can: ['e:read'] };
      assert.throws(
        () => new RBAC({ roles: { a, b, ext } }),
        new Error('Cyclic role inheritance between roles: "a", "b"'),
      );
      assert.throws(
        () => new RBAC({ roles: { ext, b, a } }),
        new Error('Cyclic role inheritance between roles: "b", "a"'),
      );
    });

    void it('longer cycle through inherit-only roles is rejected', () => {
      const roles = {
        a: { can: ['x:*'], inherits: ['c'] },
        b: { can: [], inherits: ['a'] },
        c: { can: [], inherits: ['b'] },
        top: { can: [], inherits: ['c'] },
      };
      // roles inheriting the cycle (top) are not listed
      assert.throws(
        () => new RBAC({ roles }),
        new Error('Cyclic role inheritance between roles: "a", "c", "b"'),
      );
    });

    void it('self inheritance is rejected', () => {
      assert.throws(
        () =>
          new RBAC({
            roles: {
              ok: { can: ['z:read'] },
              a: { can: ['x:read'], inherits: ['ok', 'a'] },
            },
          }),
        new Error('Cyclic role inheritance between roles: "a"'),
      );
    });

    void it('cycle check does not reject diamonds', () => {
      assert.doesNotThrow(
        () =>
          new RBAC({
            roles: {
              base: { can: ['x:read'] },
              left: { can: [], inherits: ['base'] },
              right: { can: [], inherits: ['base'] },
              child: { can: [], inherits: ['left', 'right', 'base'] },
            },
          }),
      );
    });

    void it('unknown parent contributes nothing', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['x:read'], inherits: ['ghost'] },
          b: { can: [], inherits: ['ghost'] },
        },
      });
      assert.deepStrictEqual(rbac.can('a', 'x', 'read'), true);
      assert.deepStrictEqual(rbac.can('a', 'y', 'read'), false);
      assert.deepStrictEqual(rbac.can('b', 'x', 'read'), false);
    });

    void it('non-array `inherits` is ignored, not iterated per character', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['secret:read'] },
          u: { can: ['x:read'], inherits: 'admin' as unknown as string[] },
        },
      });
      assert.deepStrictEqual(rbac.can('u', 'secret', 'read'), false);
      assert.deepStrictEqual(rbac.can('u', 'x', 'read'), true);
    });

    void it('empty `inherits` or only invalid entries', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['x:read'], inherits: [] },
          b: { can: ['y:read'], inherits: [null] as unknown as string[] },
        },
      });
      assert.deepStrictEqual(rbac.can('a', 'x', 'read'), true);
      assert.deepStrictEqual(rbac.can('b', 'y', 'read'), true);
      assert.strictEqual(rbac['_inherits']['a'], undefined);
      assert.strictEqual(rbac['_inherits']['b'], undefined);
    });

    void it('non-string entries in `inherits` are ignored', () => {
      const rbac = new RBAC({
        roles: {
          a: { can: ['x:read'] },
          u: { can: [], inherits: [null, 1, 'a'] as unknown as string[] },
        },
      });
      assert.deepStrictEqual(rbac.can('u', 'x', 'read'), true);
    });
  });

  void describe('changes after construction', () => {
    void it('rules added to a parent are inherited', () => {
      const rbac = new RBAC({
        roles: {
          user: { can: ['foo:read'] },
          editor: { can: [], inherits: ['user'] },
        },
      });
      rbac.add('user', 'bar', '*');
      assert.deepStrictEqual(rbac.can('editor', 'bar', 'delete'), true);
    });

    void it('rules added to a not yet defined parent are inherited', () => {
      const rbac = new RBAC({
        roles: { editor: { can: [], inherits: ['user'] } },
      });
      assert.deepStrictEqual(rbac.can('editor', 'foo', 'read'), false);
      rbac.add('user', 'foo', 'read');
      assert.deepStrictEqual(rbac.can('editor', 'foo', 'read'), true);
    });

    void it('rules added to an inherit-only role', () => {
      const rbac = new RBAC({
        roles: {
          user: { can: ['foo:read'] },
          editor: { can: [], inherits: ['user'] },
        },
      });
      rbac.add('editor', 'bar', '*');
      assert.deepStrictEqual(rbac.can('editor', 'bar', 'write'), true);
      assert.deepStrictEqual(rbac.can('editor', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac.can('user', 'bar', 'write'), false);
    });

    void it('removing a parent revokes inherited rules', () => {
      const rbac = new RBAC({
        roles: {
          guest: { can: ['foo:read'] },
          user: { can: ['bar:read'], inherits: ['guest'] },
          editor: { can: [], inherits: ['user'] },
        },
      });
      assert.deepStrictEqual(rbac.can('editor', 'foo', 'read'), true);
      rbac.remove('guest');
      assert.deepStrictEqual(rbac.can('guest', 'foo', 'read'), false);
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read'), false);
      assert.deepStrictEqual(rbac.can('editor', 'foo', 'read'), false);
      assert.deepStrictEqual(rbac.can('editor', 'bar', 'read'), true);
    });

    void it('removing a role keeps the rules it inherits', () => {
      const rbac = new RBAC({
        roles: {
          guest: { can: ['foo:read'] },
          user: { can: ['bar:read'], inherits: ['guest'] },
          editor: { can: [], inherits: ['guest'] },
        },
      });
      rbac.remove('user');
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac.can('user', 'bar', 'read'), false);
      rbac.remove('editor');
      assert.deepStrictEqual(rbac.can('editor', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac.can('guest', 'foo', 'read'), true);
    });

    void it('rules re-added to a removed parent are inherited', () => {
      const rbac = new RBAC({
        roles: {
          guest: { can: ['foo:read'] },
          user: { can: ['bar:read'], inherits: ['guest'] },
        },
      });
      rbac.remove('guest');
      rbac.add('guest', 'baz', 'read');
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read'), false);
      assert.deepStrictEqual(rbac.can('user', 'baz', 'read'), true);
    });

    void it('memoized inherited wildcard is dropped when the parent loses it', () => {
      const rbac = new RBAC({
        roles: {
          guest: { can: ['*:read'] },
          user: { can: ['bar:update'], inherits: ['guest'] },
          editor: { can: [], inherits: ['user'] },
        },
      });
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac.can('editor', 'foo', 'read'), true);
      rbac.remove('guest', '*', 'read');
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read'), false);
      assert.deepStrictEqual(rbac.can('editor', 'foo', 'read'), false);
      assert.deepStrictEqual(rbac.can('user', 'bar', 'update'), true);
    });

    void it('memoized wildcard is dropped when the role loses it', () => {
      const rbac = new RBAC({ roles: { user: { can: ['foo:*', 'bar:*'] } } });
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read'), true);
      rbac.remove('user', 'foo');
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read'), false);
      assert.deepStrictEqual(rbac.can('user', 'bar', 'read'), true);
    });
  });

  void describe('precedence (same as 2.0.1)', () => {
    void it('shared ancestor is merged once per path', async () => {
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
      assert.deepStrictEqual(await rbac.can('child', 'doc', 'read', {}), false);
      assert.deepStrictEqual(
        await rbac.can('flipped', 'doc', 'read', {}),
        true,
      );
      assert.deepStrictEqual(await rbac.can('left', 'doc', 'read', {}), true);
      assert.deepStrictEqual(await rbac.can('right', 'doc', 'read', {}), false);
    });

    void it('deep diamond graph compiles quickly', async () => {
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
      assert.ok(Date.now() - started < 1000);
      const top = `l${layers - 1}-a`;
      assert.deepStrictEqual(rbac.can(top, 'a', 'x'), true);
      assert.deepStrictEqual(rbac.can(top, 'b', 'x'), true);
      assert.deepStrictEqual(rbac.can(top, 'a1', 'read'), true);
      assert.deepStrictEqual(rbac.can(top, 'late', 'read'), true);
      assert.deepStrictEqual(rbac.can(top, 'c', 'x'), false);
      // l0-b is merged after l0-a, so its grant wins
      assert.deepStrictEqual(await rbac.can(top, 'doc', 'read', {}), true);
    });

    void it('later parents override earlier ones', async () => {
      const rbac = new RBAC({
        roles: {
          a: { can: [{ name: 'doc:read', when: deny }] },
          b: { can: ['doc:read'] },
          ab: { can: ['x:y'], inherits: ['a', 'b'] },
          ba: { can: ['x:y'], inherits: ['b', 'a'] },
          aba: { can: ['x:y'], inherits: ['a', 'b', 'a'] },
        },
      });
      assert.deepStrictEqual(await rbac.can('ab', 'doc', 'read', {}), true);
      assert.deepStrictEqual(await rbac.can('ba', 'doc', 'read', {}), false);
      // duplicates keep their first position
      assert.deepStrictEqual(await rbac.can('aba', 'doc', 'read', {}), true);
    });

    void it('integer-like parent names come first, in ascending order', async () => {
      const rbac = new RBAC({
        roles: {
          '1': { can: ['doc:read'] },
          '2': { can: [{ name: 'doc:read', when: deny }] },
          'child': { can: ['x:y'], inherits: ['2', '1'] },
        },
      });
      // parents are enumerated as ['1', '2'], so role 2 wins
      assert.deepStrictEqual(await rbac.can('child', 'doc', 'read', {}), false);
    });

    void it("names with `:` do not collide with other roles' rules", async () => {
      for (const order of ['own-first', 'own-last']) {
        const own = { can: [{ name: 'c', operation: 'd', when: deny }] };
        const p = { can: [{ name: 'b:c', operation: 'd' }] };
        const a = { can: ['z:z'], inherits: ['p'] };
        const roles: RBAC.Options['roles'] =
          order === 'own-first' ? { 'a:b': own, p, a } : { p, a, 'a:b': own };
        const rbac = new RBAC({ roles });
        // 'a' + 'b:c' + 'd' and 'a:b' + 'c' + 'd' used to share the key
        // a:b:c:d, so the own rule of 'a:b' overrode what 'a' inherits.
        assert.deepStrictEqual(await rbac.can('a', 'b:c', 'd', {}), true);
        assert.deepStrictEqual(await rbac.can('a:b', 'c', 'd', {}), false);
      }
    });
  });
});
