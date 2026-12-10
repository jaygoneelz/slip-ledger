import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

function watchErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  return errors
}

async function open(page: Page, query = '') {
  await page.goto(query)
  await expect(page.locator('.change-item').first()).toBeVisible()
}

const sources = [
  { name: 'NYC', query: '', headline: /no reason given|reason/ },
  { name: 'UK', query: '?data=uk', headline: /end date/ },
  { name: 'sample', query: '?data=sample', headline: /programme/ },
]

for (const s of sources) {
  test(`${s.name} loads with a headline, chart and details, and no errors`, async ({ page }) => {
    const errors = watchErrors(page)
    await open(page, s.query)
    await expect(page.locator('.lead__headline')).toHaveText(s.headline)
    await expect(page.locator('.gantt-row').first()).toBeVisible()
    await expect(page.locator('.details h2').first()).not.toBeEmpty()
    expect(errors).toEqual([])
  })

  test(`${s.name} has no WCAG 2.1 AA violations`, async ({ page }) => {
    await open(page, s.query)
    const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([])
  })
}

for (const width of [375, 768, 1440]) {
  test(`no sideways scrolling at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    for (const s of sources) {
      await open(page, s.query)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, s.name).toBe(0)
    }
  })
}

test('phone layout has no WCAG 2.1 AA violations', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await open(page)
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([])
})

test('arrow keys move through the change list and update the details', async ({ page }) => {
  await open(page)
  const first = page.locator('.change-item').first()
  await first.click()
  const firstTitle = await page.locator('.details h2').first().innerText()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('.change-item.is-selected')).not.toHaveText(await first.innerText())
  await expect(page.locator('.details h2').first()).not.toHaveText(firstTitle)
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('.details h2').first()).toHaveText(firstTitle)
})

test('a link to one project opens it, and the automatic first pick stays out of the address', async ({ page }) => {
  await open(page, '?item=DPR-2832')
  await expect(page.locator('.change-item.is-selected')).toContainText('2832')
  await open(page)
  expect(page.url()).not.toContain('item=')
  await page.locator('.change-item').nth(1).click()
  await expect(page).toHaveURL(/item=/)
})

test('the chart keeps its place after a search with no matches', async ({ page }) => {
  await open(page)
  const scroll = () => page.locator('.gantt__viewport').evaluate((el) => el.scrollLeft)
  const before = await scroll()
  expect(before).toBeGreaterThan(0)
  await page.fill('#change-search', 'zzzz')
  await expect(page.locator('.change-item')).toHaveCount(0)
  await page.fill('#change-search', '')
  await expect(page.locator('.change-item').first()).toBeVisible()
  expect(Math.abs((await scroll()) - before)).toBeLessThan(300)
})

const csv = (rows: string[]) => ({
  name: 'schedule.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from(['id,name,start,finish,duration,predecessors,owner,percentComplete,note', ...rows].join('\n')),
})

test('your own CSV files load, and a bad file gets a clear error', async ({ page }) => {
  await open(page)
  await page.getByText('Compare your own schedules').click()
  const [baseline, update] = [page.locator('input[type=file]').first(), page.locator('input[type=file]').nth(1)]

  await baseline.setInputFiles(csv(['A,Dig,2027-01-04,2027-01-15,10,,Crew,0,', 'B,Pour,2027-01-18,2027-01-29,10,A,Crew,0,']))
  await update.setInputFiles(csv(['A,Dig,2027-01-04,2027-01-22,15,,Crew,0,Rain', 'B,Pour,2027-01-25,2027-02-05,10,A,Crew,0,']))
  await page.getByRole('button', { name: 'Compare schedules' }).click()
  await expect(page.locator('.lead__headline')).toHaveText(/finishes 7 days later/)

  await page.getByText('Compare your own schedules').click()
  await baseline.setInputFiles(csv(['A,Dig,not-a-date,2027-01-15,10,,Crew,0,']))
  await update.setInputFiles(csv(['A,Dig,2027-01-04,2027-01-15,10,,Crew,0,']))
  await page.getByRole('button', { name: 'Compare schedules' }).click()
  await expect(page.getByRole('alert')).toContainText('is not a YYYY-MM-DD date')
})

test('copy summary confirms it copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page)
  await page.getByRole('button', { name: 'Copy summary' }).click()
  await expect(page.getByRole('status').filter({ hasText: /copied/i })).toHaveCount(1)
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('projects')
})
