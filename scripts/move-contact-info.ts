import { getPayload } from 'payload'

import { moveContactInfo } from '../src/lib/move-contact-info'
import config from '../src/payload.config'

/**
 * Moves every site's contact details out of Site settings into the record its form keeps (Jason,
 * 2026-12-15) — `dd2_dev`, and production once, at the deploy that brings the form. Until it runs, a
 * site shows what Site settings held.
 *
 * `pnpm contact:move`. Idempotent: a site that has its record is left alone.
 */
const run = async () => {
  const payload = await getPayload({ config })
  const moved = await moveContactInfo(payload)
  // console, not payload.logger: the logger writes asynchronously and `exit` can drop the line.
  console.log(
    moved.length === 0
      ? 'nothing to move: every site with contact details has its record'
      : `moved contact details for ${moved.join(', ')}`,
  )
  process.exit(0)
}

await run()
