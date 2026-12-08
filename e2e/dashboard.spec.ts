import { expect, test, type Page } from '@playwright/test'
import { createWork, signIn, synced, typeIn } from './helpers'

async function addThread(page: Page, name: string) {
  await page.getByRole('button', { name: 'Thêm tình tiết', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Thêm tình tiết' })
  await dialog.getByRole('textbox').fill(name)
  await dialog.getByRole('button', { name: 'Thêm tình tiết', exact: true }).click()
  await expect(dialog).toBeHidden()
}

test('dashboard: continue writing, and ticking a plot point writes its status @mobile', async ({ page }) => {
  await signIn(page)
  const title = `Tổng quan ${Date.now()}`
  await createWork(page, title)
  await typeIn(page, 'Một hai ba.')
  await synced(page)
  const workId = new URL(page.url()).pathname.split('/')[2]
  const thread = `Lá thư ${Date.now()}`
  await page.goto(`/bible/${workId}?tab=thread`)
  await addThread(page, thread)

  await page.getByRole('link', { name: 'Tổng quan', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Viết tiếp' }).getByRole('link', { name: new RegExp(`${title} · Chương 1`) })).toBeVisible()
  const box = page.getByRole('region', { name: 'Tình tiết cần viết' }).getByRole('checkbox', { name: thread })
  const progress = page.getByRole('progressbar', { name: `Tiến độ ${title}` })
  await expect(progress).toHaveAttribute('aria-valuenow', '0')
  await box.check()
  await expect(progress).toHaveAttribute('aria-valuenow', '100')
  await expect(box).toBeChecked() // stays in the list so the tick can be undone
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  await page.goto(`/bible/${workId}?tab=thread`)
  await expect(page.locator('.bible-items li', { hasText: thread })).toContainText('Đã viết')

  await page.getByRole('link', { name: 'Tổng quan', exact: true }).click()
  await box.uncheck()
  await expect(progress).toHaveAttribute('aria-valuenow', '0')
  await page.goto(`/bible/${workId}?tab=thread`)
  await expect(page.locator('.bible-items li', { hasText: thread })).toContainText('Chưa viết')
})
