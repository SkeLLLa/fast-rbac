const SEPARATOR = ':';
const WILDCARD = '*';

type Dict<T> = { [key: string]: T };

/**
 * Creates object without prototype, so keys like `__proto__` or `constructor`
 * are stored as plain data and can't reach `Object.prototype`.
 * @private
 */
function createDict<T>(): Dict<T> {
  return Object.create(null) as Dict<T>;
}

const ESCAPED = /[\\:]/g;

/**
 * Encodes one part of a flat rule key: `\` and `:` are escaped with `\`, so
 * separators between parts can't be confused with `:` inside a name. Names
 * without `:` and `\` are kept as is. Like in `Array.prototype.join`,
 * `null`/`undefined` become `''` and other non-strings are stringified.
 * @private
 */
function keyPart(part: unknown): string {
  // Non-strings (e.g. an omitted operation) convert exactly like in `join`.
  const str = typeof part === 'string' ? part : [part].join('');
  return str.indexOf(SEPARATOR) === -1 && str.indexOf('\\') === -1
    ? str
    : str.replace(ESCAPED, '\\$&');
}

/**
 * Flat key of a `role`/`resource`/`operation` tuple: unambiguous, so role
 * `a` with resource `b:c` and role `a:b` with resource `c` never collide.
 * @private
 */
function ruleKey(role: string, resource: string, operation?: string): string {
  return (
    keyPart(role) +
    SEPARATOR +
    keyPart(resource) +
    SEPARATOR +
    keyPart(operation)
  );
}

/**
 * @private
 */
function hasOwn(object: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

/**
 * Role-based access control with wildcards, inheritance and dynamic `when` checks.
 * @public
 */
export class RBAC {
  /**
   * Own (non-inherited) rules of each role.
   */
  private _rules: RBAC.RoleRules = createDict();
  /**
   * Names of roles each role inherits from, resolved on every compile.
   */
  private _inherits: Dict<Array<string>> = createDict();
  private _rulesCompiled: Dict<boolean | RBAC.WhenFn> = createDict();
  private _memoize = true;

  private _setRule(
    role: string,
    resource: string,
    operation: string,
    rule: boolean | RBAC.WhenFn,
  ): void {
    const resRule = (this._rules[role] =
      this._rules[role] || createDict<RBAC.OperationRules>());
    const opRule = (resRule[resource] =
      resRule[resource] || createDict<boolean | RBAC.WhenFn>());
    opRule[operation] = rule;
  }

  private _addPermission(
    role: string,
    permission: string | RBAC.ResourcePermission,
  ): void {
    if (typeof permission === 'string') {
      const [resource, operation = WILDCARD] = permission.split(SEPARATOR);
      this._setRule(role, resource, operation, true);
    } else if (permission !== null && typeof permission === 'object') {
      // Each property is read once, in the order name, operation, when, so
      // getters can't make the checks and the stored rule disagree.
      const name: unknown = permission.name;
      if (typeof name !== 'string') {
        return;
      }
      const explicit: unknown = permission.operation;
      let resource = name;
      let operation: string | undefined;
      if (explicit === undefined) {
        // `{ name: 'foo:read' }`; `{ name: 'foo' }` without operation keeps
        // its historical meaning (operation `'undefined'`).
        const parts: Array<string | undefined> = name.split(SEPARATOR);
        resource = parts[0] as string;
        operation = parts[1];
      } else if (typeof explicit === 'string' && explicit !== '') {
        operation = explicit;
      } else {
        // An empty or non-string `operation` grants nothing (fails closed).
        return;
      }
      const when: unknown = permission.when;
      this._setRule(
        role,
        resource,
        String(operation),
        typeof when !== 'undefined' ? (when as boolean | RBAC.WhenFn) : true,
      );
    }
  }

  /**
   * Merges rules into `dst`; later rules override earlier ones per operation.
   */
  private static _merge(
    dst: RBAC.ResourceRules,
    src: RBAC.ResourceRules | undefined,
  ): void {
    for (const resource of Object.keys(src || {})) {
      const opRule = (dst[resource] =
        dst[resource] || createDict<boolean | RBAC.WhenFn>());
      for (const operation of Object.keys(
        (src as RBAC.ResourceRules)[resource],
      )) {
        opRule[operation] = (src as RBAC.ResourceRules)[resource][operation];
      }
    }
  }

  /**
   * Inherited (not own) rules of every role that has `inherits`, each
   * computed once. For each parent, in `inherits` order, the parent's
   * inherited rules are merged and then its own rules, so later parents win.
   * Throws if inheritance is cyclic (including a role inheriting itself),
   * since no merge order for such roles keeps every declared rule.
   */
  private _inheritedRules(): Dict<RBAC.ResourceRules> {
    // Tarjan's strongly connected components, iterative. Components come
    // out parents first, so each role's parents are resolved before it.
    const index = createDict<number>();
    const low = createDict<number>();
    const onStack = createDict<boolean>();
    const stack: Array<string> = [];
    const order: Array<string> = [];
    let counter = 0;
    const open = (role: string): void => {
      index[role] = low[role] = counter++;
      stack.push(role);
      onStack[role] = true;
    };
    for (const root of Object.keys(this._inherits)) {
      if (index[root] !== undefined) {
        continue;
      }
      open(root);
      const work: Array<{ role: string; next: number }> = [
        { role: root, next: 0 },
      ];
      while (work.length !== 0) {
        const frame = work[work.length - 1];
        const parents = this._inherits[frame.role] || [];
        if (frame.next < parents.length) {
          const parent = parents[frame.next++];
          if (index[parent] === undefined) {
            open(parent);
            work.push({ role: parent, next: 0 });
          } else if (onStack[parent]) {
            low[frame.role] = Math.min(low[frame.role], index[parent]);
          }
          continue;
        }
        work.pop();
        if (work.length !== 0) {
          const child = work[work.length - 1].role;
          low[child] = Math.min(low[child], low[frame.role]);
        }
        if (low[frame.role] === index[frame.role]) {
          const members: Array<string> = [];
          let member: string;
          do {
            member = stack.pop() as string;
            onStack[member] = false;
            members.unshift(member);
          } while (member !== frame.role);
          if (members.length > 1 || parents.indexOf(frame.role) !== -1) {
            throw new Error(
              `Cyclic role inheritance between roles: ${members
                .map((role) => JSON.stringify(role))
                .join(', ')}`,
            );
          }
          order.push(frame.role);
        }
      }
    }

    const inherited = createDict<RBAC.ResourceRules>();
    for (const role of order) {
      const rules = createDict<RBAC.OperationRules>();
      for (const parent of this._inherits[role] || []) {
        RBAC._merge(rules, inherited[parent]);
        RBAC._merge(rules, this._rules[parent]);
      }
      inherited[role] = rules;
    }
    return inherited;
  }

  private _compile(): void {
    const compiled = createDict<boolean | RBAC.WhenFn>();
    const emit = (role: string, resRule: RBAC.ResourceRules): void => {
      for (const resource of Object.keys(resRule)) {
        const opRule = resRule[resource];
        for (const operation of Object.keys(opRule)) {
          compiled[ruleKey(role, resource, operation)] = opRule[operation];
        }
      }
    };
    // Inherited rules of all roles first, then own rules of all roles on top.
    const inherited = this._inheritedRules();
    for (const role of Object.keys(this._inherits)) {
      emit(role, inherited[role]);
    }
    for (const role of Object.keys(this._rules)) {
      emit(role, this._rules[role]);
    }
    // Replacing the map also drops wildcard results memoized by `can`.
    this._rulesCompiled = compiled;
  }

  /**
   * RBAC constructor
   * @param options - RBAC options
   * @throws Error if role inheritance is cyclic (e.g. a role inherits itself)
   */
  constructor(options: RBAC.Options = {}) {
    const { roles = {}, memoize = true } = options || {};
    this._memoize = memoize;

    for (const roleName of Object.keys(roles || {})) {
      const permissions = roles[roleName];
      if (permissions && Array.isArray(permissions.can)) {
        for (const permission of permissions.can) {
          this._addPermission(roleName, permission);
        }
      }
      if (permissions && Array.isArray(permissions.inherits)) {
        // Parents are kept as object keys: unique, in property key order.
        const parents = createDict<boolean>();
        for (const parent of permissions.inherits) {
          if (typeof parent === 'string') {
            parents[parent] = true;
          }
        }
        if (Object.keys(parents).length !== 0) {
          this._inherits[roleName] = Object.keys(parents);
        }
      }
    }
    this._compile();
  }

  /**
   * Adds new role to rules.
   * @public
   * @version 1.1.X
   * @param role - user role
   * @param resource - resource to access
   * @param operation - allowed operation
   * @param when - function for additional checks
   */
  public add(
    role: string,
    resource: string,
    operation: string,
    when?: RBAC.WhenFn,
  ): void {
    this._setRule(
      role,
      resource,
      operation,
      typeof when === 'undefined' ? true : when,
    );
    this._compile();
  }

  /**
   * Remove rule(s).
   * Only own rules of the role are removed; roles inheriting from it lose
   * them too, while rules the role itself inherits stay.
   * @public
   * @version 1.1.X
   * @param role - user role
   * @param resource - resource to access
   * @param operation - operation
   */
  public remove(role: string, resource = '*', operation = '*'): void {
    const resRule = this._rules[role];
    if (resource === WILDCARD && operation === WILDCARD) {
      // role:*:*
      delete this._rules[role];
    } else if (resRule) {
      if (resource === WILDCARD) {
        // role:*:operation
        for (const res of Object.keys(resRule)) {
          delete resRule[res][operation];
        }
      } else if (operation === WILDCARD) {
        // role:resource:*
        delete resRule[resource];
      } else if (resRule[resource]) {
        // role:resource:operation
        delete resRule[resource][operation];
      }
    }
    this._compile();
  }

  /**
   * Checks if user can perform operation without checking when condition.
   * @public
   * @version 1.X.X
   * @param role - user role
   * @param resource - resource to access
   * @param operation - operation on resource
   * @returns true if role has access to resources
   */
  public can(role: string, resource: string, operation?: string): boolean;

  /**
   * Checks if user can perform operation with checking when condition if it's provided.
   * @public
   * @version 1.X.X
   * @param role - user role
   * @param resource - resource to access
   * @param operation - operation on resource
   * @param context - context passed to when function, set it to null
   * @returns true if role has access to resources.
   */
  // Kept generic so explicit type arguments (`can<Ctx>(...)`) still compile.
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters
  public can<TContext = unknown>(
    role: string,
    resource: string,
    operation: string,
    context: TContext,
  ): Promise<boolean>;

  public can(
    role: string,
    resource: string,
    operation: string,
    context?: unknown,
  ): boolean | Promise<boolean> {
    let check: unknown = false;
    const checkWhen = typeof context !== 'undefined';
    const rule = ruleKey(role, resource, operation);
    if (hasOwn(this._rulesCompiled, rule)) {
      check = this._rulesCompiled[rule];
    } else {
      const wildcardRules = [
        ruleKey(role, resource, WILDCARD),
        ruleKey(role, WILDCARD, operation),
        ruleKey(role, WILDCARD, WILDCARD),
      ];
      let matched = false;
      for (const wcr of wildcardRules) {
        if (hasOwn(this._rulesCompiled, wcr)) {
          check = this._rulesCompiled[wcr];
          matched = true;
        }
      }
      if (matched && this._memoize) {
        // Cached until the next add/remove recompiles the rules.
        this._rulesCompiled[rule] = check as boolean | RBAC.WhenFn;
      }
    }

    if (typeof check === 'function') {
      return checkWhen ? (check as RBAC.WhenFn)(context) : true;
    }
    // Anything but `true` (e.g. an invalid `when` value) denies access.
    return check === true;
  }
}

/**
 * Types used by {@link (RBAC:class)}.
 * @public
 */
export namespace RBAC {
  /**
   * Dynamic condition check function.
   */
  // `any`, not `unknown`: a `when` typed for a specific context, e.g.
  // `(ctx: { userId: string }) => boolean`, must stay assignable to `WhenFn`.
  // oxlint-disable-next-line typescript/no-explicit-any
  export type WhenFn<TContext = any> = (
    context: TContext,
  ) => boolean | Promise<boolean>;
  /**
   * Interherence references.
   * @see {@link (RBAC:namespace).RoleRules}
   */
  export interface Refs {
    /**
     * Role rules.
     * {@link (RBAC:namespace).RoleRules}
     */
    [roleName: string]: RoleRules;
  }
  /**
   * Operation permission list.
   */
  export interface OperationRules {
    /**
     * Operation permission.
     * @description `true` if allowed or `function` if need additional dynamic checks
     * @see {@link (RBAC:namespace).WhenFn}
     */
    [operationName: string]: boolean | WhenFn;
  }
  /**
   * Resource operations list.
   * @see {@link (RBAC:namespace).OperationRules}
   */
  export interface ResourceRules {
    /**
     * Resoure operation.
     */
    [resourceName: string]: OperationRules;
  }
  /**
   * Role's resources list.
   * @see {@link (RBAC:namespace).ResourceRules}
   */
  export interface RoleRules {
    /**
     * Resource permissions list.
     */
    [roleName: string]: ResourceRules;
  }
  /**
   * Resoure permission.
   */
  export interface ResourcePermission {
    /**
     * Resourece name or resource with operation.
     * @example "foo"
     * @example "foo:read"
     */
    name: string;
    /**
     * Operation name.
     * @example "read"
     */
    operation?: string | undefined;
    /**
     * Dynamic condition check function.
     * @see {@link (RBAC:namespace).WhenFn}
     */
    when?: WhenFn | undefined;
  }
  /**
   * List of RBAC rules and inherited roles.
   */
  export interface RulesObject {
    /**
     * List of resource and permissions.
     * @example
     * ```ts
     * can: ["foo:create", "bar:*", "*:read"]
     * can: ["*"]
     * can: [{
     *   name: "baz",
     *   operation: "create",
     *   when: (ctx) => {
     *     return ctx.user.id === ctx.obj.creatorId
     *   }
     * }]
     * ```
     * @see {@link (RBAC:namespace).ResourcePermission}
     */
    can: Array<string | ResourcePermission>;
    /**
     * Optionally extend permissions from other roles.
     */
    inherits?: Array<string> | undefined;
  }
  /**
   * RBAC options.
   */
  export interface Options {
    /**
     * List of roles and their permissions.
     * @see {@link (RBAC:namespace).RulesObject}
     */
    roles?:
      | {
          /**
           * Role and it's permissions.
           */
          [roleName: string]: RBAC.RulesObject;
        }
      | undefined;
    /**
     * If true makes wildcard matches faster.
     * @default true
     */
    memoize?: boolean | undefined;
  }
}

export default RBAC;
