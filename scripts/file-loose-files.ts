import { getPayload } from 'payload'

import { GENERAL_FOLDER, planLooseFiles } from '../src/lib/resources'
import config from '../src/payload.config'

/**
 * Files every file that has no folder (Jason, 2026-12-07: "the current files without a folder
 * should be moved into folders"): on each site with loose files, into its top-level "General"
 * folder, made when the site has none. The plan is `planLooseFiles`, tested.
 *
 * `pnpm files:file-loose`. Run it BEFORE the schema that makes a file's folder required reaches a
 * database — `dd2_dev`, and production once — or that schema cannot be applied over the loose
 * rows. Idempotent: with nothing loose it does nothing.
 */
const run = async () => {
  const payload = await getPayload({ config })
  const all = { depth: 0, pagination: false, overrideAccess: true } as const
  const [files, folders] = await Promise.all([
    payload.find({ collection: 'resources', ...all, select: { tenant: true, folder: true } }),
    payload.find({
      collection: 'resource-folders',
      ...all,
      select: { tenant: true, name: true, parent: true },
    }),
  ])
  const plan = planLooseFiles(files.docs, folders.docs)

  for (const { site, folder, files: ids } of plan) {
    const target =
      folder ??
      String(
        (
          await payload.create({
            collection: 'resource-folders',
            data: { name: GENERAL_FOLDER, tenant: Number(site) } as never,
            overrideAccess: true,
          })
        ).id,
      )
    for (const id of ids) {
      await payload.update({
        collection: 'resources',
        id,
        data: { folder: Number(target) } as never,
        overrideAccess: true,
      })
    }
    // console, not payload.logger: the logger writes asynchronously and `exit` can drop the line.
    console.log(
      `site ${site}: ${ids.length} ${ids.length === 1 ? 'file' : 'files'} → "${GENERAL_FOLDER}" (folder ${target}${folder ? '' : ', new'})`,
    )
  }
  if (plan.length === 0) console.log('every file is already in a folder')
  process.exit(0)
}

await run()
