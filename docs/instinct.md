# Instinct

One decision lets a group of hands share a short watch. Choose a first priority, set the power each hand must keep and decide whether to allow new frames, resting a rig or patrols. These permissions end together. Dream and ordinary Chorus retain their own rules and their 33-hand limit.

## What a watch can change

- **Production** can book or complete one eligible extraction and one refinement per hand per window. One rig takes a turn at a time. A visible credit, including a payout that resets the streak, can free the hand for its other rig. The credit and the payout are different observations.
- **Assembly** can finish existing extractors, refineries and Mobile Artillery. Allowing new frames adds a budget of up to eight attempts across the watch. A hand can lay one missing extractor or refinery on an empty surface berth. It needs a working Command Ship at home, no unfinished machine or booked rig, an available input, two cycles of charge and 500 W above its full reserve. A promise to leave the last ore applies. The build holds power until finished or canceled. Ending the watch can leave that frame unfinished. It can be picked up by a later watch.
- **Rest** can cancel one idle 500 W rig booking on a hand with a shortfall. The release alone must restore the protected reserve. The booking must match the world, machine, attempt and current uncredited first step, with zero streak progress. A hand already assigned that step cannot shed it. After the release is verified the hand sits out the remaining watch. Rest never takes a Command Ship, generator or defender offline.
- **Patrols** use the existing [fleet controls](strategy.md). Up to four fleets can scout or patrol. The watch can lower a risk ceiling or raise the minimum ore, while keeping stricter standing limits. A waiting home fleet can yield a turn. A reserved or away fleet keeps its place while the outcome is pending. Guard and explore roles keep their fleets home. Hunt favors a patrol and mine or refine favors the corresponding rig. Roles are part of the accepted watch. Editing a later plan has no effect on it.

Instinct cannot create a body, discover or replace a world, burn Alpha, transfer power between hands or change standing fleet policy. Power stays local. Each hand adds its active power pledges to the selected reserve. A separate duty pledge excludes it from new construction or rest.

## Timing and rotation

The watch lasts 1–90 minutes in one open page. It binds the first 128 linked identities at launch. It needs at least one clear home reading and starts with no other active orders, duties, assembly queue or patrols. Newly linked hands wait for a future watch. New frames join only after a fresh reading identifies the precise owner, berth, type and opening cycle of the order.

One to four workers share production, frame completion, formation and reserve protection. The hardware ceiling is two below 13 logical processors, three at 13–15 and four at 16 or more. Patrols have a separate limit. Adding hands grows the queue while the worker ceiling stays fixed.

Reserve protection comes first. Inside the last ten minutes of a window, a partial streak can outrank an ordinary booking. Existing bookings, ready assembly, distance to payout, remaining power and the chosen specialty all affect the order. Among equally urgent hands, fewer turns, a preference for previously missed hands and different power branches help distribute work. A hand with unclear power, a visitor, an absent fleet or an unresolved result waits. Production and assembly need over 30 seconds on the applicable clock. Patrols need more than three minutes. Existing quiet hours can restrict each kind independently.

## Losing the signal

The controller can re-read failed production checks twice before issuing a step. Stale profiles refresh in rotating pairs. It never retries a sent order to settle uncertainty. A missing receipt, unexpected machine or unverified credit holds that hand for review. Releasing a hand withdraws its own unsent work. Stopping the watch releases all its turns. Check for outstanding orders, committed frames, booked rigs or fleets still away.

Leaving the page, a browser freeze, a backwards clock or more than 90 seconds without a scheduler pulse ends the watch. A hidden tab may continue while the browser allows it. No automatic restart follows a gap. The recent watch record uses the existing local shift diary. The active plan and last skipped hand list live in memory. Browser locks apply within one origin and browser profile. Other devices are independent.

## Reproduce the checks

Run `node --test tests/conductor.spec.mjs tests/reach-order.spec.mjs tests/energy.spec.mjs tests/shifts.spec.mjs`. Isolated clocks and service responses exercise a 128-hand rotation, both production paths, frame completion, rest, changed bookings, quiet hours, withdrawal, interrupted reads and unknown outcomes. These tests send no live orders.

## First turn

On a linked hand, choose **Give first turn** before starting a watch. This hand keeps its fleet home and gets priority for an eligible job. A threatened streak, a rig booked near its deadline or a reserve shortfall can still take priority. Other hands use the remaining places. A frame can hold one place for its assembly opening during the first two minutes. A first turn cannot add a worker or a frame to the plan. You can release the preference before the watch starts, or rest the hand during the watch.
