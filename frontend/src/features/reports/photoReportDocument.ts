import printScriptUrl from './photoReportPrint.js?url&no-inline'

export function preparePhotoReportDocument(html: string): string {
  const report = new DOMParser().parseFromString(html, 'text/html')
  const printButtons = report.querySelectorAll('button[data-photo-report-print], button.btn-flotante')
  if (printButtons.length > 0) {
    for (const button of printButtons) {
      // Also supports a report returned by a server that still has the old inline handler.
      button.removeAttribute('onclick')
      button.setAttribute('type', 'button')
      button.setAttribute('data-photo-report-print', '')
    }
    for (const previous of report.querySelectorAll('script[data-photo-report-print-script]')) previous.remove()
    const script = report.createElement('script')
    // Blob documents have no hierarchical base URL. Resolve against the app explicitly.
    script.src = new URL(printScriptUrl, window.location.href).href
    script.defer = true
    script.setAttribute('data-photo-report-print-script', '')
    report.head.append(script)
  }
  return `<!DOCTYPE html>\n${report.documentElement.outerHTML}`
}
