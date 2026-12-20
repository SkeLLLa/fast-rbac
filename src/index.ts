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

/**
 * @private
 */
function hasOwn(object: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key) as boolean;
}

/**
 * RBAC classref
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
    rule: boolean | RBAC.WhenFn
  ): void {
    const resRule = (this._rules[role] =
      this._rules[role] || createDict<RBAC.OperationRules>());
    const opRule = (resRule[resource] =
      resRule[resource] || createDict<boolean | RBAC.WhenFn>());
    opRule[operation] = rule;
  }

  private _addPermission(
    role: string,
    permission: string | RBAC.ResourcePermission
  ): void {
    if (typeof permission === 'string') {
      const [resource, operation = WILDCARD] = permission.split(SEPARATOR);
      this._setRule(role, resource, operation, true);
    } else if (
      permission !== null &&
      typeof permission === 'object' &&
      typeof permission.name === 'string'
    ) {
      const [resource, operation] = permission.operation
        ? [permission.name, permission.operation]
        : permission.name.split(SEPARATOR);
      this._setRule(
        role,
        resource,
        // `{ name: 'foo' }` without operation keeps its historical meaning.
        String(operation),
        typeof permission.when !== 'undefined' ? permission.when : true
      );
    }
  }

  /**
   * Roles whose own rules make up the role's permissions, in merge order:
   * ancestors first (depth-first, parents in declared order), the role last.
   * Each role is visited once, so self references, cycles and repeated
   * ancestors are skipped instead of recursing forever.
   */
  private _lineage(role: string): Array<string> {
    const order: Array<string> = [];
    const visited = createDict<boolean>();
    const visit = (current: string): void => {
      if (visited[current]) {
        return;
      }
      visited[current] = true;
      for (const parent of this._inherits[current] || []) {
        visit(parent);
      }
      order.push(current);
    };
    visit(role);
    return order;
  }

  private _compile(): void {
    const compiled = createDict<boolean | RBAC.WhenFn>();
    const roles = createDict<boolean>();
    for (const role of Object.keys(this._rules)) {
      roles[role] = true;
    }
    for (const role of Object.keys(this._inherits)) {
      roles[role] = true;
    }
    for (const role of Object.keys(roles)) {
      // Later sources override earlier ones, so own rules win over inherited.
      for (const source of this._lineage(role)) {
        const resRule = this._rules[source];
        if (!resRule) {
          continue;
        }
        for (const resource of Object.keys(resRule)) {
          const opRule = resRule[resource];
          for (const operation of Object.keys(opRule)) {
            compiled[[role, resource, operation].join(SEPARATOR)] =
              opRule[operation];
          }
        }
      }
    }
    // Replacing the map also drops wildcard results memoized by `can`.
    this._rulesCompiled = compiled;
  }

  /**
   * RBAC constructor
   * @param options RBAC options
   */
  constructor(options: RBAC.Options = {}) {
    const { roles = {}, memoize = true } = options || {};
    this._memoize = memoize;

    for (const roleName of Object.keys(roles || {})) {
      const permissions = roles[roleName];
      const can =
        permissions && Array.isArray(permissions.can) ? permissions.can : [];
      const inherits =
        permissions && Array.isArray(permissions.inherits)
          ? permissions.inherits.filter((p) => typeof p === 'string')
          : [];
      this._rules[roleName] =
        this._rules[roleName] || createDict<RBAC.OperationRules>();
      for (const permission of can) {
        this._addPermission(roleName, permission);
      }
      if (inherits.length !== 0) {
        this._inherits[roleName] = inherits;
      }
    }
    this._compile();
  }

  /**
   * Adds new role to rules.
   * @public
   * @version 1.1.X
   * @param role user role
   * @param resource resource to access
   * @param operation allowed operation
   * @param when function for additional checks
   */
  public add(
    role: string,
    resource: string,
    operation: string,
    when?: RBAC.WhenFn
  ): void {
    this._setRule(
      role,
      resource,
      operation,
      typeof when === 'undefined' ? true : when
    );
    this._compile();
  }

  /**
   * Remove rule(s).
   * Removing `role:*:*` also drops the role's inheritance, so the role and
   * roles inheriting from it keep none of its permissions.
   * @public
   * @version 1.1.X
   * @param role user role
   * @param resource resource to access
   * @param operation operation
   */
  public remove(role: string, resource = '*', operation = '*'): void {
    const resRule = this._rules[role];
    if (resource === WILDCARD && operation === WILDCARD) {
      // role:*:*
      delete this._rules[role];
      delete this._inherits[role];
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
   * @param role user role
   * @param resource resource to access
   * @param operation operation on resource
   * @returns true if role has access to resources
   */
  public can(role: string, resource: string, operation?: string): boolean;

  /**
   * Checks if user can perform operation with checking when condition if it's provided.
   * @public
   * @version 1.X.X
   * @param role user role
   * @param resource resource to access
   * @param operation operation on resource
   * @param context context passed to when function, set it to null
   * @returns true if role has access to resources.
   */
  public can<TContext = any>(
    role: string,
    resource: string,
    operation: string,
    context: TContext
  ): Promise<boolean>;

  public can<TContext = any>(
    role: string,
    resource: string,
    operation: string,
    context?: TContext
  ): boolean | Promise<boolean> {
    let check: unknown = false;
    const checkWhen = typeof context !== 'undefined';
    const rule = [role, resource, operation].join(SEPARATOR);
    if (hasOwn(this._rulesCompiled, rule)) {
      check = this._rulesCompiled[rule];
    } else {
      const wildcardRules = [
        [role, resource, WILDCARD].join(SEPARATOR),
        [role, WILDCARD, operation].join(SEPARATOR),
        [role, WILDCARD, WILDCARD].join(SEPARATOR),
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

export namespace RBAC {
  /**
   * Dynamic condition check function.
   */
  export type WhenFn<TContext = any> = (
    context: TContext
  ) => boolean | Promise<boolean>;
  /**
   * Interherence references.
   * @see {@link RBAC.RoleRules}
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
     * @see {@link RBAC.WhenFn}
     */
    [operationName: string]: boolean | WhenFn;
  }
  /**
   * Resource operations list.
   * @type Object<string, {@link RBAC.OperationRules}>
   * @see {@link RBAC.OperationRules}
   */
  export interface ResourceRules {
    /**
     * Resoure operation.
     */
    [resourceName: string]: OperationRules;
  }
  /**
   * Role's resources list.
   * @type Object<string, {@link RBAC.ResourceRules}>
   * @see {@link RBAC.ResourceRules}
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
    operation?: string;
    /**
     * Dynamic condition check function.
     * @see {@link RBAC.WhenFn}
     */
    when?: WhenFn;
  }
  /**
   * List of RBAC rules and inherited roles.
   */
  export interface RulesObject {
    /**
     * List of resource and permissions.
     * @example
     * can: ["foo:create", "bar:*", "*:read"]
     * can: ["*"]
     * can: [{
     *   name: "baz",
     *   operation: "create",
     *   when: (ctx) => {
     *     return ctx.user.id === ctx.obj.creatorId
     *   }
     * }]
     * @see {@link RBAC.ResourcePermission}
     */
    can: Array<string | ResourcePermission>;
    /**
     * Optionally extend permissions from other roles.
     */
    inherits?: Array<string>;
  }
  /**
   * RBAC options.
   */
  export interface Options {
    /**
     * List of roles and their permissions.
     * @type Object<string, {@link RBAC.RulesObject}>
     * @see {@link RBAC.RulesObject}
     */
    roles?: {
      /**
       * Role and it's permissions.
       */
      [roleName: string]: RBAC.RulesObject;
    };
    /**
     * If true makes wildcard matches faster.
     * @default true
     */
    memoize?: boolean;
  }
}

export default RBAC;
