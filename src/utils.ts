/**
 * Sets property like plain assignment does, except that a new `__proto__` key
 * becomes own data instead of changing the object's prototype.
 * @private
 */
function setOwn(target: { [key: string]: any }, key: string, value: unknown) {
  if (
    key === '__proto__' &&
    !Object.prototype.hasOwnProperty.call(target, key)
  ) {
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  } else {
    target[key] = value;
  }
}

/**
 * @private
 */
export function flatten(
  object: { [key: string]: any },
  separator = '.',
): { [key: string]: any } {
  const isValidObject = (value: {}): boolean => {
    if (!value) {
      return false;
    }

    const isArray = Array.isArray(value);
    const isΟbject =
      Object.prototype.toString.call(value) === '[object Object]';
    const hasKeys = !!Object.keys(value).length;

    return !isArray && isΟbject && hasKeys;
  };

  const result: { [key: string]: any } = {};
  const walker = (
    child: { [key: string]: any },
    path: Array<string> = [],
  ): void => {
    for (const key of Object.keys(child)) {
      const value = child[key] as unknown;
      if (isValidObject(value as {})) {
        walker(value as { [key: string]: any }, path.concat([key]));
      } else {
        setOwn(result, path.concat([key]).join(separator), value);
      }
    }
  };

  walker(object);
  return result;
}

/**
 * Copies own enumerable string-keyed properties of `source` into `target`
 * with {@link setOwn}, so a `__proto__` key stays data. Used instead of
 * object spread, which may be compiled to `Object.assign`.
 * @private
 */
function copyOwn(target: { [key: string]: any }, source: unknown) {
  if (source === null || typeof source === 'undefined') {
    return target;
  }
  const from = source as { [key: string]: unknown };
  for (const key of Object.keys(from)) {
    setOwn(target, key, from[key]);
  }
  return target;
}

/**
 * Merges `srcs` into `dst`, left to right. Object values are merged one level
 * deep into a new object: the existing `dst` entry is read like a normal
 * property access (so an entry inherited from the prototype is included,
 * except for `__proto__`), and own enumerable properties of the source value
 * override it. Other values replace the entry. Every entry is written as an
 * own property of `dst`; `__proto__` keys never change any prototype.
 * @private
 */
export function mergeRoles(
  dst: { [key: string]: any },
  ...srcs: Array<{ [key: string]: any }>
): { [key: string]: any } {
  for (const src of srcs) {
    for (const [key, val] of Object.entries(src)) {
      if (typeof val === 'object') {
        const prev =
          key === '__proto__' && !Object.prototype.hasOwnProperty.call(dst, key)
            ? undefined
            : (dst[key] as unknown);
        setOwn(dst, key, copyOwn(copyOwn({}, prev), val));
      } else {
        setOwn(dst, key, val);
      }
    }
  }

  return dst;
}
