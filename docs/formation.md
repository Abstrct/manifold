# Forming a hand

While one hand works, **Grow a second hand** opens a view of how the supply would divide. Opening that view leaves the first hand working. A new hand without a world can make its first landing from the centre, even if it can afford only the Command Ship. A hand with 75 W of supply and 25 W of existing load could land a 50 W ship and have nothing left for a rig. The invitation and First Light keep their own larger starting margins and their four-cycle threshold.

## Reading the workshop

**Build a Struct** shows the spare power on the selected hand. Read down the lines to feel the cost of each stage.

- **Spare now** deducts measured load, the strongest applicable reserve, promised watts and any increase already due when another frame finishes. The load includes rigs already booked and frames in assembly. A second hand cannot borrow that power.
- **While forming** includes the new frame. The number of cycles beside it describes the charge needed to start.
- **When finished** replaces the frame draw with the completed machine’s draw. A Command Ship comes online. An extractor or refinery rests.
- **If I wake it** shows how much would remain with the rig booked. Waking it takes another instruction. Stopping work can leave a booking in place. Deactivating a rig releases the booking.

With 575 W of supply, 75 W of load and no other obligations, a 500 W extractor frame leaves 0 W while forming, 500 W once finished, and 0 W once awake. A hand with a promised 45 W and a 200 W reserve would need 820 W for the same sequence. The design list supplies the actual draw and charge. A different design can have a more expensive hull than its frame.

If the guard is missing, the workshop offers a Command Ship first. **Mending** can rebuild that ship, resume its paid frame or wake a dormant guard. A frame already drawing 50 W that becomes a 50 W hull needs no second 50 W. Mending still protects the chosen reserve and a minimum of 25 W.

## What happens if I rest a generator?

Open **Metabolism** and choose a hand. **Plan generator** starts with the Field Generator. Choose an open land or water position on the home world with the fleet home and the Command Ship online. The hand can have one of each generator design. Starting takes one cycle of charge and resets the bar. Keep Manifold open through assembly. A completed generator wakes immediately. Its draw continues even when empty.

| Design                  | Draw during assembly and while awake | Added power per gram burned |
| ----------------------- | -----------------------------------: | --------------------------: |
| Field Generator         |                                500 W |                     2,000 W |
| Continental Power Plant |                             10,000 W |                     5,000 W |
| World Engine            |                            100,000 W |                    10,000 W |

**Inspect generator** shows the actual trade. A running, empty Field Generator already draws 500 W. Giving it 1 g adds 2,000 W to that hand. Resting it would remove all 2,000 W and free the 500 W of draw, leaving 1,500 W less spare power. The forecast protects reserves, pledges and other frames. When the hand could safely rest but would lack enough power to restart, the forecast names the shortfall. Waking takes two cycles of charge and enough spare power for the full draw before the stored fuel helps.

Resting takes no charge. Fuel stays inside and makes no power until the machine wakes. Burning also takes no charge, spends Alpha permanently and may release this hand from a watch. Destruction loses the fuel. Entering a quantity previews the increase. Only **Burn** gives the order.

Earlier fuel can still produce at a different rate. A new burn brings the fuel from this hand’s vault to today’s rate. Older contributions from other addresses keep their original rates. In that case **Net change** includes the adjustment to earlier fuel. Manifold holds a burn if it cannot verify the change or the hand would gain no power. **My own fire** uses the design rate for imagined fuel and holds earlier output steady.

## Choosing what to interrupt

An individual command shows whether it will release the hand from an active watch or end its production duty. Taking over a hand on a gentle watch ends that watch everywhere. A group command, a first-life suggestion or a recovery step leaves earlier instructions alone. A held group member and the reason appear in Memory. A hand with an unresolved result, a visitor, a fleet away or an outstanding commitment to serve another mind waits.

Open the workshop to see other hands still working. Keep Manifold open for assembly. After a reload, inspect the frame to resume it if it is still unfinished. A tracked frame can be paused before resuming manually. There is no second confirmation when an action is available.

## Boundaries and verification

The workshop, body views, command palette, first landing and recovery controls share the same forecast for new worlds, structure formation and rig work. The check follows a particular owner, world, unit and booking through dispatch. A late pledge, changed job, replacement booking or new watch can still hold an unsent command after the dialog closes. A new rig instruction needs over 30 seconds in the working window. Existing work may finish only on the same booking with over five seconds left. Separate standing production policies retain their 500 W and two-cycle wake rule.

The forecast uses the latest readings in this view, including a cycle reading at most 20 seconds old and a body reading at most 105 seconds old. It cannot reserve future supply against other players. A stale reading or failed price lookup can be refreshed from the workshop. A visible receipt and the later change in the world can arrive at different times.

The open inspector reads the selected generator and its infusion records. It counts every contributing address once. A complete empty list means zero output. An incomplete page, mixed ownership, inconsistent amounts or a reading older than 30 seconds holds **Deactivate** and **Burn**. Use **Listen again** to retry. Before either order leaves, Manifold reads the generator and fuel again. Before resting it also checks the hand’s own capacity, shared supply, load, home, fleet and position. A change can still hold the order. These readings cannot prevent a change after the final check.

The isolated checks in `tests/formation.spec.mjs`, `tests/formation-view.spec.mjs` and `tests/first-life.spec.mjs` use synthetic bodies. They cover exact margins, extra obligations, late changes, a paid frame, interrupted work, a group command and a second hand reaching while the first keeps working. The phone view uses the real workshop and activity controller with an inert order transport. These checks do not establish a live result.

Generator checks include multiple fuel records, a sparse or missing reading, the final milliwatt across a promise, all three designs and an interrupted switch after the inspector closes. `tests/orders.spec.mjs` checks a late refusal and ordinary authorization before release in an isolated browser.
