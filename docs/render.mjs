// Small offline publisher for the roadmap's headings, notes and tables.
// Run "node docs/render.mjs" after editing the manuscript or layout.
import {readFileSync,writeFileSync} from 'node:fs'
const here=new URL('.',import.meta.url)
const load=path=>readFileSync(new URL(path,here))
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const inline=s=>escape(s).replace(/\*\*(.*?)\*\*/g,'<strong>$1</strong>')
const parts=load('roadmap.md').toString().trim().split(/^## /m)
const [title,sub,lead]=parts.shift().split('\n\n')
const sections=parts.map((s,i)=>{
  const [heading,...blocks]=s.trim().split('\n\n')
  const [year,name]=heading.split(' · ')
  return {id:name?'year-'+year.slice(-1):'part-'+i,name:name||heading,year:name?year:'',blocks}
})
const toc=['The fifth year','The world','Senses','Automation','Year 1','Year 2','Year 3','Year 4','Year 5','Strategy','Production','Today']
function block(text){
  if(text.startsWith('### '))return '<h3>'+inline(text.slice(4))+'</h3>'
  if(text.startsWith('> '))return '<blockquote>'+inline(text.slice(2))+'</blockquote>'
  if(text.startsWith('- '))return '<ul>'+text.slice(2).split('\n- ').map(s=>'<li>'+inline(s)+'</li>').join('')+'</ul>'
  if(text.startsWith('| ')){
    const [labels,,...rows]=text.split('\n').map(s=>s.slice(2,-2).split(' | '))
    return '<table><thead><tr>'+labels.map(x=>'<th>'+inline(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map((x,i)=>'<td data-h="'+escape(labels[i])+'">'+inline(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
  }
  return '<p'+(text.startsWith('**Release gate.')?' class="test"':text.startsWith('**Playable promise.')?' class="promise"':'')+'>'+inline(text)+'</p>'
}
const art=path=>load(path).toString('base64')
const body=sections.map(({id,name,year,blocks},i)=>'<section id="'+id+'"><div class="index">'+(year||'Echo &nbsp; / &nbsp; '+String(i+1).padStart(2,'0'))+'</div><h2>'+name+'</h2>'+blocks.map(block).join('')+(i===1?'@@exercise':'')+'</section>').join('')
const variables={
  title:title.slice(2),sub,lead:inline(lead),body,
  menu:sections.map((s,i)=>'<a href="#'+s.id+'">'+toc[i]+'</a>').join(''),
  years:sections.filter(s=>s.year).map(s=>'<a href="#'+s.id+'"><b>'+s.year+'</b>'+s.name+'</a>').join(''),
  exercise:load('experiment.html').toString(),
  veil:art('../public/art/veil.webp'),iris:art('../public/art/iris.webp'),
  space:art('../node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2'),
  sans:art('../node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2'),
  mono:art('../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2'),
}
let result=load('layout.html').toString()
for(const [key,value] of Object.entries(variables)) result=result.replaceAll('@@'+key,()=>value)
if(result.includes('@@'))throw Error('Incomplete template')
writeFileSync(new URL('roadmap.html',here),result)
