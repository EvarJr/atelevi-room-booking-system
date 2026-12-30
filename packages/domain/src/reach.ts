// A way to reach the guest if they never send the message in Messenger or WhatsApp: a mobile number or their Messenger name.
export interface ReachSettings { required: boolean }
export const REACH_DEFAULT: ReachSettings = { required: true }

/** Anything unreadable means required: the safe side. Only an explicit false turns it off. */
export function readReach(v: unknown): ReachSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return { required: o.required !== false }
}

/** True when the guest gave at least one way to be reached. */
export const hasReach = (c: { phone?: string; messenger?: string } | undefined): boolean => Boolean(c && (c.phone?.trim() || c.messenger?.trim()))
