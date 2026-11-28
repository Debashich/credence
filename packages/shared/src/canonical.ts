// Deterministic JSON. Anything that is not plain JSON is an error, never dropped.
export class CanonicalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CanonicalError';
  }
}

function text(s: string): string {
  if (/\p{Surrogate}/u.test(s)) throw new CanonicalError('Lone surrogate in string');
  return s.normalize('NFC');
}

export function canonical(value: unknown): string {
  const seen = new Set<object>();

  const walk = (v: unknown): string => {
    if (v === null || typeof v === 'boolean') return String(v);
    if (typeof v === 'string') return JSON.stringify(text(v));
    if (typeof v === 'number') {
      if (!Number.isFinite(v) || (Number.isInteger(v) && !Number.isSafeInteger(v))) {
        throw new CanonicalError('Unsupported number');
      }
      return JSON.stringify(v);
    }
    if (typeof v !== 'object') throw new CanonicalError(`Unsupported type: ${typeof v}`);
    if (seen.has(v)) throw new CanonicalError('Circular structure');
    seen.add(v);

    let out: string;
    if (Array.isArray(v)) {
      out = `[${Array.from(v, walk).join(',')}]`; // holes become undefined and throw
    } else {
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) {
        throw new CanonicalError('Only plain objects are allowed');
      }
      const entries = Object.entries(v).map(([k, x]) => [text(k), x] as const);
      if (new Set(entries.map(e => e[0])).size !== entries.length) {
        throw new CanonicalError('Duplicate key after normalisation');
      }
      entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      out = `{${entries.map(([k, x]) => `${JSON.stringify(k)}:${walk(x)}`).join(',')}}`;
    }
    seen.delete(v);
    return out;
  };

  return walk(value);
}
