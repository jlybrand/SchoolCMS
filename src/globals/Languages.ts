import { ValidationError } from 'payload'
import type { GlobalAfterChangeHook, GlobalBeforeChangeHook, GlobalConfig } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import { districtOnly } from '@/access/tenant-scoped'
import type { AuthUser } from '@/access/types'
import { auditGlobalChange } from '@/collections/hooks/audit'
import { revalidateAllSites } from '@/collections/hooks/revalidate-on-publish'
import { languagesRefusal, turnedOnFrom } from '@/lib/languages'
import { ENGLISH_LOCALE_NAMES, localeFieldName, TIER_1_LOCALES } from '@/lib/locales'
import { engineFromEnv } from '@/lib/translation/engine'

/**
 * THE DISTRICT'S LANGUAGES (Phase 7 PR 6; Jason, 2026-12-09, option A) — one record, one list, for
 * every site. The rules are `src/lib/languages.ts`; this stores the list and enforces the lock.
 *
 * District only. LOCKED with no translation engine: a save turning any language on is refused
 * (`languagesRefusal`), the boxes are read-only, and with no engine nothing but English is served
 * anyway (`servedLocales`). Turning languages off is always allowed. A change refreshes every site
 * and is recorded in the activity log.
 */

const engineReady = () => engineFromEnv(process.env) !== null

const lock: GlobalBeforeChangeHook = ({ data }) => {
  const turnedOn = turnedOnFrom(data)
  const refusal = languagesRefusal({ turnedOn, engineReady: engineReady() })
  if (refusal) {
    // Shown under each box ticked, so the person sees it where they clicked.
    throw new ValidationError({
      errors: turnedOn.map((locale) => ({ path: localeFieldName(locale), message: refusal })),
    })
  }
  return data
}

const refreshSites: GlobalAfterChangeHook = async ({ doc, req }) => {
  await revalidateAllSites(req as never, 'languages')
  return doc
}

export const Languages: GlobalConfig = {
  slug: 'languages',
  label: 'Languages',
  admin: {
    // Under Administration on the Dashboard, beside Users — never Payload's word "Globals".
    group: 'Administration',
    hidden: ({ user }) => !isDistrictAdmin(user as AuthUser | null),
    // Fixed words: anything that varies with the server's environment would leak into the
    // generated types (`payload-types.ts`), which CI checks are current.
    description:
      'The languages every site offers besides English. Each one is translated automatically, says so on every page, and can be corrected on Translations. A language can be turned on only once a translation service is connected; until then the boxes cannot be ticked.',
  },
  access: { read: districtOnly, update: districtOnly },
  hooks: {
    beforeChange: [lock],
    // The activity log first: a change it cannot record does not happen (`04` §4.3).
    afterChange: [auditGlobalChange('languages'), refreshSites],
  },
  fields: TIER_1_LOCALES.map((locale) => ({
    name: localeFieldName(locale),
    type: 'checkbox' as const,
    label: ENGLISH_LOCALE_NAMES[locale] ?? locale,
    defaultValue: false,
    // Locked until a translation service is connected (read when the server starts).
    admin: { readOnly: !engineReady() },
  })),
}
