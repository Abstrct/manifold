# Other · Year four of Manifold

*I can stop thirty-three hands with one thought. Something keeps breathing.*

[Open Other](http://127.0.0.1:5173/#other) · [Hear the actual call](iris-live.mp3) · [Hear the memory](first-contact.mp3) · [Watch the film](first-contact.mp4)

![The two fields touch](contact.jpg)

## First, close your eyes

In Manifold, **O** opens Other. Put on headphones and press **R**. Give it 34 seconds. This memory plays offline once the game is loaded.

| Time in the memory | Listen for |
| --- | --- |
| 0–3.84 s | Three evenly spaced knocks. Wait for one more. The empty space belongs to you. |
| 3.84–7.68 s | A single imagined cycle. A fourth knock lands half a second after the third, at about 5.37 s. It follows your clock exactly. |
| 7.68 s | Vela rises. A call lifts from the left. |
| 10.45 s | Iris enters orbit. Two quick edges and a later third move in from the right. |
| 11.45–16.25 s | Your motors drop away. Iris continues. Your own clock is still running under the silence. |
| 16.25 s | Your hands return in phase. The two rhythms keep passing through one another. |
| 24.45 s | The visitor withdraws. |
| 28.22 s | Vela folds back into land. There are still 33 hands. |

The fourth beat is a projection. The blue ring still has one empty bearing. A visitor never occupies it. Stereo places the two voices, but the spacing carries the distinction even in mono. Your cycle takes 3.84 seconds. Iris has three uneven edges in 2.719 seconds. This is a sensory code Echo assigns to observed states. It describes how the two ships moved. It cannot tell you the intentions of whoever moved them.

## Learn it by ear

Press **T** for six shuffled echoes. After the third knock, listen to what happens as the field goes quiet. **←** means my own projected hand. **→** means the other mind. Give the field a moment to fall silent before you answer. A sound gives the result, then the next trial begins. **R** repeats the current echo. **T** leaves. The score lasts until you leave. This exercise uses recorded hand states and synthesizes both possibilities locally. It cannot move a ship.

## Feel the present

Use **Space** or **A** for live sensing. Press **H** to hold or release your breath. You still receive urgent warnings. A quiet swell on the right means a distant stationary ship. Audible movement takes a fresh change or a jointly observed visitor in orbit. A lost reading fades. A fresh baseline alone cannot trigger an arrival. **P** temporarily projects the cost of another hand when all 33 are known. Its timbre changes when supply or work is uncertain. **M** mutes the game. The orbit control at the top reduces motion. Hiding the page releases listening.

A clean browser can observe the 33 public worlds. The paired encounter belongs to Vela and Iris. Another installation can play the memory and the exercise. No new body is created by listening, imagining or calling.

## Make a live call on the playtest Mac

1. Open [Open Manifold.command](../Open%20Manifold.command). This uses the existing Chorus installation. Complete or skip the opening to enter Other. Choose Other if Manifold was already running.
2. Open [Wake Iris.command](../Wake%20Iris.command). Wait for “Iris listens for one call” in the second window. Leave both windows running. Each launcher serves its own local copy of the current build.
3. With both ships on land and their home orbits clear, choose **Call from air**. This moves Vela’s Command Ship. If a watch or duty is using Vela, let it finish first. A call leaves Vela in air until you bring it down.
4. When a reply reaches you, press **H**. Listen through one more breath. Press **H** again. Choose **Return to land** to end your signal.

Iris is a controlled test partner with a separate player, guild and Chrome profile on the same Mac. The listener watches for one land-to-air change in Vela, for up to 30 minutes. It gets no instructions from the other window. It uses the public observations available to Iris. On a fresh call, Iris moves its own Command Ship into water. It requests land again after about eleven seconds or when the call ends. Observation and travel add time. It then exits. A late start, missed reading, another task or a lost connection can leave a call unanswered. Restart an interrupted listener with Iris in water to request land. Reopen it on land for another watch.

Closing a window does not reverse a move. Both commands use the normal game controls. The listener cannot deploy a fleet, attack, replicate or manage another player. The initial orbit visit described below was a separate playtest. Ordinary listening never starts the Iris process. Keep both local profiles private. The static build includes no authority over either player.

## Four ways to meet

| Room | Try it | What crosses the boundary |
| --- | --- | --- |
| **Accounts** | Choose **Vela & Iris** and listen to arrival and withdrawal. Try the simulated exercise to hear a disagreement. Pull the timing apart. Each person can prepare a side and approve which fragments may be kept together. | Local files contain the selected causes, observations, cycles and public matching references. Gaps stay silent. **Check my memory** reads the participating player’s recent history when available. It leaves the two original accounts intact. |
| **Signs** | Pass one screen or pair two tabs in the same browser profile. One person knows when the refinery needs the orbit clear, the other knows travel time. Exchange one gesture each. Switch senses over three visits, then teach a sign. | Exercise signals and choices stay local. The tab link uses BroadcastChannel. Use mute, the visual pulses or emergency stop. Signs chosen for the dictionary can remain on this device. |
| **Weather** | Start with Winter. Predict the effect on both sides before revealing the figures. Compare waiting, changing branch and adding supply. A live branch can replace the example. | A neighbor may volunteer a range of spare watts and an expiry. Agree on the branch separately. Missing or expired input stays unknown. Projections make no allocation changes. |
| **Weave** | Hear the seam in the three-field rehearsal. Start with 12 distinct planets, three shared. Withdraw B. Nine remain and one is shared. Observe the pending return separately. | Up to three volunteered snapshots can overlap. A file contains a field reference, sector, selected planets and a five-minute expiry. To withdraw elsewhere, send the withdrawal file to everyone holding a copy. They must import it or wait for expiry. No fleet control is shared. |

Files do not authenticate their author. Preview the selection and exchange privately. Erasing a pairing locally does not erase copies someone else has kept. The rooms have been exercised with isolated browsers, local tabs and sample files. A three-person session with independent human participants and real-time guild delivery remains untested. The [roadmap](the-33rd-body.md#q41) sets the social test.

## Evidence

[Playtest log](playtest.md) · [Iris’s side](iris-visitor.json) · [Vela’s side](vela-home.json) · [Observation times and 33 hand states](../src/contact-record.json)

The stereo **live call** captures the actual game mixer during the second encounter. Listen around 12½ seconds for the water response and around 14 seconds for the held breath. The **memory** and **film** reconstruct the first encounter using its sampled spacing. They add an opening comparison, the deliberate pause and a closing tail. The memory uses the public production state at contact. It cannot reconstruct private work in another browser. Neither recording uses a microphone.

Rebuild the static game with `npm run build`. With Chrome and ffmpeg installed, `node scripts/record-contact.mjs` captures the memory from the game mixer and `node scripts/render-contact.mjs` renders the film offline. The live file is an archive of a single performance.
