import { chromium } from 'playwright-core'
import { existsSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

// روی میزبان بدون مرورگر هم تست‌های واحد در مرحله‌ی قبل اجرا می‌شوند.
const executablePath = [process.env.CHROME_PATH, chromium.executablePath(),
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome',
  '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(path => path && existsSync(path))
if (!executablePath) {
  if (process.argv.includes('--required')) throw new Error('Set CHROME_PATH to run layout checks')
  console.warn('Chrome unavailable. Run npm run test:layout on the release machine.')
  process.exit(0)
}
const browser = await chromium.launch({ executablePath, headless: true })
const counts = { physical: 7171, physicalSeries: 5, digitalMovies: 10976, digitalSeries: 667, digital: 11643 }
try {
  await Promise.all([320, 390, 430, 1366].flatMap(width => ([390,1366].includes(width) ? [true,false] : [true]).map(async member => {
    const page = await browser.newPage({ viewport: { width, height: 900 }, serviceWorkers: 'block' })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      const interval = window.setInterval
      window.setInterval = (fn, ms, ...args) => interval(fn, ms === 2600 ? 60000 : ms, ...args)
    })
    await page.route('**/*', route => {
      const { host, pathname } = new URL(route.request().url())
      if (route.request().resourceType() === 'image') return route.fulfill({
        contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="150"/>'
      })
      if (host !== 'layout.test') return route.abort()
      if (pathname.startsWith('/api/')) {
        const json = pathname === '/api/auth/me' ? { user: member ? { id: 'demo', role: 'user' } : null }
          : pathname.endsWith('/counts') ? counts : []
        return route.fulfill({ json })
      }
      if (pathname === '/') return route.fulfill({ body: readFileSync('dist/index.html'), contentType: 'text/html' })
      if (!/^\/assets\/[\w-]+\.(js|css)$/.test(pathname)) return route.abort()
      return route.fulfill({ path: 'dist' + pathname })
    })
    await page.goto('https://layout.test/')
    await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}.splash-screen{display:none!important}' })
    const selector = member ? '.folder-nav-title' : '.landing-h1'
    await page.locator(selector).waitFor({ timeout: 10000 })
    if (member) {
      await page.waitForFunction(() => document.querySelector('.folder-nav-stat-value')?.textContent === '7171')
      assert.deepEqual(await page.locator('.folder-nav-stat-value').allTextContents(), ['7171', '11643', '672'])
      if (width < 860) {
        const stats = page.locator('.folder-nav-stats')
        assert.equal(await stats.getAttribute('aria-expanded'), 'true')
        await stats.click()
        assert.equal(await stats.getAttribute('aria-expanded'), 'false')
        await stats.click()
        assert.ok(await page.locator('.folder-card').evaluateAll(cards=>cards.every(c=>c.scrollWidth<=c.clientWidth+1 && c.clientHeight>=44)))
      }
      assert.equal(await page.locator('.folder-card:visible').count(), 10)
    }
    const boxes = await page.locator(member ? '.folder-card' : '.landing-h1,.landing-nav-cta').evaluateAll(
      elements => elements.map(el => el.getBoundingClientRect().toJSON()))
    for (const box of boxes) {
      assert.ok(box.x >= -1 && box.right <= width + 1 && box.height > 0, JSON.stringify(box))
    }
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) {
      assert.ok(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1)
    }
    const shot = await page.screenshot()
    console.log('layout', width, member ? 'archive' : 'guest', createHash('sha256').update(shot).digest('hex').slice(0, 12))
    if (member && width < 860) {
      const input = page.locator('.folder-nav-search-outer input')
      await input.fill('zztest')
      await page.locator('.folder-nav-search-results').waitFor({timeout:5000})
      await page.locator('.folder-nav-search-outer .search-clear').click()
      assert.equal(await page.locator('.folder-card:visible').count(),10)
    }
    assert.deepEqual(errors, [])
    await page.close()
  })))
} finally {
  await browser.close()
}
