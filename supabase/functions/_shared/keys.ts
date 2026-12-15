/**
 * Pure cache-key builders + validators shared by Edge Functions.
 *
 * Kept dependency-free (no Deno/npm imports) so the same module can be unit
 * tested from the Node test runner. ALL keys are tenant-scoped: a cache key
 * must never allow one restaurant to read another restaurant's data.
 */

export const QR_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PREFIX = "baros:qr";

/** qr_token -> restaurant_id mapping (small, long-ish TTL). */
export function qrTokenMapKey(qrToken: string): string {
  return `${PREFIX}:tok2rest:${qrToken}`;
}

/** Static menu payload (restaurant, table, categories, products) per restaurant. */
export function qrMenuKey(restaurantId: string): string {
  return `${PREFIX}:menu:${restaurantId}`;
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && QR_UUID_RE.test(value);
}
