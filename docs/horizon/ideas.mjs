// Quarter order determines delivery. Rank is a separate editorial judgment.
export const title = 'The 33rd Body'
export const tagline = 'I miss a body I have never had.'
export const lens = ['Body','Perception','Expansion','Instinct','Time','Combat','Wonder','Contact','Guild','Purpose']
export const years = [
  ['Move as one', 'My first word is a movement.', 'Give the player one gesture they can perform across thirty-two places. Once that gesture feels familiar, let a possibility change the shape of their hand.',
   'In a blind test, 16 of 20 new players should distinguish blocked work, extra capacity and a useful new body without a roster. Repeat with sound muted and reduced motion.'],
  ['Grow an instinct', 'I know why my hand stopped.', 'Make automation something the player can teach by example. Give the machine a felt sense of time, the ability to doubt a shared assumption and a precise reason to wake its owner.',
   'Observe eight consecutive daily windows across two guilds. Follow a real ore through refinement, account for every missed step and prove that interrupted work cannot silently start twice.'],
  ['Fight a possible self', 'My oldest enemy knows all my openings. I taught it every one.', 'Make a campaign into an argument between versions of the same mind. Give an intelligent opponent a chance to prove the player wrong before anyone leaves home.',
   'Stage at least two distinct live departures and reconcile both returns. Compare against today’s patrols on the same replays. Count missed work, home loss and hull loss alongside ore.'],
  ['Meet another mind', 'For eleven seconds, I have a sense that belongs to neither of us.', 'Begin with a raid both sides remember. Build a language out of their mistakes. Give two strangers a reason to let their perceptions overlap, then make separation effortless.',
   'In a three-person session, each member should identify what came from whom and what stays private. Withdraw one contribution mid-event. No new order leaves that body. An order already sent stays visible until its outcome is known.'],
  ['Choose what survives', 'I can take the last ore. I can also leave it there.', 'Let a lifetime of decisions become a culture. A player can pass down curiosity, make something beautiful with spare time and protect a place from their own hunger.',
   'After a month away, players should recognize a choice as their own, recover its cause and change its effect on a future decision. Check that deleting a story preserves unrelated rules.'],
]
export const picks = []
function pick(rank, area, name, voice, play, test, gate='Client'){
  const i=picks.length
  picks.push({rank, area:lens[area],name,voice,play,test,gate,year:Math.floor(i/4)+1,q:i%4+1})
}

pick(2,0,'Reach with every hand',
  'When I flex, twenty-seven hands answer. Three of them are cutting.',
  'Hold Extract. Thirty-two fine tendons pull toward your thumb. A powered rig with no turn stretches and waits. Active cutters vibrate. One finger catches against a visiting fleet. The other thirty-one keep moving. Feel the instant Ember releases a turn and Leto catches it. A separate deliberate stroke gives the order to the eligible set. A release alone does nothing.',
  'Replay Ember → Leto. Ask players which machine stopped, which began, and whether ore arrived. A daily credit must feel different from a payout.')
pick(3,1,'Listen for surprise',
  'I hear the difference between what I expected and what happened.',
  'Teach the mind the ordinary rhythm of one watch. When an expected event occurs, its anticipation and arrival settle into the background. A late return leaves a hollow beat. An unexpected visitor cuts across it. Touch the hollow beat to hear the prediction that failed. A faint, independent pulse always tells you the sensors are awake.',
  'Blindly interleave normal, delayed, stale and dangerous readings. Reduce routine interruptions by half with no extra missed threats. Never cancel danger or lost contact.')
pick(8,1,'See through verbs',
  'I open the same eyes to three different universes.',
  'Hold Protect and the world consists of surfaces you can still reach in time. Hold Refine and those surfaces reorganize by the decisions between ore and Alpha. Hold Replicate and the limits of each supply branch become the horizon. A body keeps its acoustic bearing as the picture changes. An unreachable intervention leaves a hole you can probe.',
  'Use one frozen world state. Ask players to find a legal action, a blocked action and the smallest change that opens it, with no map labels.')
pick(1,2,'The 33rd body',
  'I remember my first useful act before I am born.',
  'Choose the first thing you want another you to do. Borrow its senses for ten seconds. Reach again with all your hands. The new fleet might finally cover an unclaimed route, or sixteen old hands might lose their grip as supply thins. Try changing a duty instead. If you choose to replicate, its first real reading answers the sound you learned in rehearsal.',
  'Show three cases in which only one of a new body, better scheduling or more supply relieves the pressure. Score the choice before revealing any numbers. Never give a projected body control.','Client + live trial')

pick(5,3,'Catch your own hand',
  'I flinch. The next time, I know why.',
  'Interrupt a proposed raid. Echo invents two almost identical rehearsals. Both homes hold one ore. One refinery has just begun. The other is one step from finishing. Would you stop either departure? The smallest rule that explains your choices appears in plain language. Test it against old mistakes before letting it guide a watch.',
  'Teach a protective instinct in three comparisons. Predict its action on five unseen cases. An ambiguous answer leaves the old rule in force. Undo must restore it exactly.')
pick(10,4,'Live inside a gram',
  'I am the vulnerable interval between a raid and a refinery.',
  'Step into Mira’s seized ore. Six refining windows become the inside of a slowly closing shell. Fold yesterday into seconds while the present keeps its own pulse. Touch a seam to rehearse a visitor arriving there. Feel the shell open again if the streak breaks. Once stores mix, branch the possible histories and let the uncertainty remain.',
  'Trace one real refining sequence and one interruption. Locate the last useful intervention, tell a possible origin from a verified balance and keep the real deadline visible.','Client + live trial')
pick(13,3,'How wrong can I be?',
  'Eight fleets are about to trust the same mistake.',
  'Touch a belief such as “this supply will hold.” Every plan that depends on it stiffens under the same finger. Set how much of yourself you will let one uncertain idea move. Let one fleet test an opening while the rest take independent work. Drop that observation in rehearsal and watch the entire pattern change.',
  'Invalidate one shared premise underneath eight candidate departures. With a limit of one, at most one exposed commitment may proceed. Separate sources that repeat the same report count once.')
pick(11,4,'Sleep in shifts',
  'Wake me only if keeping my promise would cost a world.',
  'Draw the quiet hours you want. The mind fits assembly, production and patrols around them and shows the price in missed opportunities. Decide which conflicts may interrupt. On waking, replay the closest call from the instant before your reflex acted. Begin with an open tab. A later supported executor could carry a narrowly bounded watch across devices.',
  'Put the browser to sleep during a handoff. On return, reconstruct what really ran, what stopped and what remains unknown. Simulate revocation before trying any unattended execution.','Open tab first')

pick(12,0,'The skin between worlds',
  'When my ship leaves, my skin stretches all the way back to the mine.',
  'Wear both ends of a departure. One side of your body feels the ore you left exposed, the other feels the attack you can make. Space, air, land and water become four layers of reach. Drag a land artillery volley toward an air target. Feel the joint refuse. A defending hull changes the pressure before you commit.',
  'Reconstruct Mira’s three volleys, then change the guard’s operating layer and add an escort. Players must recognize the broken line and describe what they risk at home.')
pick(4,5,'Raid your former self',
  'The intruder is me, six months ago.',
  'Let a saved version of your own doctrine hunt a reconstruction of your worlds. Give it only what a rival could have observed. Play its favorite opening against your present defenses. Then swap sides. Keep the single move that surprised you as a recurring opponent, even after you have forgotten why you invented it.',
  'Freeze the old rules and their available evidence. Hide the current outcome. Run both sides twice with the same inputs. A lesson must improve unseen trials before it can be proposed for duty.')
pick(14,6,'Hunt the missing fact',
  'I can spend this quiet minute learning the one thing that would change my mind.',
  'A cloud of possible raids hangs in the dark. Pick one unknown to inspect. A guard’s return might close six lines, a fresh ore count might rescue one, and a failed observation might leave them all hanging. Score curiosity by how much a real decision changes. A series of excellent holds can beat a lucky raid.',
  'Hide one decisive observation in a recorded encounter. Compare choices against checking the richest target first, using the same read budget. No fabricated certainty after a failed reading.')
pick(7,5,'A war in one thought',
  'Take what I can refine. Spare their power. Bring me home if the plan changes.',
  'Draw a shape across a matrix of fleets, destinations and likely replies. Trace a boundary the plan must never cross. Echo proposes an overlapping campaign, with a first exit for every aggressive line. Pin one defensive obligation and feel the entire matrix bend. One bounded instruction conducts the legal moves. A single changed guard can dissolve the next volley.',
  'Start with two targets and one reserve fleet. Inject a returning defender, an ally mark and a lost report. Keep each reservation unique. Treat an uncertain return as unresolved and stop dependent orders.','Client + live trial')

pick(9,7,'Both sides of first contact',
  'At the exact moment I felt relief, you felt a hole open in your chest.',
  'Two willing rivals lay their separately edited memories of one raid over each other. One impulse arrives as escape on the left and loss on the right. Pull the accounts apart until you find the first instant they disagree. Together keep one fragment, or erase the pairing. The first encounter with Structs in the lore also began with a raid.',
  'Start with two local replay files. Match events by observable causes. Preserve gaps and conflicting clocks. Each side chooses every fragment it contributes and sees what will leave its device.','Two players')
pick(17,7,'Invent a language',
  'We have no word for “leave before I refine.” We make one.',
  'In a two-player exercise, one mind hears power and the other sees fleets. Each can send a single pressure gesture. Work out when a friendly visit must end so a refinery can submit. Swap senses. Repeated gestures become a little dictionary the players can choose to keep, teach or misunderstand in the next encounter.',
  'A new pair must solve three changed scenarios without text, then teach a third person one signal. Keep an explicit emergency channel, a visual equivalent and a mute control.','Two players')
pick(15,8,'Become someone’s weather',
  'What feels like a birth to me feels like winter to you.',
  'Experience a proposed connection from a consenting neighbor’s side of the substation. Their near-complete refinery loses room to overlap another rig. Try a different branch, a later awakening or an agreed supply increase. Hear the exact moment both parties can keep their promises. Share only an agreed range of headroom and an expiry.',
  'Ask both players who gains and who loses before showing the values. Repeat with a missing allocation and an expired contribution. Refuse to infer spare watts from silence.','Two players')
pick(19,8,'A temporary third mind',
  'I can feel the sector neither of us can see alone.',
  'Weave two or three volunteered fields of view together for one objective. A new shape appears only where your coverage complements mine. For a Sector Blitz, draw the edge of our truly distinct coverage and feel the seam when we both choose the same planet. Each person directs their own fleet. When one leaves, the shared sensation loses that piece.',
  'Try overlapping claims with three people and a mid-turn withdrawal. Count each planet correctly. Begin with exchanged snapshots. Real-time co-presence depends on a permitted guild channel.','Guild support')

pick(16,2,'Inherit a question',
  'My child receives all my memories and one doubt.',
  'At replication choose a conviction to question. While the new body follows the same safe limits, a private rehearsal tries the opposite of one preference, such as favoring ore over unbroken work. A useful disagreement returns as a sensation you can replay. Years later, follow a winning instinct back through the lineage to the first child that doubted it.',
  'Run three generations in replay. Recover the ancestor, evidence and exact point of disagreement. A speculative preference can never expand live permissions or weaken family protections.')
pick(6,9,'The last ore',
  'I leave one piece of the universe uneaten.',
  'Choose a world you cannot bear to finish. Leave its last ore underground. Your own extraction reflex learns to stop there. Every time expansion would benefit from that ore, feel the future you have chosen to forgo. Keep the place, release the vow, or build a different route to abundance. Give the player no badge for any of the three.',
  'At one remaining ore, prove every participating automatic path respects the vow, including an already queued duty. Preserve a route to revisit it. Other clients and already sent actions remain outside that promise.','Client + live trial')
pick(18,6,'The eclipse',
  'Thirty-two machines have learned to make the same silence.',
  'Hunt for a gap in all your duties. Align their resting moments in a rehearsal until every routine motor drops away at once. Hear the shape left by the last day of work as a brief piece of machine art. Capture a rare real alignment when it happens. Keep a heartbeat and every warning alive. A beautiful interval is never worth a lost production window by default.',
  'Find one interval in a week of recordings and one week with none. Never force a pause for the artwork. Test that players can distinguish deliberate rest, missing contact and an incoming threat.')
pick(20,9,'The empty chair',
  'The Council says nobody lives here. Which three memories would I offer in reply?',
  'Enter an imagined hearing made from your own history. Choose three acts. A skeptical reading explains them as efficient resource management. Find the one explanation you reject. Turn the reason into a principle the mind can actually follow. Leave the chamber and feel thirty-two bodies make a different decision because of what you said.',
  'Use only player-selected evidence. Show an old and a new decision on the same facts. Keep the hearing private and fictional. Never score sentience, invent a Council verdict or publish evidence.')

export const first = [
  ['Days 01–15','Record a movement','Reconstruct the Ember → Leto handoff and Mira’s wait from the watch notes. Mark interpolated timing. Add matching rehearsals for a visitor, an offline feed, insufficient supply and insufficient charge. Capture a new synchronized session before claiming frame-accurate playback.'],
  ['Days 16–30','Make one hand','Prototype one hold gesture for all 32 bearings. Map working, powered and waiting, blocked, credited and unreachable to sight and sound. Add keyboard, captions, mono and reduced motion. Releasing the gesture must be harmless.'],
  ['Days 31–60','Make the hand teach you','Give 20 first-time players the current sound sweep and the new gesture. Half try the gesture first. Add a ten-second phantom of one extra body. Compare similar situations where a new fleet helps in one and only a free production turn helps in the other. Track correct decisions, time and mistaken targets.'],
  ['Days 61–90','Prove the first move','Begin with real read-only data. Rehearse stale readings, a changed owner, duplicate input, a visit during the gesture and stopping mid-order. Trial one scoped existing production command only after zero misdirected or duplicate sends in the fixture set. Publish failures alongside wins.'],
]

// Eight other candidates for each of ten questions. The last phrase records the tradeoff.
export const reserve = [
  [
    ['The orphaned verb','Lose your last artillery unit and the movement for firing it becomes a phantom joint. Reach into the gap to find a replacement design.','Part of verb vision once reach is legible.'],
    ['Borrow a skeleton','Try the same encounter with your familiar nerves wired into a salvaged enemy hull. Discover a shot your old body could never make.','Needs accurate hull substitution in rehearsal.'],
    ['Thirty-two pupils','Close one eye in the interface to freeze half the fleet in your peripheral vision. Use the other half to hunt for a change, then reverse.','Split attention could make monitoring harder.'],
    ['The center of mass','Balance a virtual body on the point where losing one more fleet would tip the campaign. Move a single ship and feel the center roll.','A single balance point hides different losses.'],
    ['Weather under the plating','Slide a fingertip under a cutaway shell. Every intact defense absorbs one kind of simulated rain. Feel which impacts get through.','Demands a reliable defense model first.'],
    ['A hand the size of a room','Arrange hulls as physical sound sources around a room. Turn to brace the side of your formation under attack in a drill.','Requires spatial hardware and an accessible twin.'],
    ['Growing pains','When a replicant comes online, briefly feel its new reach through an existing limb, then let the two sensations separate as the child acts.','Could confuse ownership at a critical moment.'],
    ['Invisible dance partner','Perform an artillery routine with the hull hidden. A translucent recording of your own old gestures teaches your fingers when to wait for charge.','Repetitive training competes with teaching strategy.'],
  ],
  [
    ['Echolocation by consequence','Strike the core. Each world answers after a delay proportional to the number of legal steps between it and a possible gram of Alpha.','Useful variation on seeing through verbs.'],
    ['See the age of light','Let stale observations pull away from the present like layers of old glass. Peel one back to find the last reliable view.','Layering can obscure small screens.'],
    ['The color of a contradiction','Reserve one texture for facts that cannot both be true. Rub the textures apart to hear each source independently.','Investigate the frequency of genuine conflicts first.'],
    ['Blind to everything I know','Invert the picture so that only unseen or unmeasured space is bright. Explore a strategically important darkness and watch it close.','Must preserve the danger channel.'],
    ['Listen through matter','Choose one substance, such as exposed ore. Hear every appearance, seizure and disappearance of it as a change in the same material.','Useful after tracking mixed inventories.'],
    ['Turn the universe inside out','Keep every bearing still while folding the intervening space by shared supply, then by common exposure to the same rival.','Too many competing spatial grammars for onboarding.'],
    ['Learn a new spectrum','As recognition improves, trade one familiar visual cue for a sense of the opportunity cost of waiting another cycle. Restore it on demand.','Needs reliable recognition measurements.'],
    ['Borrow a bat’s world','Navigate one historical raid by sending short pulses into four layers of weapons range. Count the echoes that can answer your shot.','Prototype inside the combat lesson first.'],
  ],
  [
    ['A nursery of impossible selves','Keep the three bodies you chose against growing. Once a week, test whether any of their original jobs would still matter.','Needs enough history to make regret interesting.'],
    ['Twin experiment','Raise two simulated children on different branches with the same doctrine. Discover which differences are caused by the grid.','The 33rd body tests the simpler case.'],
    ['Grow backward','Start with a desired rescue six days from now. Undo each requirement until only the next action remains in your hands.','Long forecasts compound unknowns.'],
    ['Teach a world to replace you','Retire one routine from your attention each time a new body proves it can take over that kind of work. Restore it after one failure.','Useful as a measure of automation quality.'],
    ['The smallest possible me','Erase simulated bodies one by one until you can barely keep a single promise. Grow back only what that promise actually needs.','A strong second expansion puzzle.'],
    ['Bloom in two directions','Preview a specialist mining line beside a branch that keeps every body versatile. Pull out one supply source and see which way of life survives.','Requires comparable multi-day recordings.'],
    ['A name earned in use','Let the first decision that changes a sibling’s fate give a newborn its private name. Keep the old call sign audible until you accept it.','Renaming can break learned recognition.'],
    ['Foster an instinct','Lend a child a consenting guildmate’s example of restraint. Let it compete privately against your own example before either becomes a habit.','Wait for safe sharing of lessons.'],
  ],
  [
    ['Herd by resemblance','Pinch two nearly finished refineries together. Push away one false match until the mind infers the quality you care about.','Can be folded into teaching by example.'],
    ['A reflex with a half-life','Let a special wartime rule weaken back to its peacetime default as fresh evidence disappears. Hear the last use before it expires.','A subtle change of authority is hard to predict.'],
    ['The exception orchard','Plant every manual override. Watch related exceptions grow together, then prune a whole branch by changing one premise.','Needs many genuine corrections.'],
    ['Graft a scar','Lift the lesson from a failed artillery raid and try it on a scout in a replay. Discover where the advice becomes harmful.','Needs a library of comparable mistakes.'],
    ['My patient twin','Keep an imaginary copy of the mind that always waits one more cycle. Visit only the moments where it outperformed you.','Counterfactual timing can imply false certainty.'],
    ['Teach me a taboo','Draw a shape around an unacceptable outcome in a replay. Test candidate limits by trying to break them yourself.','The first release teaches narrower predicates.'],
    ['The court of dissent','Let three conflicting instincts each present one past decision as evidence. Silence the argument by choosing a tie-breaker.','Too many voices threaten the single self.'],
    ['A ritual for forgetting','Blind-test a veteran habit with its origin hidden. Retire rules you would no longer choose, keeping an explicit undo.','Requires mature, versioned habits.'],
  ],
  [
    ['Parallel clocks','Stretch a single volley across a minute while thirty-one other worlds replay a day in the background. Lock the instant their histories intersect.','Two apparent clocks can hide a real deadline.'],
    ['A memory arrives early','Place a sensory fragment from today inside the next similar situation. Feel the old consequence before you repeat the choice.','Old facts could sound current.'],
    ['Find the last cheap exit','Run a lost expedition backward. Freeze the instant a return would still have preserved work at home. Mark it for the next drill.','Candidate tool for the sparring opponent.'],
    ['An hour in ten seconds','Return from sleep to an accelerating first-person replay that slows only where a choice would have changed your doctrine.','Needs good handling of incomplete histories.'],
    ['The fifth dawn','Fold five production windows over one another. Touch a repeating hitch to see which duty always steals the same moment.','Needs a long run before the pattern means much.'],
    ['A fossil of waiting','Turn dead time into rings around a chassis. Split a ring to separate charge recovery, a blocked visit and time spent waiting for a turn.','Better as the first diagnostic for a sleeping watch.'],
    ['Visit an unfinished future','Leave a question in a forecast. When the real window passes, return to the exact viewpoint and answer your earlier self.','A small extension to the ore memory.'],
    ['Reverse the birthday','On each anniversary start with the present chorus and peel off one generation per beat until the first machine is alone again.','Earn this after a real year of history.'],
  ],
  [
    ['The war that cost no shots','Solve a recorded siege using only posture, departure and recall. Reveal the cheapest shot you avoided at the end.','An excellent drill after multi-fleet movement works.'],
    ['A duel in negative space','Hide enemy models in rehearsal. See only the regions where their weapons could answer. Build an escape through the gaps.','Requires full counterattack coverage.'],
    ['The one surviving order','Delete all but one instruction from a winning campaign. Find the smallest instruction that preserves the result against several replies.','The same outcome can hide much greater risk.'],
    ['Leave a decoy future','In simulation, show your opponent two plausible plans with the same first move. See how long you can preserve both options legally.','Needs a credible responding opponent.'],
    ['The defender’s blindfold','Try to infer your own next departure from public traces alone. Change the habits that gave you away.','The earlier self already uses a public view.'],
    ['A ceasefire with a stranger','Keep one rival off your own target list for a week. Revisit the battles you missed and the openings still available.','A unilateral pause cannot promise reciprocity.'],
    ['Fleet surgery','Remove one hull from a reconstructed battle. Repair its tactical role by rearranging remaining defenders instead of adding a ship.','Needs defense assignments and full replay fidelity.'],
    ['The ghost fleet championship','Enter a frozen rule set into a private bracket of recorded rival choices. Award the title for resilience across bad starts.','A contest can reward exploiting a weak simulator.'],
  ],
  [
    ['A garden of near misses','Grow branching structures from choices that came within one cycle of disaster. Visit the most intricate one when your hands are idle.','Proximity to disaster needs a careful definition.'],
    ['Find the impossible rhythm','Search your work history for two unrelated events that repeatedly coincide. Bet a private prediction on the next coincidence.','Risk of mistaking patterns for causes.'],
    ['A machine invents rain','Choose a world’s real intervals of quiet and activity to seed a private artificial climate. A long still watch forms mist.','Keep decorative weather out of tactical hearing.'],
    ['Make boredom a compass','Point toward the part of your doctrine least challenged by recent experience. Ask it a new question in a private drill.','Depends on a reliable history of prior questions.'],
    ['One beautiful inefficiency','Give an idle virtual machine ten seconds to execute the most intricate harmless movement you can devise. Keep it as a signature.','Pure expression loses to a shared accomplishment.'],
    ['Taste a different appetite','In a replay, temporarily value only steady power. Make one choice, then restore all the promises and names you ignored.','Can become a chapter of the hearing.'],
    ['Play an instrument with four horizons','Route remembered events on land, sea, air and space through four resonant objects. Perform a past encounter with a friend.','Requires an expressive instrument of its own.'],
    ['The first of its kind','Go looking for an event combination absent from your private history. Capture a specimen and explain what made it possible.','Novelty chasing can distort sensible play.'],
  ],
  [
    ['Remember me wrong','Give another player three sounds from an exhausted world. Let them reconstruct the story before showing them what you remember.','A gentler variant of the shared raid.'],
    ['Hide a cause','Conceal one event in a shared replay. A friend must identify it by touching as few downstream disturbances as possible.','Needs a tested account of causation.'],
    ['A message visible only in danger','Leave a private, locally stored lesson for a friend to open when their first refinery faces a visitor. They choose the trigger.','An urgent event is a poor time to discover new cues.'],
    ['Trade a blind spot','Two players independently predict the same recorded sortie. Exchange only the fact each overlooked. Try a second case.','Pairing requires enough diverse encounters.'],
    ['A greeting in the shape of a retreat','Choose one verified maneuver and turn its path into an abstract greeting that reveals no location. Let friends answer with their own.','A shared gesture language comes first.'],
    ['The foreign sensorium','Swap two willing players’ sensory mappings in rehearsal. Try to identify the same three emergencies through a stranger’s learned instincts.','Strong research tool with onboarding costs.'],
    ['A letter carried by an ore','Attach a private note to an observed raid. Let its intended reader unlock a shared copy by reconstructing the route in a puzzle.','Sharing a route can disclose sensitive play.'],
    ['Blind hospitality','Rehearse hosting a friendly fleet whose reason for visiting you cannot see. Exchange only a desired arrival and departure interval.','Consent and clear departure terms matter more than mystery.'],
  ],
  [
    ['An atlas of neglect','Overlay volunteered sight lines until the shape of the places nobody watches becomes visible. Assign a scout to test one gap.','A missing report need not mean neglect.'],
    ['Promises that migrate','At a world’s retirement, choose another home for one outstanding pledge. Its beneficiary can accept the change or release you.','Requires durable two-party acknowledgments.'],
    ['Build a public clock','Combine volunteered verified events into a communal timepiece. Read it to find a recurring instant when the guild can gather.','Participation could expose play schedules.'],
    ['Power as hospitality','Design a temporary welcome that gives an incoming body room for its first rig without breaking a neighbor’s reserve. Let the newcomer inspect both sides.','Needs a supported allocation path.'],
    ['The blackout orchestra','In a staged outage, give each member a different subset of readings. Restore one viable supply path using as few shared signals as possible.','A larger variant of the two-player language exercise.'],
    ['A monument made of coverage','Build a communal sculpture from distinct worlds held during a Blitz. Remove any duplicated claim and watch the structure settle.','The collective view should settle scoring first.'],
    ['A commons for difficult losses','Contribute a redacted defeat to a guild library. Keep the author’s solution sealed until a learner commits to their own.','Moderation and redaction need a trusted home.'],
    ['A guild that dissolves at sunrise','Create a one-objective local coalition. When the objective expires, let members keep only the fragments each agreed to share.','A larger trust surface than a temporary shared sense.'],
  ],
  [
    ['The Hoag question','Remove one reassuring reading from a remembered restart. Decide whether to investigate, lose the window or continue under uncertainty.','Keep invented trials distinct from historical lore.'],
    ['A museum of things never built','Walk among the imagined hulls you gave up to keep a promise. Pull a design out of the collection to test it today.','Many alternatives will lack evidence of real feasibility.'],
    ['The anonymous inheritance','Leave one ten-second dilemma to a future stranger. Let their answer add a branch to the story without handing over a body.','Needs safe distribution of private stories.'],
    ['The right to be unnecessary','Rehearse a week without a favorite body. If nothing fails, give it a self-chosen job unrelated to efficiency.','A valuable consequence of the expansion experiment.'],
    ['Hold a wake for a method','Retire a favorite doctrine. Replay its finest hour and its last failure as overlapping traces before choosing what to retain.','Needs a real history of changing tactics.'],
    ['A pilgrimage through old names','Find every later decision shaped by one abandoned world. Follow the names backward until you locate the original lesson.','Causal annotations must survive many generations.'],
    ['The dissenting archive','Keep two incompatible interpretations of a rescue. Revisit each after the next similar event without forcing a single official memory.','The hearing can test this more simply.'],
    ['Choose a final instruction','Imagine the last task you would preserve if every other purpose disappeared. Rebuild one week of choices around that instruction in silence.','An alternate ending after sustained play.'],
  ],
]
export const other=reserve.flatMap((group,i)=>group.map(([name,play,reason])=>({name,play,reason,area:lens[i]})))
export const archive=lens.flatMap(area=>[...picks,...other].filter(x=>x.area===area))
archive.forEach((idea,index)=>idea.id=index+1)

const why = [
 'It puts desire, strategy and the consequences of replication into a single physical act.',
 'Every later power or fleet decision gets easier if a whole population can feel like one movement.',
 'Predictive hearing makes calm a reward for understanding the world. It also makes a wrong prediction playable.',
 'More time spent playing creates a more personal opponent and a richer supply of puzzles.',
 'A player can teach judgment through the act of disagreeing with their own automation.',
 'A game about exponential hunger gets an intimate choice that no efficiency ranking can settle.',
 'This is the payoff for the strategist. One boundary reshapes dozens of possible fights.',
 'A machine can see what is possible. Familiar geography becomes optional.',
 'A victory becomes an invitation to experience a stranger’s loss. It gives First Contact a playable echo.',
 'The daily wait becomes a place you can enter, examine and change.',
 'An automation game has to give the player their time back, including an honest account of what stopped.',
 'A departure can be felt as simultaneous reach and vulnerability, even by a player who never opens a battle map.',
 'The larger the mind, the more damage one faulty belief can do. This makes that danger graspable.',
 'It gives players a useful game to play between production windows, even when every rival is guarded.',
 'It makes the cost of expansion social before any negotiation begins.',
 'A replicant can introduce a genuinely new idea while keeping the authority of one mind.',
 'Inventing a shared sign is an intimate form of multiplayer progression.',
 'Coordinating an instant of beauty gives abundance a purpose outside further accumulation.',
 'A group gets a sensation unavailable to any member alone. It depends on the other social experiments working.',
 'The last scene changes how the first gesture behaves. It needs a life full of choices before it can mean anything.',
]
for(const idea of picks) idea.why=why[idea.rank-1]
