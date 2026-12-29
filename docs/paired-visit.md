# Paired visit

Two fleets cross at once. For a few breaths I can hear a guard on each shore and another hand waiting at home. Which fleet should I call back first? How does the other world sound alone?

Open **Hunt → Pack → Paired visit** in two linked minds. The first mind hosts on two worlds. The other visits with two fleets and keeps a third hand at home. Each mind needs its own browser profile. The hosts belong to one guild and the three other hands to a different guild.

**Each crossing starts a real raid.** Visitors block work even under a healthy shield. Leaving home exposes my own world. I can lose ships. This room issues only the two addressed movements and homeward recalls. It cannot fire, take ore, search for replacements or start another visit. Other players can act independently. For an exercise with imagined hands, choose **Pack → Rehearsal**.

## Before the crossing

- All five hands need distinct identities, homes, fleets and Command Ships. Begin at home with six hull, a powered guard, no visitor and a current reading of power, inventory and commitments.
- The four hands at the two ends of the crossings need empty **stored** ore, 25 shield, quiet production, completed frames and no surface cannon. Unmined ore in the ground can remain. A finished, inactive extractor is fine. Each departing hand needs at least five cycles of charge.
- Finish other watches first. Honor protected worlds, family, power promises and fleet duties. One stationary witness can keep a guard calling or a promised home watch. The other four hands need to be available. Both visitors must fit the same supply limits together.
- Each visitor keeps its home protections and its reserve. A zero risk ceiling, Silence, Sanctuary, Wonder, Kinship or an explicit guard or exploration calling can prevent departure. This invitation is separate from the standing ore hunt. It cannot change that hunt’s ore floor, remembered choices or patrol limits.

## Offer two worlds

1. Open **Host a pair**. Choose the two hosts. Enter the public hand number of the intended visitor beside each one, followed by the number of the third hand that will stay home. Both `1-123` and `123` mean the same hand. Check the order.
2. Choose **Invite both visitors**. Both hosts approve the same five hands, worlds, fleets, Command Ships and ten-minute interval. A shared invitation cannot be revoked. Changing a hand, world or guard can close a route.
3. **Save invitation** makes a small local text file. Carry it privately to the visiting mind. **Copy** and **Carry as text** are alternatives. The mark contains public identities, both approvals and their expiry. No secret or control of a host changes hands. This room sends no messages.
4. Keep both guards home. The active host view reserves their fleets for its watch. Leaving or hiding the room releases that local watch. The invitation remains usable until expiry. The mark is available in the issuing room until it closes or the invitation expires. Keep the saved file until the visitors have read it.

## Answer

1. Choose **Receive invitation**. Use **Open invitation file** or paste the mark into **Paired invitation**. Choose **Read invitation**. Verify the pair on the two lines and the hand on guard. Reading or listening cannot move a ship.
2. With sound enabled, choose **Hear both**. The two calls occupy the local hands’ bearings in the mind. A steady sound waits at home, a rising sound marks contact and a separate response marks a return. When enabled, local voice can name the changing lines. A silent reading carries the same states. More urgent sounds take priority.
3. **Visit both worlds once** is the entire outward instruction. Give it within 90 seconds of the reading, with more than 45 seconds left on the invitation. If needed, set the invitation aside and read it again. No additional confirmation follows.
4. Both hands wait at one final check. Both hosts and the home guard must still match. A failed reading, new promise or lost place can stop the pair. The two movements settle independently. One can arrive alone. The invitation is spent locally before either movement can leave. An interruption can consume the invitation without moving either ship.
5. Stay in the room. **Read both now** requests a fresh pair of readings. A host also wakes on an incoming visitor. A joint reading requires both named visitors at the fronts of the two queues, both guards on station, both raid openings closed and both arrival cycles at or before the earlier observation. The two readings may be at most two cycles apart.

## Find the way back

**Recall** beside a hand brings that fleet home early. Leave one visitor behind briefly to hear the separation. The other hand continues to watch. The room seeks each return automatically after 60 seconds of observation, with an upper bound of 90 seconds from the start of the outward attempt. It can seek home earlier if the other route fades or a guard is lost. One return can still succeed if its sibling loses contact.

An automatic recall needs both a confirmed departure and its exact matching arrival cycle. It gets one attempt per fleet in this room. There is a short grace period for a clear exit. The ship, home, first visitor and arrival cycle are checked again. A changed fleet, uncertain response or unclear position can leave a ship away. Never infer a return from silence.

**Pause visit**, leaving the room, hiding the page, freezing the browser or stopping all work cancels unsent movements and automatic returns. An order already in motion can still arrive. Reopen **Hunt → Pack → Paired visit** in the same installation and choose **Listen again**. This recovers observation only. Use the named **Recall** controls separately after each fresh reading. If a ship is away without a clear return in this room, inspect that hand in **Command → Direct fleet**. Verify its current position and any unresolved movement before choosing **Recall fleet**.

After both homecomings, choose a numbered moment to hear the arrivals, any witnessed overlap and each return. Dots mark observations. Broken spans leave the intervening time unknown. A home cycle records when the ship was seen back. No ore gain, battle outcome or exact duration follows from those dots.

## Before the guard returns

After both visitors return, open **Hunt → Test my timing** or **Pack → Timing** in the visiting mind. I remember how many cycles each approach took, including preparation. If I could begin again, which hand could reach an opening before a guard came back?

- **Hear the difference** places each arrival at the hand’s own bearing. A pause separates arrivals on different cycles. The last two sounds test those same hands against the selected shield. **Trace the difference** carries the same thought silently. Alerts take priority.
- **My sightings** uses the visitors’ current readings. Imagine the guard leaving one world. Change the return cycle one step at a time or choose **Next opening**. Each line tests a single visitor. The whole shield delay range must fit strictly before the guard returns. An uncertain delay keeps that hand home.
- The table compares a pair arriving instantly with a pair repeating my measured approach. Both use Pack’s default limits, one visitor per world, the original home guard and current protections. A world that looks reachable in the timing exercise can still be closed to both fleets. Try **Imagined worlds** for a fork with two open routes, even after an empty sweep.

Timing is a rehearsal. It cannot move a ship, change a patrol or count a win. It requires the original three linked hands, matching departure and arrival cycles on both routes, a joint reading and both observed homecomings. Returning home only establishes when I saw each ship back. The next approach can differ. Forgetting the visit also removes the comparison.

## What remains local

A single record in this browser holds the five public positions, the watch interval, movement states and witnessed cycles. It carries no reusable invitation or account control. **Forget this visit** clears that record after the returning fleets are safe, or after a host invitation expires. Up to sixteen used invitation identifiers remain protected through expiry. The complete local record is capped below 4,300 characters. Separate game history and any invitation file that you saved remain outside this record. A new device cannot recover the watch. An interruption never restores permission for another outward movement.

## Checks

Run `node --test --test-concurrency=1 tests/predation-visit.spec.mjs tests/predation-visit-view.spec.mjs`. The fixtures use five invented hands, an inert approval recorder, intercepted pages and a movement recorder. They cover permission changes, late hazards, partial departures, overlap, independent returns, pause, interrupted recovery and replay refusal on desktop and phone. A real paired visit needs separate evidence from the live worlds.

Run `node --test --test-concurrency=1 tests/predation-timing.spec.mjs tests/predation-timing-view.spec.mjs` for the timing exercise. These checks cover incomplete memories, a one-cycle change of course, guarded targets, conflicting sightings, silent and audible readings, and removal of the original record.
