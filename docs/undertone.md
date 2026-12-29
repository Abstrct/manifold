# Undertone

Open **Undertone** from Inhabit, Accord or the room menu. Choose a linked hand to hear the work its guild can see. Without a link, select the public power of SN Corp or Orbital Hydro. **Listen for 5 min** starts sound. **Watch silently** leaves the rest of Manifold’s audio alone. Entering the room starts neither watch.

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

## What the guild can see

The guild sample covers the first page of up to 100 entries. A listed task is waiting for work, even if no one is tending it. A task can leave the sample simply because the page changed. A fading sound cannot establish a credit, loss or victory.

The selected hand has a separate list that can reach beyond that page. **Follow** replaces the lower field with this one hand’s reading and keeps the other players above. Each list has its own cycle. They are never added together. A queued frame gets a second observation only if a later fresh reading of that hand shows the same Struct built.

When the guild page is unavailable, Undertone can still hear the selected hand’s list. When neither list is available, it can use fresh observations of your unfinished frames and booked rigs in that guild. Moving a fleet alone tells us nothing about raid work. Public power stays separate. The guild total cannot establish spare power on any one hand.

**End watch**, leaving the room, hiding the tab, a change of linked hands or stopping all work ends the watch. It never resumes on reload. Existing game duties continue under their own rules. A read already in flight may finish, but its answer is discarded.

## Read boundaries and verification

The public request uses `GET /api/guild/{guild_id}/power/stats` with credentials omitted. A linked watch uses the selected hand’s existing guild session for `GET /api/work/guild/{guild_id}/page/1` and `GET /api/work/player/{player_id}`. It cannot choose another hand implicitly. There are at most 15 rounds, at least 20 seconds apart. Muted contacts from this hand’s Accord list are excluded from other voices. A ready work model must match the reading’s cycle. Stale or missing data falls out of the field. The room keeps only the recent observations needed for this watch, in memory. It has no action that submits game orders.

Run `node --test tests/undertone.spec.mjs tests/undertone-view.spec.mjs` for synthetic coverage of identity scoping, power units, time and model checks, missing evidence, the two sound envelopes, cancellation and mobile layouts. The browser uses invented players, intercepted requests and an audio sink. Physical headphone playback and live guild availability require separate observation.
