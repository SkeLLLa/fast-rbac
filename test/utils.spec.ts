import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { mergeRoles, flatten } from '../src/utils.js';

void describe('utils', () => {
  void describe('mergeRoles', () => {
    const foo = {
      a: 1,
      b: {
        c: 1,
        d: 2,
      },
    };

    const bar = {
      a: 2,
      b: {
        d: 3,
        e: 4,
      },
    };

    const foobar = {
      a: 2,
      b: {
        c: 1,
        d: 3,
        e: 4,
      },
    };
    void it('merges object', () => {
      assert.deepStrictEqual(mergeRoles({}, foo, bar), foobar);
    });
  });
  void describe('flatten', () => {
    const foo = {
      a: {
        b: {
          c: 1,
          d: {
            e: 2,
          },
        },
        f: 3,
      },
      g: 4,
    };

    const fooFlat = {
      'a.b.c': 1,
      'a.b.d.e': 2,
      'a.f': 3,
      'g': 4,
    };

    const fooFlatSep = {
      'a:b:c': 1,
      'a:b:d:e': 2,
      'a:f': 3,
      'g': 4,
    };

    const invalid = {
      a: undefined,
      b: null,
    };

    void it('default separator', () => {
      assert.deepStrictEqual(flatten(foo), fooFlat);
    });

    void it('custom separator', () => {
      assert.deepStrictEqual(flatten(foo, ':'), fooFlatSep);
    });

    void it('invalid object', () => {
      assert.deepStrictEqual(flatten(invalid), invalid);
    });
  });
});
