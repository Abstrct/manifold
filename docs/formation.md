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

## Choosing what to interrupt

An individual command shows whether it will release the hand from an active watch or end its production duty. Taking over a hand on a gentle watch ends that watch everywhere. A group command, a first-life suggestion or a recovery step leaves earlier instructions alone. A held group member and the reason appear in Memory. A hand with an unresolved result, a visitor, a fleet away or an outstanding commitment to serve another mind waits.

Open the workshop to see other hands still working. Keep Manifold open for assembly. After a reload, inspect the frame to resume it if it is still unfinished. A tracked frame can be paused before resuming manually. There is no second confirmation when an action is available.

## Boundaries and verification

The workshop, body views, command palette, first landing and recovery controls share the same forecast for new worlds, structure formation and rig work. The check follows a particular owner, world, unit and booking through dispatch. A late pledge, changed job, replacement booking or new watch can still hold an unsent command after the dialog closes. A new rig instruction needs over 30 seconds in the working window. Existing work may finish only on the same booking with over five seconds left. Separate standing production policies retain their 500 W and two-cycle wake rule.

The forecast uses the latest readings in this view, including a cycle reading at most 20 seconds old and a body reading at most 105 seconds old. It cannot reserve future supply against other players. A stale reading or failed price lookup can be refreshed from the workshop. A visible receipt and the later change in the world can arrive at different times.

The isolated checks in `tests/formation.spec.mjs`, `tests/formation-view.spec.mjs` and `tests/first-life.spec.mjs` use synthetic bodies. They cover exact margins, extra obligations, late changes, a paid frame, interrupted work, a group command and a second hand reaching while the first keeps working. The phone view uses the real workshop and activity controller with an inert order transport. These checks do not establish a live result.
