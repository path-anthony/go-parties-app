/* Block LAUNCH2 (S9-CONTRACT section 27). Whether the EVENT address is inside
   GO's delivery area, as the admin decides it: a straight line from the
   center of its ZIP to the event's place as Google found it. The store never
   decides inside or outside itself and never measures; it reads `outside` and
   shows the owner's message. "unknown" (no measure) goes on as normal.
   `miles` is for display only. */

export interface DeliveryArea {
  status: "inside" | "outside" | "unknown"
  outside: boolean
  miles: number | null
  radiusMiles: number | null
  /* The owner's message with the phone filled in, set when outside. */
  message: string | null
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null)

export function parseDeliveryArea(v: unknown): DeliveryArea | null {
  const d = v as Record<string, unknown> | null | undefined
  if (!d || typeof d !== "object") return null
  const status = d.status === "inside" || d.status === "outside" || d.status === "unknown" ? d.status : null
  if (!status) return null
  const outside = d.outside === true || status === "outside"
  return {
    status,
    outside,
    miles: num(d.miles),
    radiusMiles: num(d.radiusMiles),
    message: typeof d.message === "string" && d.message.trim() ? d.message.trim() : null,
  }
}

/* When the admin sent no wording, a plain line in the same register. */
export const OUTSIDE_FALLBACK = "It looks like you're outside of our delivery radius, but we have your party and would love to connect you with one of our partners in your area. Please call or text us."
