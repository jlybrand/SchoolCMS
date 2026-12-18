import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import playwrightConfig from '../../../playwright.config'

/**
 * CI names the Playwright projects it runs, because Playwright will not split a project another one
 * depends on (`.github/workflows/ci.yml`, the `e2e` job). A project added to the config and not to the
 * workflow would never run, and the gate would still be green.
 */
const workflow = readFileSync('.github/workflows/ci.yml', 'utf8')
const named = [...workflow.matchAll(/--project=([\w-]+)/g)].map((match) => match[1])

describe('the e2e projects CI runs', () => {
  it('are every project in playwright.config.ts, each once', () => {
    // `admin-setup` runs by itself, as the others' dependency.
    const projects = (playwrightConfig.projects ?? [])
      .map((project) => project.name)
      .filter((name) => name !== 'admin-setup')
    expect([...named].sort()).toEqual([...projects].sort())
  })

  it('run on every machine the suite is split over', () => {
    const job = workflow.slice(workflow.indexOf('\n  e2e:'), workflow.indexOf('\n  lighthouse:'))
    const machines = /shard: \[([\d, ]+)\]/.exec(job)?.[1]?.split(',').length
    const split = /--shard=\$\{\{ matrix\.shard \}\}\/(\d+)/.exec(job)?.[1]
    expect(Number(split)).toBe(machines)
  })
})
