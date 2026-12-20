/**
 * Defines own enumerable property, even for keys like `__proto__`, where
 * plain assignment would change the object's prototype instead.
 * @private
 */
function setOwn(target: { [key: string]: any }, key: string, value: unknown) {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

/**
 * @private
 */
export function flatten(
  object: { [key: string]: any },
  separator = '.'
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
    path: Array<string> = []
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
 * @private
 */
export function mergeRoles(
  dst: { [key: string]: any },
  ...srcs: Array<{ [key: string]: any }>
): { [key: string]: any } {
  for (const src of srcs) {
    for (const [key, val] of Object.entries(src)) {
      if (typeof val === 'object') {
        const prev = Object.prototype.hasOwnProperty.call(dst, key)
          ? (dst[key] as Object)
          : undefined;
        setOwn(dst, key, { ...prev, ...val });
      } else {
        setOwn(dst, key, val);
      }
    }
  }

  return dst;
}
