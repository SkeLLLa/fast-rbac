[Fast RBAC - v2.0.1](../README.md) / [index](../modules/index.md) / [RBAC](../modules/index.RBAC.md) / ResourcePermission

# Interface: ResourcePermission

[index](../modules/index.md).[RBAC](../modules/index.RBAC.md).ResourcePermission

Resoure permission.

## Table of contents

### Properties

- [name](index.RBAC.ResourcePermission.md#name)
- [operation](index.RBAC.ResourcePermission.md#operation)
- [when](index.RBAC.ResourcePermission.md#when)

## Properties

### name

• **name**: `string`

Resourece name or resource with operation.

**`example`** "foo"

**`example`** "foo:read"

#### Defined in

[index.ts:409](https://github.com/SkeLLLa/fast-rbac/blob/9030722/src/index.ts#L409)

---

### operation

• `Optional` **operation**: `string`

Operation name.

**`example`** "read"

#### Defined in

[index.ts:414](https://github.com/SkeLLLa/fast-rbac/blob/9030722/src/index.ts#L414)

---

### when

• `Optional` **when**: [`WhenFn`](../modules/index.RBAC.md#whenfn)<`any`\>

Dynamic condition check function.

**`see`** [RBAC.WhenFn](../modules/index.RBAC.md#whenfn)

#### Defined in

[index.ts:419](https://github.com/SkeLLLa/fast-rbac/blob/9030722/src/index.ts#L419)
