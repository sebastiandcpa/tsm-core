// Loaded from this application's own origin, including inside a report Blob.
// Inline event attributes are blocked by the application's Content Security Policy.
(() => {
  for (const button of document.querySelectorAll('[data-photo-report-print]')) {
    button.addEventListener('click', () => window.print())
  }
})()
