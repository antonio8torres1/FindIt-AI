import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { audioReport, demoAccounts, demoTarget } from '../../scripts/demo-environment.mjs'

test('la portada funciona a 360 px y conserva el tipo al pedir inicio de sesión', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await page.goto('/')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toContainText('Lo que perdiste está')
  await expect(main.getByRole('link', { name: 'Encontré algo' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Navegación móvil' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)

  await page.keyboard.press('Tab')
  await expect(page.locator(':focus')).toBeVisible()
  await main.getByRole('link', { name: 'Perdí algo' }).click()
  await expect(page).toHaveURL(/\/login\?/)
  const next = new URL(page.url()).searchParams.get('next')
  expect(next).toBe('/app/reports/new?type=lost')
})

async function openSession(browser, appOrigin, account) {
  const context = await browser.newContext({ baseURL: appOrigin })
  try {
    const page = await context.newPage()
    await page.goto('/login')
    await page.getByLabel('Correo electrónico').fill(account.email)
    await page.getByLabel('Contraseña', { exact: true }).fill(account.password)
    await page.getByRole('button', { name: 'Iniciar sesión' }).click()
    await expect(page).toHaveURL(/\/app\/?$/)
    return { context, page }
  } catch (error) {
    await context.close()
    throw error
  }
}

async function publish(page, appOrigin, report) {
  const headers = { Origin: appOrigin }
  const created = await page.request.post('/api/reports', {
    headers,
    multipart: { report: JSON.stringify(report) },
  })
  expect(created.status()).toBe(201)
  const { data: saved } = await created.json()
  const processed = await page.request.post(`/api/reports/${saved.id}/process`, {
    headers: { ...headers, 'Content-Type': 'application/json' },
  })
  expect(processed.status()).toBe(200)
  expect((await processed.json()).data.status).toBe('ready')
  return saved
}

test('dos sesiones coordinan la entrega y la tercera queda fuera', async ({ browser }) => {
  test.skip(process.env.E2E_SUPABASE !== '1', 'Usa E2E_SUPABASE=1 con un seed real de demo.')
  const { appOrigin } = demoTarget('E2E_SUPABASE')
  const accounts = demoAccounts()
  const sessions = []
  try {
    for (const account of [accounts.ana, accounts.diego, accounts.visitor]) {
      sessions.push(await openSession(browser, appOrigin, account))
    }
    const [{ page: ana }, { page: diego }, { page: visitor }] = sessions
    await ana.getByRole('link', { name: 'Notificaciones' }).click()
    await expect(ana).toHaveURL(/\/app\/notifications$/)

    const suffix = randomUUID().slice(0, 8).replace(/\d/g, 'x')
    const lost = await publish(ana, appOrigin, audioReport('lost', `Audífonos inalámbricos negros ${suffix}`,
      'Audífonos inalámbricos negros grandes con diadema y estuche.'))
    const found = await publish(diego, appOrigin, audioReport('found', `Auriculares Bluetooth negros ${suffix}`,
      'Auriculares Bluetooth negros grandes con diadema y estuche.'))

    const matchList = await diego.request.get('/api/matches')
    expect(matchList.status()).toBe(200)
    const { data } = await matchList.json()
    const match = data.items.find(({ ownReport, otherReport }) => ownReport.id === found.id && otherReport.id === lost.id)
    expect(match).toBeTruthy()
    const matchPath = `/app/matches/${match.id}`
    await expect(ana.locator(`a[href="${matchPath}"]`).first()).toBeVisible({ timeout: 25_000 })
    await ana.locator(`a[href="${matchPath}"]`).first().click()
    await ana.getByRole('button', { name: 'Aceptar coincidencia' }).click()
    await expect(ana.getByRole('button', { name: 'Aceptar coincidencia' })).toHaveCount(0)
    await expect(ana.getByRole('link', { name: 'Abrir conversación' })).toHaveCount(0)
    expect((await visitor.request.get(`/api/matches/${match.id}`)).status()).toBe(404)

    await diego.goto(matchPath)
    await diego.getByRole('button', { name: 'Aceptar coincidencia' }).click()
    await diego.getByRole('link', { name: 'Abrir conversación' }).click()
    await expect(diego).toHaveURL(/\/app\/chat\//)
    const chatPath = new URL(diego.url()).pathname
    const chatId = chatPath.split('/').at(-1)
    expect((await visitor.request.get(`/api/conversations/${chatId}/messages`)).status()).toBe(404)
    await ana.goto(chatPath)

    const message = 'Puedo pasar por la recepción de la biblioteca.'
    await diego.getByRole('textbox', { name: 'Escribe un mensaje' }).fill(message)
    await diego.getByRole('button', { name: 'Enviar' }).click()
    await expect(ana.getByText(message, { exact: true })).toBeVisible({ timeout: 25_000 })
    await ana.reload()
    await expect(ana.getByText(message, { exact: true })).toHaveCount(1)
    await ana.getByRole('button', { name: 'Confirmar entrega' }).click()
    await expect.poll(async () => {
      const response = await ana.request.get(`/api/matches/${match.id}`)
      return (await response.json()).data?.myConfirmed
    }).toBe(true)
    await diego.getByRole('button', { name: 'Confirmar entrega' }).click()
    await expect.poll(async () => {
      const response = await ana.request.get(`/api/matches/${match.id}`)
      return (await response.json()).data?.status
    }).toBe('resolved')
  } finally {
    await Promise.all(sessions.map(({ context }) => context.close()))
  }
})
