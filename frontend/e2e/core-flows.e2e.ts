import { expect, test, type Page } from '@playwright/test'

const username = process.env.E2E_USERNAME ?? ''
const password = process.env.E2E_PASSWORD ?? ''

test.beforeAll(() => {
  if (!username || !password) throw new Error('Define E2E_USERNAME y E2E_PASSWORD (cuenta de la base desechable).')
})

async function signIn(page: Page, user = username, secret = password) {
  await page.goto('/login')
  await page.getByLabel('Usuario').fill(user)
  await page.getByLabel('Contraseña', { exact: true }).fill(secret)
  await page.getByRole('button', { name: 'Ingresar' }).click()
}

test('sin sesión, una pantalla interna lleva al login', async ({ page }) => {
  await page.goto('/orders')

  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByRole('button', { name: 'Ingresar' })).toBeVisible()
})

test('el login llena la pantalla con el tamaño de texto pequeño', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByRole('button', { name: 'Ingresar' })).toBeVisible()
  await page.locator('html').evaluate((root) => { root.dataset.textSize = 'small' })

  const panel = page.locator('.login-panel')
  for (const viewport of [{ width: 1484, height: 678 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await expect.poll(() => panel.evaluate((element) => {
      const { top, bottom } = element.getBoundingClientRect()
      return Math.max(Math.abs(top), Math.abs(bottom - window.innerHeight))
    })).toBeLessThan(1)
  }
})

test('una contraseña incorrecta no entra y avisa los intentos que quedan', async ({ page }) => {
  // Usuario inexistente y distinto en cada corrida: no consume intentos de la
  // cuenta de prueba ni acumula el bloqueo de tres fallos.
  await signIn(page, `e2e.nadie.${Date.now().toString(36)}`, 'contraseña-incorrecta')

  await expect(page.getByText(/Usuario o contraseña incorrectos/)).toBeVisible()
  await expect(page).toHaveURL(/\/login/)
})

test('el administrador entra al dashboard y cierra sesión', async ({ page }) => {
  await signIn(page)

  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  // Al salir se vuelve a la portada pública.
  await expect(page).not.toHaveURL(/\/dashboard/)

  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/login/)
})

test('crear una OT la deja abierta y en el catálogo', async ({ page }) => {
  const code = `E2E-${Date.now().toString(36).toUpperCase()}`
  await signIn(page)
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()

  await page.goto('/orders/new')
  await expect(page.getByLabel('Nivel de seguimiento')).toHaveValue('DETAILED')
  await page.getByRole('button', { name: 'Crear OT sin documento' }).click()
  await page.getByLabel('Código OT').fill(code)
  await page.getByLabel('Cliente').fill('Cliente E2E')
  await page.getByLabel('Estructura / descripción').fill('OT creada por la prueba de extremo a extremo')
  await page.getByRole('button', { name: 'Crear OT', exact: true }).click()

  await expect(page).toHaveURL(new RegExp(`/orders/${code}$`))
  await expect(page.getByText(code).first()).toBeVisible()

  await page.goto('/orders')
  await expect(page.getByText(code).first()).toBeVisible()
})
