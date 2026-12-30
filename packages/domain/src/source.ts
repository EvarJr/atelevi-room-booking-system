// Where a guest came from, kept as one short word: facebook, google, direct... or a name the team put in a link (?src=fbpost).
// Only the word is kept, never the full address the guest came from.

/** The address guests are given in posts and ads (not the address staff happen to be on, such as a preview link). */
export const PUBLIC_SITE = 'https://atelevi.com'
export const SOURCE_LABEL: Record<string, string> = {
  direct: 'Typed the address or saved it', facebook: 'Facebook', messenger: 'Messenger', instagram: 'Instagram', whatsapp: 'WhatsApp',
  google: 'Google', search: 'Other search (Bing, Yahoo…)', tiktok: 'TikTok', youtube: 'YouTube', other: 'Another website',
}
/** A link name the team chose: lower case letters, digits, dash and underscore. Anything else is ignored. */
export const SRC_RE = /^[a-z0-9][a-z0-9_-]{0,23}$/

const HOSTS: [RegExp, string][] = [
  [/(^|\.)(facebook|fb)\.(com|me)$|(^|\.)fb\.watch$/, 'facebook'], [/(^|\.)(messenger\.com|m\.me)$/, 'messenger'], [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)(wa\.me|whatsapp\.com)$/, 'whatsapp'], [/(^|\.)google\.[a-z.]+$/, 'google'], [/(^|\.)(bing\.com|duckduckgo\.com|yahoo\.com|ecosia\.org|baidu\.com)$/, 'search'],
  [/(^|\.)tiktok\.com$/, 'tiktok'], [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
]

/** The source word for a visit. `src` is the ?src= or ?utm_source= value in the address, `referrer` the page the guest came from, `ownHost` this site.
 *  Returns '' when the guest only moved around inside the site (so an earlier source is kept). */
export function sourceOf(input: { src?: string | null; referrer?: string | null; ownHost?: string }): string {
  const named = (input.src ?? '').trim().toLowerCase()
  if (SRC_RE.test(named)) return named
  const ref = (input.referrer ?? '').trim()
  if (!ref) return 'direct'
  let host = ''
  try { host = new URL(ref).hostname.toLowerCase() } catch { return 'other' }
  if (!host) return 'other'
  if (input.ownHost && (host === input.ownHost.toLowerCase() || host.endsWith('.' + input.ownHost.toLowerCase()))) return ''
  return HOSTS.find(([re]) => re.test(host))?.[1] ?? 'other'
}
export const sourceLabel = (s: string): string => SOURCE_LABEL[s] ?? `Link “${s}”`
