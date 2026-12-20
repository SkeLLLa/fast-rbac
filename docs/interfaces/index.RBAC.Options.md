[Fast RBAC - v2.0.1](../README.md) / [index](../modules/index.md) / [RBAC](../modules/index.RBAC.md) / Options

# Interface: Options

[index](../modules/index.md).[RBAC](../modules/index.RBAC.md).Options

RBAC options.

## Table of contents

### Properties

- [memoize](index.RBAC.Options.md#memoize)
- [roles](index.RBAC.Options.md#roles)

## Properties

### memoize

• `Optional` **memoize**: `boolean`

If true makes wildcard matches faster.

**`default`** true

#### Defined in

[index.ts:464](https://github.com/SkeLLLa/fast-rbac/blob/9030722/src/index.ts#L464)

---

### roles

• `Optional` **roles**: `Object`

List of roles and their permissions.

**`see`** [RBAC.RulesObject](index.RBAC.RulesObject.md)

#### Index signature

▪ [roleName: `string`]: [`RulesObject`](index.RBAC.RulesObject.md)

Role and it's permissions.

#### Defined in

[index.ts:454](https://github.com/SkeLLLa/fast-rbac/blob/9030722/src/index.ts#L454)
