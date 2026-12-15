import type { Access } from 'payload'

import { eventsCreateAccess, ownSchools } from './events'

/**
 * Access for `sic-meetings` — an SIC meeting's DATE, and nothing else (Jason, 2026-12-15).
 *
 * ============================================================================
 * A MEETING DATE DOES NOT GO THROUGH APPROVAL (Jason, 2026-12-15: "meeting dates do
 * not need approval only agendas and minutes"). A school manager adds, moves and
 * removes their OWN school's dates directly.
 * ============================================================================
 *
 * The second recorded exception to CLAUDE.md rule 3, after events, and by the same rules
 * (`src/access/events.ts`). It is kept narrow by WHERE THINGS ARE, not by a check: this collection
 * holds a day and no words, so there is nothing else it could let through. The agenda and minutes are
 * `sic-papers`, which keeps the publish gate, the review state and the queue like a page.
 *
 * A date is public by nature, so anyone may read one. The district sees each in the activity log.
 */
export const sicMeetingsReadAccess: Access = (args) => (args.req.user ? ownSchools(args) : true)
export const sicMeetingsCreateAccess: Access = eventsCreateAccess
export const sicMeetingsUpdateAccess: Access = ownSchools
/** …and only while it has no agenda or minutes: see `keepMeetingWithPapers`. */
export const sicMeetingsDeleteAccess: Access = ownSchools
