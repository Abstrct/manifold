# Energy in Continuum

Open **Continuum → Energy**. The bearings across the top show the power left on every linked body after current demand, active local pledges and any production reserve. Choosing a bearing changes the inspection and order scope. Other bodies continue to sense and work.

## From ore to power

1. Explore a world and build an extractor. Check the visible rig ID before giving it a duty. An idle rig can be unbound in the owner's production slot, so Echo also checks the actual rig on the home planet.
2. Each activation costs two cycles of charge and reserves 500 W. Completing a step takes the rig offline and releases that draw. A booked rig is already included in demand. An incoming fleet blocks submission even behind a shield. Echo waits for a clear world before initiating work.
3. The calendar uses the current progress, stored ore, buried ore, daily credit and step thresholds. Under the current three-step extraction and six-step refining rules, five buried ore and no stored ore can yield the first gram of Alpha in window eight. The third extraction can feed the first refinement in that same window, once the payout is visible.
4. Select **Visitor stays** or **Miss extraction**, then choose any window to move the interruption. A missed window resets each affected unfinished streak. Work already credited this window stands. The comparison assumes both rigs, sufficient power, timely work and no theft. Rehearsals never submit orders.
5. Review a generator or plan a new one. Burning a gram of Alpha yields 2 kW, 5 kW or 10 kW depending on the generator. Fuel is a separate, permanent decision. The duty cannot build, burn Alpha, deactivate a rig, move a fleet or create a body.

## A bounded duty

The one-step shortcuts set one rig for this window. The editor can cover one or both rigs, with a first choice, a minimum power reserve and a duration of one to fourteen windows including the current one. A reserve is additional to active local power pledges. The scheduler can choose another eligible rig when the first lacks input. It yields to patrols, assembly and other active orders. It never rests machines automatically. The extractor-shedding experiment remains a shadow decision.

**Start duty** binds a body, local identity, home planet, specific machines and an exclusive expiry. Only one tab can tend that body through Web Locks. A live profile and a matching production reading must agree on the owner, world, slot, window, height, ore, booking, visitor and submission eligibility. The scheduler excludes starts during the last thirty seconds of a window. Work is interrupted five seconds before the deadline. A confirmed response alone never counts as a credit. An updated profile must also show the matching rig booked or credited. Missing evidence, an unknown result or a failed order stops the duty for review. A particular activation or submission is attempted at most once per machine and window within a duty.

**Stop duty**, **Stop duties** and the global **Stop all** withdraw permission and cancel unsent work. Already sent orders may arrive. A booked rig stays booked until the game releases it or the player acts. Closing or reloading the tab ends authority. Browser sleep or throttling can cost a window. No background service is assumed. Decisions and observed results are passed to local memory.

## Follow the supply

Trace a body's substation through incoming allocations, other substations, listed providers and visible agreements. The observed share comes from the substation's own connection capacity. The forecast starts with the incoming capacity in milliwatts, retains 90%, subtracts outward load, divides the remainder among all connections and applies the per-link cap. Local generation stays with its owner. Comparing ten and eleven connections on an uncapped 12,000 W station with no outward load changes the share from 1,080 W to 981.818 W.

Rehearse losing a source or adding up to 32 connections. Multiple direct allocations from the same source fail together in the scenario. A warning identifies bodies that would fall below demand or reserve from a single visible source loss. A new arrival requires 25 W. A body with a command ship uses 75 W, rising to 575 W for one active rig or 1,075 W for both. A new body may join a different station.

Tracing is a dated snapshot. **Trace again** refreshes it. Each inspection covers up to five stations, twelve incoming allocations per station and the first hundred provider and agreement records. Truncated, inconsistent or unavailable readings are marked partial. Missing sources and unknown downstream loads are never assumed safe. The scenario holds outward load fixed and cannot predict rerouting, later agreements or other players' choices.

## Verification

Run `node --test tests/energy.spec.mjs tests/network.spec.mjs` for isolated supply, production, duty and cancellation tests. Fixtures provide all profiles, clocks, dispatches and receipts. The tests never contact the game. A separate [live playtest](playtest.md) verified one production credit on Vesper.

Reference material in the sibling Structs AI checkout includes [production queries](../../structs-universe/structs-ai/api/queries/production.md), [production rules](../../structs-universe/structs-ai/skills/structs-production/SKILL.md), [power mechanics](../../structs-universe/structs-ai/knowledge/mechanics/energy.md) and [allocation queries](../../structs-universe/structs-ai/api/queries/allocation.md).
