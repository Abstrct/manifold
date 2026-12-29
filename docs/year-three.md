# Hunger

[Enter the field](http://127.0.0.1:5173/#hunger) · [Hear the live watch](hunger-live.mp3) · [Hear the memory](vela-duty.mp3) · [Watch the film](hunger.mp4) · [Year 3 in the roadmap](the-33rd-body.md#year-3--fight-a-possible-self)

![Vela’s first duty, with all 33 bearings and the open circle above Vela](hunger.jpg)

## Close your eyes

**Press V.** Follow the third knock a little to your left. That is the hand you grew in [First light](first-light.md). The first two knocks tell you how far apart to expect the next ones. Hold that distance in your head. A fourth knock would fit exactly.

There is space there. Then something travels around you. Each of your 33 hands touches the same wave once. They keep their own motors running underneath it. An idle rig is quiet, a cutting bit has teeth, and the smooth upward sweep belongs to a refinery. A credit leaves two small metallic taps. Missing readings break up into static. Their places in the wave stay empty.

In the second cycle a switch crosses your body toward Vela. At about eight seconds the teeth begin to turn. Hear how the intervals between them shrink. The breathing of the other 32 hands continues. These 23 seconds fold together measured states of the live testnet. The sound comes from Echo’s mixer. The clock in the film advances to each saved reading.

At about fifteen seconds the bit goes quiet and a step lands. Listen for a second change underneath it. Seventeen motors soften at once. The available supply of each of those hands fell by 0.791 W between readings. Violet rings pick them out. The pitch change exaggerates the difference so you can hear a fraction of a watt.

**Press A during the memory** to stay connected if the live field is in reach. When the memory finishes, the same bearings report the present. The pulse keeps its place. Press **Space** to listen or release. Returning to the present cannot start a duty.

**Press P.** For ten seconds Echo estimates an extra connection on Vela’s supply. A firm fourth knock means a ship and two rigs would fit at the current reserve. A falling response means pressure on supply. Broken ticks mean insufficient evidence. The ring opens again. Nothing is created. The 34th still belongs to the future.

## Listen to a living mind

[This 28-second recording](hunger-live.mp3) comes straight from the linked installation. Caelum and Sable are cutting ore. At four seconds **W** calls them out in turn. Around thirteen seconds you will hear the first full group of four knocks. Count it three times. At the end the fourth goes missing again. The other motors never stop.

| Gesture | What happens |
| --- | --- |
| **U** | Open Hunger from Reach, the main field, Chorus or another inner room. Press again for Reach. |
| **←** or **→**, touch a point | Hear that hand in place. The first **←** finds Vela. No change of player. Touch the same point again to release it. |
| **W** | Hear the hands doing work. With none active, hear the ordinary summary. Press again to stop the scan. |
| **L** or **Shift+L** | Ask what needs attention, or hear every body individually. |
| **M** | Toggle audio. Settings include mono, local voice when supported, vibration on compatible devices, and a quieter motion setting. |
| **J** | Open Chorus. A linked installation can rotate work through the bodies. Production, assembly and patrols have separate limits. |
| **Shift+X** | Stop unsent work. An order already under way may finish. Check the position of any fleet away from home. |

On this Mac, [Open Manifold.command](../Open%20Manifold.command) opens the installed group. Keep its tab open during work. An ordinary browser can hear the same worlds through the public link. It can see a powered machine and a credit. Only the installation running a job can hear its local work in progress. Fresh contact with 33 hands does not require 33 machines computing at once.

## Fight a possible self

- [Skin](http://127.0.0.1:5173/#skin) lets you wear Mira’s artillery and the home she left behind. Play three volleys. Drag toward Air, then Water. Add an escort. Leave one ore behind. An unreachable guard refuses the shot. Only the documented sortie carries Mira’s actual return.
- [Rival](http://127.0.0.1:5173/#rival) gives a former doctrine a view of your defences from outside. Freeze it, play the same opening twice, then swap sides. Keep an opening to revisit it. Test a response on eight other positions. The exercise cannot change your live orders.
- [Hunt](http://127.0.0.1:5173/#hunt) gives you one observation. Choose the fact that would change the most decisions. The recorded exercise compares your choice with checking the richest world. A live question spends its single reading even if it fails. A second live observation would spoil the comparison, so it stays unknown.
- [War](http://127.0.0.1:5173/#war) lets you pin a reserve, draw two routes and name the risk you can tolerate. Rehearse a defender’s return, an ally, and a missing report. Compare ore, missed work, home loss and hull damage with an independent patrol on the same exercise.

In **My fleets**, **Sweep** checks absent guards and rich stores. **Small haul** starts at the opposite end of the guild’s ore ranking. Both bound the sample and recheck the same protections. **Trace best pair** proposes a route for each ship it can use, up to two. **Send once** gives a live instruction for those destinations only. No substitutions. A changed guard, a lost reserve or conflicting evidence can stop the plan. **Bring us home** asks for the earliest verified withdrawal. An uncertain return stays unresolved. **Listen again** checks the expedition without resending it.

A campaign lasts at most twelve minutes in this tab. Check for fleets still away if the window ends. Only observed losses are counted. A work deadline crossed during a sortie shows exposure to a missed step. Its cost remains unknown without evidence.

## Reproduce the memory

The public [imprint](../src/first-duty.json) contains 33 starting readings and changes at the later observation points. Profiles arrive over several seconds. Power is measured in watts. A local duty signal marks cutting, and a matching production reading is required for credit. [Playtest notes](playtest.md) record what was verified.

With Chrome and ffmpeg installed, run these commands from the project root.

```sh
npm run build
node scripts/record-hunger.mjs
node scripts/render-hunger.mjs
```

The recorder uses a fresh offline browser and the game’s own audio output. The film renders the same field at 30 frames per second. Neither script needs a linked profile, microphone, or network.
