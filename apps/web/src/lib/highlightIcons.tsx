import { Armchair, BedDouble, Car, Clock, Coffee, Compass, Heart, MapPin, MessageCircle, Palmtree, ShieldCheck, Sparkles, Star, Sun, Utensils, Waves, Wifi, Wind, type LucideIcon } from 'lucide-react'
import type { HighlightIcon } from '@atelevi/domain/highlights'

/** Icon choices for the home page highlights. The names are the ones the server accepts (packages/domain/src/highlights.ts). */
export const HIGHLIGHT_ICON: Record<HighlightIcon, { Icon: LucideIcon; label: string }> = {
  waves: { Icon: Waves, label: 'Beach' }, sparkles: { Icon: Sparkles, label: 'Fresh and clean' }, pin: { Icon: MapPin, label: 'Location' }, chat: { Icon: MessageCircle, label: 'Chat' },
  wind: { Icon: Wind, label: 'Air-conditioning' }, wifi: { Icon: Wifi, label: 'Wi-Fi' }, sun: { Icon: Sun, label: 'Sun' }, bed: { Icon: BedDouble, label: 'Bed' },
  coffee: { Icon: Coffee, label: 'Coffee' }, utensils: { Icon: Utensils, label: 'Food' }, car: { Icon: Car, label: 'Transport' }, heart: { Icon: Heart, label: 'Heart' },
  shield: { Icon: ShieldCheck, label: 'Safe' }, clock: { Icon: Clock, label: 'Time' }, palm: { Icon: Palmtree, label: 'Island' }, star: { Icon: Star, label: 'Star' }, compass: { Icon: Compass, label: 'Directions' },
}
export const iconOf = (id: string) => (HIGHLIGHT_ICON as Record<string, { Icon: LucideIcon }>)[id]?.Icon ?? Armchair
