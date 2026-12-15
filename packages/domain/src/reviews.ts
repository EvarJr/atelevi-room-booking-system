// Guest reviews shown on the guest site. A super admin copies them from the hotel's Facebook page.
// By house rule a guest's name is never shown to guests, so a review carries only its words, a short label and the month.
export interface Review { id: string; text: string; label: string; month: string; visible: boolean }
export const REVIEW_LIMITS = { reviews: 40, text: 600, label: 60 } as const

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
/** Reads whatever is saved. Anything malformed is dropped, so a bad save never breaks the guest page. */
export function readReviews(v: unknown): Review[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((x): Review[] => {
    if (!x || typeof x !== 'object') return []
    const r = x as Record<string, unknown>
    if (typeof r.id !== 'string' || typeof r.text !== 'string' || !r.text.trim()) return []
    return [{ id: r.id, text: r.text.trim().slice(0, REVIEW_LIMITS.text), label: typeof r.label === 'string' ? r.label.trim().slice(0, REVIEW_LIMITS.label) : '', month: typeof r.month === 'string' && MONTH.test(r.month) ? r.month : '', visible: r.visible !== false }]
  })
}
/** What guests see: visible reviews, newest month first (ones with no month last). */
export const guestReviews = (all: Review[]): Review[] =>
  all.filter((r) => r.visible).sort((a, b) => (b.month || '').localeCompare(a.month || ''))
/** "March 2026" for a saved "2026-03". */
export const monthText = (m: string): string => (MONTH.test(m) ? new Date(m + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : '')
