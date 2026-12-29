# Metabolism

Open [Metabolism](https://manifold.you/#metabolism) from Desire or Instinct. Ore rises from an amber furnace into a suspended crystal. The lower arc counts extraction steps. The upper arc counts refining steps. Each lamp has a matching number and state beside the furnace. Reduced motion keeps both arcs still between changes.

The totals above the furnace follow all hands. The first number tells you how many supplied a current reading. Choose **Feel a world** to hold one hand in attention. The other hands keep sensing and working. An old reading can remind you what you last saw, but a forecast requires a fresh one.

## Hear a possible future

Select **Hear 14 turns** or press **Space** outside the controls. Each pulse follows one production window from the selected hand’s bearing. Listen for extraction, refining, both together, a missed turn or a payout. If a payout coincides with a step, the payout takes precedence. Vibration follows the same signals where supported and enabled.

Slide across the strip or use the arrow keys. **Miss turn** withholds the unearned steps in that window and resets each affected streak. **Restore turn** takes back that interruption. Compare the date of the first potential gram. **Return to now** or **N** releases the frozen reading. During rehearsal, watch controls disappear. Work already under way continues.

The forecast is an upper bound. It uses the actual rigs on this world, their current progress, stored ore, remaining deposits and any promise to preserve the last ore. It assumes timely work, sufficient charge and power, no visitor and no theft. A paid extraction can supply the refinery in the same window once verified.

For example, if Mira has one stored ore and already earned credit one of six today, her earliest gram is five daily windows away. Today is turn one in the strip. Turn six is the first possible payout. Missing tomorrow resets the streak and moves the gram to turn eight. The room recognizes Mira by her hand and world together. Her stock and credit come from the current reading.

## Give work

Public observation cannot issue orders. A linked hand can take a single duty or join a group watch.

- **Refine ore** focuses on the refinery when ore is already in store. With an empty store, **Mine and refine** can use both rigs. **Extract ore** can run an extractor alone. The suggested duration reaches the first possible gram, including the current window, or covers just this window if that gram is out of sight. Choose one, three, seven or fourteen windows instead. The expiry stays fixed in UTC. A single duty never starts an extra rig just because the forecast included it.
- A single duty occupies a worker even while waiting. It follows its own deadline across rooms and group quiet hours. It can resume after a browser pause only if the duty still exists and the required readings pass. **Stop this duty** frees that worker. End individual duties before starting a group watch or [Dream](dreaming.md).
- **Tend together** uses [Instinct](instinct.md) for up to thirty minutes and two workers across the first 128 linked hands. It keeps stricter limits, gives the refinery preference, and may finish existing frames. It cannot lay new frames, order rigs to rest, launch patrols or burn fuel. **End group watch** withdraws the watch.

A new booking takes two charge and draws 500 W. The reserve sits above local power pledges. Each single duty binds the owned home, fleet and rigs. A visitor, departing fleet, missing permission, changed rig or unresolved outcome can prevent the next release. A fresh production reading must agree before work. Step credit requires a corresponding observation after the order.

Keep the tab awake. Closing or reloading ends these duties. A suspended browser can miss a window. Stopping cancels unsent work. An order already sent may still arrive. Open **Power and supply** for the full [energy view](energy.md). **Plan generator** and **Inspect generator** open the selected hand’s controls. Neither action burns Alpha.

## Listen to the past

**Across all hands · last 14 windows** reads the local observations. The newest window is on the right. The upper count is refining and the lower count is mining. A dash means there was no observation. A zero means no credit was seen in the available readings. Partial coverage can undercount work.

Each hand contributes at most one credit of each kind per production window even when watches overlap. An activation, a step and a gram are different events. A **matching gram** requires nearby readings of the same hand, world, rig and window with the final credit, one fewer stored ore and one additional gram of Alpha. That evidence cannot identify the origin of an individual ore. A reward seen only as a balance change stays in inventory without being counted as a matching gram.

## Verification

Run `node --test tests/metabolism-model.spec.mjs` for controlled production paths and release checks. After a static build, `node --test tests/metabolism.spec.mjs` exercises the read-only room in isolated Chromium with intercepted service responses. These fixtures cannot establish live payouts or the reliability of a multi-day duty.
