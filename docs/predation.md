# Hunt

Open **Becoming → Hunt** or `#predation`. Use the existing **Hunt a missing fact** room for a separate rehearsal.

## Finding an opening

The iris has one point per hand. The selected hand is outlined. Bright green marks a candidate, rose a hold, amber a reading without an open line and blue-grey a lost signal. Numbered worlds appear around the rim as the selected hand sees them. They are selectable. A public observer sees reflected worlds without scouting authority or private campaign history.

**Sweep once** asks up to three free hands in one guild to share a reading. **Watch 5 min** allows up to four rounds, at least 75 seconds apart. The option to begin with smaller stores changes the search order. A cache hit can repeat a previous reading. The history counts a given owner, world and observation time only once.

This uses the existing campaign search, ordinary guild and public world checks, concurrency limits and cooldowns. It never starts a patrol. The watch stays with the named players, fleets, guild and homes. A changed or lost hand, a competing plan, hiding the page, leaving the room, entering Lessons, **Stop sensing** or **Shift + X** ends the watch. Cancellation uses a unique tag and cannot withdraw a subsequent unrelated patrol. A request already underway can complete. The page schedules no catch-up rounds.

With sound enabled, a new sweep can give a ready or steady cue at the selected hand’s bearing. Urgent cues take priority. The eye still renders a complete static frame with reduced motion.

## Planning

Every row starts with the campaign controller’s existing judgment for that fleet. Home occupation, duties, promises, supply limits, guard ships, marked allies, recent encounters and other reservations still apply. The Hunt view additionally excludes known local hands and unresolved destinations. Home and destination readings age out after 90 seconds. The matrix shows a rank and a risk index for available approaches. Neither number is a probability. A fleet that can sense may still have a reason to hold.

**Replies** considers the current line, a guard moving, an earlier visitor, disappearing stores, losing relay power and danger at home. These are conditional futures. An unmeasured surface stays unknown when a guard hypothetically departs. The three trial rules use the same observations and keep every closed approach closed. The patrol risk limit remains an upper bound. Home work near a deadline is at risk. A missed production step cannot be inferred from elapsed time alone.

**Set patrol limits** opens Instinct. **Coordinate fleets** opens War, which has its own rehearsal and live controls. Neither button dispatches a fleet. A campaign makes its own fresh checks before a departure.

## Lessons

The history is scoped to one linked player. A measured return requires the campaign’s stored forecast, a real player and world format, a departure height, a later terminal event, the original destination among the alternatives and a valid numeric result. A confirmed zero seizure is still a win. Duplicate fleet events count once. Conflicting or incomplete outcomes give no credit. Observed home loss is a lower bound. Hull damage and duration stay unknown when the return cannot establish them.

At least three measured returns are needed to propose a change. The first two thirds supply examples. An example whose outcome arrived after the later comparison set began is excluded. Only an originally chosen destination selected again by the current rule is comparable. Candidate changes tighten one threshold at a time, either maximum risk, minimum ore or exposed home ore. A costly route means a lost ship, a known home loss exceeding the gain, or measured hull damage with no gain. The proposal must change a costly departure without dropping a comparable productive visit.

Later returns can reject the candidate. They never select or modify it. A tighter rule is offered only if it changes another costly departure without dropping a comparable productive visit in this second group. A proposed destination has no invented outcome. Each earlier rule remains available for historical comparison. Only **Tighten for…** can save the proposed change, for that idle hand through its ordinary campaign policy. The click never authorizes movement.

## Verification

Run `node --test tests/ambush.spec.mjs tests/predation.spec.mjs tests/predation-view.spec.mjs tests/strategy.spec.mjs tests/campaign-scale.spec.mjs tests/sortie.spec.mjs`. The browser tests block all external traffic. The phone exercise uses the actual Hunt, campaign, and sortie code with synthetic readings for 33 hands. It checks the richest eligible guard, a new ally, a tighter limit, hidden and closed views, the four-sweep ceiling and a reload after return. Its two-ore return is a fixture. A real testnet ambush needs separate evidence.

## A single guarded approach

When a sweep shows a lone Command Ship, scroll below the matrix. **Form land artillery** requires a free berth, a clear sky and 75 W beyond the reserve. Keep the page open while the frame forms. A later Instinct watch can pick up unfinished artillery. The defended approach needs a powered, intact land gun and Command Ship, quiet rigs, empty stores and enough free power after commitments. An invitation or a new observation can become stale. Sense again if needed.

The one-visit instruction binds the hand, rival, guild, world and minimum ore to the sighting. Manifold rechecks them with each new position and on the way to sending each shot. Only one intact land guard, 25 shield and no additional defenses qualify. Fire stops after three volleys. If a ship endures longer or another presence obstructs the line, a clear, still-cancellable flight can turn home. An uncertain order or a canceled watch needs a fresh fleet reading before further action. **Stop sortie** and **Shift + X** stop unsent work. They cannot erase a shot or guarantee a fleet returns.

The same checks apply to an invited duel. The protected power floor stays with the hand throughout the encounter. New pledges add to that reserve. An unknown ore balance on either side closes the line. Manifold checks the two fleets and the world again after preparing each move, volley or completion. A reading twelve seconds old cannot authorize an action. If a change blocks a shot before it leaves, a fresh homeward route may still let the fleet return. A missing response after sending leaves the outcome unresolved.

## Ambush once

**Watch 5 min** still only looks. **Challenge** names a world. **Ambush once** gives one hand five minutes to choose a guarded world for itself.

Silence, Sanctuary, Wonder and Kinship keep the ambush at home. A hand explicitly called to guard or explore stays home too. An active gentle watch reserves the next turn. Choosing a different purpose cannot recall a fleet that has already left.

1. In **Openings**, choose a hand under **Read through**. **Smaller stores first** starts at the other end of the guild list. Open **Challenge or ambush**. Have an intact ship and land gun at home with five cycles of charge, empty stores, idle rigs and spare power after promises.
2. Raise the ore floor or lower maximum exposure. The two controls can only tighten the fleet and Instinct limits for this one search. The shaded corner of the plot shows where the limits overlap. A cross still has a reason to hold. More ore runs right on a logarithmic scale. Lower exposure runs down. The list explains each mark.
3. Choose **Ambush once with…** to risk the named fleet. Up to four sweeps begin at least 75 seconds apart. The first sweep with a qualifying lead selects the richest one, then lower exposure, then world designation. A shared search that began before this request can appear in Hunt and cannot release a fleet. Choosing a different hand, leaving Openings, hiding the page, changing the fleet, or **Stop ambush** ends the search. Nothing arms itself on reload.
4. Listen for the hand’s bearing. A steady cue means the line held. A ready cue introduces the chosen guard. When voice is enabled and a local voice is available, the hand also names a reason. Urgent readings take priority. The single opportunity is spent before inspecting the whole surface. A hidden cannon, fresh ally mark, changed ship or lost reading can close the line. No second target replaces it.
5. Once movement leaves, the usual sortie can take up to another eight minutes. It can lose the fleet. The observation deadline no longer interrupts a visit in progress. **Stop sortie** and **Shift + X** interrupt unsent work. Check the fleet’s actual position afterward.

The search protects every linked hand’s guild. The guild list sees rivals of the acting hand. Another hand may belong to a rival’s guild, which explains how an otherwise clear world can stay closed. A survey reads the guard’s actual layer and hull. It skips the full surface behind the guard until the one inspection. Only a lone intact land Command Ship at 25 shield can qualify. The automatic approach also stays clear of bunkers, shield generators, jammers and unfamiliar buildings. Each fresh position must still meet the ore, exposure and power limits.

The last twelve attempted visits for each hand can remain on this device. Compare the observed stores with the measured haul and move the controls to see which past sightings those limits would have excluded. A held approach and an unknown outcome earn no result. These notes never change patrol settings. Duels and remembered battles stay separate. The fleet, destination and duty locks coordinate cooperating tabs sharing this browser profile. Another device can still change the position between sensing and action.

## The first scar

[Play in Hunt](https://manifold.you/#predation) · [Listen in stereo](first-scar.mp3) · [Evidence](becoming-live.md)

![Fennec and Cinder after a hit](first-scar.jpg)

Choose **The first scar** in Hunt on any device. Fennec is on the left. Cinder is on the right. One lock, a recoil and a soft reflection belong to the firing side. Hull damage belongs to the receiving side. The sound of a missing guard leaves an empty center. Four isolated ticks precede the return. Listen for the frame forming on the right, then the sensation of recovery.

The 35-second memory condenses both sides of a real development duel and the rebuild that followed. The intervals are arranged for the ear. Every change in the guard uses a witnessed state. One shared observation caught a shot and a change in health together. Those sounds are separated here so both can be heard. In a new encounter the field follows actual readings. **Minimize** leaves work running. **My last encounter** recalls the flight for the rest of that visit. The recording cannot trigger orders or contribute a lesson about yield.

### Play a duel

1. Use independent minds in different guilds. The defender needs one intact, active land Command Ship at home on a 25-shield world, with an empty store and no other Structs. Each participant can lose a real ship.
2. Open **Duel over an empty world**, select the intended hand and enter the invited hand under **Rival hand**. Choose **Risk my guard**. The mark is addressed to that one rival for ten minutes. It cannot be withdrawn. It contains public designations. Share it privately.
3. The visitor can open the file or link, or paste the mark into Hunt. **Read invitation** checks the pair and the world. **Fight one duel** is the separate command that takes the empty fleet out. A preview has no authority. The guest browser spends its invitation on one attempt. Abandoning a mark clears no previously sent work.
4. Watch the guard reading. A change in ownership, identity, defenses, eligibility or stored ore closes the approach. A duel has no ore objective. A confirmed empty return cannot count as a productive raid.
5. With the visitor gone and your fleet home, **Memory → Wounds** can rebuild a missing Command Ship, resume assembly after a reload, or wake a dormant guard. The next hand to act must have a fresh reading, available power and no competing duty. A gap in observation alone never becomes a loss.
