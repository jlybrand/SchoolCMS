import { cookies } from 'next/headers'

import { PICKED_SITE_COOKIE, pickedFrom } from './picked-site'

/** The site the district has picked, if it is one of these; null is every site (`picked-site.ts`). */
export const pickedSite = async (
  sites: readonly { readonly id: string }[],
): Promise<string | null> => pickedFrom((await cookies()).get(PICKED_SITE_COOKIE)?.value, sites)
