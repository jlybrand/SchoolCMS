# Structured content editing with site task forms

How a site's key information is kept up to date: people fill in a short form, and the website puts the
information everywhere it belongs.

- **Structured content editing** is the approach. Information with a predictable shape, like a phone
  number or a meeting date, is stored as itself, not as words on a page.
- A **site task form** is one of the forms, named for the task: "Update contact information".

These are the official names (Jason, 2026-12-16). People filling in a form never see them: they see
the task's name. In the code and in older notes the same thing is called a "school task form" or
`SCHOOL_FORMS`.

## Form or page?

| Use a site task form when                            | Edit the page when                                 |
| ---------------------------------------------------- | -------------------------------------------------- |
| The same details are needed on every site            | It is a letter, a story, or one program's own page |
| It appears in more than one place                    | It appears once                                    |
| Someone should notice when it is missing or outdated | The wording and layout are the point               |

## The forms today

| Task                           | What is filled in                                                    | Where it shows                                                         | District approval                                            |
| ------------------------------ | -------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------ |
| **Update administrators**      | Names, titles and photos                                             | The School leaders section                                             | Yes                                                          |
| **Update contact information** | Phone, fax, email, address, office hours                             | The bottom of every page; office hours on the School card              | Yes                                                          |
| **Update state report card**   | The link to the school's report card                                 | The School card and the bottom of every page                           | Yes                                                          |
| **Update meetings**            | SIC and PTA dates, agendas and minutes; who gets SIC reminder emails | The Meeting dates and Meetings sections. The reminder contact: nowhere | Agendas and minutes only. Dates and the contact save at once |

## How it works

1. **The district turns a form on** for a site, in Site settings under "Forms for this site". Until then
   the task is not offered there.
2. **A school manager chooses the task** on their home screen. The form opens with what is there now.
3. **They send it for approval.** The website does not change yet. (A meeting date goes live at once.)
4. **The district approves it** in the approval queue, which shows exactly what changed, or sends it back
   with a note.
5. **The website updates** everywhere the information appears, within seconds.

The district can fill in any site's forms itself, and what it publishes is live at once. Contact
information and meetings also cover the district's own site.

## For developers

How each is built is in `docs/phases/04-approval-and-admin-planes.md`: administrators §20, state report
card §21, contact information §22, meetings §23, SIC reminder emails §24. The list of forms is
`SCHOOL_FORMS` in `src/lib/school-forms.ts`; a new one starts from `schoolForm`
(`src/collections/school-form.ts`). When a form is added or changed, update the table above in the same PR.
