import { getPayload } from 'payload'

import { planColorMove } from '../src/lib/color-move'
import config from '../src/payload.config'

/**
 * Copies each site's two colors off the retiring Colors screen onto its Site settings (Jason,
 * 2026-12-10). The plan is `planColorMove`, tested: it never overwrites a color already on the
 * settings, so this is safe to run any number of times.
 *
 * `pnpm colors:into-settings` — on `dd2_dev`, and on production once, BEFORE the PR that removes
 * the `theme` collection reaches that database (expand/contract).
 */
const run = async () => {
  const payload = await getPayload({ config })
  const all = { depth: 0, pagination: false, overrideAccess: true } as const
  const colors = { tenant: true, primaryColor: true, secondaryColor: true } as const
  const [themes, settings] = await Promise.all([
    payload.find({ collection: 'theme', ...all, select: colors }),
    payload.find({ collection: 'settings', ...all, select: colors }),
  ])

  const plan = planColorMove(themes.docs, settings.docs)
  for (const move of plan) {
    const data = Object.fromEntries(
      (['primaryColor', 'secondaryColor'] as const)
        .filter((field) => move[field] !== null)
        .map((field) => [field, move[field]]),
    )
    if (move.settings === null) {
      await payload.create({
        collection: 'settings',
        data: { ...data, tenant: Number(move.site) } as never,
        overrideAccess: true,
      })
    } else {
      await payload.update({
        collection: 'settings',
        id: move.settings,
        data: data as never,
        overrideAccess: true,
      })
    }
    // console, not payload.logger: the logger writes asynchronously and `exit` can drop the line.
    console.log(
      `site ${move.site}: ${Object.entries(data)
        .map(([field, color]) => `${field} ${String(color)}`)
        .join(', ')} → Site settings${move.settings === null ? ' (new)' : ''}`,
    )
  }
  if (plan.length === 0) console.log('every site’s colors are already in its Site settings')
  process.exit(0)
}

await run()
