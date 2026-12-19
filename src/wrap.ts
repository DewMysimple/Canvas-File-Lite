export type Undo = () => void;

// Patch individual instances only. When another plugin wraps our wrapper,
// leave its method in place and let our wrapper forward to the original.
export function wrap<K extends string, T extends Record<K, (...args: any[]) => unknown>>(
  target: T, key: K, make: (original: T[K]) => T[K], undo: Undo[]
): void {
  const own = Object.prototype.hasOwnProperty.call(target, key);
  const original = target[key];
  let invoke = make(original);
  const wrapper = function (this: T, ...args: unknown[]) {
    return invoke.apply(this, args);
  } as T[K];
  target[key] = wrapper;
  undo.push(() => {
    invoke = original;
    if (target[key] !== wrapper) return;
    if (own) target[key] = original;
    else Reflect.deleteProperty(target, key);
  });
}
