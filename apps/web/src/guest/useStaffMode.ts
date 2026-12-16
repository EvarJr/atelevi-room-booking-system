import { useEffect } from 'react'
import { LIVE } from '../state'
import { maybeStaff, refreshStaff, staffSession } from '../staff/session'

/** True when a staff member is signed in and is using the guest pages to check rooms for a guest. Guests never trigger the check. */
export function useStaffMode() {
  const ss = staffSession.use()
  useEffect(() => { if (LIVE && ss.phase === 'loading' && maybeStaff()) void refreshStaff() }, [ss.phase])
  return LIVE && ss.phase === 'in'
}
