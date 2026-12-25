/** The words on the "Explore the hotel" page. A super admin edits all of it in Content; nothing here is code, so it is saved as plain text. */
import type { HighlightIcon } from './highlights'

export interface Chip { icon: HighlightIcon; text: string }
export interface Explore {
  heroEyebrow: string; heroTitle: string; heroText: string; heroButton: string
  story: { title: string; text: string }
  amenities: { title: string; items: string[] }
  location: { title: string; chips: Chip[] }
  dining: { title: string; text: string; chips: Chip[] }
  activities: { title: string; items: string[] }
  tips: { title: string; items: string[] }
  rules: { title: string; items: string[] }
  /** Shown on every room marked pet friendly (which rooms is set per room, in the Pets tab of Rooms). */
  pets: { title: string; items: string[] }
  /** The questions and answers at the bottom of the home page. */
  faq: { eyebrow: string; title: string; items: { q: string; a: string }[] }
}
export const EXPLORE_LIMITS = { title: 60, text: 800, item: 120, chip: 50, items: 20, chips: 8, faq: 12, answer: 500 } as const

export const DEFAULT_EXPLORE: Explore = {
  heroEyebrow: 'What to look forward to', heroTitle: 'Slow mornings, short walks to the sand.', heroText: 'Everything you need to know about staying with us.', heroButton: 'Check available rooms',
  story: { title: 'Our story', text: 'A family-run stay a few minutes from White Beach. We keep things simple: clean rooms, cool air, hot showers and people who answer your messages.' },
  amenities: { title: 'In every room', items: ['Air-conditioning', 'Hot shower', 'Wi-Fi', 'Daily cleaning', 'Luggage storage', 'Free drinking water'] },
  location: { title: 'Where we are', chips: [{ icon: 'waves', text: '7 min to the beach' }, { icon: 'compass', text: '10 min to D’Mall' }, { icon: 'clock', text: '25 min from Caticlan jetty' }] },
  dining: { title: 'Eat nearby', text: 'Breakfast spots, grilled seafood and late-night noodles are all within a short walk. Ask us for our favourites.', chips: [{ icon: 'utensils', text: 'Breakfast 5 min' }, { icon: 'utensils', text: 'Seafood 8 min' }] },
  activities: { title: 'Things to do', items: ['Island hopping', 'Sunset sailing', 'Snorkelling', 'Paddle boarding', 'Puka Shell beach', 'Sunset at White Beach'] },
  tips: { title: 'Good to know', items: ['Check-in from 2:00 PM, check-out before 11:00 AM.', 'The ferry from Caticlan runs through the day; message us your arrival time.', 'Pack light: some paths are sandy.'] },
  pets: { title: 'Pet policy', items: ['Dogs and cats are welcome in the rooms marked pet friendly.', 'Send us your pet\'s vaccination card and vet health certificate before you arrive.', 'Keep your pet leashed or in a carrier in shared areas, and never leave it alone in the room.', 'Clean up after your pet. Any damage is the owner\'s responsibility.'] },
  rules: { title: 'House rules', items: ['Quiet hours from 10:00 PM.', 'No smoking inside rooms.', 'Visitors are welcome in the lobby only.'] },
  faq: { eyebrow: 'Good to know', title: 'Before you pack', items: [
    { q: 'Do I pay online?', a: 'No. Send an inquiry and our staff will confirm everything with you on Messenger.' },
    { q: 'How fast will staff reply?', a: 'Usually within a few hours. Your reference code helps us find your details quickly.' },
    { q: 'Can a large group book several rooms?', a: 'Yes. Select as many rooms as you need and we will suggest how to split your guests. You can change the split.' },
    { q: 'Are the prices final?', a: 'The total you see is calculated from our current rates. Staff confirm it when they reply.' },
  ] },
}
/** Saved text wins; anything missing (an older save) falls back to the standard text. */
export const withExploreDefaults = (saved: Partial<Explore> | undefined): Explore => ({ ...DEFAULT_EXPLORE, ...(saved ?? {}) })
