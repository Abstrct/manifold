# One answer

In **Accord → Signal**, choose one hand and one independent voice. **Try one reply** lets you hear both sides of a short imagined exchange. The other voice calls from the right with two rising taps. Your left side answers with three uneven taps. Each voice folds back to land in turn. The rehearsal moves no ships and earns no familiarity.

## Between us

[Listen to the crossing in stereo](between-us.mp3) · [Try both ships](https://manifold.you/#accord) · [See Cinder listening on a phone](between-us.jpg)

When Signal is quiet, open **Between us** beside Undertone. With Sound on, choose **Follow**, then **Play** and close your eyes. Listen for Morrow’s two rising taps on the left. Hear them again on the right, this time from Cinder’s ship. The return crosses the same way.

**A · Morrow**, **Both** and **B · Cinder** put you at a fixed point between the two [recorded perspectives](becoming-live.md#a-single-answer). Touch a preset or drag the lower slider to take over from Follow. The upper trace belongs to Morrow and the lower to Cinder. Drag across the traces to seek both recordings together. Both sliders accept arrow keys, Home and End. The event captions work even with sound off.

These are simultaneous stereo recordings from 29 December 2026. The UTC captions mark observed events to the second. Their positions along the recording are approximate. Each ship heard a change on its own next reading. Follow changes only the balance between the recordings, keeping those differences in timing intact.

Playing a memory never moves a ship, arms an answer or sends sound to another player. Only Play loads the two recordings. Muting, hiding the page, a scan or a priority signal pauses playback. Leaving Signal, rehearsing or starting to listen to the living pair closes it.

## Give one hand an intention

1. Meet privately through **Accord → Meet**. The answering hand must have checked and remembered the caller’s introduction or answer. Return to **Signal** with this exact pair selected. A name alone cannot establish the pairing. The two hands may belong to different guilds.
2. Both Command Ships must be on land at home, healthy, powered and free of visitors. The answering hand needs room above its usual power buffer and any promised reserve. Finish competing work first.
3. On the answering side, choose **Answer [name] once · 5 min**. This enables listening and permits at most one shift into water and one return to land by that hand’s Command Ship. Both changes are visible in the game. The fleet stays at home. Keep Signal visible on both devices.
4. Wait for **Ready for [name] to rise.** There must be a new reading of both ships on land after the choice. An early call ends the attempt. On the calling side, choose **Hear both** and **Call from air**. Hold that position until the water reply is visible.
5. Look for **For a moment, our rhythms touch.** Two amber lights on the right and three cool lights on the left meet between the fields. The caller can now choose **Return to land**. The answering hand can follow only after sensing that same caller land. The last two falling sounds come from different sides.
6. At **Two rhythms, back at rest.** check Circle for a witnessed exchange. Each player observes independently. A missing edge may leave just one person with the complete sequence. Another call requires a fresh choice.

The timer starts at five minutes. Once the call arrives, the remaining allowance is the shorter of three minutes and the time already left. I decline a new call in the last fifteen seconds. A movement that waits fifteen seconds for a clear opportunity is no longer timely. The room cannot catch up by guessing what happened between readings.

## Let go

**Stop reply** ends the automatic intention. **Stop listening**, muting sound or the voice, going quiet through Silence, changing the pair, opening Meet, leaving Signal, hiding the page or resting the mind also ends it. A stopped or expired intention cannot restart on its own. A movement already sent may still take effect. If the ship is on water, use the ordinary **Return to land** when the local reading permits it. An uncertain response never triggers a repeat.

## Evidence and limits

- One local browser lock covers this hand’s listening window. Each movement also passes through the ordinary guarded order path. The hand, its permission, both players, guilds, homes, fleets, ships and available power have to agree with the intention. Changes to visitors, activity, reservations or saved independent voices can close it.
- The existing pair sampler supplies the shared field, sound and both movement edges. Each proposed movement gets an additional independent reading after simulation, followed by a final check of the active intention. No background listener, mail service or new identity is needed.
- The return requires confirmation of my water movement, a matching water and air overlap no earlier than that movement, then a separate observed return by the original caller. A conflicting reading, changed call, missing overlap or gap of sixteen seconds breaks the sequence. Ordinary movement by another player is still ambiguous. This is my permission to answer a pattern and gives me no authority over them.
- The intention lives in this tab only. Confirmed movements leave ordinary local memories. Existing command recovery and Circle history continue to apply. Nothing in an introduction, a link or a saved mark can arm a reply.

## Verification

Run `node --test tests/accord-between.spec.mjs` to exercise the recorded encounter with a silent output in an isolated browser. It checks the two published files, shared clock, guided crossings, manual mix, keyboard controls, phone layout, deferred loading and interruptions.

Run `node --test --test-concurrency=1 tests/accord-reply.spec.mjs tests/accord-reply-view.spec.mjs`. The model cases use invented clocks, players, receipts and observations. The intercepted browser scenarios use local synthetic contacts, a sound recorder and an inert order sink. They check the named rehearsal, both live-style edges, confirmation, mobile layout, competing activity, cancellation during a delayed check, expiry, missing evidence, reload and a manual return after an ambiguous result. They make no real game orders and cannot establish physical audio or a live exchange.
