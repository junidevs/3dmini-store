declare global {
  // Read by get-nonce (react-remove-scroll) and by our own runtime <style> tags.
  var __webpack_nonce__: string | undefined;
}

/**
 * Radix primitives inject runtime <style> tags (scroll lock, select viewport). Under the strict
 * nonce CSP they need the request nonce; the root layout passes it once and every primitive
 * reads it from this global. A no-op on the server.
 */
export function exposeNonce(nonce: string | undefined): void {
  if (typeof window !== 'undefined' && nonce) globalThis.__webpack_nonce__ = nonce;
}

/** The nonce exposed by {@link exposeNonce}, for `<style nonce>` props (client only). */
export function runtimeNonce(): string | undefined {
  return typeof window === 'undefined' ? undefined : globalThis.__webpack_nonce__;
}
