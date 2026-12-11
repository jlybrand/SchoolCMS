'use client'

import { Button, useForm } from '@payloadcms/ui'

import { SCHOOL_FORMS } from '@/lib/school-forms'

/**
 * "Select all" for a site's school forms (Jason, 2026-12-10): every form's box ticked in one click.
 * It changes the form only — the settings still save with the rest, as any tick would.
 */
export const SelectAllForms = () => {
  const { dispatchFields, setModified } = useForm()
  return (
    <Button
      buttonStyle="secondary"
      id="select-all-forms"
      onClick={() => {
        for (const form of SCHOOL_FORMS) {
          dispatchFields({ type: 'UPDATE', path: `forms.${form.key}`, value: true })
        }
        setModified(true)
      }}
      size="medium"
    >
      Select all
    </Button>
  )
}
