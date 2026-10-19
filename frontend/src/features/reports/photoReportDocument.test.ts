// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { preparePhotoReportDocument } from './photoReportDocument'
import printScript from './photoReportPrint.js?raw'

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

it('carga el controlador de impresión desde el mismo origen y sin código en línea', () => {
  const html = preparePhotoReportDocument('<html><head><title>OT 2026-0126</title></head><body><button class="btn-flotante" onclick="window.print()">Guardar PDF</button><main>Fotografías de ARMADO</main></body></html>')
  const report = new DOMParser().parseFromString(html, 'text/html')
  const button = report.querySelector('button')!
  const script = report.querySelector<HTMLScriptElement>('script[data-photo-report-print-script]')!
  expect(button.hasAttribute('onclick')).toBe(false)
  expect(button.hasAttribute('data-photo-report-print')).toBe(true)
  expect(new URL(script.src).origin).toBe(window.location.origin)
  expect(script.defer).toBe(true)
  expect(script.textContent).toBe('')
  expect(report.querySelector('main')?.textContent).toBe('Fotografías de ARMADO')
  expect(report.title).toBe('OT 2026-0126')
  const repeated = new DOMParser().parseFromString(preparePhotoReportDocument(html), 'text/html')
  expect(repeated.querySelectorAll('script[data-photo-report-print-script]')).toHaveLength(1)
})

it('Guardar PDF llama a la impresión nativa sólo cuando se pulsa', () => {
  document.body.innerHTML = '<button data-photo-report-print>Guardar PDF</button>'
  const print = vi.spyOn(window, 'print').mockImplementation(() => {})
  // Execute the exact external asset as a browser would; no inline production handler is used.
  new Function(printScript)()
  expect(print).not.toHaveBeenCalled()
  document.querySelector<HTMLButtonElement>('button')!.click()
  expect(print).toHaveBeenCalledTimes(1)
})
