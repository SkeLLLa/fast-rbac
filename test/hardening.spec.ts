import { describe, test, afterEach, expect } from '@jest/globals';
import RBAC from '../src/index';
import * as utils from '../src/utils';
import { flatten, mergeRoles } from '../src/utils';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as ts from 'typescript';

type Utils = typeof utils;

/**
 * src/utils.ts compiled for ES2015, like the browser build, where object
 * spread would be emitted as `Object.assign`.
 */
function loadUtilsEs2015(): { code: string; module: Utils } {
  const source = readFileSync(join(__dirname, '../src/utils.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2015,
      module: ts.ModuleKind.CommonJS,
      removeComments: true,
    },
  });
  const file = join(mkdtempSync(join(tmpdir(), 'fast-rbac-')), 'utils.js');
  writeFileSync(file, outputText);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return { code: outputText, module: require(file) as Utils };
}

const PROTO_KEYS = ['__proto__', 'constructor', 'prototype', 'hasOwnProperty'];

function assertPrototypesIntact(): void {
  const probe = {} as Record<string, unknown>;
  for (const key of ['injected', 'read', 'x', 'foo']) {
    expect(probe[key]).toBeUndefined();
    expect((Object as unknown as Record<string, unknown>)[key]).toBeUndefined();
  }
}

describe('hardening', () => {
  afterEach(() => {
    for (const key of ['injected', 'read', 'x', 'foo']) {
      delete (Object.prototype as unknown as Record<string, unknown>)[key];
      delete (Object as unknown as Record<string, unknown>)[key];
    }
  });

  describe('reserved property names', () => {
    test('wildcard memoization with a `__proto__` resource', () => {
      const rbac = new RBAC({ roles: { admin: { can: ['*'] } } });
      expect(rbac.can('admin', '__proto__', 'injected')).toEqual(true);
      expect(rbac.can('admin', 'constructor', 'injected')).toEqual(true);
      assertPrototypesIntact();
    });

    test('`add` with special role/resource names', () => {
      const rbac = new RBAC();
      rbac.add('__proto__', 'x', 'read');
      rbac.add('user', '__proto__', 'read');
      rbac.add('user', 'constructor', 'x');
      assertPrototypesIntact();
      expect(rbac.can('__proto__', 'x', 'read')).toEqual(true);
      expect(rbac.can('user', '__proto__', 'read')).toEqual(true);
      expect(rbac.can('user', 'constructor', 'x')).toEqual(true);
      expect(rbac.can('user', 'constructor', 'read')).toEqual(false);
    });

    test('roles parsed from JSON with special names', () => {
      const roles = JSON.parse(
        '{"__proto__": {"can": ["foo:read"]},' +
          ' "user": {"can": ["__proto__:read"], "inherits": ["__proto__"]}}'
      ) as RBAC.Options['roles'];
      const rbac = new RBAC({ roles });
      assertPrototypesIntact();
      expect(rbac.can('__proto__', 'foo', 'read')).toEqual(true);
      expect(rbac.can('user', 'foo', 'read')).toEqual(true);
      expect(rbac.can('user', '__proto__', 'read')).toEqual(true);
      expect(rbac.can('user', 'bar', 'read')).toEqual(false);
    });

    test('roles named like Object.prototype members are not implicitly defined', () => {
      const rbac = new RBAC({
        roles: { user: { can: ['foo:read'], inherits: PROTO_KEYS } },
      });
      for (const key of PROTO_KEYS) {
        expect(rbac.can(key, 'foo', 'read')).toEqual(false);
        expect(rbac.can('user', key, 'read')).toEqual(false);
      }
      expect(rbac.can('user', 'foo', 'read')).toEqual(true);
      expect(rbac.can('user', 'foo', 'toString')).toEqual(false);
    });

    test('mergeRoles keeps `__proto__` as own data', () => {
      const dst = mergeRoles(
        {},
        JSON.parse('{"__proto__": {"x": 1}, "a": 1}') as Record<string, unknown>
      );
      expect(Object.getPrototypeOf(dst)).toBe(Object.prototype);
      expect(Object.keys(dst)).toEqual(['__proto__', 'a']);
      expect((dst as Record<string, unknown>).x).toBeUndefined();
      assertPrototypesIntact();
    });

    test('mergeRoles assigns existing keys, so sealed objects still work', () => {
      const dst = Object.seal({ regular: 1, nested: { a: 1 } });
      expect(() =>
        mergeRoles(dst, { regular: 2, nested: { b: 2 } })
      ).not.toThrow();
      expect(dst).toEqual({ regular: 2, nested: { a: 1, b: 2 } });
    });

    for (const [build, impl] of [
      ['source', utils],
      ['ES2015 output', loadUtilsEs2015().module],
    ] as Array<[string, Utils]>) {
      test(`mergeRoles keeps a nested \`__proto__\` as own data (${build})`, () => {
        const dst = impl.mergeRoles(
          { res: { a: true } },
          JSON.parse(
            '{"res": {"__proto__": {"x": true}, "b": true}}'
          ) as Record<string, unknown>
        ) as Record<string, Record<string, unknown>>;
        expect(Object.getPrototypeOf(dst.res)).toBe(Object.prototype);
        expect(Object.keys(dst.res)).toEqual(['a', '__proto__', 'b']);
        expect(dst.res.x).toBeUndefined();
        assertPrototypesIntact();
      });
    }

    test('ES2015 output of utils does not use Object.assign', () => {
      expect(loadUtilsEs2015().code).not.toMatch(/Object\.assign/);
    });

    test('mergeRoles includes entries inherited by the destination', () => {
      const dst = Object.create({ res: { a: 1 } }) as Record<string, unknown>;
      mergeRoles(dst, { res: { b: 2 } });
      expect(Object.prototype.hasOwnProperty.call(dst, 'res')).toEqual(true);
      expect(dst.res).toEqual({ a: 1, b: 2 });
    });

    test('flatten keeps a top-level `__proto__` key', () => {
      const flat = flatten(
        JSON.parse('{"__proto__": 5, "a": {"b": 1}}') as Record<
          string,
          unknown
        >,
        ':'
      );
      expect(Object.getPrototypeOf(flat)).toBe(Object.prototype);
      expect(Object.keys(flat)).toEqual(['__proto__', 'a:b']);
    });
  });

  describe('remove', () => {
    test('unknown role is a no-op', () => {
      const rbac = new RBAC({ roles: { user: { can: ['foo:read'] } } });
      expect(() => rbac.remove('nobody', 'foo', 'read')).not.toThrow();
      expect(() => rbac.remove('nobody', 'foo')).not.toThrow();
      expect(() => rbac.remove('nobody', '*', 'read')).not.toThrow();
      expect(() => rbac.remove('nobody')).not.toThrow();
      expect(rbac.can('user', 'foo', 'read')).toEqual(true);
    });

    test('unknown resource is a no-op', () => {
      const rbac = new RBAC({ roles: { user: { can: ['foo:read'] } } });
      expect(() => rbac.remove('user', 'bar', 'read')).not.toThrow();
      expect(rbac.can('user', 'foo', 'read')).toEqual(true);
    });

    test('inherit-only role', () => {
      const rbac = new RBAC({
        roles: {
          user: { can: ['foo:read'] },
          editor: { can: [], inherits: ['user'] },
        },
      });
      expect(() => rbac.remove('editor', 'foo', 'read')).not.toThrow();
      // inherited rules are not removed by removing a single own rule
      expect(rbac.can('editor', 'foo', 'read')).toEqual(true);
    });
  });

  describe('malformed role definitions fail closed', () => {
    test('null/undefined options and roles', () => {
      expect(() => new RBAC(undefined)).not.toThrow();
      expect(() => new RBAC(null as unknown as RBAC.Options)).not.toThrow();
      expect(
        () => new RBAC({ roles: null as unknown as RBAC.Options['roles'] })
      ).not.toThrow();
      expect(new RBAC().can('user', 'foo', 'read')).toEqual(false);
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
      expect(rbac.can('a', 'foo', 'read')).toEqual(false);
      expect(rbac.can('b', 'foo', 'read')).toEqual(false);
      expect(rbac.can('c', 'foo', 'read')).toEqual(false);
      expect(rbac.can('d', 'ok', 'read')).toEqual(true);
      expect(rbac.can('d', 'undefined', 'read')).toEqual(false);
      expect(rbac.can('d', 'foo', 'read')).toEqual(false);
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
      expect(rbac.can('user', 'foo', 'read')).toEqual(false);
      expect(await rbac.can('user', 'foo', 'read', {})).toEqual(false);
      expect(rbac.can('user', 'bar', 'read')).toEqual(false);
      expect(await rbac.can('user', 'bar', 'read', {})).toEqual(false);
    });

    test('`add` with a non-function `when` denies', async () => {
      const rbac = new RBAC();
      rbac.add('user', 'foo', 'read', null as unknown as RBAC.WhenFn);
      expect(rbac.can('user', 'foo', 'read')).toEqual(false);
      expect(await rbac.can('user', 'foo', 'read', {})).toEqual(false);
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
      expect(await rbac.can('editor', 'doc', 'read', { mine: false })).toEqual(
        false
      );
      expect(typeof rbac['_rulesCompiled']['editor:doc:read']).toEqual(
        'function'
      );
      expect(await rbac.can('editor', 'doc', 'read', { mine: false })).toEqual(
        false
      );
      expect(await rbac.can('editor', 'doc', 'read', { mine: true })).toEqual(
        true
      );
      // without context the condition is not evaluated (documented behavior)
      expect(rbac.can('editor', 'doc', 'read')).toEqual(true);
    });
  });
});
