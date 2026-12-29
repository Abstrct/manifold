// Local test partner. There is no channel to the other installation.
// Only a newly witnessed change in Vela's public position can wake Iris.
import { openManifold } from './open-echo.mjs'
import { pathToFileURL } from 'node:url'
export async function listenIris(minutes = 30, ready = () => {}) {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 30) throw Error('Choose 1 to 30 minutes.')
  const { page, ctx } = await openManifold(undefined, 'other', true)
  const field = page.locator('.ot[data-near="Iris"]')
  const ship = field.locator('.ot-signal')
  let stopped = false,
    issued = false
  const stop = () => {
    stopped = true
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  try {
    page.setDefaultTimeout(18000)
    await ship.waitFor()
    const alone = await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('echo.bodyBearings') || '[]')
          .filter(Boolean)
          .join() === '1-16133',
    )
    if (!alone) throw Error('Wrong observer. Iris must be alone.')
    await field.locator('.ot-play').click()
    await field.and(page.locator('[data-mode=live]:not([data-own=unknown])')).waitFor({ timeout: 50000 })
    const where = () => field.evaluate((el) => ({ ...el.dataset }))
    const fold = async () => {
      await ship.filter({ hasText: 'Return to land' }).click()
      await field.and(page.locator('[data-own=land]')).waitFor({ timeout: 60000 })
      console.log(new Date().toISOString(), 'Iris is home on land.')
    }
    const first = await where()
    // Recover a prior interrupted answer without starting a fresh watch.
    if (first.own === 'water') return await fold()
    if (first.own !== 'land') throw Error('Iris has other work.')
    await field.and(page.locator('[data-sight=land]')).waitFor({ timeout: 36000 })
    const until = Date.now() + minutes * 60000
    console.log('Iris listens for one call until', new Date(until).toISOString())
    ready()
    let before = await where()
    while (!stopped && Date.now() < until) {
      await page.waitForTimeout(340)
      const now = await where()
      if (stopped || Date.now() >= until || now.mode !== 'live' || now.own !== 'land') break
      if (now.observed === before.observed) continue
      const called =
        before.sight === 'land' &&
        now.sight === 'air' &&
        now.edge === 'call' &&
        +now.observed > +before.observed &&
        +now.observed - Number(before.observed) < 16000 &&
        Date.now() - Number(now.observed) < 6500 &&
        now.here === 'false'
      before = now
      if (!called || !(await ship.isEnabled())) continue
      const action = field
        .and(page.locator('[data-sight=air][data-here=false][data-own=land][data-edge=call]'))
        .locator('.ot-signal:enabled')
        .filter({ hasText: 'Answer from water' })
      if (stopped || Date.now() >= until) break
      console.log(new Date().toISOString(), 'I feel Vela rise.')
      await action.click({ timeout: 1500 })
      issued = true
      await field.and(page.locator('[data-own=water]')).waitFor({ timeout: 45000 })
      console.log(new Date().toISOString(), 'Iris answers from water.')
      const settle = Date.now() + 11000
      while (!stopped && Date.now() < settle && (await where()).sight === 'air') await page.waitForTimeout(350)
      return await fold()
    }
    console.log('Watch ended without an answer.')
  } catch (e) {
    if (issued)
      console.error('Return unverified. Check Iris before another watch. Restart while in water to fold.')
    throw e
  } finally {
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
    await ctx.close()
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await listenIris()
