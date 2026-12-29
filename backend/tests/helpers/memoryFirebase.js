const { buildRefs } = require('../../src/config/refs');

/**
 * In-memory stand-in for src/config/firebase. It copies the Realtime Database
 * behaviour the services depend on: null deletes a key, update() accepts
 * "a/b" paths, undefined is rejected, and illegal keys throw.
 */
function createMemoryFirebase() {
  const store = {};

  function assertPath(path) {
    // eslint-disable-next-line no-control-regex
    if (/[.#$[\]\u0000-\u001f\u007f]/.test(path)) throw new Error(`Invalid database path: ${path}`);
  }
  function get(path) {
    return path.split('/').reduce((acc, key) => (acc === null || acc === undefined ? undefined : acc[key]), store);
  }
  function remove(path) {
    const keys = path.split('/');
    let node = store;
    for (let i = 0; i < keys.length - 1; i++) {
      if (!node[keys[i]]) return;
      node = node[keys[i]];
    }
    delete node[keys[keys.length - 1]];
  }
  function clean(value, path) {
    if (value === undefined) throw new Error(`Database value at ${path} is undefined`);
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.length ? value.map((v, i) => clean(v, `${path}/${i}`)) : null;
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const c = clean(v, `${path}/${k}`);
      if (c !== null) out[k] = c;
    }
    return Object.keys(out).length ? out : null;
  }
  function set(path, value) {
    const next = clean(value, path);
    if (next === null) return remove(path);
    const keys = path.split('/');
    let node = store;
    for (let i = 0; i < keys.length - 1; i++) {
      if (node[keys[i]] === null || typeof node[keys[i]] !== 'object') node[keys[i]] = {};
      node = node[keys[i]];
    }
    node[keys[keys.length - 1]] = next;
    return undefined;
  }
  const copy = (v) => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)));

  function makeRef(path) {
    assertPath(path);
    return {
      once: async () => {
        const value = copy(get(path));
        return { exists: () => value !== null, val: () => value };
      },
      set: async (value) => set(path, value),
      update: async (patch) => {
        Object.entries(patch).forEach(([k, v]) => set(`${path}/${k}`, v));
      },
      remove: async () => remove(path),
      transaction: async (fn) => {
        const next = fn(copy(get(path)));
        if (next === undefined) return { committed: false };
        set(path, next);
        return { committed: true, snapshot: { val: () => next } };
      },
    };
  }

  const refs = buildRefs(makeRef);

  return { admin: {}, db: { ref: makeRef }, refs, __store: store };
}

module.exports = { createMemoryFirebase };
