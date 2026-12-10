import { describe, expect, it } from 'vitest'

import { planColorMove } from '@/lib/color-move'

/**
 * Colors move into Site settings (Jason, 2026-12-10): the plan for copying each site's two colors
 * off the old Colors screen onto its Site settings — `pnpm colors:into-settings` carries it out.
 */
describe('planColorMove', () => {
  it('copies a site’s colors onto its settings row', () => {
    expect(
      planColorMove(
        [{ tenant: 2, primaryColor: '#7a1f2b', secondaryColor: '#c9a227' }],
        [{ id: 10, tenant: 2 }],
      ),
    ).toEqual([{ site: '2', settings: '10', primaryColor: '#7a1f2b', secondaryColor: '#c9a227' }])
  })

  it('a site with colors but no settings row gets one made', () => {
    expect(planColorMove([{ tenant: { id: 3 }, primaryColor: '#14532d' }], [])).toEqual([
      { site: '3', settings: null, primaryColor: '#14532d', secondaryColor: null },
    ])
  })

  it('never overwrites a color already on the settings row — running it twice changes nothing', () => {
    expect(
      planColorMove(
        [{ tenant: 2, primaryColor: '#7a1f2b', secondaryColor: '#c9a227' }],
        [{ id: 10, tenant: 2, primaryColor: '#000080', secondaryColor: '#c9a227' }],
      ),
    ).toEqual([])
  })

  it('fills only the color the settings row is missing', () => {
    expect(
      planColorMove(
        [{ tenant: 2, primaryColor: '#7a1f2b', secondaryColor: '#c9a227' }],
        [{ id: 10, tenant: 2, primaryColor: '#000080' }],
      ),
    ).toEqual([{ site: '2', settings: '10', primaryColor: null, secondaryColor: '#c9a227' }])
  })

  it('skips a colors row with nothing in it, and anything that is not a color', () => {
    expect(
      planColorMove(
        [
          { tenant: 2, primaryColor: '', secondaryColor: null },
          { tenant: 3, primaryColor: 'red;}', secondaryColor: undefined },
        ],
        [],
      ),
    ).toEqual([])
  })

  it('normalizes the spelling: #FC0 becomes #ffcc00', () => {
    expect(planColorMove([{ tenant: 2, secondaryColor: '#FC0' }], [{ id: 10, tenant: 2 }])).toEqual(
      [{ site: '2', settings: '10', primaryColor: null, secondaryColor: '#ffcc00' }],
    )
  })
})
