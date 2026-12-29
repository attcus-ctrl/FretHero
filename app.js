'use strict';
const $=id=>document.getElementById(id);
const COLORS=['#17e81e','#ff1a24','#ffd90a','#1289ff','#ff8a0a'];
/* button stacks, top to bottom, per side (lane numbers) */
const LAYOUT={
  easy:  {L:[0,1,2],     R:[2,1,0]},
  medium:{L:[0,1,2,3],   R:[3,2,1,0]},
  hard:  {L:[0,1,2,3,4], R:[4,3,2,1,0]},
  expert:{L:[0,1,2,3,4], R:[4,3,2,1,0]}
};
const AUDIO=/\.(ogg|opus|mp3|wav|m4a)$/i;
const store={get:(k,d)=>{try{return localStorage.getItem('fl_'+k)??d}catch{return d}},set:(k,v)=>{try{localStorage.setItem('fl_'+k,v)}catch{}}};
let diff=store.get('diff','easy');

/* ---------- storage ---------- */
let dbp;
function db(){
  return dbp||=new Promise((ok,no)=>{
    const r=indexedDB.open('fretlight',1);
    r.onupgradeneeded=()=>{r.result.createObjectStore('songs',{keyPath:'id'});r.result.createObjectStore('files')};
    r.onsuccess=()=>ok(r.result); r.onerror=()=>no(r.error);
  });
}
async function tx(stores,mode,fn){
  const d=await db();
  return new Promise((ok,no)=>{
    const t=d.transaction(stores,mode); const r=fn(t);
    t.oncomplete=()=>ok(r&&r.result); t.onerror=t.onabort=()=>no(t.error);
  });
}

/* ---------- import ---------- */
async function addSong(entries, fallbackName, meta){
  const by=new Map(entries.map(e=>[e.path.split('/').pop().toLowerCase(),e]));
  const chartName=by.has('notes.chart')?'notes.chart':by.has('notes.mid')?'notes.mid':null;
  if (!chartName) return false;
  const ini=meta||(by.has('song.ini')?parseIni(decodeText(await by.get('song.ini').data())):{});
  const chart=await by.get(chartName).data();
  const delay=(Number(ini.delay)||0)/1000;
  const charts=chartName==='notes.chart'?parseChart(decodeText(chart),delay):parseMidi(chart,delay);
  if (!Object.keys(charts).length) throw new Error('no guitar chart');
  const audio=[...by.keys()].filter(n=>AUDIO.test(n)&&!n.startsWith('preview'));
  if (!audio.length) throw new Error('no audio files');
  const files={};
  for (const n of audio) files[n]=await by.get(n).data();
  const art=['album.png','album.jpg','album.jpeg'].find(n=>by.has(n));
  const bg=['background.png','background.jpg','background.jpeg'].find(n=>by.has(n));
  const name=ini.name||fallbackName, artist=ini.artist||'';
  const song={id:(artist+'|'+name+'|'+(ini.charter||'')).toLowerCase(),name,artist,charter:ini.charter||'',
    charts,audio,art:art?new Blob([await by.get(art).data()]):null,hasBg:!!bg};
  if (bg) files.__bg=await by.get(bg).data();
  await tx(['songs','files'],'readwrite',t=>{t.objectStore('songs').put(song);t.objectStore('files').put(files,song.id)});
  return true;
}
async function importFiles(list){
  let added=0; const errors=[];
  const status=s=>$('status').textContent=s;
  const attempt=async(label,fn)=>{
    status('Importing '+label+'…');
    try{ if(await fn()) added++; }catch(e){ errors.push(label+': '+(e?.name==='QuotaExceededError'?'storage full':e?.message||e)); }
  };
  const groupDirs=entries=>{
    const m=new Map();
    for (const e of entries){ const d=e.path.slice(0,e.path.lastIndexOf('/')+1); (m.get(d)||m.set(d,[]).get(d)).push(e); }
    return [...m].filter(([,es])=>es.some(e=>/(^|\/)notes\.(chart|mid)$/i.test(e.path)));
  };
  const loose=[];
  for (const f of list){
    if (/\.sng$/i.test(f.name)) await attempt(f.name,async()=>{const s=await readSng(f);return addSong(s.files,f.name.replace(/\.sng$/i,''),s.meta)});
    else if (/\.zip$/i.test(f.name)){
      try{
        for (const [d,es] of groupDirs(await readZip(f))){
          const label=d.split('/').filter(Boolean).pop()||f.name.replace(/\.zip$/i,'');
          await attempt(label,()=>addSong(es,label));
        }
      }catch(e){errors.push(f.name+': '+e.message)}
    } else loose.push({path:f.webkitRelativePath||f.name,data:()=>f.arrayBuffer()});
  }
  for (const [d,es] of groupDirs(loose)){
    const label=d.split('/').filter(Boolean).pop()||'Song';
    await attempt(label,()=>addSong(es,label));
  }
  status(`Added ${added} song${added===1?'':'s'}`+(errors.length?` · ${errors.length} skipped`:''));
  if (errors.length) alert(errors.slice(0,8).join('\n'));
  else if (!added) alert('No songs found. A song needs notes.chart or notes.mid plus its audio.');
  navigator.storage?.persist?.();
  renderList();
}
for (const id of ['inFolder','inFiles']) $(id).onchange=e=>{const l=[...e.target.files];e.target.value='';importFiles(l)};

/* ---------- practice song (generated, no files needed) ---------- */
const DEMO={id:'__demo',name:'Practice Groove',artist:'Built in',demo:true};
function demoCharts(){
  const out={}, beat=0.5;
  DIFFS.forEach((d,i)=>{
    const notes=[], step=[2,1,0.5,0.5][i], max=[3,4,5,5][i];
    for (let b=4,k=0;b<68;b+=step,k++){
      const lane=[0,1,2,1,2,3,4,3,2,0,1,3][k%12]%max;
      const long=k%16===7;
      const lanes=i>1&&k%8===0?[lane,(lane+2)%max].sort():[lane];
      notes.push({t:b*beat,lanes,end:long?(b+step*.9+0.4)*beat:0,sp:(b>=20&&b<28)?0:(b>=40&&b<48)?1:-1});
      if (long) b+=step;
    }
    out[d]=notes;
  });
  return out;
}
function demoAudio(ctx){
  const sr=ctx.sampleRate, buf=ctx.createBuffer(1,sr*36,sr), a=buf.getChannelData(0);
  const bass=[110,110,146.8,130.8];
  for (let b=0;b<70;b++){
    const s=Math.floor(b*0.5*sr), f=bass[(b>>2)%4];
    for (let i=0;i<sr*0.45&&s+i<a.length;i++){
      const t=i/sr;
      a[s+i]+=Math.sin(2*Math.PI*f*t)*Math.exp(-4*t)*0.25
        +Math.sin(2*Math.PI*(b%2?190:60)*t)*Math.exp(-28*t)*0.5;
    }
  }
  return buf;
}

/* ---------- menu ---------- */
let artUrls=[];
async function renderList(){
  const songs=await tx(['songs'],'readonly',t=>t.objectStore('songs').getAll()).catch(()=>[]);
  songs.sort((a,b)=>a.name.localeCompare(b.name));
  artUrls.forEach(URL.revokeObjectURL); artUrls=[];
  const list=$('list'); list.textContent='';
  for (const s of [...songs,DEMO]){
    const row=document.createElement('div'); row.className='song';
    let art;
    if (s.art){ art=document.createElement('img'); art.src=URL.createObjectURL(s.art); artUrls.push(art.src); }
    else { art=document.createElement('div'); art.className='noart'; }
    const info=document.createElement('div'); info.className='info';
    const n=document.createElement('div'); n.textContent=s.name;
    const sub=document.createElement('small');
    sub.textContent=[s.artist,s.charter&&'chart: '+s.charter,s.charts&&!s.charts[diff]&&'auto-made '+diff].filter(Boolean).join(' · ');
    info.append(n,sub);
    const play=document.createElement('button'); play.textContent='Play'; play.onclick=()=>start(s);
    row.append(art,info,play);
    if (!s.demo){
      const del=document.createElement('button'); del.textContent='✕';
      del.onclick=async()=>{ if(confirm('Delete "'+s.name+'"?')){
        await tx(['songs','files'],'readwrite',t=>{t.objectStore('songs').delete(s.id);t.objectStore('files').delete(s.id)}); renderList(); }};
      row.append(del);
    }
    list.append(row);
  }
}
function renderDiffs(){
  $('diffs').textContent='';
  for (const d of DIFFS){
    const b=document.createElement('button');
    b.textContent=d[0].toUpperCase()+d.slice(1)+' · '+(LAYOUT[d].L.length);
    b.className=d===diff?'sel':'';
    b.onclick=()=>{diff=d;store.set('diff',d);renderDiffs();renderList()};
    $('diffs').append(b);
  }
}
$('speed').value=store.get('speed','1.2'); $('speed').oninput=e=>store.set('speed',e.target.value);
$('offset').value=store.get('offset','0');
$('offsetVal').textContent=$('offset').value+' ms';
$('offset').oninput=e=>{store.set('offset',e.target.value);$('offsetVal').textContent=e.target.value+' ms'};

function show(...ids){ for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on',ids.includes(s.id)); }

/* ---------- audio ---------- */
let ctx, G=null, loadToken=0;
/* Decode stems one at a time and sum them, to keep iPhone memory low */
async function loadAudio(files,names){
  const dec=new OfflineAudioContext(2,1,32000);
  const lower=names.map(n=>n.toLowerCase());
  const stems=lower.some(n=>!/^(song|guitar)\./.test(n)&&!n.startsWith('crowd'));
  const mix={back:null,lead:null};
  for (const n of names){
    if (/^crowd\./i.test(n)) continue;
    $('loadText').textContent='Loading audio: '+n;
    let b;
    try{ b=await dec.decodeAudioData(files[n].slice(0)); }
    catch{ throw new Error('Could not decode '+n+'. Update to iOS 18.4 or newer.'); }
    const key=/^guitar\./i.test(n)&&(stems||lower.some(x=>x.startsWith('song.')))?'lead':'back';
    let m=mix[key];
    if (!m){ mix[key]=b; continue; }
    if (b.length>m.length){ [m,b]=[b,m]; mix[key]=m; }
    for (let c=0;c<m.numberOfChannels;c++){
      const to=m.getChannelData(c), from=b.getChannelData(Math.min(c,b.numberOfChannels-1));
      for (let i=0;i<from.length;i++) to[i]+=from[i];
    }
  }
  return mix;
}
function playFrom(pos){
  const at=ctx.currentTime+0.08;
  G.sources=[]; G.gains={};
  for (const key of ['back','lead']){
    const b=G.mix[key]; if(!b) continue;
    const s=ctx.createBufferSource(), g=ctx.createGain();
    s.buffer=b; s.connect(g).connect(ctx.destination);
    if (pos<0) s.start(at-pos,0); else if (pos<b.duration) s.start(at,pos);
    G.sources.push(s); G.gains[key]=g;
  }
  G.t0=at-pos;
}
function stopAudio(){ for (const s of G?.sources||[]) try{s.stop()}catch{} }
function now(){ return ctx.currentTime-G.t0-(ctx.outputLatency||0)-Number($('offset').value)/1000; }
function guitarVol(v){ const g=G.gains.lead; if(g) g.gain.value=v; }

/* ---------- game ---------- */
const WINDOW=0.1;
let wake;
async function start(song){
  /* must happen inside the tap for iOS to allow sound */
  if (navigator.audioSession) navigator.audioSession.type='playback';
  ctx||=new AudioContext();
  ctx.resume();
  const token=++loadToken;
  stopAudio(); G=null;
  show('loading'); $('loadText').textContent='Loading…';
  try{
    let mix, charts=song.charts, bg=null;
    if (song.demo){ charts=demoCharts(); mix={back:demoAudio(ctx)}; }
    else {
      const files=await tx(['files'],'readonly',t=>t.objectStore('files').get(song.id));
      mix=await loadAudio(files,song.audio);
      if (files.__bg) bg=await createImageBitmap(new Blob([files.__bg])).catch(()=>null);
    }
    if (token!==loadToken) return;
    const {notes}=fitChart(charts,diff);
    if (!notes.length) throw new Error('This chart has no notes.');
    const length=Math.max(...Object.values(mix).filter(Boolean).map(b=>b.duration));
    const phrases={};
    for (const n of notes) if(n.sp>=0) phrases[n.sp]=(phrases[n.sp]||0)+1;
    G={song,mix,bg,length,phrases,notes:notes.map(n=>({...n,state:0,got:new Set()})),
      head:0,score:0,streak:0,best:0,hit:0,meter:0,spOn:false,sustains:[],flash:[0,0,0,0,0],
      base:notes.reduce((a,n)=>a+50*n.lanes.length,0),held:[0,0,0,0,0],tapAt:[-9,-9,-9,-9,-9],paused:false};
    buildPads(); show('game'); resize();
    playFrom(-2);
    navigator.wakeLock?.request('screen').then(w=>wake=w).catch(()=>{});
    requestAnimationFrame(frame);
  }catch(e){ alert(e.message||e); show('menu'); }
}
const mult=()=>Math.min(4,1+Math.floor(G.streak/10))*(G.spOn?2:1);
function breakStreak(){ G.streak=0; guitarVol(0.15); }
function complete(n,t){
  n.state=1; G.streak++; G.hit++; G.best=Math.max(G.best,G.streak);
  G.score+=50*n.lanes.length*mult(); guitarVol(1);
  for (const l of n.lanes) for (const i of l===7?[0,1,2,3,4].slice(0,LAYOUT[diff].L.length):[l]) G.flash[i]=1;
  if (n.end) G.sustains.push(n);
  if (n.sp>=0 && G.phrases[n.sp]>0 && --G.phrases[n.sp]===0) G.meter=Math.min(1,G.meter+0.25);
}
function press(lane){
  if (!G||G.paused) return;
  const t=now(); G.held[lane]++; G.tapAt[lane]=t;
  for (let i=G.head;i<G.notes.length;i++){
    const n=G.notes[i];
    if (n.t-t>WINDOW) break;
    if (n.state||Math.abs(n.t-t)>WINDOW) continue;
    if (n.lanes[0]===7) return complete(n,t);
    if (!n.lanes.includes(lane)) continue;
    n.got.add(lane);
    if (n.lanes.every(l=>n.got.has(l)||G.held[l]>0||t-G.tapAt[l]<WINDOW)) complete(n,t);
    return;
  }
  if (t>0) breakStreak(); /* stray tap */
}
function release(lane){ if(G) G.held[lane]=Math.max(0,G.held[lane]-1); }

/* ---------- touch pads ---------- */
const touches=new Map();
function buildPads(){
  touches.clear();
  for (const side of ['L','R']){
    const el=$('pad'+side); el.textContent='';
    for (const lane of LAYOUT[diff][side]){
      const p=document.createElement('div'); p.className='pad'; p.dataset.lane=lane; p.style.setProperty('--c',COLORS[lane]);
      el.append(p);
    }
  }
}
function move(id,x,y){
  const el=document.elementFromPoint(x,y), pad=el?.classList.contains('pad')?el:null, old=touches.get(id);
  if (pad===old) return;
  if (old){ old.classList.remove('down'); release(+old.dataset.lane); }
  touches.set(id,pad);
  if (pad){ pad.classList.add('down'); press(+pad.dataset.lane); }
}
const game=$('game');
for (const type of ['touchstart','touchmove']) game.addEventListener(type,e=>{
  if (e.target.id==='pauseBtn') return;
  e.preventDefault();
  for (const t of e.changedTouches) move(t.identifier,t.clientX,t.clientY);
},{passive:false});
for (const type of ['touchend','touchcancel']) game.addEventListener(type,e=>{
  for (const t of e.changedTouches){
    const p=touches.get(t.identifier);
    if (p){ p.classList.remove('down'); release(+p.dataset.lane); }
    touches.delete(t.identifier);
  }
});
/* star power: tap the meter beside the highway */
$('stage').addEventListener('pointerdown',e=>{
  if (G&&meterBox&&e.clientX>meterBox.x-30&&e.clientX<meterBox.x+45&&e.clientY>meterBox.y-20) activate();
});
function activate(){ if(G.meter>=0.5) G.spOn=true; }
const KEYS={a:0,s:1,d:2,f:3,g:4};
addEventListener('keydown',e=>{ if(e.repeat||!G) return; if(e.key in KEYS) press(KEYS[e.key]); if(e.key===' ') activate(); });
addEventListener('keyup',e=>{ if(e.key in KEYS) release(KEYS[e.key]); });

/* ---------- pause / end ---------- */
function pause(){
  if (!G||G.paused||!$('game').classList.contains('on')) return;
  G.pos=ctx.currentTime-G.t0; G.paused=true; stopAudio();
  G.held=[0,0,0,0,0]; touches.forEach(p=>p?.classList.remove('down')); touches.clear();
  show('game','pause');
}
$('pauseBtn').onclick=pause;
document.addEventListener('visibilitychange',()=>{ if(document.hidden) pause(); });
$('resume').onclick=async()=>{
  await ctx.resume(); show('game'); G.paused=false;
  playFrom(G.pos); requestAnimationFrame(frame);
};
const quit=()=>{ loadToken++; stopAudio(); G=null; wake?.release(); show('menu'); renderList(); };
$('quit').onclick=quit; $('back').onclick=quit;
$('restart').onclick=$('again').onclick=()=>start(G.song);
const stars=()=>{const r=G.score/G.base; return [0.1,0.5,1.2,2,2.8].filter(x=>r>=x).length};
function finish(){
  G.paused=true; stopAudio();
  $('resText').innerHTML=`<div class="big">${'★'.repeat(stars())}${'☆'.repeat(5-stars())}</div>
    <div class="big">${Math.round(G.score)}</div>
    <div>${G.hit} / ${G.notes.length} notes (${Math.round(100*G.hit/G.notes.length)}%) · best streak ${G.best}</div>`;
  show('game','results');
}

/* ---------- drawing ---------- */
const cv=$('stage'), c=cv.getContext('2d');
let W=0,H=0,V={},backdrop,meterBox,last=0;
function resize(){
  const dpr=Math.min(devicePixelRatio||1,2);
  W=innerWidth; H=innerHeight; cv.width=W*dpr; cv.height=H*dpr; c.setTransform(dpr,0,0,dpr,0,0);
  const inner=G?$('padL').getBoundingClientRect().right:W*0.15;
  const right=G?$('padR').getBoundingClientRect().left:W*0.85;
  const cx=W/2, hitY=H*0.86, top=H*0.04;
  const half=Math.min((right-inner)*0.36,H*0.66);
  V={cx,hitY,half,horizon:(top-0.25*hitY)/0.75,left:inner,right};
  backdrop=makeBackdrop(dpr);
}
addEventListener('resize',()=>{ if(G) resize(); });
function makeBackdrop(dpr){
  const b=document.createElement('canvas'); b.width=W*dpr; b.height=H*dpr;
  const g=b.getContext('2d'); g.scale(dpr,dpr);
  const sky=g.createLinearGradient(0,0,0,H); sky.addColorStop(0,'#0a0830'); sky.addColorStop(.55,'#1420a8'); sky.addColorStop(1,'#06041c');
  g.fillStyle=sky; g.fillRect(0,0,W,H);
  if (G?.bg){ const s=Math.max(W/G.bg.width,H/G.bg.height); g.globalAlpha=.45; g.drawImage(G.bg,(W-G.bg.width*s)/2,(H-G.bg.height*s)/2,G.bg.width*s,G.bg.height*s); g.globalAlpha=1; return b; }
  for (let i=0;i<6;i++){
    const x=W*(0.08+i*0.17), beam=g.createLinearGradient(x,0,x,H*.7);
    beam.addColorStop(0,i%2?'#e044ffaa':'#35b4ffaa'); beam.addColorStop(1,'#0000');
    g.fillStyle=beam; g.beginPath(); g.moveTo(x-4,0); g.lineTo(x+4,0); g.lineTo(x+(i<3?90:-30),H*.7); g.lineTo(x+(i<3?30:-90),H*.7); g.fill();
  }
  let seed=7; const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
  for (let row=0;row<4;row++){
    g.fillStyle=['#1b1470','#130e52','#0c0938','#060420'][row];
    for (let x=-20;x<W+20;x+=26){
      const y=H*(0.55+row*0.12)+rnd()*22, r=11+rnd()*6+row;
      g.beginPath(); g.arc(x+rnd()*12,y,r,0,7); g.fill(); g.fillRect(x-r,y+r*.6,r*2.4,H);
      if (rnd()<.3){ g.save(); g.translate(x+r,y+r); g.rotate((rnd()-.5)*.8); g.fillRect(-3,-r*3.6,6,r*3.6); g.beginPath(); g.arc(0,-r*3.6,5,0,7); g.fill(); g.restore(); }
    }
  }
  return b;
}
/* z: 0 at the strike line, 1 at the far end */
const scaleAt=z=>1/(1+3*z);
const yAt=z=>V.horizon+(V.hitY-V.horizon)*scaleAt(z);
const xAt=(u,z)=>V.cx+(u*2-1)*V.half*scaleAt(z); /* u 0..1 across the neck */
const laneX=(l,z)=>xAt((l+0.5)/5,z);
function quad(u0,u1,z0,z1){
  c.beginPath(); c.moveTo(xAt(u0,z0),yAt(z0)); c.lineTo(xAt(u1,z0),yAt(z0));
  c.lineTo(xAt(u1,z1),yAt(z1)); c.lineTo(xAt(u0,z1),yAt(z1)); c.closePath();
}
function gem(x,y,w,color,star){
  const h=w*0.34;
  c.shadowColor=color; c.shadowBlur=14;
  c.fillStyle=color; c.beginPath(); c.roundRect(x-w/2,y-h/2,w,h,h*.4); c.fill();
  c.shadowBlur=0; c.strokeStyle='#fff'; c.lineWidth=Math.max(1,h*.14);
  c.beginPath(); c.roundRect(x-w*.38,y-h*.28,w*.76,h*.5,h*.22); c.stroke();
  if (star){ c.fillStyle='#fff'; c.font=`${h*1.1}px system-ui`; c.textAlign='center'; c.fillText('★',x,y+h*.38); }
}
function panel(x,y,w,h){ c.fillStyle='#05050fe0'; c.strokeStyle='#aab'; c.lineWidth=1.5; c.beginPath(); c.roundRect(x,y,w,h,10); c.fill(); c.stroke(); }
function text(s,x,y,size,color,align='center'){ c.font=`800 ${size}px -apple-system,system-ui,sans-serif`; c.textAlign=align; c.fillStyle=color; c.fillText(s,x,y); }

function frame(ts){
  if (!G||G.paused) return;
  const dt=Math.min(0.05,(ts-last)/1000||0.016); last=ts;
  const t=now(), look=1.6/Number($('speed').value), active=LAYOUT[diff].L.length;
  for (let i=G.head;i<G.notes.length;i++){
    const n=G.notes[i];
    if (n.t>t-WINDOW) break;
    if (!n.state){ n.state=2; breakStreak(); if(n.sp>=0) G.phrases[n.sp]=-1; }
  }
  while (G.head<G.notes.length && G.notes[G.head].t<t-WINDOW) G.head++;
  G.sustains=G.sustains.filter(n=>{
    const holding=n.lanes[0]===7?G.held.some(Boolean):n.lanes.every(l=>G.held[l]>0);
    if (!holding||t>=n.end){ n.end=0; return false; }
    G.score+=25*n.lanes.length*mult()*dt*2; n.lanes.forEach(l=>{if(l<5)G.flash[l]=1});
    return true;
  });
  if (G.spOn){ G.meter-=dt/16; if(G.meter<=0){G.meter=0;G.spOn=false;} }

  c.drawImage(backdrop,0,0,W,H);
  quad(0,1,-0.2,1); c.fillStyle='#08080f'; c.fill();
  for (let l=active;l<5;l++){ quad(l/5,(l+1)/5,-0.2,1); c.fillStyle='#0006'; c.fill(); }
  c.strokeStyle='#667'; c.lineWidth=1;
  const fret=0.25;
  for (let ft=Math.ceil((t-0.3)/fret)*fret; ft<t+look; ft+=fret){
    const z=(ft-t)/look; c.beginPath(); c.moveTo(xAt(0,z),yAt(z)); c.lineTo(xAt(1,z),yAt(z)); c.stroke();
  }
  for (let i=0;i<=5;i++){
    const edge=i===0||i===5;
    c.strokeStyle=edge?(G.spOn?'#5cf':'#dde'):'#889'; c.lineWidth=edge?5:1.5;
    c.beginPath(); c.moveTo(xAt(i/5,-0.2),yAt(-0.2)); c.lineTo(xAt(i/5,1),yAt(1)); c.stroke();
  }
  /* strike line targets */
  for (let l=0;l<5;l++){
    const x=laneX(l,0), rx=V.half*0.16, on=l<active;
    G.flash[l]=Math.max(0,G.flash[l]-dt*5);
    c.globalAlpha=on?1:0.3;
    if (G.flash[l]>0){
      const f=c.createLinearGradient(x,V.hitY-rx*2.2,x,V.hitY);
      f.addColorStop(0,'#0000'); f.addColorStop(1,COLORS[l]);
      c.fillStyle=f; c.beginPath(); c.moveTo(x-rx,V.hitY); c.quadraticCurveTo(x,V.hitY-rx*4*G.flash[l],x+rx,V.hitY); c.fill();
    }
    c.strokeStyle=COLORS[l]; c.lineWidth=6; c.shadowColor=COLORS[l]; c.shadowBlur=on?12:0;
    c.beginPath(); c.ellipse(x,V.hitY,rx,rx*0.42,0,0,7); c.stroke();
    if (G.held[l]){ c.fillStyle=COLORS[l]; c.fill(); }
    c.shadowBlur=0; c.globalAlpha=1;
  }
  /* sustain tails, then gems far-to-near */
  const vis=G.sustains.slice();
  for (let i=Math.max(0,G.head-8);i<G.notes.length&&G.notes[i].t<t+look;i++) vis.push(G.notes[i]);
  for (const n of vis){
    if (!n.end||n.state===2) continue;
    const z0=Math.max(0,(n.t-t)/look), z1=Math.min(1,(n.end-t)/look);
    if (z1<=z0) continue;
    for (const l of n.lanes){
      if (l===7){ quad(0.05,(active-0.05)/5,z0,z1); c.fillStyle='#b64cff55'; }
      else { quad((l+0.4)/5,(l+0.6)/5,z0,z1); c.fillStyle=COLORS[l]+'cc'; }
      c.fill();
    }
  }
  for (let i=vis.length-1;i>=0;i--){
    const n=vis[i];
    if (n.state===1) continue;
    const z=(n.t-t)/look; if(z<-0.12||z>1) continue;
    const s=scaleAt(z), y=yAt(z), star=n.sp>=0&&G.phrases[n.sp]>0;
    for (const l of n.lanes){
      if (l===7){ const a=xAt(0,z), b=xAt(active/5,z); gem((a+b)/2,y,(b-a)*.96,'#b64cff',false); }
      else gem(laneX(l,z),y,V.half*0.3*s,G.spOn?'#4ff':COLORS[l],star);
    }
  }
  /* HUD */
  const pw=Math.max(120,Math.min(210,(V.cx-V.half*0.5)-V.left-10));
  panel(V.left+6,8,pw,62);
  text('SCORE',V.left+16,22,10,'#fff','left');
  text(Math.round(G.score),V.left+16,44,21,'#fff','left');
  text('x'+mult(),V.left+pw-4,44,24,'#f43cff','right');
  text('★'.repeat(stars())+'☆'.repeat(5-stars()),V.left+6+pw/2,64,17,'#ffd91f');
  panel(V.right-pw-6,8,pw,56);
  text('NOTE STREAK',V.right-6-pw/2,24,11,'#fff');
  text(G.streak,V.right-6-pw/2,54,28,'#ffd91f');
  const mx=Math.min(V.right-20,xAt(1,0)+12), mh=H*0.34, my=H*0.56;
  meterBox={x:mx,y:my};
  panel(mx,my,16,mh);
  c.fillStyle=G.spOn?'#8ff':G.meter>=0.5?'#3df':'#1668d0';
  c.fillRect(mx+3,my+mh-3-(mh-6)*G.meter,10,(mh-6)*G.meter);
  if (G.meter>=0.5&&!G.spOn) text('TAP',mx+8,my-6,11,'#5ef');
  if (t<0) text(G.song.name,V.cx,H*0.4,22,'#fff');

  if (t>G.length+0.3 || (G.head>=G.notes.length && !G.sustains.length && t>G.notes.at(-1).t+3 && t>G.length-1)) return finish();
  requestAnimationFrame(frame);
}

renderDiffs(); renderList();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
