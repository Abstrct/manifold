// A study in radial anatomy. These positions are illustrative, never telemetry.
;(()=>{
 const canvas=document.getElementById('organ'),g=canvas.getContext('2d')
 const face=document.createElement('canvas')
 face.width=face.height=canvas.width
 const c=face.getContext('2d')
 const W=canvas.width,pi=Math.PI,ta=pi*2,cos=Math.cos,sin=Math.sin
 let seed=612
 function rnd(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
 const orange=[255,151,82],sea=[110,255,220],pearl=[255,237,201],ice=[195,245,253]
 const rgba=(col,alpha)=>'rgba('+col.join(',')+','+alpha+')'
 const glow=(g,x,y,r,col,alpha)=>{
  const s=g.createRadialGradient(x,y,0,x,y,r)
  s.addColorStop(0,rgba(col,alpha));s.addColorStop(.22,rgba(col,alpha*.44));s.addColorStop(.65,rgba(col,alpha*.06));s.addColorStop(1,rgba(col,0))
  g.fillStyle=s;g.fillRect(x-r,y-r,2*r,2*r)
 }
 function dot(g,x,y,r,col,alpha){
  g.beginPath();g.arc(x,y,r,0,ta);g.fillStyle=rgba(col,alpha);g.fill()
 }
 const stroke=(col,a,w)=>{c.lineWidth=w;c.strokeStyle=rgba(col,a);c.stroke()}
 c.translate(W/2,W/2);c.globalCompositeOperation='lighter'
 glow(c,8,5,690,[75,91,97],.21)
 glow(c,-68,74,540,[223,90,40],.13)
 const limbs=[]
 function path(i,t,offset=0,skew=0){
  const v=i===32?-0.775:i*ta/32-.676
  const ext=i===32?1.16:1
  const a=v+1.6*Math.pow(1-t,1.35)+.16*sin(t*pi)*sin(4*v+t*5)
  const bump=sin(t*pi)
  const r=92+379*t*ext+(50*cos(3*v-2*t)+28*sin(7*v+2*t))*t+34*cos(a*5+6*t)*bump
  const braid=offset*(18+78*bump)*(0.6+.4*cos(2*v+4*t))
  const f=a+braid/(r+5)+skew*.07*bump
  const fold=88*bump*cos(3*a+offset*2+t*10)+34*offset*sin(t*ta+v)
  const z=r+fold+skew*28*bump
  return [z*cos(f)+.085*z*sin(f),z*sin(f)*.95-.105*z*cos(f)]
 }
 for(let p=0;p<4800;p++){
  const a=rnd()*ta,r=80+555*rnd(),k=rnd()
  dot(c,r*cos(a),r*sin(a),.4+k*1.05,rnd()>.6?ice:orange,k*.58*Math.min(1,(650-r)/120))
 }
 for(const r of [103,129,493,517,549]){
  c.beginPath();c.arc(0,0,r,0,ta);c.setLineDash(r===549?[2,10]:[.8,3]);stroke(pearl,.18,r===549?2:1);c.setLineDash([])
 }
 for(let i=0;i<192;i++){
  const v=i*ta/192,r=533+(i%8===0?14:5)
  c.beginPath();c.moveTo(533*cos(v),533*sin(v));c.lineTo(r*cos(v),r*sin(v));stroke(ice,.29,i%8===0?1.6:1)
 }
 for(let i=0;i<33;i++){
  const imagined=i===32,hot=i%5===1||i%8===4,ink=imagined?sea:hot?pearl:orange
  const pts=[]
  for(let k=0;k<=160;k++)pts.push(path(i,k/160))
  limbs.push(pts)
  for(let j=0;j<49;j++){
   const offset=(j/48-.5)*2
   const rough=1.9*rnd(),skew=(rnd()-.5)*.54
   const color=imagined?sea:rnd()>.9?ice:(rnd()>.72?pearl:orange)
   c.beginPath()
   for(let k=0;k<=132;k++){
    let t=k/132
    const [x,y]=path(i,t,offset,skew)
    const jag=rough*sin(t*37+j*.9)
    c.lineTo(x+jag,y+jag*(rnd()-.5))
    if(rnd()<.027)dotAt(x,y,rnd()*.96+.45,color,rnd()*.52)
   }
   stroke(color,(imagined?.18:hot?.082:.057)+.088*rnd()**6,.7+rnd()*.8)
  }
  function dotAt(x,y,r,col,a){c.fillStyle=rgba(col,a);c.fillRect(x-r*.5,y-r*.5,r,r)}
  c.beginPath();for(const p of pts)c.lineTo(...p)
  stroke(ink,imagined?.74:hot?.47:.33,imagined?2.7:1.4)
  stroke(ink,.033,8)
  for(let k=0;k<180;k++){
    const t=rnd(),p=pts[Math.floor(t*160)]
    const x=p[0]+(rnd()-.5)*22,y=p[1]+(rnd()-.5)*22
    dot(c,x,y,rnd()**4*1.7+.55,ink,rnd()*.66)
  }
 }
 for(const [i,pts] of limbs.entries()){
   const [x,y]=pts[160], col=i===32?sea:orange
   glow(c,x,y,i===32?65:34,col,i===32?.52:.4)
   c.beginPath();c.arc(x,y,i===32?18:9,0,ta)
   if(i===32)c.setLineDash([5,5])
   stroke(col,.84,1.35);c.setLineDash([])
   dot(c,x,y,i===32?6:3.8,i===32?sea:pearl,.95)
 }
 for(let n=0;n<17;n++){
  c.beginPath()
  for(let k=0;k<=240;k++){
   let a=k*ta/240,r=86+8*sin(a*4+n*.08)+3*sin(7*a+n*.29)+n*.56
   c.lineTo(cos(a)*r,sin(a)*r)
  }
  stroke(n%3?orange:pearl,.19,1.7)
 }
 glow(c,0,0,157,orange,.25)
 c.beginPath();c.arc(0,0,54,0,ta);stroke(orange,.45,1.4)
 c.beginPath();c.arc(0,0,47,0,ta);c.setLineDash([1,3]);stroke(pearl,.7,4)
 glow(c,0,0,37,orange,.7);dot(c,0,0,5,pearl,1)
 const btn=document.getElementById('motion')
 let rest=matchMedia('(prefers-reduced-motion: reduce)').matches,visible=true,anim,last=0
 function draw(time){
   if(!rest && visible)anim=requestAnimationFrame(draw)
   if(time>0&&time-last<50)return
   last=time
   g.globalCompositeOperation='source-over';g.clearRect(0,0,W,W);g.drawImage(face,0,0)
   g.save();g.translate(W/2,W/2);g.globalCompositeOperation='lighter'
   for(let i=0;i<limbs.length;i++){
    const pts=limbs[i],pos=((time*(.00011+(i%6)*.000009)+i*.347)%1)*160
    const p=pts[Math.floor(pos)],alpha=sin(pos/160*pi)**2
    const col=i===32?sea:orange
    glow(g,...p,26,col,.45*alpha)
    for(let n=0;n<11;n++){const pt=pts[Math.max(0,Math.floor(pos)-n)];dot(g,...pt,2.6-n*.16,n?col:pearl,alpha*(1-n/12))}
   }
   glow(g,0,0,74,orange,.32+.18*sin(time/1230))
   g.restore()
 }
 function go(){
   cancelAnimationFrame(anim)
   btn.textContent=rest?'Animate':'Still'
   btn.setAttribute('aria-pressed',rest)
   draw(0)
 }
 btn.onclick=()=>{rest=!rest;go()}
 new IntersectionObserver(e=>{visible=e[0].isIntersecting;go()}).observe(canvas)
 go()
})()
