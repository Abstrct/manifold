import { memoryLost, vowHeld } from '../last-ore'

// Both game and gateway errors can contain untrusted or implementation-specific
// details. Only local vocabulary is shown inside the experience.
const signals: [RegExp, string][] = [
  [/abort|cancelled/i, 'Process interrupted.'],
  [/already sent|pending order/i, 'Still listening for the last order. Wait for a response.'],
  [/registration pending|signup is still pending/i, 'Guild pairing in progress. Reconnect in a moment.'],
  [/username.*(taken|exists|conflict|in use)/i, 'Name declined. Choose another designation.'],
  [/public name|username/i, 'Use 3–20 letters, digits, hyphens or underscores.'],
  [/planet name/i, 'Use a planet name of 3–25 characters.'],
  [
    /localStorage|quota|storage|secure context|indexeddb|crypto\.subtle/i,
    'Local memory unavailable. Allow this site to store memories.',
  ],
  [/guest key|saved guest|saved player/i, 'Identity missing. Return to the device where you awakened.'],
  [
    /guild identity|signature_validation|identity mismatch|connection closed/i,
    'Identity out of sync. Reconnect to the guild.',
  ],
  [/wrong network|game release/i, 'Control protocol changed. Orders are paused.'],
  [/guild.*closed|request.*closed|closed.*request/i, 'This guild is closed to new requests.'],
  [/guild index/i, 'Guild archive syncing. Try again in a few cycles.'],
  [/invalid Alpha amount/i, 'Choose a positive amount of Alpha, down to one microgram.'],
  [/insufficient (refined Alpha|funds)|not enough Alpha/i, 'I need more refined Alpha for this burn.'],
  [/generator location changed/i, 'Choose a generator on your current home world.'],
  [/generator unavailable|generator.*offline/i, 'Select a completed generator and bring it online.'],
  [/generator infuse|code 1270\b/i, 'Fuel declined. Check the generator and the amount of Alpha.'],
  [/permission|not authorized|unauthorized|not the owner/i, 'This unit is outside your control.'],
  [
    /already has.*planet|planet.*deplet|remaining ore|planet.*ore.*left|cannot explore/i,
    'Exhaust your planet’s ore before exploring again.',
  ],
  [/command struct|command ship/i, 'Build a Command Ship and bring it online first.'],
  [/fleet.*away|fleet.*home|not on station/i, 'Recall the fleet to your home planet first.'],
  [/unreachable|out of range|out of position/i, 'Target out of reach. Check fleet position and weapon range.'],
  [/priority/i, 'Another fleet has priority.'],
  [/slot|invalid design/i, 'Select an open slot in a compatible terrain.'],
  [/charge|same block|sequence|expired|2020|2021/i, 'Let your systems recharge for a few cycles.'],
  [/build limit|maximum.*struct|already.*built/i, 'You have reached the limit for that design.'],
  [/power|capacity|new load|offline/i, 'Insufficient power. Deactivate another unit to free capacity.'],
  [/already.*active|already.*online/i, 'This unit is already online.'],
  [/midnight|solved.today/i, 'Today’s task is complete. Next cycle at midnight UTC.'],
  [/activation.block/i, 'Machine warming up. Wait one cycle.'],
  [/activate.*first|inactive/i, 'Activate this machine first.'],
  [/raid|under_raid/i, 'A raid is interrupting this operation.'],
  [/no.ore/i, 'No ore available for this task.'],
  [
    /task|machine|processor|challenge|work result|production/i,
    'Task unavailable. Check your machine’s current state.',
  ],
  [/not found|1050|identifier/i, 'Signal lost. Select another target.'],
  [/busy|another order/i, 'This body is already carrying out an order.'],
  [/429|rate limit/i, 'Too many signals. Wait a few cycles.'],
  [
    /timeout|fetch|HTTP|offline|load failed|network|service unavailable/i,
    'Link interrupted. Check your connection.',
  ],
]

export function orderError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  if (text === vowHeld || text === memoryLost) return text
  if (text === 'Uncertain vein.') return 'I can’t verify the ore beneath this world. My promise stands.'
  const wait = text.match(/^Task opens in (\d+) cycles\.$/)
  if (wait) return `Task opens in ${wait[1]} cycles.`
  const capacity = text.match(/required: (\d+), available: (\d+)/i)
  if (capacity && Number(capacity[1]) <= 100 && Number(capacity[2]) <= 100)
    return 'You have reached the limit for that design.'
  return signals.find(([rule]) => rule.test(text))?.[1] ?? 'Order declined. Check your units and try again.'
}
