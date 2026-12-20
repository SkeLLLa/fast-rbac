import { describe, test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import RBAC from '../src/index';
import { flatten, mergeRoles } from '../src/utils';

const PROTO_KEYS = ['__proto__', 'constructor', 'prototype', 'hasOwnProperty'];

function assertNoPollution(): void {
  const probe = {} as Record<string, unknown>;
  for (const key of ['polluted', 'read', 'x', 'foo']) {
    assert.equal(probe[key], undefined, `Object.prototype.${key} polluted`);
    assert.equal(
      (Object as unknown as Record<string, unknown>)[key],
      undefined,
      `Object.${key} polluted`
    );
  }
}

describe('hardening', () => {
  afterEach(() => {
    for (const key of ['polluted', 'read', 'x', 'foo']) {
      delete (Object.prototype as unknown as Record<string, unknown>)[key];
      delete (Object as unknown as Record<string, unknown>)[key];
    }
  });

  describe('prototype pollution', () => {
    test('wildcard memoization with a `__proto__` resource', () => {
      const rbac = new RBAC({ roles: { admin: { can: ['*'] } } });
      assert.equal(rbac.can('admin', '__proto__', 'polluted'), true);
      assert.equal(rbac.can('admin', 'constructor', 'polluted'), true);
      assertNoPollution();
    });

    test('`add` with special role/resource names', () => {
      const rbac = new RBAC();
      rbac.add('__proto__', 'x', 'read');
      rbac.add('user', '__proto__', 'read');
      rbac.add('user', 'constructor', 'x');
      assertNoPollution();
      assert.equal(rbac.can('__proto__', 'x', 'read'), true);
      assert.equal(rbac.can('user', '__proto__', 'read'), true);
      assert.equal(rbac.can('user', 'constructor', 'x'), true);
      assert.equal(rbac.can('user', 'constructor', 'read'), false);
    });

    test('roles parsed from JSON with special names', () => {
      const roles = JSON.parse(
        '{"__proto__": {"can": ["foo:read"]},' +
          ' "user": {"can": ["__proto__:read"], "inherits": ["__proto__"]}}'
      ) as RBAC.Options['roles'];
      const rbac = new RBAC({ roles });
      assertNoPollution();
      assert.equal(rbac.can('__proto__', 'foo', 'read'), true);
      assert.equal(rbac.can('user', 'foo', 'read'), true);
      assert.equal(rbac.can('user', '__proto__', 'read'), true);
      assert.equal(rbac.can('user', 'bar', 'read'), false);
    });

    test('roles named like Object.prototype members are not implicitly defined', () => {
      const rbac = new RBAC({
        roles: { user: { can: ['foo:read'], inherits: PROTO_KEYS } },
      });
      for (const key of PROTO_KEYS) {
        assert.equal(rbac.can(key, 'foo', 'read'), false);
        assert.equal(rbac.can('user', key, 'read'), false);
      }
      assert.equal(rbac.can('user', 'foo', 'read'), true);
      assert.equal(rbac.can('user', 'foo', 'toString'), false);
    });

    test('mergeRoles keeps `__proto__` as own data', () => {
      const dst = mergeRoles(
        {},
        JSON.parse('{"__proto__": {"x": 1}, "a": 1}') as Record<string, unknown>
      );
      assert.equal(Object.getPrototypeOf(dst), Object.prototype);
      assert.deepEqual(Object.keys(dst), ['__proto__', 'a']);
      assert.equal((dst as Record<string, unknown>).x, undefined);
      assertNoPollution();
    });

    test('flatten keeps a top-level `__proto__` key', () => {
      const flat = flatten(
        JSON.parse('{"__proto__": 5, "a": {"b": 1}}') as Record<
          string,
          unknown
        >,
        ':'
      );
      assert.equal(Object.getPrototypeOf(flat), Object.prototype);
      assert.deepEqual(Object.keys(flat), ['__proto__', 'a:b']);
    });
  });

  describe('remove', () => {
    test('unknown role is a no-op', () => {
      const rbac = new RBAC({ roles: { user: { can: ['foo:read'] } } });
      assert.doesNotThrow(() => rbac.remove('nobody', 'foo', 'read'));
      assert.doesNotThrow(() => rbac.remove('nobody', 'foo'));
      assert.doesNotThrow(() => rbac.remove('nobody', '*', 'read'));
      assert.doesNotThrow(() => rbac.remove('nobody'));
      assert.equal(rbac.can('user', 'foo', 'read'), true);
    });

    test('unknown resource is a no-op', () => {
      const rbac = new RBAC({ roles: { user: { can: ['foo:read'] } } });
      assert.doesNotThrow(() => rbac.remove('user', 'bar', 'read'));
      assert.equal(rbac.can('user', 'foo', 'read'), true);
    });

    test('inherit-only role', () => {
      const rbac = new RBAC({
        roles: {
          user: { can: ['foo:read'] },
          editor: { can: [], inherits: ['user'] },
        },
      });
      assert.doesNotThrow(() => rbac.remove('editor', 'foo', 'read'));
      // inherited rules are not removed by removing a single own rule
      assert.equal(rbac.can('editor', 'foo', 'read'), true);
    });
  });

  describe('malformed role definitions fail closed', () => {
    test('null/undefined options and roles', () => {
      assert.doesNotThrow(() => new RBAC(undefined));
      assert.doesNotThrow(() => new RBAC(null as unknown as RBAC.Options));
      assert.doesNotThrow(
        () => new RBAC({ roles: null as unknown as RBAC.Options['roles'] })
      );
      assert.equal(new RBAC().can('user', 'foo', 'read'), false);
    });

    test('missing or invalid `can` and permission entries', () => {
      const rbac = new RBAC({
        roles: {
          a: null as unknown as RBAC.RulesObject,
          b: {} as RBAC.RulesObject,
          c: { can: 'foo:read' as unknown as string[] },
          d: {
            can: [
              null,
              42,
              {},
              { operation: 'read' },
              'ok:read',
            ] as unknown as string[],
          },
        },
      });
      assert.equal(rbac.can('a', 'foo', 'read'), false);
      assert.equal(rbac.can('b', 'foo', 'read'), false);
      assert.equal(rbac.can('c', 'foo', 'read'), false);
      assert.equal(rbac.can('d', 'ok', 'read'), true);
      assert.equal(rbac.can('d', 'undefined', 'read'), false);
      assert.equal(rbac.can('d', 'foo', 'read'), false);
    });

    test('non-function `when` denies instead of throwing', async () => {
      const rbac = new RBAC({
        roles: {
          user: {
            can: [
              {
                name: 'foo',
                operation: 'read',
                when: null as unknown as RBAC.WhenFn,
              },
              { name: 'bar:*', when: 'yes' as unknown as RBAC.WhenFn },
            ],
          },
        },
      });
      assert.equal(rbac.can('user', 'foo', 'read'), false);
      assert.equal(await rbac.can('user', 'foo', 'read', {}), false);
      assert.equal(rbac.can('user', 'bar', 'read'), false);
      assert.equal(await rbac.can('user', 'bar', 'read', {}), false);
    });

    test('`add` with a non-function `when` denies', async () => {
      const rbac = new RBAC();
      rbac.add('user', 'foo', 'read', null as unknown as RBAC.WhenFn);
      assert.equal(rbac.can('user', 'foo', 'read'), false);
      assert.equal(await rbac.can('user', 'foo', 'read', {}), false);
    });
  });

  describe('when conditions', () => {
    test('memoized wildcard keeps its condition', async () => {
      const rbac = new RBAC({
        roles: {
          owner: {
            can: [
              {
                name: 'doc:*',
                when: (ctx: { mine: boolean }) => Promise.resolve(ctx.mine),
              },
            ],
          },
          editor: { can: [], inherits: ['owner'] },
        },
      });
      assert.equal(
        await rbac.can('editor', 'doc', 'read', { mine: false }),
        false
      );
      assert.equal(
        typeof rbac['_rulesCompiled']['editor:doc:read'],
        'function'
      );
      assert.equal(
        await rbac.can('editor', 'doc', 'read', { mine: false }),
        false
      );
      assert.equal(
        await rbac.can('editor', 'doc', 'read', { mine: true }),
        true
      );
      // without context the condition is not evaluated (documented behavior)
      assert.equal(rbac.can('editor', 'doc', 'read'), true);
    });
  });
});
