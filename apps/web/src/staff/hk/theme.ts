import { useEffect, useState } from 'react'

/** The two looks of the housekeeping page. Each device remembers its own choice. */
export type HkTheme = 'classy' | 'game'
export const THEMES: { id: HkTheme; label: string; hint: string }[] = [
  { id: 'game', label: 'Game', hint: 'Bright and playful' },
  { id: 'classy', label: 'Classy', hint: 'Dark and elegant' },
]
const KEY = { theme: 'atelevi-hk-theme', me: 'atelevi-hk-me', sound: 'atelevi-hk-sound' }
const read = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d } catch { return d } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

/** A value kept in the browser (the look, who is working, sound on or off). */
function useKept(key: string, initial: string): [string, (v: string) => void] {
  const [v, set] = useState(() => read(key, initial))
  return [v, (n: string) => { set(n); write(key, n) }]
}
export const useHkTheme = (): [HkTheme, (t: HkTheme) => void] => { const [v, s] = useKept(KEY.theme, 'game'); return [v === 'classy' ? 'classy' : 'game', (t) => s(t)] }
export const useHkMe = () => useKept(KEY.me, '')
export const useHkSound = (): [boolean, (on: boolean) => void] => { const [v, s] = useKept(KEY.sound, '0'); return [v === '1', (on) => s(on ? '1' : '0')] }

/** The title for each level, in the voice of each look. */
const TITLES: Record<HkTheme, string[]> = {
  game: ['Rookie', 'Tidy Pro', 'Sparkle Star', 'Room Wizard', 'Shine Master', 'Hero', 'Legend'],
  classy: ['Attendant', 'Senior Attendant', 'Room Specialist', 'Floor Captain', 'Head Attendant', 'Master of the House', 'Grand Concierge'],
}
export const titleFor = (t: HkTheme, level: number) => TITLES[t][Math.min(level, TITLES[t].length) - 1]

/** A kind word after each room. Picked by the room count so it does not repeat the same one twice in a row. */
const THANKS: Record<HkTheme, string[]> = {
  game: ['Sparkling! Thank you!', 'Another room shines because of you!', 'You make guests smile before they even arrive!', 'Great work, you are on fire!', 'Fresh, clean and ready. Thank you!', 'The team is lucky to have you!'],
  classy: ['Beautifully done. Thank you.', 'The next guest will feel the care you put in.', 'Your attention to detail is appreciated.', 'A room fit for a welcome. Thank you.', 'Quietly excellent work.', 'Thank you for the care you give this house.'],
}
export const thanksFor = (t: HkTheme, n: number) => THANKS[t][n % THANKS[t].length]

/** A short, soft two-note chime (no sound file needed). Only when the person switched sound on. */
export function chime(level = false) {
  try {
    const A = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new A(), notes = level ? [523, 659, 784, 1047] : [659, 880]
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.12
      o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35)
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.4)
    })
    window.setTimeout(() => void ctx.close(), 1500)
  } catch { /* no audio here: fine */ }
}

/** Re-renders every second while `on`, for a running clock. */
export function useNow(on: boolean, every = 1000): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { if (!on) return; setNow(Date.now()); const id = window.setInterval(() => setNow(Date.now()), every); return () => window.clearInterval(id) }, [on, every])
  return now
}
