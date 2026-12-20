[Fast RBAC - v2.0.1](../README.md) / [index](../modules/index.md) / RBAC

# Class: RBAC

[index](../modules/index.md).RBAC

RBAC classref

## Table of contents

### Constructors

- [constructor](index.RBAC-1.md#constructor)

### Methods

- [add](index.RBAC-1.md#add)
- [can](index.RBAC-1.md#can)
- [remove](index.RBAC-1.md#remove)

## Constructors

### constructor

• **new RBAC**(`options?`)

RBAC constructor

**`throws`** Error if role inheritance is cyclic (e.g. a role inherits itself)

#### Parameters

| Name      | Type                                             | Description  |
| :-------- | :----------------------------------------------- | :----------- |
| `options` | [`Options`](../interfaces/index.RBAC.Options.md) | RBAC options |

#### Defined in

[index.ts:200](https://github.com/SkeLLLa/fast-rbac/blob/9030722/src/index.ts#L200)

## Methods

### add

▸ **add**(`role`, `resource`, `operation`, `when?`): `void`

Adds new role to rules.

**`version`** 1.1.X

#### Parameters

| Name        | Type                                                | Description                    |
| :---------- | :-------------------------------------------------- | :----------------------------- |
| `role`      | `string`                                            | user role                      |
| `resource`  | `string`                                            | resource to access             |
| `operation` | `string`                                            | allowed operation              |
| `when?`     | [`WhenFn`](../modules/index.RBAC.md#whenfn)<`any`\> | function for additional checks |

#### Returns

`void`

#### Defined in

[index.ts:236](https://github.com/SkeLLLa/fast-rbac/blob/9030722/src/index.ts#L236)

---

### can

▸ **can**(`role`, `resource`, `operation?`): `boolean`

Checks if user can perform operation without checking when condition.

**`version`** 1.X.X

#### Parameters

| Name         | Type     | Description           |
| :----------- | :------- | :-------------------- |
| `role`       | `string` | user role             |
| `resource`   | `string` | resource to access    |
| `operation?` | `string` | operation on resource |

#### Returns

`boolean`

true if role has access to resources

#### Defined in

[index.ts:292](https://github.com/SkeLLLa/fast-rbac/blob/9030722/src/index.ts#L292)

▸ **can**<`TContext`\>(`role`, `resource`, `operation`, `context`): `Promise`<`boolean`\>

Checks if user can perform operation with checking when condition if it's provided.

**`version`** 1.X.X

#### Type parameters

| Name       | Type  |
| :--------- | :---- |
| `TContext` | `any` |

#### Parameters

| Name        | Type       | Description                                     |
| :---------- | :--------- | :---------------------------------------------- |
| `role`      | `string`   | user role                                       |
| `resource`  | `string`   | resource to access                              |
| `operation` | `string`   | operation on resource                           |
| `context`   | `TContext` | context passed to when function, set it to null |

#### Returns

`Promise`<`boolean`\>

true if role has access to resources.

#### Defined in

[index.ts:304](https://github.com/SkeLLLa/fast-rbac/blob/9030722/src/index.ts#L304)

---

### remove

▸ **remove**(`role`, `resource?`, `operation?`): `void`

Remove rule(s).
Only own rules of the role are removed; roles inheriting from it lose
them too, while rules the role itself inherits stay.

**`version`** 1.1.X

#### Parameters

| Name        | Type     | Default value | Description        |
| :---------- | :------- | :------------ | :----------------- |
| `role`      | `string` | `undefined`   | user role          |
| `resource`  | `string` | `'*'`         | resource to access |
| `operation` | `string` | `'*'`         | operation          |

#### Returns

`void`

#### Defined in

[index.ts:261](https://github.com/SkeLLLa/fast-rbac/blob/9030722/src/index.ts#L261)
