import { setTimeout as sleep } from 'node:timers/promises'
import { lease, NightError, ownerNotice, readReport, signalNight } from './night-state.mjs'

// Bind to a single companion before requesting wake. Never send a second
// request, signal the regular launcher, or follow an unrelated restart.
export async function waitForMorning(dir, { pause = sleep, onWake = () => {} } = {}) {
  const target = await lease(dir)
  if (target) {
    if (!target.alive || target.role !== 'companion') throw new NightError(ownerNotice(target))
    await signalNight(dir, target.ticket)
    onWake()
    for (let n = 0; ; n++) {
      const current = await lease(dir)
      if (!current) break
      if (current.ticket !== target.ticket) throw new NightError('A different session opened. I left it alone.')
      if (!current.alive) throw new NightError(ownerNotice(current))
      if (n >= 90)
        throw new NightError(
          'Still waiting for Chrome to close. Check the companion terminal before trying again.',
        )
      await pause(500)
    }
  }
  const record = await readReport(dir)
  if (target && record?.ticket !== target.ticket)
    throw new NightError('The watch changed before the final reading arrived. No memory opened.')
  if (!record?.started || !['stopped', 'dawn', 'dreaming', 'interrupted'].includes(record.state))
    throw new NightError(
      'No companion reading is available. Open Dream with Manifold.command to inspect saved nights.',
    )
  return record
}

// Only a linked night whose timestamp exactly matches the companion can be
// selected. The ordinary app separately validates the complete linked roster.
// Never click a work, sound, forget or replay control on the user's behalf.
export async function revealMorning(page, started, reconnectMs = 120_000) {
  if (!Number.isSafeInteger(started) || started <= 0) throw new NightError('Missing night identifier.')
  const room = page.locator('.dream[data-private="true"]')
  const match = '[data-started="' + started + '"]'
  const dawn = page.locator('.dream[data-private="true"][data-phase="dawn"]' + match)
  const evening = page.locator('.dream[data-private="true"][data-phase="evening"]')
  try {
    // A slow full restoration can take as long as the evening startup.
    // Keep individual controls on their shorter timeout once linked.
    await room.waitFor({ timeout: reconnectMs })
    const timeout = Math.min(reconnectMs, 12_000)
    if (!(await dawn.isVisible())) {
      await evening.locator('.dm-last').waitFor({ timeout })
      const last = evening.locator('.dm-last' + match)
      if (await last.isVisible()) {
        await last.click({ timeout })
      } else {
        await evening.locator('.dm-browse').click({ timeout })
        const book = evening.locator('dialog.dm-nights[open]')
        const chooser = book.getByLabel('Remember', { exact: true })
        await chooser.waitFor({ timeout })
        if (!(await chooser.locator('option[value="' + started + '"]').count())) {
          await book.getByRole('button', { name: 'Close nights', exact: true }).click({ timeout })
          throw new NightError('This recording is no longer in the linked history.')
        }
        await chooser.selectOption(String(started), { timeout })
        await book.locator('button' + match).click({ timeout })
      }
    }
    await dawn.waitFor({ timeout })
    const short = dawn.getByRole('button', { name: 'Under a minute', exact: true })
    await short.focus({ timeout })
    const sound = dawn.getByRole('button', { name: 'Sound', exact: true })
    return { muted: (await sound.getAttribute('aria-pressed', { timeout })) !== 'true' }
  } catch (error) {
    if (error instanceof NightError) throw error
    throw new NightError(
      'No matching linked recording opened. If any saved hands are missing, choose Reach again. Check Nights in memory in this launcher.',
    )
  }
}
