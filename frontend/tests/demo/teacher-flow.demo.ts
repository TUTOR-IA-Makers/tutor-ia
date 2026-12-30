import { expect, test, type Page } from '@playwright/test'

// The take for the demonstration video (issue #77): a teacher asks for a
// question, follows the generation, reviews it, approves it and downloads the
// Moodle XML. Pauses are for the viewer, so they are generous and named.
const BEAT = 1_600
const READ = 3_800

// Playwright's video has no mouse pointer; without one the viewer cannot tell
// what was clicked. A dot follows the real mouse, and a click makes it pulse.
function drawPointer() {
  const dot = document.createElement('div')
  Object.assign(dot.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '22px',
    height: '22px',
    marginLeft: '-11px',
    marginTop: '-11px',
    borderRadius: '50%',
    background: 'rgba(36, 60, 140, 0.35)',
    border: '2px solid rgba(36, 60, 140, 0.9)',
    pointerEvents: 'none',
    zIndex: '2147483647',
    transition: 'transform 120ms ease-out',
  })
  const place = (event: MouseEvent) => {
    dot.style.translate = `${String(event.clientX)}px ${String(event.clientY)}px`
  }
  window.addEventListener('mousemove', place, true)
  window.addEventListener('mousedown', () => (dot.style.transform = 'scale(0.6)'), true)
  window.addEventListener('mouseup', () => (dot.style.transform = 'scale(1)'), true)
  const attach = () => {
    document.body.append(dot)
  }
  // Init scripts run before the document is parsed, when there is no body yet.
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', attach)
  else attach()
}

async function pause(page: Page, ms = BEAT) {
  await page.waitForTimeout(ms)
}

async function type(page: Page, name: RegExp, text: string) {
  const box = page.getByRole('textbox', { name })
  await box.click()
  await box.pressSequentially(text, { delay: 60 })
}

test('demonstração: do pedido ao XML do Moodle', async ({ page }) => {
  test.setTimeout(180_000)
  await page.addInitScript(drawPointer)

  await page.goto('/')
  await pause(page, READ)
  await page.mouse.wheel(0, 600)
  await pause(page, READ)

  await page.goto('/gerar')
  await pause(page)
  await page.getByRole('radio', { name: /Condicionais/ }).check()
  await pause(page)
  const rating = page.getByRole('slider', { name: 'Dificuldade' })
  await rating.focus()
  await page.keyboard.press('ArrowRight')
  await pause(page)
  await page
    .getByRole('group', { name: 'Quantidades comuns' })
    .getByRole('button', { name: '10' })
    .click()
  await type(page, /Contexto do exercício/, 'par ou ímpar')
  await pause(page)
  await page
    .getByRole('group', { name: 'Obrigatórias' })
    .getByRole('button', { name: 'if' })
    .click()
  await page
    .getByRole('group', { name: 'Proibidas' })
    .getByRole('button', { name: 'for', exact: true })
    .click()
  await pause(page)
  await page.getByRole('button', { name: 'Gerar questão' }).click()

  await expect(page.getByRole('heading', { name: 'Acompanhar geração' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Enunciado e solução' })).toBeVisible({
    timeout: 30_000,
  })
  await pause(page, READ)
  await page.getByLabel('Código da solução em C').scrollIntoViewIfNeeded()
  await pause(page, READ)

  await page.getByRole('tab', { name: /Casos de teste/ }).click()
  await expect(page.getByRole('table')).toBeVisible()
  await pause(page, READ)
  await page.getByRole('button', { name: /Executar/ }).click()
  await pause(page, READ)

  await page.getByRole('button', { name: 'Aprovar e salvar' }).click()
  await expect(page.getByText('Questão aprovada', { exact: true })).toBeVisible()
  await pause(page, READ)

  await page.getByRole('link', { name: 'Exportar na biblioteca' }).click()
  await pause(page)
  await page.getByRole('button', { name: 'Selecionar', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Selecionar Par ou ímpar' }).check()
  await pause(page)
  await page
    .getByRole('region', { name: 'Questões selecionadas' })
    .getByRole('button', { name: 'Exportar XML' })
    .click()
  const dialog = page.getByRole('dialog', { name: 'Exportar questões' })
  await expect(dialog).toBeVisible()
  await pause(page, READ)
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Baixar XML' }).click()
  expect((await download).suggestedFilename()).toBe('questoes_milani.xml')
  await expect(dialog.getByText('XML exportado')).toBeVisible()
  await pause(page, READ)
  await page.keyboard.press('Escape')

  // The same approved question can go to a class, where students submit code.
  await page.getByRole('link', { name: 'Turmas' }).first().click()
  await pause(page, READ)
  await page
    .getByRole('link', { name: /Turma A/ })
    .first()
    .click()
  await pause(page, READ)
  await page.mouse.wheel(0, 500)
  await pause(page, READ)
})
