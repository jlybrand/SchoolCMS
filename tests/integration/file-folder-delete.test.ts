import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { tinyPdf } from '../helpers/files'
import { getTestPayload, seed, type Fixtures } from '../helpers/payload'

/**
 * File library folders (Jason, 2026-12-07). Every file is in a folder, so a folder that still
 * holds files cannot be deleted — nor one that holds folders — by any route: the Files panel,
 * REST, or the Local API with access overridden. The refusal says what to do first. An empty
 * folder goes. A folder renamed or moved carries its path ("Forms › Enrollment") down to every
 * folder inside it.
 */

let payload: Payload
let f: Fixtures

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
}, 120_000)

let seq = 0
const folder = async (name: string, parent?: number | string, user: unknown = f.districtAdmin) => {
  seq += 1
  return payload.create({
    collection: 'resource-folders',
    data: { tenant: f.tenantA, name: `${name} ${Date.now()}-${seq}`, parent } as never,
    user: user as never,
    overrideAccess: false,
  })
}

const fileIn = (folderId: number | string) =>
  payload.create({
    collection: 'resources',
    data: {
      tenant: f.tenantA,
      folder: folderId,
      title: 'A form',
      remediationStatus: 'attested',
    } as never,
    file: tinyPdf(),
    overrideAccess: true,
  })

const exists = async (id: number | string) =>
  (await payload.findByID({
    collection: 'resource-folders',
    id,
    overrideAccess: true,
    disableErrors: true,
  })) !== null

const remove = (id: number | string, user: unknown = f.districtAdmin) =>
  payload.delete({ collection: 'resource-folders', id, user: user as never, overrideAccess: false })

const labelOf = async (id: number | string) =>
  (
    (await payload.findByID({ collection: 'resource-folders', id, overrideAccess: true })) as {
      label?: string
    }
  ).label

describe('deleting a file folder', () => {
  it('a folder with a file cannot be deleted, and says to move or delete its files first', async () => {
    const forms = await folder('Forms')
    await fileIn(forms.id)
    await expect(remove(forms.id)).rejects.toThrow(/has 1 file\. Move or delete it first/)
    expect(await exists(forms.id)).toBe(true)
  })

  it('a school manager is refused the same way on their own school', async () => {
    const forms = await folder('Forms', undefined, f.managerA)
    await fileIn(forms.id)
    await fileIn(forms.id)
    await expect(remove(forms.id, f.managerA)).rejects.toThrow(
      /has 2 files\. Move or delete them first/,
    )
  })

  it('a folder with a folder inside cannot be deleted', async () => {
    const forms = await folder('Forms')
    await folder('Enrollment', forms.id)
    await expect(remove(forms.id)).rejects.toThrow(
      /has 1 folder inside it\. Move or delete it first/,
    )
  })

  it('files and folders are both named when it has both', async () => {
    const forms = await folder('Forms')
    await folder('Enrollment', forms.id)
    await fileIn(forms.id)
    await expect(remove(forms.id)).rejects.toThrow(/has 1 file and 1 folder inside it/)
  })

  it('the refusal holds even overriding access — no route around it', async () => {
    const forms = await folder('Forms')
    await fileIn(forms.id)
    await expect(
      payload.delete({ collection: 'resource-folders', id: forms.id, overrideAccess: true }),
    ).rejects.toThrow(/Move or delete it first/)
  })

  it('an empty folder is deleted', async () => {
    const forms = await folder('Forms')
    await remove(forms.id)
    expect(await exists(forms.id)).toBe(false)
  })
})

describe('renaming or moving a file folder', () => {
  it('renaming carries the new name down to every folder inside it', async () => {
    const forms = await folder('Forms')
    const enrollment = await folder('Enrollment', forms.id)
    const year = await folder('2026', enrollment.id)
    await payload.update({
      collection: 'resource-folders',
      id: forms.id,
      data: { name: 'Paperwork' } as never,
      user: f.districtAdmin,
      overrideAccess: false,
    })
    expect(await labelOf(enrollment.id)).toBe(`Paperwork › ${enrollment.name}`)
    expect(await labelOf(year.id)).toBe(`Paperwork › ${enrollment.name} › ${year.name}`)
  })

  it('moving carries the new place down too', async () => {
    const top = await folder('Top')
    const forms = await folder('Forms')
    const inner = await folder('Inner', forms.id)
    await payload.update({
      collection: 'resource-folders',
      id: forms.id,
      data: { parent: top.id } as never,
      user: f.districtAdmin,
      overrideAccess: false,
    })
    expect(await labelOf(inner.id)).toBe(`${top.name} › ${forms.name} › ${inner.name}`)
  })
})
