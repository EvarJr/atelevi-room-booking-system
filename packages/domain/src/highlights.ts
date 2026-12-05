/** The four short selling points under the search box on the home page. Staff pick the icon from this fixed list, so no outside picture or code is ever saved. */
export const HIGHLIGHT_ICONS = ['waves', 'sparkles', 'pin', 'chat', 'wind', 'wifi', 'sun', 'bed', 'coffee', 'utensils', 'car', 'heart', 'shield', 'clock', 'palm', 'star', 'compass'] as const
export type HighlightIcon = (typeof HIGHLIGHT_ICONS)[number]
export interface Highlight { icon: HighlightIcon; title: string; text: string }
export const HIGHLIGHT_MAX = 4
export const DEFAULT_HIGHLIGHTS: Highlight[] = [
  { icon: 'waves', title: '7-minute walk', text: 'to White Beach' },
  { icon: 'sparkles', title: 'Fresh, cool rooms', text: 'with air-conditioning' },
  { icon: 'pin', title: 'Easy to find', text: 'near Station 2' },
  { icon: 'chat', title: 'Real local help', text: 'on Messenger' },
]
