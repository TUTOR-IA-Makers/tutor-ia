import { expect, test, type Page } from '@playwright/test'

test('abre na landing pública com pedido de acesso e documentação', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle('Milani')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Menos tempo criando questões. Mais tempo ensinando.',
  )
  await expect(page.getByRole('link', { name: 'Pedir acesso' }).first()).toBeInViewport()
  await expect(page.getByRole('link', { name: 'Documentação' }).first()).toHaveAttribute(
    'href',
    'https://tutor-ia-makers.github.io/tutor-ia/',
  )
  await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(0)
})

test('abre na biblioteca com a navbar padrão', async ({ page }) => {
  await page.goto('/biblioteca')
  await expect(page).toHaveTitle('Biblioteca de questões · Milani')
  const nav = page.getByRole('navigation', { name: 'Principal' })
  await expect(nav.getByRole('link', { name: 'Biblioteca' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(page.getByRole('article')).toHaveCount(7)
})

test('pular para o conteúdo funciona pelo teclado', async ({ page }) => {
  await page.goto('/ajuda')
  await expect(page.getByRole('heading', { level: 1, name: 'Ajuda' })).toBeVisible()
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Pular para o conteúdo' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
})

test('rota desconhecida mostra 404 com volta à biblioteca', async ({ page }) => {
  await page.goto('/nao-existe')
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible()
  await page.getByRole('link', { name: 'Voltar à biblioteca' }).click()
  await expect(page).toHaveURL('/biblioteca')
})

test('build publica CSP restritiva e não gera erros de console', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  for (const path of [
    '/',
    '/biblioteca',
    '/gerar',
    '/questoes/q-0142',
    '/questoes/q-0143',
    '/ajuda',
  ]) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  }
  const csp = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content')
  expect(csp).toContain("script-src 'self'")
  expect(csp).toContain("object-src 'none'")
  expect(errors).toEqual([])
})

const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

// Every screen, in each project: the mobile-320 one is the phone check of #79.
const SCREENS = [
  '/',
  '/biblioteca',
  '/biblioteca?modo=lista',
  '/gerar',
  '/questoes/q-0142',
  '/questoes/q-0142?aba=testes',
  '/questoes/q-0141',
  '/questoes/q-0143',
  '/ajuda',
  '/entrar',
  '/criar-conta',
  '/nao-existe',
]

for (const path of SCREENS) {
  test(`sem rolagem horizontal em ${path}`, async ({ page }) => {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
  })
}

test('sem rolagem horizontal com a solução e um caso em edição', async ({ page }) => {
  // q-0142 is the interrupted one in the app's mock; q-0144 is waiting for review.
  await page.goto('/questoes/q-0144')
  await page.getByRole('button', { name: 'Editar solução' }).click()
  await expect(page.getByRole('textbox', { name: /Código da solução/ })).toBeVisible()
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await page.getByRole('tab', { name: /Casos de teste/ }).click()
  await page.getByRole('button', { name: 'Editar a entrada do caso 1' }).click()
  await expect(page.getByRole('textbox', { name: 'Entrada do caso 1' })).toBeVisible()
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
})
