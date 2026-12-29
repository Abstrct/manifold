# Conducting the chorus

Open **Continuum → Chorus** or press **J**. A linked profile can direct up to 32 existing bodies. The public live view can hear their positions and read current credits, unfinished streaks, active rigs, visitors and fleets away. It has no control over those bodies. Observations alone cannot identify which orders another view has queued.

## One watch

**Run chorus** authorizes work in this tab for the selected duration. The default is 90 minutes, two simultaneous production duties, up to four patrols, two additional frame completions and 25 W of protected capacity per body. On machines reporting at least 13 logical processors the production limit can rise to three bodies. At 16 it can rise to four. Lower it during a watch to let ongoing turns finish before slowing down. A four-body watch can overlap four production duties, two frame completions and four scouting fleets. The default leaves more room for audio and other applications. The reserve can be set to zero. Local power pledges still apply. Patrols can be turned off or limited to fewer fleets.

The watch covers the first 32 distinct linked identities at launch. A body waiting for its first reading is bound to its first observed world and fleet. New identities stay outside the watch. Losing an identity, replacing its world, changing its fleet or replacing a bound producer withdraws that body's authority.

**Release** removes one body from the rotation. Giving a manual order also releases it. **Stop chorus** stops the rotation and withdraws its own unsent orders. Unrelated work remains under separate control. **Stop all** withdraws all unsent work. Neither action recalls a deployed fleet, turns off an active machine or reverses a sent order. Closing or reloading ends the watch. Browser sleep may delay or interrupt progress.

## How turns are chosen

- **Production.** A refinery with stored ore takes the next available turn. A stocked world gets priority during frame checks and assembly, and waits to recharge if it needs two cycles to activate. Booked extractors take priority over idle ones. Among comparable opportunities, bodies with fewer turns go first, favoring progress toward payout. Only one rig per body runs under the watch at once. The controller can serve both slots in a window and reassess them in the next window. An empty refinery takes no turn. A new booking requires two cycles of charge, 500 W of spare power after reserves and enough time. A current booking already counts toward demand. Each delegation covers a single rig and the current window. The credit must be visible before that body takes another turn.
- **Assembly.** Existing unbuilt extractors and refineries at home and Mobile Artillery in a home fleet can finish. No new frame is ordered. The controller reads at most two openings concurrently without reserving a body. It waits 30 cycles beyond the first legal cycle. Before completion it checks the current player, home world, exact frame ID, type, owner, berth, start cycle and eligibility. It waits for a matching built frame after confirmation. Separately scheduled assembly keeps its own authority.
- **Patrols.** A body on a production turn, holding a booked rig, serving another order or recovering an uncertain outcome is excluded. The next eligible refinery remains free. The controller favors bodies without an eligible rig, rotates across power branches and considers exposure at home. Each fleet keeps its own risk, ore and duty limits. The higher of its personal and chorus reserves applies before adding local pledges. The existing patrol controller checks candidates, reserves destinations, verifies departures and observes outcomes. Patrol counts include scouting and holding. The fleet-away count comes from observed positions. A fleet waiting at home may yield to ready work. A reserved or deployed fleet keeps its place while its outcome is being observed.

## Reading the field

Each bearing has two marks. The left shows extraction and the right shows refining. A partial fill shows the current streak, stripes indicate a booking and a full mark indicates credit in the current window. A payout can reset the streak while today's credit still stands. The summary excludes stale readings. Select any body to inspect its power margin, inventory, assembly openings, current activity and reason for holding.

The watch runs a local scheduling pass every 2.5 seconds and uses existing shared observations. It never submits a second attempt for the same rig and window during a watch. An ambiguous or failed delegated result holds the body for review. Outstanding order references and unresolved fleet reports also prevent selection. Web Locks limit the watch to one view of this origin in the same browser profile. There is no cross-device coordinator.

## Guarded sortie

Under **Chorus**, select one intact, idle artillery fleet and a rival world. **Raid once** authorizes this sortie only. It can fire three volleys at the same lone guard. Standard patrols still exclude guarded worlds. The [fleet guide](strategy.md) explains its approach and withdrawal conditions.

## Verification

Run `node --test tests/conductor.spec.mjs tests/energy.spec.mjs tests/campaign.spec.mjs tests/foundry.spec.mjs tests/sortie.spec.mjs`. Fixtures exercise 32 bodies, both rig turns, a window change, the first available refinement competing with 27 booked extractors, four branch-distributed patrols, pending outcomes, strict owner and frame checks, release and cancellation. The tests supply isolated clocks, profiles, work openings and receipts. They send no live orders.

The [first live watch](playtest.md) records the separate read-only verification and two stereo captures. The commissioned bodies use the same order path as individual players. The developer utility in `src/foundry.ts` only prepares existing identities, in batches of up to 32. It has no signup or repeating recruitment loop.

Related notes cover [power and production](energy.md). The sibling game reference describes [frame evidence](../../structs-universe/structs-ai/api/queries/struct.md) and [build and raid openings](../../structs-universe/structs-ai/api/queries/production.md#build-and-raid-openings).
