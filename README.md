# fast-rbac

<div align="center">
  <img src="https://gitlab.com/m03geek/fast-rbac/raw/master/rbac.logo.svg" width="300" height="auto"/>

[![NPM Version](https://img.shields.io/npm/v/fast-rbac.svg)](https://www.npmjs.com/package/fast-rbac)
[![Downloads Count](https://img.shields.io/npm/dm/fast-rbac.svg)](https://www.npmjs.com/package/fast-rbac)
[![Build Status](https://github.com/SkeLLLa/fast-rbac/workflows/release/badge.svg)](https://github.com/SkeLLLa/fast-rbac/actions)
[![License](https://img.shields.io/npm/l/fast-rbac.svg)](https://github.com/SkeLLLa/fast-rbac/blob/master/LICENSE)
[![Codecov](https://img.shields.io/codecov/c/gh/SkeLLLa/fast-rbac.svg)](https://codecov.io/gh/SkeLLLa/fast-rbac)
[![Socket Badge](https://socket.dev/api/badge/npm/package/fast-rbac)](https://socket.dev/npm/package/fast-rbac)

</div>

Implementation of RBAC module tuned to be fast

Main rules:

- No RegEx
- O(1) time complexity for checking rules
- Wildcard and inherited rules caching
- No foolproof checks (use docs, jsdoc, types and implement those checks on your side if necessary)
- Zero dependency

## ToC

- [fast-rbac](#fast-rbac)
  - [ToC](#toc)
  - [Installation](#installation)
  - [Features and requirements](#features-and-requirements)
    - [Browser support](#browser-support)
    - [Benchmark results](#benchmark-results)
  - [Usage](#usage)
  - [ToDo List](#todo-list)
  - [Docs](#docs)
  - [Development](#development)
  - [Changelog](#changelog)
  - [Security](#security)
  - [Repos info](#repos-info)
  - [See also](#see-also)
  - [Support Ukraine](#support-ukraine)
  - [License](#license)

## Installation

```sh
npm i fast-rbac --save
pnpm i fast-rbac --save
```

<sub>[Back to top](#toc)</sub>

## Features and requirements

- Wildcard rules support
- Inheritance support
- Typescript support
- ES module build with bundled type definitions, also loadable with `require()`
- It's fast

---

- Node.js `>=22.19.0`.

### Browser support

The package ships both an ES module build (`dist/index.js`) and a CommonJS build (`dist/index.cjs`), each with its own type declarations, selected through the `exports` map (`import` / `require`).
Neither uses Node.js-specific APIs, so the ES module build can be used directly by bundlers (Vite, webpack, Rollup, esbuild) or in browsers that support ES modules.

### Benchmark results

So how fast is it? Here are results from simple benchmark with 3 roles.

```
@rbac/rbac x 46,003 ops/sec ±0.48% (87 runs sampled)
rbac:no_wildcard_support x 95,564 ops/sec ±1.55% (84 runs sampled)
easy-rbac x 45,884 ops/sec ±0.74% (89 runs sampled)
fast-rbac x 1,516,366 ops/sec ±0.38% (97 runs sampled)
fast-rbac:defer x 1,037,149 ops/sec ±0.71% (86 runs sampled)
```

Benchmark code is available in `benchmark` directory.

For more details refer to [benchmark doc](benchmark/BENCHMARK.md).

<sub>[Back to top](#toc)</sub>

## Usage

Roles can be declared in any order: a role may inherit from roles defined after it.
Inheritance is resolved by role name, so rules added to or removed from a parent later with `add`/`remove` apply to roles inheriting from it.
An unknown parent role grants nothing.
Cyclic inheritance (including a role inheriting itself) is rejected: the constructor throws an `Error` naming the roles in the cycle.

When the same `resource:operation` comes from several places, own rules of a role win over inherited ones,
and later parents in `inherits` win over earlier ones (each parent brings its own parents first).
Like with any object keys, integer-like role names in `inherits` (e.g. `'2'`) are ordered first, ascending, and duplicates are ignored.

In string permissions (`'resource:operation'`) and in `{ name }` without `operation`, `:` separates the resource from the operation.
A resource or operation whose name contains `:` must be passed separately: with `add` or as `{ name, operation }`.
An explicit `operation` must be a non-empty string; a permission with an empty or non-string `operation` grants nothing.
Names containing `:` don't collide with other rules: role `a` with resource `b:c` is distinct from role `a:b` with resource `c`.

`can` method returns `boolean` if 3 arguments are passed to it.
It could return `Promise` if rule has `when` function and `context` is passed.
Even if your `when` function doesn't consume any arguments you need to pass context (e.g. `null` or `{}`) in order to execute it.
Whithout `context` the function `when` will be not executed and `can` will return `true`.

```js
import RBAC from 'fast-rbac';
// or
// const {RBAC} = require('fast-rbac');
// or
// const RBAC = require('fast-rbac').default;

const a = new RBAC({
  roles: {
    user: { can: ['cat:create', 'dog:*', { name: 'foo', operation: 'read' }] },
    prouser: { can: ['cat:update'], inherits: ['user', 'reader'] },
    admin: { can: ['*'] },
    reader: { can: ['*:read'], inherits: ['anon'] },
    anon: {
      can: [
        {
          name: '*:read',
          when: (ctx) => Promise.resolve(ctx.color === 'red'),
        },
      ],
    },
  },
});

console.log(a.can('user', 'dog', 'read')); // true
console.log(a.can('prouser', 'dog', 'read')); // true, inherited from user
console.log(a.can('prouser', 'bird', 'read')); // true, inherited from reader
console.log(a.can('prouser', 'cat', 'delete')); // false

(async () => {
  console.log(await a.can('anon', 'cat', 'read', { color: 'red' })); // true
})();

a.add('someone', 'something', 'read');
console.log(a.can('someone', 'something', 'read')); // true
console.log(a.can('someone', 'something', 'write')); // false
a.remove('someone', 'something', 'read');
console.log(a.can('someone', 'something', 'read')); // false
```

`remove(role, resource = '*', operation = '*')` removes the role's own rules,
so roles inheriting from it lose them too. Rules the role itself inherits are kept.
Access is recomputed from the remaining rules, so removing a rule (including one with a `when` condition)
can let another matching rule apply, e.g. a wildcard or an inherited grant for the same resource and operation.

Wildcard matches are cached per `role:resource:operation` (`memoize: true` by default) until the next `add` or `remove`.
If `resource` or `operation` passed to `can` come from untrusted input, consider `memoize: false`, so the cache can't grow without bounds.

<sub>[Back to top](#toc)</sub>

## ToDo List

PRs welcome!

- [x] Add/delete roles in runtime
- [x] Add some unit tests
- [ ] Add possibility to add/delete roles inherits
- [x] Deal with circular role inheritance

## Docs

See [API docs](docs/api/index.md).

<sub>[Back to top](#toc)</sub>

## Development

Tool versions (Node.js, pnpm, workflow linters) are pinned in `.mise.toml`:

```sh
mise install
pnpm install
pnpm build      # bundle with tsdown and generate API docs
pnpm lint       # oxlint, oxfmt --check and pnpm audit
pnpm test:unit  # node:test with coverage
```

See [CONTRIBUTING](CONTRIBUTING.md).

<sub>[Back to top](#toc)</sub>

## Changelog

See [changelog](docs/CHANGELOG.md).

<sub>[Back to top](#toc)</sub>

## Security

To report a vulnerability, see [SECURITY.md](SECURITY.md).

Thanks to Nuryudi BREAKDOWN ([@bakayaroww](https://github.com/bakayaroww)) for reporting the role inheritance crash
(wildcard checks on inherit-only roles, and a parent role declared after its child).

<sub>[Back to top](#toc)</sub>

## Repos info

- **Main** https://gitlab.com/m03geek/fast-rbac - preferred place for issues and PRs
- **Mirror** https://github.com/SkeLLLa/fast-rbac - only PRs accepted

<sub>[Back to top](#toc)</sub>

## See also

- [rbac](https://www.npmjs.com/package/rbac)
- [@rbac/rbac](https://www.npmjs.com/package/@rbac/rbac)
- [easy-rbac](https://www.npmjs.com/package/easy-rbac)

<sub>[Back to top](#toc)</sub>

## Support Ukraine

If `fast-rbac` is useful to you and you want to say thanks, please consider supporting Ukrainian defenders instead of sending money to the author.

[![Come Back Alive](resources/badges/donate-come-back-alive.svg)](https://savelife.in.ua/en/donate-en/)
[![Sternenko Fund](resources/badges/donate-sternenko-fund.svg)](https://www.sternenkofund.org/en/donate)
[![Prytula Foundation](resources/badges/donate-prytula-foundation.svg)](https://prytulafoundation.org/en/donation)

## License

Licensed under [MIT](./LICENSE).

<sub>[Back to top](#toc)</sub>
