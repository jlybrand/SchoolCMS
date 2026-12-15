import { describe, expect, it } from 'vitest'

import { SCHOOL_TASKS } from '@/admin/SchoolPlane/school-plane'
import {
  SCHOOL_FORMS,
  allFormsOn,
  formsTurnedOn,
  schoolFormTitle,
  schoolTasksFor,
} from '@/lib/school-forms'

/**
 * THE SCHOOL TASK FORMS (Jason, 2026-12-10/11): each site's Site settings has one checkbox per form
 * (district-only), and a manager sees a form's task only when their site has it on — so a site
 * moves to the forms one at a time, keeping today's workflow until then.
 */
describe('SCHOOL_FORMS', () => {
  it('the administrators, the state report card, contact information, SIC meetings (Jason, 2026-12-15)', () => {
    expect(SCHOOL_FORMS.map((form) => form.key)).toEqual([
      'administrators',
      'reportCard',
      'contactInfo',
      'sicMeetings',
    ])
    expect(SCHOOL_FORMS[3]?.task).toEqual({
      label: 'Update SIC meetings',
      description: 'Add a School Improvement Council meeting, its agenda or its minutes.',
      href: '/admin/sic-meetings',
    })
    expect(SCHOOL_FORMS[2]?.task).toEqual({
      label: 'Update contact information',
      description: 'Change your school’s phone, email, address and office hours.',
      href: '/admin/update-contact-information',
    })
    expect(SCHOOL_FORMS[1]?.task).toEqual({
      label: 'Update state report card',
      description: 'Change the link to your school’s state report card.',
      href: '/admin/update-report-card',
    })
    expect(SCHOOL_FORMS[0]?.task).toEqual({
      label: 'Update administrators',
      description: 'Change who leads your school — names, titles and photos.',
      href: '/admin/update-administrators',
    })
  })

  it('in the school plane’s words: never collection, draft or publish', () => {
    const text = SCHOOL_FORMS.map((f) => `${f.label} ${f.task.label} ${f.task.description}`).join(
      ' ',
    )
    expect(text.toLowerCase()).not.toMatch(/collection|draft|publish/)
  })
})

describe('formsTurnedOn — read from a site’s settings', () => {
  it('a form is on only when its box is ticked', () => {
    expect([...formsTurnedOn({ forms: { administrators: true } })]).toEqual(['administrators'])
    expect([...formsTurnedOn({ forms: { administrators: false } })]).toEqual([])
    expect([...formsTurnedOn({})]).toEqual([])
    expect([...formsTurnedOn(null)]).toEqual([])
    expect([...formsTurnedOn({ forms: { administrators: 'yes' } })]).toEqual([])
  })
})

describe('schoolTasksFor — the manager’s home', () => {
  it('today’s tasks, and a form’s task only when its site has it on', () => {
    expect(schoolTasksFor(new Set())).toEqual(SCHOOL_TASKS)
    const on = schoolTasksFor(new Set(['administrators']))
    expect(on.map((t) => t.label)).toEqual([
      ...SCHOOL_TASKS.map((t) => t.label),
      'Update administrators',
    ])
  })
})

describe('allFormsOn — "Select all"', () => {
  it('every form’s box, ticked', () => {
    expect(allFormsOn()).toEqual({
      administrators: true,
      reportCard: true,
      contactInfo: true,
      sicMeetings: true,
    })
  })
})

describe('schoolFormTitle — a record with no title anyone typed', () => {
  it('is called by its form; a meeting has its own title, its day', () => {
    expect(schoolFormTitle('contact-info')).toBe('Contact information')
    expect(schoolFormTitle('sic-papers')).toBeNull()
    expect(schoolFormTitle('pages')).toBeNull()
  })
})
