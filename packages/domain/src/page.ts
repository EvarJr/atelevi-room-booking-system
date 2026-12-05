/** Turns whatever a super admin pastes for the Facebook page (a link from the browser, an m.me link, a bare name, an @name) into the page name Messenger needs. Returns '' for nothing and null when it is not a page. */
export function pageFromLink(input: string): string | null {
  let s = input.trim()
  if (!s) return ''
  s = s.replace(/^@/, '')
  if (!/[/?]/.test(s) && !/^(https?:)?\/\//i.test(s)) return /^[A-Za-z0-9.\-_]{3,80}$/.test(s) ? s : null
  let u: URL
  try { u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`) } catch { return null }
  const raw = u.hostname.toLowerCase(), host = raw === 'm.me' ? raw : raw.replace(/^(www|m|web|mbasic|business|l)\./, '')
  const segs = u.pathname.split('/').filter(Boolean)
  const ok = (v: string | undefined) => (v && /^[A-Za-z0-9.\-_]{3,80}$/.test(v) ? v : null)
  if (host === 'm.me') return ok(segs[0])
  if (host !== 'facebook.com' && host !== 'fb.com' && host !== 'fb.me') return null
  if (host === 'fb.me') return ok(segs[0])
  const first = (segs[0] ?? '').toLowerCase()
  if (first === 'profile.php') return ok(u.searchParams.get('id') ?? undefined)
  if (first === 'people' || first === 'pages') return ok([...segs].reverse().find((x) => /^\d{5,}$/.test(x)))
  if (['share', 'sharer', 'sharer.php', 'dialog', 'l.php', 'permalink.php', 'watch', 'groups', 'events', 'login', 'story.php', 'photo', 'photos', 'reel', 'marketplace'].includes(first)) return null
  return ok(segs[0])
}
