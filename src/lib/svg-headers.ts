/**
 * AN SVG IS SERVED SANDBOXED (Jason, 2026-12-11). Shown in an `<img>`, an SVG never runs script; opened on its own
 * address, it would run as this site with the viewer's session. Payload refuses one carrying script at upload
 * and sends `script-src 'none'` with it; `sandbox` is the backstop: no script, no forms, no same-origin
 * access, whatever the file holds. Used by Payload's file response, on disk and on R2 alike
 * (`upload.modifyResponseHeaders`). PURE.
 */
export const withSvgSandbox = (headers: Headers): Headers => {
  const type = (headers.get('Content-Type') ?? '').split(';')[0]!.trim().toLowerCase()
  if (type !== 'image/svg+xml') return headers
  const policy = headers.get('Content-Security-Policy')
  headers.set('Content-Security-Policy', policy ? `${policy}; sandbox` : 'sandbox')
  return headers
}
