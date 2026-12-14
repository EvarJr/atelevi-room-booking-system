// A room video is a link staff paste. Nothing is uploaded: YouTube, Vimeo and Facebook host it, or it is a direct .mp4 or .webm file.
export type VideoKind = 'youtube' | 'vimeo' | 'facebook' | 'file'
export interface Video { kind: VideoKind; /** the address a player loads */ src: string }
export const VIDEO_KIND_NAME: Record<VideoKind, string> = { youtube: 'YouTube', vimeo: 'Vimeo', facebook: 'Facebook', file: 'video file' }

/** Reads a pasted link. Returns null for anything that is not a safe, playable video link. */
export function videoOf(raw: unknown): Video | null {
  if (typeof raw !== 'string' || raw.length > 400) return null
  let u: URL
  try { u = new URL(raw.trim()) } catch { return null }
  if (u.protocol !== 'https:' || u.username || u.password) return null
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '')
  const id = /^[A-Za-z0-9_-]{6,20}$/
  if (host === 'youtu.be') { const v = u.pathname.slice(1).split('/')[0]; return id.test(v) ? { kind: 'youtube', src: `https://www.youtube-nocookie.com/embed/${v}?rel=0` } : null }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{6,20})/), v = m?.[1] ?? (u.pathname === '/watch' ? u.searchParams.get('v') : null)
    return v && id.test(v) ? { kind: 'youtube', src: `https://www.youtube-nocookie.com/embed/${v}?rel=0` } : null
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') { const m = u.pathname.match(/(\d{5,12})(?:\/([0-9a-f]{6,16}))?\/?$/); return m ? { kind: 'vimeo', src: `https://player.vimeo.com/video/${m[1]}${m[2] ? `?h=${m[2]}` : ''}` } : null }
  if (host === 'facebook.com' || host === 'fb.watch') {
    if (host === 'facebook.com' && !/\/(videos?|reel|watch)\b/.test(u.pathname)) return null
    return { kind: 'facebook', src: `https://www.facebook.com/plugins/video.php?show_text=false&href=${encodeURIComponent(u.origin + u.pathname + (host === 'facebook.com' && u.pathname === '/watch' ? u.search : ''))}` }
  }
  if (/\.(mp4|webm)$/i.test(u.pathname)) return { kind: 'file', src: u.href }
  return null
}
