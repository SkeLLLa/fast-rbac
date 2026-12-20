import { transformSync } from 'esbuild';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';

import RBAC from '../src/index.js';
import * as utils from '../src/utils.js';
import { flatten, mergeRoles } from '../src/utils.js';

type Utils = typeof utils;

const UTILS_SOURCE = readFileSync(
  join(import.meta.dirname, '../src/utils.ts'),
  'utf8',
);

/**
 * src/utils.ts down-leveled to ES2015, where object spread would need a
 * helper (`Object.assign` in some compilers). TypeScript 7 has no JS API, so
 * esbuild (the transpiler tsx uses) does the down-leveling.
 */
function loadUtilsEs2015(): { code: string; module: Utils } {
  const { code } = transformSync(UTILS_SOURCE, {
    loader: 'ts',
    target: 'es2015',
    format: 'cjs',
  });
  const file = join(mkdtempSync(join(tmpdir(), 'fast-rbac-')), 'utils.js');
  writeFileSync(file, code);
  return { code, module: createRequire(import.meta.url)(file) as Utils };
}

const PROTO_KEYS = ['__proto__', 'constructor', 'prototype', 'hasOwnProperty'];

function assertPrototypesIntact(): void {
  const probe = {} as Record<string, unknown>;
  for (const key of ['injected', 'read', 'x', 'foo']) {
    assert.strictEqual(probe[key], undefined);
    assert.strictEqual(
      (Object as unknown as Record<string, unknown>)[key],
      undefined,
    );
  }
}

void describe('hardening', () => {
  afterEach(() => {
    for (const key of ['injected', 'read', 'x', 'foo']) {
      delete (Object.prototype as unknown as Record<string, unknown>)[key];
      delete (Object as unknown as Record<string, unknown>)[key];
    }
  });

  void describe('reserved property names', () => {
    void it('wildcard memoization with a `__proto__` resource', () => {
      const rbac = new RBAC({ roles: { admin: { can: ['*'] } } });
      assert.deepStrictEqual(rbac.can('admin', '__proto__', 'injected'), true);
      assert.deepStrictEqual(
        rbac.can('admin', 'constructor', 'injected'),
        true,
      );
      assertPrototypesIntact();
    });

    void it('`add` with special role/resource names', () => {
      const rbac = new RBAC();
      rbac.add('__proto__', 'x', 'read');
      rbac.add('user', '__proto__', 'read');
      rbac.add('user', 'constructor', 'x');
      assertPrototypesIntact();
      assert.deepStrictEqual(rbac.can('__proto__', 'x', 'read'), true);
      assert.deepStrictEqual(rbac.can('user', '__proto__', 'read'), true);
      assert.deepStrictEqual(rbac.can('user', 'constructor', 'x'), true);
      assert.deepStrictEqual(rbac.can('user', 'constructor', 'read'), false);
    });

    void it('roles parsed from JSON with special names', () => {
      const roles = JSON.parse(
        '{"__proto__": {"can": ["foo:read"]},' +
          ' "user": {"can": ["__proto__:read"], "inherits": ["__proto__"]}}',
      ) as RBAC.Options['roles'];
      const rbac = new RBAC({ roles });
      assertPrototypesIntact();
      assert.deepStrictEqual(rbac.can('__proto__', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac.can('user', '__proto__', 'read'), true);
      assert.deepStrictEqual(rbac.can('user', 'bar', 'read'), false);
    });

    void it('roles named like Object.prototype members are not implicitly defined', () => {
      const rbac = new RBAC({
        roles: { user: { can: ['foo:read'], inherits: PROTO_KEYS } },
      });
      for (const key of PROTO_KEYS) {
        assert.deepStrictEqual(rbac.can(key, 'foo', 'read'), false);
        assert.deepStrictEqual(rbac.can('user', key, 'read'), false);
      }
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read'), true);
      assert.deepStrictEqual(rbac.can('user', 'foo', 'toString'), false);
    });

    void it('mergeRoles keeps `__proto__` as own data', () => {
      const dst = mergeRoles(
        {},
        JSON.parse('{"__proto__": {"x": 1}, "a": 1}') as Record<
          string,
          unknown
        >,
      );
      assert.strictEqual(Object.getPrototypeOf(dst), Object.prototype);
      assert.deepStrictEqual(Object.keys(dst), ['__proto__', 'a']);
      assert.strictEqual((dst as Record<string, unknown>)['x'], undefined);
      assertPrototypesIntact();
    });

    void it('mergeRoles assigns existing keys, so sealed objects still work', () => {
      const dst = Object.seal({ regular: 1, nested: { a: 1 } });
      assert.doesNotThrow(() =>
        mergeRoles(dst, { regular: 2, nested: { b: 2 } }),
      );
      assert.deepStrictEqual(dst, { regular: 2, nested: { a: 1, b: 2 } });
    });

    for (const [build, impl] of [
      ['source', utils],
      ['ES2015 output', loadUtilsEs2015().module],
    ] as Array<[string, Utils]>) {
      void it(`mergeRoles keeps a nested \`__proto__\` as own data (${build})`, () => {
        const dst = impl.mergeRoles(
          { res: { a: true } },
          JSON.parse(
            '{"res": {"__proto__": {"x": true}, "b": true}}',
          ) as Record<string, unknown>,
        ) as Record<string, Record<string, unknown>>;
        assert.strictEqual(Object.getPrototypeOf(dst['res']), Object.prototype);
        assert.deepStrictEqual(Object.keys(dst['res']), [
          'a',
          '__proto__',
          'b',
        ]);
        assert.strictEqual(dst['res']['x'], undefined);
        assertPrototypesIntact();
      });
    }

    void it('utils source does not use object spread', () => {
      assert.doesNotMatch(UTILS_SOURCE, /\{\s*\.\.\./);
    });

    void it('ES2015 output of utils does not use Object.assign', () => {
      assert.doesNotMatch(loadUtilsEs2015().code, /Object\.assign/);
    });

    void it('mergeRoles includes entries inherited by the destination', () => {
      const dst = Object.create({ res: { a: 1 } }) as Record<string, unknown>;
      mergeRoles(dst, { res: { b: 2 } });
      assert.deepStrictEqual(
        Object.prototype.hasOwnProperty.call(dst, 'res'),
        true,
      );
      assert.deepStrictEqual(dst['res'], { a: 1, b: 2 });
    });

    void it('flatten keeps a top-level `__proto__` key', () => {
      const flat = flatten(
        JSON.parse('{"__proto__": 5, "a": {"b": 1}}') as Record<
          string,
          unknown
        >,
        ':',
      );
      assert.strictEqual(Object.getPrototypeOf(flat), Object.prototype);
      assert.deepStrictEqual(Object.keys(flat), ['__proto__', 'a:b']);
    });
  });

  void describe('remove', () => {
    void it('unknown role is a no-op', () => {
      const rbac = new RBAC({ roles: { user: { can: ['foo:read'] } } });
      assert.doesNotThrow(() => rbac.remove('nobody', 'foo', 'read'));
      assert.doesNotThrow(() => rbac.remove('nobody', 'foo'));
      assert.doesNotThrow(() => rbac.remove('nobody', '*', 'read'));
      assert.doesNotThrow(() => rbac.remove('nobody'));
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read'), true);
    });

    void it('unknown resource is a no-op', () => {
      const rbac = new RBAC({ roles: { user: { can: ['foo:read'] } } });
      assert.doesNotThrow(() => rbac.remove('user', 'bar', 'read'));
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read'), true);
    });

    void it('inherit-only role', () => {
      const rbac = new RBAC({
        roles: {
          user: { can: ['foo:read'] },
          editor: { can: [], inherits: ['user'] },
        },
      });
      assert.doesNotThrow(() => rbac.remove('editor', 'foo', 'read'));
      // inherited rules are not removed by removing a single own rule
      assert.deepStrictEqual(rbac.can('editor', 'foo', 'read'), true);
    });
  });

  void describe('malformed role definitions fail closed', () => {
    void it('null/undefined options and roles', () => {
      assert.doesNotThrow(() => new RBAC(undefined));
      assert.doesNotThrow(() => new RBAC(null as unknown as RBAC.Options));
      assert.doesNotThrow(
        () => new RBAC({ roles: null as unknown as RBAC.Options['roles'] }),
      );
      assert.deepStrictEqual(new RBAC().can('user', 'foo', 'read'), false);
    });

    void it('missing or invalid `can` and permission entries', () => {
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
      assert.deepStrictEqual(rbac.can('a', 'foo', 'read'), false);
      assert.deepStrictEqual(rbac.can('b', 'foo', 'read'), false);
      assert.deepStrictEqual(rbac.can('c', 'foo', 'read'), false);
      assert.deepStrictEqual(rbac.can('d', 'ok', 'read'), true);
      assert.deepStrictEqual(rbac.can('d', 'undefined', 'read'), false);
      assert.deepStrictEqual(rbac.can('d', 'foo', 'read'), false);
    });

    void it('non-function `when` denies instead of throwing', async () => {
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
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read'), false);
      assert.deepStrictEqual(await rbac.can('user', 'foo', 'read', {}), false);
      assert.deepStrictEqual(rbac.can('user', 'bar', 'read'), false);
      assert.deepStrictEqual(await rbac.can('user', 'bar', 'read', {}), false);
    });

    void it('`add` with a non-function `when` denies', async () => {
      const rbac = new RBAC();
      rbac.add('user', 'foo', 'read', null as unknown as RBAC.WhenFn);
      assert.deepStrictEqual(rbac.can('user', 'foo', 'read'), false);
      assert.deepStrictEqual(await rbac.can('user', 'foo', 'read', {}), false);
    });
  });

  void describe('when conditions', () => {
    void it('memoized wildcard keeps its condition', async () => {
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
      assert.deepStrictEqual(
        await rbac.can('editor', 'doc', 'read', { mine: false }),
        false,
      );
      assert.deepStrictEqual(
        typeof rbac['_rulesCompiled']['editor:doc:read'],
        'function',
      );
      assert.deepStrictEqual(
        await rbac.can('editor', 'doc', 'read', { mine: false }),
        false,
      );
      assert.deepStrictEqual(
        await rbac.can('editor', 'doc', 'read', { mine: true }),
        true,
      );
      // without context the condition is not evaluated (documented behavior)
      assert.deepStrictEqual(rbac.can('editor', 'doc', 'read'), true);
    });
  });
});
