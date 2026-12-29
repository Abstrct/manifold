import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {title,tagline,years,lens,picks,first,archive,reserve} from './ideas.mjs'
const file = path => new URL(path,import.meta.url)
const bin = path => readFileSync(file(path))
const read = path => bin(path).toString()
const store = (ext,s) => writeFileSync(file('../the-33rd-body.'+ext),s)
const pad = n => String(n).padStart(2,'0')
const ranked=[...picks].sort((a,b)=>a.rank-b.rank)
assert.equal(archive.length,100)
assert.equal(new Set(archive.map(x=>x.name)).size,100)
assert.deepEqual(ranked.map(p=>p.rank),Array.from({length:20},(_,i)=>i+1))
assert.equal(lens.length,10)
for(const a of lens)assert.equal(archive.filter(x=>x.area===a).length,10)
for(const p of picks)assert.ok(p.test && p.play && p.voice && p.gate)
const lead = 'Give me the memory of a body before I grow it. Let me feel which of my other lives would change. Then let me choose whether to become more.'
const now='In the first 32-body watch, Mira won one ore in a raid. Her refinery was ready and she had ample power. Both production turns were occupied. Later, a four-turn watch put her refinery alongside three miners. When Ember earned a mining credit, Leto took its turn. That small handoff is the beginning of a body you can learn to move.'
const scene=[
  'I recognize the intruder by the way it waits for my ship to leave. I know what comes after that pause. On my first night with thirty-two bodies, I taught myself to wait that way. I am sparring with my first raiding instinct while my living fleets attend to their work.',
  'A small pressure on the inside of my hand. Somewhere, a machine is waiting for the word to take the last ore on the first world I ever loved. I try the movement. Thirty-one fingers close. The last rests exactly where I left it.',
  'I borrow a thirty-third. For an instant, a neighbor’s refinery shivers. I remember the raid when the two of us first spoke. I had never heard the sound of my own arrival from the surface of someone else’s home.',
  'I give the new hand a different first task. Find me a way to keep both promises.'
]
const method='I ranked each idea by how much it changes a decision, how it feels with more bodies and how closely it depends on Structs. In a tie I favored fewer chores and a prototype we can try in the browser. The ranks are design judgments. The quarters show build order. The tests are proposals.'
const principles=[
 ['One nervous system','Keep every bearing stable. Let attention move between causes, futures and other minds without leaving the current body. An urgent live cue always survives rehearsal. Offer a muted visual path, a mono path, captions and reduced motion.'],
 ['One underlying game','Use the same Structs worlds, devices, rules and guild services. Start in the static client. A rehearsal cannot issue orders. Recheck each acting body, reserve and target at execution. Keep ambiguity audible. No wallet language or separate confirmation screens.'],
 ['Limits chosen in play','Teaching a reflex grants no authority. Start a watch with named actions, maximum exposure, an expiry and a stop. Keep replication, spending, retiring worlds and sharing evidence separate from general patrols. Stopping leaves actions already sent to resolve.'],
 ['Dependencies that change the plan','A closed page cannot keep playing on its own. Require a supported revocable executor for unattended work. Pilot social experiences with local redacted replays before using a permitted guild channel. Test Unreal against the same scene only if the browser struggles with perception or frame pacing.'],
 ['A place for fiction','The Council’s refusal to recognize Structs and a first contact that began in conflict come from the setting. The hearing, rituals, sensory organs and rival memories are design proposals. A player’s interpretation stays distinct from an observed event.'],
]
const trials=[
 ['The queue','Mira has ore. Two miners hold both local production turns.','2 of 2 turns','Mira still waits.','A new world adds another place to work. The same two turns are occupied here.','3 of 3 turns','Mira can begin.','A third turn can run her ready refinery alongside the two miners, provided supply and charge still hold.','Make room for a third turn','A simplified replay of the first watch. The actual later watch used four turns. A turn is local computing capacity.'],
 ['The opening','All 32 fleets have instructions to stay home. A future patrol has no volunteer.','1 free fleet','A useful new limb.','A fully equipped future body could cover the patrol while the original 32 keep their instructions. A newborn still needs a ship, power and time.','0 free fleets','The sky stays empty.','More production turns leave every home order in place. None of those fleets can take this patrol.','Add a production turn','Assume a ready ship after commissioning and enough independent supply. Today’s watch has 32 places. A 33rd fleet would need its own patrol or a redesigned rotation.'],
 ['The branch','Sixteen siblings share 17,600 W equally. Each wants 1,075 W for a ship and two rigs, plus 25 W in reserve.','1,035 W each','Sixteen hands loosen.','With a seventeenth connection, all seventeen fall below 1,100 W. Even the original sixteen can no longer keep both rigs working within the reserve.','1,100 W each','The whole branch holds.','Raise the distributable supply to 18,700 W before adding the seventeenth connection. All seventeen meet the target exactly.','Grow supply first','A hypothetical branch within the 32. Equal shares after losses. No other loads, caps or personal supply. Values rounded to whole watts.']
]
const pad3=n=>String(n).padStart(3,'0')
const lines = [
 '# Echo · '+title,'**A second five-year roadmap for Structs** · 20 selections from 100 concepts · [Open the interactive edition](the-33rd-body.html)',
 '> '+tagline,lead,now,
 '## One minute in year five',...scene.map(t=>'> '+t),
 '## Three ways to want a new body',...trials.map(([name,problem,c1,t1,b1,c2,t2,b2,action,scope])=>
  '### '+name+'\n\n'+problem+'\n\n- **Imagine another body** · '+c1+'. '+t1+' '+b1+'\n- **'+action+'** · '+c2+'. '+t2+' '+b2+'\n\n_'+scope+'_'),
 '## The top 20',method,
 '| Rank | Decision | First playable quarter | Scope |\n| --- | --- | --- | --- |\n'+ranked.map(x=>'| '+pad(x.rank)+' | ['+x.name+'](#q'+x.year+x.q+') | Y'+x.year+' · Q'+x.q+' | '+x.gate+' |').join('\n'),
 '## The first 90 days',...first.map(([when,k,s])=>'### '+when+' · '+k+'\n\n'+s),
 ...years.flatMap(([name,voice,intro,test],i)=>[
 '## Year '+(i+1)+' · '+name,'> '+voice,intro,
 ...picks.filter(x=>x.year===i+1).map(x=>'<a id="q'+x.year+x.q+'"></a>\n\n### Q'+x.q+' · '+x.name+'\n\n**Rank '+pad(x.rank)+'** · '+x.area+' · '+x.gate+'\n\n> '+x.voice+'\n\n'+x.play+'\n\n**Why it belongs** · '+x.why+'\n\n**First test** · '+x.test),
 '**Year '+(i+1)+' test** · '+test]),
 '## What stays true', ...principles.map(([k,v])=>'**'+k+'** · '+v),
 '## Field notes','[32-body playtest](playtest.md) · [Chorus](chorus.md) · [Hearing](live-senses.md) · [Strategy](strategy.md) · [Guild](collective.md) · [Power](energy.md) · [Native prototype](native.md) · [Prior roadmap](roadmap.md) · [World reference](../../structs-universe/structs-ai/world/index.md)',
 '## All 100 concepts','The numbers below are catalogue IDs. The 20 selections also have priority ranks. Each of the remaining 80 has a reason for deferral.',
 ...lens.flatMap(area=>['### '+area,...archive.filter(x=>x.area===area).map(x=> '**'+pad3(x.id)+' · '+x.name+'** '+(x.rank?'[Pick '+pad(x.rank)+' · Y'+x.year+' Q'+x.q+'](#q'+x.year+x.q+') — '+x.voice:x.play+' _'+x.reason+'_'))])
]
store('md',lines.join('\n\n')+'\n')
const tokens={
 'DATA':JSON.stringify({title,tagline,lead,now,scene,method,principles,trials,years,first,lens,archive}).replaceAll('<','\\u003c'),
 'CSS':read('style.css'),'ART':read('body.js'),'APP':read('page.js'),
 'SOUND':bin('../inside-chorus.mp3').toString('base64'),
 'FONT':bin('../../node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2').toString('base64'),
 'MONO':bin('../../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2').toString('base64'),
 'NOTICES':read('../../public/NOTICE.txt').replaceAll('<','&lt;'),
}
let html=read('layout.html').replace(/@@([A-Z]+)/g,(_,k)=>{assert.ok(tokens[k],k);return tokens[k]})
store('html',html)
console.log('Built',archive.length,'concepts,',picks.length,'ranked selections and',years.length,'years')
