import { AlertTriangle } from 'lucide-react'
import { guestsText, roomsText, t } from '../i18n'

/** A red note for when the guest asked for fewer rooms than the group needs and we raised the number: it says the group does not fit and to add more rooms. Nothing shows when nothing was raised. */
export function CapacityAlert({ asked, rooms, adults, kids, small = false }: { asked: number; rooms: number; adults: number; kids: number[]; small?: boolean }) {
  if (!asked || rooms <= asked) return null
  return (
    <div className={`capacity-alert${small ? ' capacity-alert--small' : ''}`} role="alert">
      <AlertTriangle aria-hidden />
      <span>
        <strong>{t('Capacity exceeded: {rooms} cannot hold {guests}.', { rooms: roomsText(asked), guests: guestsText(adults, kids) })}</strong>
        {t('We set {rooms} for your group. Add more rooms if you need more space.', { rooms: roomsText(rooms) })}
      </span>
    </div>
  )
}
