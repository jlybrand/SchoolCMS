/**
 * THE SITE'S OWN WORDS (Phase 7 PR 2b, `08` §4: "UI chrome") — the words the public site's
 * components print themselves, as distinct from what an editor wrote. One list, so they are
 * translated together, once per language, through the same store as page words
 * (`src/content/translate.ts`), and corrected the same way (PR 3).
 *
 * A string with values in it names them as `{placeholders}` — "{shown} of {total} people" — so a
 * language can put them where its grammar wants them. `fillUi` puts the values in.
 *
 * Product and place names ("Google Calendar", "Outlook.com") are not here: they are not translated.
 * The admin is not here either: staff work in English.
 *
 * PURE.
 */
export const UI_STRINGS = {
  // The frame around every page.
  skipToContent: 'Skip to main content',
  mainMenu: 'Main',
  // The phone header's button that opens the menu (Jason, 2026-12-10); `close` shuts it.
  menu: 'Menu',
  quickLinks: 'Quick links',
  // The "Our schools" list's levels (Jason, 2026-12-10).
  elementarySchools: 'Elementary schools',
  middleSchools: 'Middle schools',
  highSchools: 'High schools',
  otherSchools: 'Other schools',
  siteSearch: 'Site search',
  search: 'Search',
  searchThisSite: 'Search this site',
  language: 'Language',
  footer: 'Footer',
  // The footer (Bold Plus, Jason 2026-12-10/11).
  resources: 'Resources',
  visitUs: 'Visit us',
  contactUs: 'Contact us',
  joinUs: 'Join us',
  onSocial: '{site} on {platform}',
  socialMedia: 'Social media',
  fax: 'Fax',
  alerts: 'Alerts',
  close: 'Close',
  emergency: 'Emergency',
  warning: 'Warning',
  notice: 'Notice',
  closeAlert: '{close}: {severity}',
  moreInformation: 'More information',
  opensInNewWindow: 'opens in a new window',

  // Sections.
  // The Leader's message's heading when it has none of its own (Jason, 2026-12-14, 2026-12-15).
  superintendentMessage: 'A message from our superintendent',
  principalMessage: 'A message from our principal',
  // The Board of Trustees card (Jason, 2026-12-15): its heading when it has none, and its words.
  boardOfTrustees: 'Board of Trustees',
  nextMeeting: 'Next meeting',
  agendas: 'Agendas and minutes',
  boardMembers: 'Board members',
  watchMeetings: 'Watch meetings',
  // The meeting sections (Jason, 2026-12-15): "SIC meetings", "SIC meeting dates".
  meetingsOf: '{type} meetings',
  meetingDatesOf: '{type} meeting dates',
  agenda: 'Agenda',
  // A table with no caption or heading of its own (Jason, 2026-12-17): its scrolling box's name.
  table: 'Table',
  minutes: 'Minutes',
  notPostedYet: 'Not posted yet.',
  earlierMeetings: 'Show earlier meetings',
  // The numbers band's heading when it has none of its own (Jason, 2026-12-15).
  byTheNumbers: 'By the numbers',
  // The School card (Jason, 2026-12-15): its heading when it has none, and its own words.
  mainOffice: 'Main office',
  officeHours: 'Office hours',
  reportAbsence: 'Report an absence',
  enroll: 'Enroll',
  // On the School card and in a school's footer (Jason, 2026-12-15).
  stateReportCard: 'State report card',
  // The district's state-required information (Jason, 2026-12-17): the section's heading and every footer's link.
  stateRequired: 'State required information',
  orientationDone: 'School board orientation completed: {percent}%',
  boardOrientation: 'School board orientation',
  // A hero's photos, clicked through (Jason, 2026-12-14).
  photos: 'Photos',
  previousPhoto: 'Previous photo',
  nextPhoto: 'Next photo',
  photoOf: 'Photo {n} of {total}',
  moreNews: 'More news',
  inThisSection: 'In this section',
  findStaff: 'Find a staff member',
  email: 'Email',
  peopleCount: '{total} people',
  peopleShown: '{shown} of {total} people',
  noStaffMatch: 'Nobody matches that name.',
  watchOnYouTube: 'Watch “{title}” on YouTube',
  openInMicrosoftForms: 'Open “{title}” in Microsoft Forms',
  openInGoogleForms: 'Open “{title}” in Google Forms',
  openInGoogleDocs: 'Open “{title}” in Google Docs',
  openInGoogleSlides: 'Open “{title}” in Google Slides',
  openInGoogleMaps: 'Open “{title}” in Google Maps',
  openOnCountyMap: 'Open “{title}” on Dorchester County’s map site',

  documentNotChecked:
    'This document may not be fully accessible. Contact {contact} for an accessible copy.',

  // News (Phase 7 PR 2c).
  news: 'News',
  allNews: 'All news',
  noAnnouncements: 'There are no announcements yet.',

  // The search page (Phase 7 PR 2c). Search looks in the English (Jason, 2026-12-08), and says so.
  searchInEnglish: 'Search looks in the English pages, so English words work best.',
  searchHint: 'Type a word or two, like “enrollment” or “bus routes”.',
  searchAgain: 'Search again',
  searchAllSites: 'Search all DDTwo sites',
  searchOneSite: 'Search {site}',
  searchOnlySite: 'Search only {site}',
  noResultsAll: 'No results for “{query}” across all DDTwo sites.',
  noResultsSite: 'No results for “{query}” on {site}.',
  resultsAllOne: '{count} result for “{query}” across all DDTwo sites.',
  resultsAllMany: '{count} results for “{query}” across all DDTwo sites.',
  resultsSiteOne: '{count} result for “{query}” on {site}.',
  resultsSiteMany: '{count} results for “{query}” on {site}.',
  searchResultPages: 'Search result pages',
  previousPage: 'Previous page',
  nextPage: 'Next page',
  pageOfPages: 'Page {page} of {pages}',
  kindPage: 'Page',
  kindPost: 'Announcement',
  kindEvent: 'Event',
  kindDocument: 'Document',

  // The calendar.
  allDay: 'All day',
  noEventsChosen: 'No events from the chosen calendars.',
  noEventsMonth: 'No events this month.',
  previousMonth: 'Previous month',
  // The events row (Bold Plus, Jason 2026-12-14).
  earlierEvents: 'Earlier events',
  laterEvents: 'Later events',
  showingEvents: 'Showing events {from} to {to} of {total}',
  fullCalendar: 'Full calendar',
  nextMonth: 'Next month',
  filterCalendars: 'Filter calendars',
  calendarsToShow: 'Calendars to show',
  showAll: 'Show all',
  showingCalendars: 'Showing {on} of {total} calendars',
  printCalendar: 'Print this calendar',
  subscribeTo: 'Subscribe to {name}',
  subscribeToMany: 'Subscribe to these {count} calendars',
  icalAddress: 'iCal feed address, for any other calendar app',
  copy: 'Copy',
  copied: 'Copied.',
  done: 'Done',
} as const

export type UiStringKey = keyof typeof UI_STRINGS
export type UiStrings = { readonly [K in UiStringKey]: string }

/** The `{names}` in a string, sorted, once each. */
export const placeholdersOf = (text: string): string[] =>
  [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].sort()

/** A string with its values put in. A placeholder with no value is left as it is. */
export const fillUi = (template: string, values: Readonly<Record<string, string | number>>) =>
  template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in values ? String(values[name]) : whole,
  )

/**
 * The list in another language, from a lookup of each English string's translation. A string
 * whose translation does not keep exactly its placeholders — one lost, invented or renamed — stays
 * English: a sentence missing its number is worse than one left untranslated.
 */
export const uiStringsFrom = (translate: (english: string) => string): UiStrings => {
  const out = {} as Record<UiStringKey, string>
  for (const key of Object.keys(UI_STRINGS) as UiStringKey[]) {
    const english = UI_STRINGS[key]
    const translated = translate(english)
    const same = placeholdersOf(translated).join() === placeholdersOf(english).join()
    out[key] = same ? translated : english
  }
  return out
}
