import { expect, type APIRequestContext } from '@playwright/test'

/**
 * Every file is in a folder (Jason, 2026-12-07), so a spec's upload names one. A site's top-level
 * "General" folder — the one `pnpm files:file-loose` files loose files in — found, or made.
 */
export const fileFolderFor = async (api: APIRequestContext, tenant: unknown): Promise<number> => {
  const query = new URLSearchParams([
    ['where[and][0][tenant][equals]', String(tenant)],
    ['where[and][1][name][equals]', 'General'],
    ['where[and][2][parent][exists]', 'false'],
    ['limit', '1'],
    ['depth', '0'],
  ])
  const found = await api.get(`/api/resource-folders?${query.toString()}`)
  expect(found.ok(), await found.text()).toBe(true)
  const [folder] = ((await found.json()) as { docs: { id: number }[] }).docs
  if (folder) return folder.id
  const made = await api.post('/api/resource-folders?depth=0', {
    data: { tenant, name: 'General' },
  })
  expect(made.ok(), await made.text()).toBe(true)
  return ((await made.json()) as { doc: { id: number } }).doc.id
}

/** An upload's `_payload`, in its site's "General" folder unless it names one. */
export const withFileFolder = async <T extends { tenant?: unknown; folder?: unknown }>(
  api: APIRequestContext,
  data: T,
): Promise<T & { folder: unknown }> =>
  data.folder !== undefined && data.folder !== null
    ? (data as T & { folder: unknown })
    : { ...data, folder: await fileFolderFor(api, data.tenant) }
