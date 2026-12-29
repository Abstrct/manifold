# Instinct

One decision lets a group of hands share a short watch. Choose a first priority, set the power each hand must keep and decide whether to allow new frames, resting a rig or patrols. These permissions end together. Ordinary Chorus keeps its 33-hand limit. Dream starts with the same 33 by default.

## What a watch can change

- **Production** can book or complete one eligible extraction and one refinement per hand per window. One rig takes a turn at a time. A visible credit, including a payout that resets the streak, can free the hand for its other rig. The credit and the payout are different observations.
- **Assembly** can finish existing extractors, refineries and Mobile Artillery. Allowing new frames adds a budget of up to eight attempts across the watch. A hand can lay one missing extractor or refinery on an empty surface berth. It needs a working Command Ship at home, no unfinished machine or booked rig, an available input, two cycles of charge and 500 W above its full reserve. A promise to leave the last ore applies. The build holds power until finished or canceled. Ending the watch can leave that frame unfinished. It can be picked up by a later watch.
- **Rest** can cancel one idle 500 W rig booking on a hand with a shortfall. The release alone must restore the protected reserve. The booking must match the world, machine, attempt and current uncredited first step, with zero streak progress. A hand already assigned that step cannot shed it. After the release is verified the hand sits out the remaining watch. Rest never takes a Command Ship, generator or defender offline.
- **Patrols** use the existing [fleet controls](strategy.md). Up to four fleets can scout or patrol. The watch can lower a risk ceiling or raise the minimum ore, while keeping stricter standing limits. A waiting home fleet can yield a turn. A reserved or away fleet keeps its place while the outcome is pending. Guard and explore roles keep their fleets home. Hunt favors a patrol and mine or refine favors the corresponding rig. Roles are part of the accepted watch. Editing a later plan has no effect on it.

Instinct cannot create a body, discover or replace a world, burn Alpha, transfer power between hands or change standing fleet policy. Power stays local. Each hand adds its active power pledges to the selected reserve. A separate duty pledge excludes it from new construction or rest.

## Hear a handoff

Choose **Hear work pass between hands** in Instinct. Sound is optional. With Sound on, a soft mark identifies the hand that earned a verified extraction or refining step. A brighter mark answers from the hand taking the next turn. A credit can advance a streak without paying out. The answer means a turn has begun and its outcome is still unknown.

Each verified step can feed one handoff within 15 seconds in the same worker pool. The next hand must pass the checks for a rig, a new frame, assembly or reserve repair. A locked or refused duty, continuing on the same hand, or a distant opening leaves silence. Patrols have their own places. The last eight handoffs are available to the field until the watch ends. They stay in memory on this page.

Quiet hours and stillness silence routine handoffs. Alerts, scans and spoken readings take precedence. Up to four pairs can wait briefly, and old cues expire after six seconds. Muting, hiding or leaving the field also cuts this layer. Returning never replays the missed pairs. Sound choices leave work unchanged.

## Timing and rotation

The watch lasts 1–90 minutes in one open page. It binds the first 128 linked identities at launch. It needs at least one clear home reading and starts with no other active orders, duties, assembly queue or patrols. Newly linked hands wait for a future watch. New frames join only after a fresh reading identifies the precise owner, berth, type and opening cycle of the order.

One to four workers share production, frame completion, formation and reserve protection. The hardware ceiling is two below 13 logical processors, three at 13–15 and four at 16 or more. Patrols have a separate limit. Adding hands grows the queue while the worker ceiling stays fixed.

Reserve protection comes first. Inside the last ten minutes of a window, a partial streak can outrank an ordinary booking. Existing bookings, ready assembly, distance to payout, remaining power and the chosen specialty all affect the order. Among equally urgent hands, fewer turns, a preference for previously missed hands and different power branches help distribute work. A hand with unclear power, a visitor, an absent fleet or an unresolved result waits. Production and assembly need over 30 seconds on the applicable clock. Patrols need more than three minutes. Existing quiet hours can restrict each kind independently.

## Losing the signal

Both Instinct and a production Dream can retry an interrupted pair of independent checks twice per rig turn. The waits are at least six and twelve seconds, and each retry needs more than 45 seconds left on that duty. A read can recover while the local hand stays in contact. Losing the hand during active work, a changed booking, an uncertain receipt or an absent independent credit stops that turn for review. No sent order is repeated to settle uncertainty.

When a response is slow, Manifold can check the same order five more times, waiting 3.5 seconds before each check. A late confirmation or refusal closes only its matching local record under that hand's lock. A confirmed activation can then proceed to the ordinary independent booking checks. An unavailable lock, a newer record or missing evidence keeps the affected hand waiting for review.

If the independent check already confirmed credit but the local display lags, the hand waits for the matching credit or a fresh later window. Other hands can use its worker. After 45 seconds this hand asks for updates less often. The original attempt stays spent. A new turn cannot begin on this hand until the readings agree or the window changes.

The watch scheduler requests at most two profile refreshes per pulse, prioritizing active hands before rotating through the rest. A busy profile needs a refresh at 60 seconds and an idle one at 90 seconds. When the next turn is ready, a profile at least 75 seconds old waits for a fresher reading. A missing or stale profile can be requested once per minute per hand. These limits apply to the scheduler. Individual duty checks and ordinary observation are separate.

Releasing a hand withdraws its own unsent work. Stopping the watch releases all its turns. Check for outstanding orders, committed frames, booked rigs or fleets still away.

Leaving the page, a browser freeze, a backwards clock or more than 90 seconds without a scheduler pulse ends the watch. A hidden tab may continue while the browser allows it. No automatic restart follows a gap. The recent watch record uses the existing local shift diary. The active plan and last skipped hand list live in memory. Browser locks apply within one origin and browser profile. Other devices are independent.

Production, assembly, reserve recovery and patrols check their authority again at the last instant before sending. If a suspended page receives an answer before its overdue timers run, the original deadline, last pulse, quiet hours and current hand still govern that order. An order already sent can still take effect.

## A production Dream

Dream keeps the first 33 linked hands by default. In Dreaming you can [invite later hands](dreaming.md#invite-later-hands) through the 128th link for one watch. Both rotations have at most two workers and a limit of 12 hours. Dream may finish an existing eligible frame. It cannot start new frames, release a booking or patrol. A long extraction can occupy a worker for over an hour. Its place opens after a verified result or when the work stops. Other ready hands wait their turn.

Dream and Instinct accept only the booking held at assignment or one verified after this turn's own activation. A withdrawn booking cannot be reactivated during that turn. A replacement booking belongs to someone else. Immediately before sending, production checks the higher of the displayed and most recently stored reserve commitments, plus the full 500 W for any new booking. New rig work needs more than 30 seconds of the production window. Even a delayed result has to arrive before the final five seconds and before the watch ends.

## Reproduce the checks

Run `node --test tests/conductor.spec.mjs tests/reach-order.spec.mjs tests/energy.spec.mjs tests/shifts.spec.mjs tests/campaign.spec.mjs`. Isolated clocks and service responses exercise a 128-hand rotation, both production paths, frame completion, rest, changed bookings, quiet hours, withdrawal, interrupted reads and unknown outcomes. The additional `node --test tests/orders.spec.mjs` check uses a temporary offline Chromium profile to expire an order during its last wait. These tests send no live orders.

The coupled tests in `tests/conductor.spec.mjs` use both the actual scheduler and the production controller. Simulated twelve-hour Dreams span one rollover and verify 132 distinct rig credits across the original 33 hands or 512 across an expanded 128. The 129th hand gets no turn. Another case holds both workers for 65 simulated minutes, then checks that two more hands get a turn. These are controlled scenarios. The time to complete a real step varies.

Run `node --test tests/conductor.spec.mjs tests/relay-cue.spec.mjs` for the handoff checks. These pair synthetic observations with the actual controllers and exercise the two spatial marks on a silent audio graph, including cancellation and duplicate suppression.

## First turn

On a linked hand, choose **Give first turn** before starting a watch. This hand keeps its fleet home and gets priority for an eligible job. A threatened streak, any rig near its deadline or a reserve shortfall can still take priority. Other hands use the remaining places.

A nearby opening can hold one place for up to two minutes at the start of a watch. Shorter watches leave at least half the available starting time for other hands. The estimate uses the same 1.6 seconds per cycle as the foundry. An unavailable hand or an opening too far away releases the place. A newly finished rig has up to 12 seconds within that period to regain its two cycles of charge. The hand still needs verified power, charge and an actual opening to work. A first turn cannot add a worker or a frame to the plan. You can release the preference before the watch starts, or rest the hand during the watch.
