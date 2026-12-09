// Who may edit an inquiry. An inquiry tagged "Booked by" an admin can be edited only by that admin and by super admins.
// Everyone signed in can still read it, and copy its quotation.
export const canEditInquiry = (viewer: { id: string; role: string }, bookedBy: string | null | undefined) =>
  viewer.role === 'super' || !bookedBy || bookedBy === viewer.id

export const LOCKED = { status: 403, code: 'tagged-to-other', message: 'This inquiry is tagged to another admin. You can view it, but only that admin or a super admin can change it.' } as const
