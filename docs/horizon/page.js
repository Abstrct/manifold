;(()=>{
const by=id=>document.getElementById(id)
const set=(id,txt)=>by(id).textContent=txt
const put=(id,txt)=>by(id).innerHTML=txt
const pad=n=>String(n).padStart(2,'0')
const each=(items,render)=>items.map(render).join('')
const picks=D.archive.filter(v=>v.rank).sort((a,b)=>a.rank-b.rank)
const sequence=p=>'Y'+p.year+' · Q'+p.q
for(const id of ['tagline','lead','now','method'])set(id,D[id])
put('story',each(D.scene,p=>'<p>'+p+'</p>'))
const audio=by('recording')
const label=()=> {
 const on=!audio.paused
 set('soundLabel',on?'Pause · '+pad(Math.floor(audio.currentTime))+'s':'Hear the 32')
 by('listen').setAttribute('aria-pressed',on)
 by('listen').setAttribute('aria-label',on?'Pause the recording':'Play 34 seconds of the chorus')
}
for(const event of ['timeupdate','pause','play','ended'])audio.addEventListener(event,label)
by('listen').onclick=()=>{if(audio.paused) audio.play().catch(()=>set('soundLabel','Audio unavailable'));else audio.pause()}

function select(group,idx){
 ;[...by(group).children].forEach((b,i)=>b.setAttribute('aria-pressed',i===idx))
}
const names=['The queue','The opening','The branch']
put('cases',each(names,(s,i)=>'<button>'+pad(i+1)+'<span>'+s+'</span></button>'))
let current=0
function preview(i,second=false){
  current=i
  select('cases',i)
  const [name,problem,a1,a2,a3,b1,b2,b3,other,scope]=D.trials[i]
  set('caseNo','Rehearsal '+pad(i+1)+'   /   '+name)
  set('problem',problem);set('instead',other)
  by('grow').setAttribute('aria-pressed',!second)
  by('instead').setAttribute('aria-pressed',second)
  set('count',second?b1:a1)
  set('result',second?b2:a2)
  set('explain',second?b3:a3)
  set('assume',scope)
  const positive=second!== (i===1)
  by('dots').parentElement.dataset.good=positive
  const n=i===2?17:(second?32:33)
  by('dots').style.setProperty('--n',n)
  const bars=Array.from({length:n},(_,k)=>{
    const size=i===2?(second?1:1035/1100):i===0?(k<2?1:k===2&&second?1:.18):(k===32?1:.35)
    return '<i class="'+(k===n-1&&(i===2||!second)?'future':k===2&&i===0?'mira':'')+'" style="--size:'+size+'"></i>'
  })
  put('dots',bars.join(''))
  set('key',i===2?'Height shows each sibling’s share of the 1,100 W target.':i===0?'Tall marks are working. Mira is third from the left.':'Tall marks are free for patrol. Short marks stay home.')
}
;[...by('cases').children].forEach((el,i)=>el.onclick=()=>preview(i))
by('grow').onclick=()=>preview(current)
by('instead').onclick=()=>preview(current,true)
preview(0)
const see=p=>'<a class="under" href="#q'+p.year+p.q+'">Explore '+sequence(p)+' ↗</a>'
const ranks=(set)=>'<div>'+each(set,p=>
  '<details class="rank"><summary><span class="number">'+pad(p.rank)+'</span><span class="idea">'+p.name+'</span><span class="label">'+sequence(p)+'</span><span class="plus">+</span></summary>'+
  '<div class="detail"><p>'+p.play+'</p><p><b>Why this one</b> · '+p.why+'</p>'+see(p)+'</div></details>'
)+ '</div>'
put('ranklist',ranks(picks.slice(0,10))+ranks(picks.slice(10)))
put('tabs',each(D.years,(_,i)=>'<button>0'+(i+1)+'<span>Year '+(i+1)+'</span></button>'))
put('path',each(D.years,([name,voice,intro,test],i)=>{
 const plans=picks.filter(p=>p.year===i+1).sort((a,b)=>a.q-b.q)
 return '<article><div class="yearIntro"><div><div class="label">Year '+pad(i+1)+'</div><h3>'+name+'</h3><p>'+intro+'</p></div><blockquote>“'+voice+'”</blockquote></div>'+
 each(plans,p=>'<div class="quarter" id="q'+p.year+p.q+'"><div class="label">Q'+p.q+' &nbsp; / &nbsp; Rank '+pad(p.rank)+'<small>'+p.area+'</small></div><div><h4>'+p.name+'</h4><p class="voice">'+p.voice+'</p><p>'+p.play+'</p></div><div class="test"><div class="label">First test</div><p>'+p.test+'</p><small>'+p.gate+'</small></div></div>')+
 '<div class="gate"><span class="label">Year '+pad(i+1)+' test</span><p>'+test+'</p></div>'+
 '<div class="footnav"><a class="under" href="#twenty">↑ All twenty</a><a class="under" href="'+(i===4?'#first':'#year'+(i+2))+'">'+(i===4?'Start building':'Year '+(i+2)+' · '+D.years[i+1][0])+' →</a></div></article>'
}))
function choose(i){
 select('tabs',i)
 ;[...by('path').children].forEach((e,k)=>e.hidden=i!==k)
}
;[...by('tabs').children].forEach((el,i)=>el.onclick=()=>{choose(i);history.replaceState(null,'','#year'+(i+1))})
function route(){
 const h=location.hash.slice(1)
 const m=/^(?:q([1-5])[1-4]|year([1-5]))$/.exec(h)
 if(m){choose(Number(m[1]||m[2])-1);requestAnimationFrame(()=>by(m[1]?h:'years').scrollIntoView())}
}
choose(0)
window.addEventListener('hashchange',route)
put('days',each(D.first,([time,title,task])=>'<div class="day"><div class="label">'+time+'</div><h4>'+title+'</h4><p>'+task+'</p></div>'))
put('rules',each(D.principles,([name,detail])=>'<p><b>'+name+'</b> · '+detail+'</p>'))
by('topic').insertAdjacentHTML('beforeend',each(D.lens,x=>'<option>'+x+'</option>'))
let all=false
function filter(){
  const query=by('query').value.trim().toLowerCase(),topic=by('topic').value,cut=by('cut').value
  const found=D.archive.filter(p=>(!topic||topic===p.area)&&(!cut||!!p.rank===(cut==='yes'))&&[p.name,p.play,p.voice,p.reason,p.area,p.why].join(' ').toLowerCase().includes(query))
  set('shown',found.length+' / 100 ideas')
  set('expand',all?'Close all':'Open all')
  by('expand').disabled=!found.length
  put('bank',each(found,p=>
    '<details '+(all?'open':'')+'><summary><span class="id">'+String(p.id).padStart(3,'0')+'</span><b>'+p.name+'</b><span class="label">'+p.area+'</span><span class="pick">'+(p.rank?'№ '+pad(p.rank):'–')+'</span><span class="plus">+</span></summary><div class="detail"><p>'+p.play+'</p><p><b>'+(p.rank?'Selected':'Why it waits')+'</b> · '+(p.why||p.reason)+'</p>'+(p.rank?see(p):'')+'</div></details>')||'<p>No ideas match. Try another word or reset the filters.</p>')
}
for (const id of ['query','topic','cut'])by(id).addEventListener('input',filter)
by('reset').onclick=()=>{for(const id of ['query','topic','cut'])by(id).value='';all=false;filter()}
by('expand').onclick=()=>{all=!all;filter()}
filter()
route()
})()
