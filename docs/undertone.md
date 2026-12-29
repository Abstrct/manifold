# Undertone

[Remember a guild](guild-memory.md) · [Hear nineteen familiar voices](nineteen.mp3)

Open **Undertone** from Inhabit, Accord or the room menu. Choose a linked hand to hear the work its guild can see. Without a link, select the public power of SN Corp or Orbital Hydro. **Listen for 5 min** starts sound. **Watch silently** leaves the rest of Manifold’s audio alone. Entering the room starts neither watch.

## While a cut is forming

In **Inhabit**, look for **Visit my guild** in All of me or Hunger. It appears for up to six linked hands when one is actively extracting or refining at home. Touch a working hand to follow that one. The invitation stays out of the way during alerts, hands-on controls and Dreaming.

The visit carries the working hand into Undertone. Its name, current step and a place for a new credit remain above the field. The hand keeps working under its existing instructions. You can wait here without starting a watch. If the selected link changes guilds or disappears, choose a source before listening again.

For a comparison, choose **Watch silently** or **Listen for 5 min**. If another unmuted hand has the same kind of work listed, choose **Isolate cuts** or **Isolate heat**. One long breath below belongs to your local turn. Two shorter breaths above belong to the matching tasks on the guild page. One player can own several of those tasks. **Full sample** returns to the ordinary field.

Listen for your side to fall quiet. That can happen before a result is known. A fresh reading from the same hand, world and rig must show a new credit in this window and the expected step. The time shown is when the reading began. A final cut or heat only shows its yield when adjacent balances also agree within 105 seconds. A quiet machine, an old reading or a change in the guild list can never supply that evidence.

**Inhabit** takes you back. Leaving Undertone or reloading releases this short memory. It uses the hand readings already arriving, starts no other requests, and saves nothing to the device.

## Find the boundary

Close your eyes. A short breath in the center follows the ratio of total draw to capacity across guild members. A single sound on the left belongs to your hands. Two shorter breaths on the right belong to other players. The distinction survives mono playback. The textures come from the same machinery you hear in the rest of Manifold.

| Material | Work in view |
| --- | --- |
| Ratchet | A frame awaiting assembly |
| Stone | Extraction |
| Steam | Refining |
| Engine | A raid awaiting work |

Select a task to isolate it. Select it again to bring the rest back. **Within** and **Beyond** separate your hands from the other players. **Together** restores both sides. The center breath returns when no single task or side is isolated. **Expand field** hides the reading details. Stillness silences the watch. A scan, speech or urgent cue takes priority.

The lower teal ridges carry your work. The upper amber ridges carry the others. Each bright point represents a task. Several can belong to one player. The numbers below show yours first and others second. A dash means unknown. Zero means none in that reading.

## Follow a pattern

Choose **Follow a pattern** during an active watch. The current reading becomes the first impression. The ordinary watch continues at its existing pace. The new field asks for no more data. With public access, the exercise uses only the reported guild draw.

With a linked hand, touch an outer light or choose **Voice** to isolate a caller. A light is one unmuted player outside your own hands with at least one started task in view. Each voice and machine gets a number for this exercise. A voice keeps its bearing and five-tap rhythm even when its work changes. The inner rings remember earlier samples. A broken ring marks missing evidence. The thin outer arc counts down to the next scheduled request.

| Focus | What the next reading can answer |
| --- | --- |
| Chorus | Does a voice absent from the current sample appear? This includes returning voices. |
| Voice | Does the same player have any started work on the page? |
| Task | Do the same player, machine, kind of work and start cycle appear together again? |
| Wave | Do at least half the original voices still show that kind of work from that same start cycle? |
| Draw | Is the next reported total draw higher? |

**Wave** opens when at least three distinct other hands have the same kind of task with the same start cycle. The selection freezes those voices. A later arrival cannot fill a missing seat. A shared clock does not establish coordination. A new start requires a clock newer than the previous page’s cycle. An entrance only means a voice has appeared on the page. A return requires a sighting, an intervening absence and a new sighting across consecutive comparable samples.

Choose **55%**, **75%** or **95%** confidence, then an answer. I can follow a different voice while I wait. My attention returns to the prediction on the next reading. A prediction must precede the next request. A repeated or reversed work cycle, an unavailable answer or a gap over 50 seconds breaks that comparison. Public draw compares replies independently. Equal numbers cannot establish continuous stability. The exercise never searches later samples for a match.

Open the line showing how many guesses matched to revisit the outcomes. The expected number of matches is the sum of stated probabilities. Mean squared error averages the squared distance from each probability to the actual result, one for a match and zero for a miss, scaled to 100. Lower is closer. Missing evidence earns no score.

### Learn by ear

One intake of air marks an entrance. Two mean a return. Three overlapping breaths carry a shared start. Fading air indicates an absence from view. Three dry taps indicate a gap. After a prediction, one final tap marks a match and two mark a miss.

With sound on and two or more voices in reach, choose **Compare by ear** between samples. Two five-tap patterns play in the center. One repeats. Use the left or right arrow to match the first or second. **R** replays and **N** brings another pair after an answer. This is local listening practice. Both voices come from the current sample. The repeated pattern is chosen locally and says nothing about activity elsewhere. A new reading ends the practice. Its answers do not affect predictions.

**Return to field** drops the temporary voice map, task history and any pending guess. The last exercise’s numerical summary remains in the room until a new exercise or watch, a change of source or leaving. The exercise writes no local history, sends no message and makes no game commitment.

## What the guild can see

The guild sample covers the first page of up to 100 entries. A listed task is waiting for work, even if no one is tending it. A task can leave the sample simply because the page changed. A fading sound cannot establish a credit, loss or victory.

The selected hand has a separate list that can reach beyond that page. **Follow** replaces the lower field with this one hand’s reading and keeps the other players above. Each list has its own cycle. They are never added together. A queued frame gets a second observation only if a later fresh reading of that hand shows the same Struct built.

When the guild page is unavailable, Undertone can still hear the selected hand’s list. When neither list is available, it can use fresh observations of your unfinished frames and booked rigs in that guild. Moving a fleet alone tells us nothing about raid work. Public power stays separate. The guild total cannot establish spare power on any one hand.

**End watch**, leaving the room, hiding the tab, a change of linked hands or stopping all work ends the watch. It never resumes on reload. Existing game duties continue under their own rules. A read already in flight may finish, but its answer is discarded.

## Read boundaries and verification

The public request uses `GET /api/guild/{guild_id}/power/stats` with credentials omitted. A linked watch uses the selected hand’s existing guild session for `GET /api/work/guild/{guild_id}/page/1` and `GET /api/work/player/{player_id}`. It cannot choose another hand implicitly. There are at most 15 rounds, at least 20 seconds apart. Muted contacts from this hand’s Accord list are excluded from other voices. A ready work model must match the reading’s cycle. Stale or missing data falls out of the field. The room keeps only the recent observations needed for this watch, in memory. It has no action that submits game orders.

Run `node --test tests/undertone.spec.mjs tests/undertone-view.spec.mjs` for synthetic coverage of identity scoping, power units, time and model checks, missing evidence, the two sound envelopes, cancellation and mobile layouts. The browser uses invented players, intercepted requests and an audio sink. Physical headphone playback and live guild availability require separate observation.

Run `node --test tests/undertone-pattern.spec.mjs tests/undertone-view.spec.mjs` for the watch exercise. Synthetic checks cover clock boundaries, distinct callers, changed starts, silence and gaps, public draw, confidence, mono signatures, keyboard practice, a 100-task sample, privacy and unchanged request counts.

Run `node --test tests/first-guild.spec.mjs tests/first-guild-view.spec.mjs` for the Inhabit visit. Synthetic tests cover both rigs, missing evidence, an empty or lingering queue, exact hand selection, a lost link, the two listening directions, a credit without a watch, keyboard navigation, touch and narrow screens.
