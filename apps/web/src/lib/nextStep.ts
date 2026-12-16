// What staff should do next with an inquiry, in plain words. Pure, so the screen only shows it.
import { toDay } from '@atelevi/domain/dates'
import type { InquiryRow } from './staffApi'

export interface NextStep { tone: 'info' | 'warning' | 'success' | 'muted'; title: string; text: string }

/** "today", "tomorrow", "in 5 days", "3 days ago": how far a date is from today. */
export function whenIs(date: string, today: string): string {
  const d = toDay(date) - toDay(today)
  if (d === 0) return 'today'
  if (d === 1) return 'tomorrow'
  if (d === -1) return 'yesterday'
  return d > 0 ? `in ${d} days` : `${-d} days ago`
}

export function nextStep(i: InquiryRow, today: string): NextStep {
  if (i.canEdit === false) return { tone: 'muted', title: 'View only', text: `This inquiry is handled by ${i.bookedByName ?? 'another admin'}. You can read it and copy the quotation.` }
  switch (i.status) {
    case 'New':
      return i.roomsToChoose
        ? { tone: 'warning', title: 'Choose the room, then reply', text: 'The guest picked a type with more than one room. Pick the real room below, copy the quotation and reply on Messenger.' }
        : { tone: 'info', title: 'Reply to the guest', text: 'Copy the quotation, send it on Messenger, then mark this Quoted (quote sent).' }
    case 'Replied':
    case 'Quoted':
    case 'Positive inquiry':
      return i.roomsToChoose
        ? { tone: 'warning', title: 'Choose the room before booking', text: 'Booking is locked until you pick which real room the guest gets.' }
        : { tone: 'info', title: 'Waiting for the guest', text: 'When they confirm and send the down payment, mark this Booked. The system will recheck the details first.' }
    case 'Booked':
      return { tone: 'success', title: `Booked. Guest arrives ${whenIs(i.checkIn, today)}`, text: 'These nights are closed to other guests. To change the room or dates, move it back to Replied first.' }
    default:
      return { tone: 'muted', title: i.status, text: 'This inquiry is closed. You can reopen it by choosing another status.' }
  }
}
