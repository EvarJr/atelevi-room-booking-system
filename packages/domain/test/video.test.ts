import { describe, expect, it } from 'vitest'
import { videoOf } from '../src/video'

describe('room video links', () => {
  it('turns YouTube links into the privacy-friendly player', () => {
    for (const u of ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5', 'https://m.youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ'])
      expect(videoOf(u)).toEqual({ kind: 'youtube', src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0' })
  })
  it('reads Vimeo, Facebook and direct files', () => {
    expect(videoOf('https://vimeo.com/123456789')).toEqual({ kind: 'vimeo', src: 'https://player.vimeo.com/video/123456789' })
    expect(videoOf('https://www.facebook.com/atelevi/videos/123456789/')?.kind).toBe('facebook')
    expect(videoOf('https://fb.watch/abc123/')?.kind).toBe('facebook')
    expect(videoOf('https://cdn.example.com/rooms/twin.mp4')).toEqual({ kind: 'file', src: 'https://cdn.example.com/rooms/twin.mp4' })
  })
  it('refuses anything unsafe or unplayable', () => {
    for (const u of ['http://youtu.be/dQw4w9WgXcQ', 'javascript:alert(1)', 'https://evil.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com/watch?v="><script>', 'https://user:pw@youtu.be/dQw4w9WgXcQ', 'https://example.com/page.html', 'https://www.facebook.com/atelevi', '', 42, null])
      expect(videoOf(u)).toBeNull()
  })
})
