import { useEffect } from 'react'
import { LIVE } from '../state'
import { can, type Grants } from '@atelevi/domain/roles'
import { maybeStaff, refreshStaff, staffSession } from '../staff/session'

/** Who may check rooms and make a quote for a guest: the owners, and jobs that can edit inquiries. */
export const canQuote = (user: { role: string; grants: Grants }) => user.role === 'super' || can(user.grants, 'inquiries', 'edit')

/** True when a staff member who may quote is signed in and is using the guest pages to check rooms for a guest. Guests never trigger the check. */
export function useStaffMode() {
  const ss = staffSession.use()
  useEffect(() => { if (LIVE && ss.phase === 'loading' && maybeStaff()) void refreshStaff() }, [ss.phase])
  return LIVE && ss.phase === 'in' && canQuote(ss.user)
}
