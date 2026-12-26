/**
 * The assistant and messaging panels share one corner of the screen, so
 * opening one closes the other. Anything can open them by name.
 */
const EVENT = 'queueless:dock';

export const openDock = (name) => window.dispatchEvent(new CustomEvent(EVENT, { detail: name }));

export function onDock(fn) {
  const handler = (e) => fn(e.detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
