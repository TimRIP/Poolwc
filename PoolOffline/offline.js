'use strict';
// Standalone offline prototype: intentionally separate from PoolApi and its SQL database.
const DB_NAME='pool-offline-preview', STORE='tournaments', DB_VERSION=1;
let db, currentId=null, currentTab='matches', deferredInstallPrompt=null;
const $=id=>document.getElementById(id);
const id=()=>crypto.randomUUID?.()||'p'+Date.now()+Math.random().toString(36).slice(2);
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function notice(message){$('notice').textContent=message;$('notice').hidden=false;}
function transaction(mode,operation){return new Promise((resolve,reject)=>{let tx=db.transaction(STORE,mode),store=tx.objectStore(STORE),req=operation(store);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);tx.onerror=()=>reject(tx.error);});}
const all=()=>transaction('readonly',s=>s.getAll());
const get=k=>transaction('readonly',s=>s.get(k));
const put=t=>transaction('readwrite',s=>s.put(t));
const remove=k=>transaction('readwrite',s=>s.delete(k));
function openDB(){return new Promise((resolve,reject)=>{if(!('indexedDB'in window))return reject(new Error('IndexedDB is unavailable.'));const req=indexedDB.open(DB_NAME,DB_VERSION);req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains(STORE))d.createObjectStore(STORE,{keyPath:'id'});};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
const playerName=(t,pid)=>t.players.find(p=>p.id===pid)?.name||'Unknown';
const playerTarget=(t,p)=>p.handicap??t.standard;
const formatDate=d=>new Date(d).toLocaleDateString();
function makeMatches(players){const arr=[];for(let i=0;i<players.length;i++)for(let j=i+1;j<players.length;j++)arr.push({id:id(),a:players[i].id,b:players[j].id,scoreA:null,scoreB:null,winner:null});return arr;}
function scoreWinner(t,m,a,b){const pA=t.players.find(p=>p.id===m.a),pB=t.players.find(p=>p.id===m.b);if(!pA||!pB)throw Error('Missing player.');if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0)throw Error('Scores must be whole non-negative numbers.');
if(t.direction==='down'){
 // A handicap is the starting distance. Every player must still finish at ZERO.
 if(a===0&&b!==0)return m.a;if(b===0&&a!==0)return m.b;
 if(a===0&&b===0)throw Error('Only one player can win at zero.');
 throw Error('A match played down must have exactly one winning score of 0.');
}
const ta=playerTarget(t,pA),tb=playerTarget(t,pB);
const winA=a>=ta,winB=b>=tb;
if(winA===winB)throw Error('Exactly one player must reach their target.');
return winA?m.a:m.b;
}
function standings(t){const rows=t.players.map(p=>({id:p.id,name:p.name,played:0,wins:0,losses:0,margin:0}));const index=new Map(rows.map(r=>[r.id,r]));
for(const m of t.matches){if(!m.winner)continue;const a=index.get(m.a),b=index.get(m.b);if(!a||!b)continue;a.played++;b.played++;(m.winner===m.a?a:b).wins++;(m.winner===m.a?b:a).losses++;
const diff=t.direction==='down'?(m.scoreB-m.scoreA):(m.scoreA-m.scoreB);a.margin+=diff;b.margin-=diff;}
rows.sort((a,b)=>b.wins-a.wins||b.margin-a.margin||a.name.localeCompare(b.name));
rows.forEach((r,i)=>{const prev=rows[i-1];r.place=i>0&&prev.wins===r.wins&&prev.margin===r.margin?prev.place:i+1;});return rows;}
async function renderList(){const tournaments=(await all()).sort((a,b)=>b.updatedAt-a.updatedAt);$('tournamentList').innerHTML=tournaments.length?tournaments.map(t=>`<div class="tournament"><div><strong>${safe(t.name)}</strong><div class="muted-line">${t.players.length} players · ${t.matches.filter(m=>m.winner).length}/${t.matches.length} finished · ${t.direction==='down'?'Down to 0':'Up to target'} · ${safe(formatDate(t.updatedAt))}</div></div><button data-open="${safe(t.id)}">Open</button></div>`).join(''):'<p class="muted">No local tournaments yet. Create one to start.</p>';}
async function renderTournament(){if(!currentId)return;const t=await get(currentId);if(!t){currentId=null;return home();}$('tournamentChooser').hidden=true;$('newTournamentPanel').hidden=true;$('tournamentView').hidden=false;$('currentName').textContent=t.name;$('currentInfo').textContent=`${t.players.length} players · ${t.matches.filter(m=>m.winner).length}/${t.matches.length} results · ${t.direction==='down'?'Play down to zero':'Play upward'} · Standard ${t.standard}`;
for(const tab of ['matches','standings','players']){$(tab+'Tab').hidden=tab!==currentTab;document.querySelector(`[data-tab="${tab}"]`).classList.toggle('selected',tab===currentTab);}
$('matchesList').innerHTML=t.matches.length?t.matches.map((m,i)=>`<div class="match"><div><div class="muted-line">Match ${i+1}</div><strong>${safe(playerName(t,m.a))} vs ${safe(playerName(t,m.b))}</strong><div class="muted-line">${m.winner?`${safe(String(m.scoreA))} : ${safe(String(m.scoreB))} · Winner: ${safe(playerName(t,m.winner))}`:'Not played'}</div></div><button data-score="${safe(m.id)}">${m.winner?'Edit result':'Enter result'}</button></div>`).join(''):'<p class="muted">No matches yet. Generate round-robin matches.</p>';
$('standingsBody').innerHTML=standings(t).map(r=>`<tr><td>${r.place}</td><td>${safe(r.name)}</td><td>${r.played}</td><td>${r.wins}</td><td>${r.losses}</td><td>${r.margin>0?'+':''}${r.margin}</td></tr>`).join('');
$('playersList').innerHTML=t.players.map(p=>`<div class="player"><strong>${safe(p.name)}</strong><div class="player-fields"><label class="muted-line">Handicap <input type="number" min="1" max="1000000" placeholder="Standard" value="${p.handicap??''}" data-handicap="${safe(p.id)}"></label><button data-save-handicap="${safe(p.id)}">Save</button></div></div>`).join('');}
async function home(){$('tournamentChooser').hidden=false;$('newTournamentPanel').hidden=true;$('tournamentView').hidden=true;currentId=null;await renderList();}
async function change(mutator){const t=await get(currentId);if(!t)return;await mutator(t);t.updatedAt=Date.now();await put(t);await renderTournament();}
async function openScore(matchId){const t=await get(currentId),m=t.matches.find(m=>m.id===matchId);if(!m)return;$('scoreForm').elements.matchId.value=m.id;$('scoreMatchTitle').textContent=`${playerName(t,m.a)} vs ${playerName(t,m.b)}`;
$('scoreFields').innerHTML=[m.a,m.b].map((pid,i)=>{const p=t.players.find(p=>p.id===pid);return `<label>${safe(p.name)} · ${t.direction==='down'?'Starts at':'Wins at'} ${playerTarget(t,p)}<input name="score${i}" type="number" min="0" step="1" required value="${[m.scoreA,m.scoreB][i]??''}" placeholder="Final score"></label>`;}).join('');
$('scoreRule').textContent=t.direction==='down'?'Playing down: winning score is always 0, even with a handicap.':'Playing up: the winner reaches their own handicap target (or the standard target).';$('scoreDialog').showModal();}
async function saveScore(){const form=$('scoreForm'),matchId=form.elements.matchId.value;const a=Number(form.elements.score0.value),b=Number(form.elements.score1.value);if(!form.elements.score0.value||!form.elements.score1.value)throw Error('Enter both final scores.');await change(t=>{const m=t.matches.find(m=>m.id===matchId);if(!m)throw Error('Match missing.');const winner=scoreWinner(t,m,a,b);Object.assign(m,{scoreA:a,scoreB:b,winner});});$('scoreDialog').close();}
function download(name,data){const blob=new Blob([data],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function validateImport(data){if(!data||data.format!=='pool-offline-preview-v1'||!Array.isArray(data.tournaments))throw Error('Not a valid Pool Offline backup.');if(data.tournaments.length>10000)throw Error('Backup is too large.');for(const t of data.tournaments){if(!t||typeof t.id!=='string'||typeof t.name!=='string'||!['up','down'].includes(t.direction)||!Number.isInteger(t.standard)||t.standard<1||!Array.isArray(t.players)||!Array.isArray(t.matches)||t.players.length>10000||t.matches.length>100000)throw Error('Backup contains invalid tournament data.');const pids=new Set(t.players.map(p=>p.id));if(pids.size!==t.players.length||t.players.some(p=>typeof p.id!=='string'||typeof p.name!=='string'||(p.handicap!==null&&p.handicap!==undefined&&(!Number.isInteger(p.handicap)||p.handicap<1)))||t.matches.some(m=>!pids.has(m.a)||!pids.has(m.b)||m.a===m.b||(m.winner!==null&&m.winner!==undefined&&m.winner!==m.a&&m.winner!==m.b)))throw Error('Invalid players or match data.');}return data.tournaments;}
async function checkOfflineCache(){
 const status=$('offlineCacheStatus');if(!status)return;
 status.textContent='Checking offline installation…';
 if(!window.isSecureContext){status.textContent='Not ready: use HTTPS.';return;}
 if(!('serviceWorker' in navigator)){status.textContent='Not ready: this browser does not support service workers here.';return;}
 const bounded=(promise,ms)=>Promise.race([promise,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Timed out')),ms))]);
 try{
  const registration=await bounded(navigator.serviceWorker.register('./offline-sw.js?v=6',{updateViaCache:'none'}),10000);
  // The ready promise can wait forever if the installation rejects; inspect the
  // actual worker state instead and surface failures to the user.
  const readyWorker=async()=>{
   for(let i=0;i<30;i++){
    const current=await navigator.serviceWorker.getRegistration('./');
    const active=current?.active||navigator.serviceWorker.controller;
    if(active && active.state==='activated')return active;
    const installing=current?.installing, waiting=current?.waiting;
    if(installing?.state==='redundant'||waiting?.state==='redundant')break;
    await new Promise(resolve=>setTimeout(resolve,300));
   }
   return null;
  };
  const worker=await readyWorker();
  const cache=await caches.open('pool-offline-preview-v6');
  const files=['./index.html','./offline.html','./offline.css','./offline.js?v=6','./offline.webmanifest','./offline-icon-192.png','./offline-icon-512.png'];
  const missing=[];
  for(const file of files)if(!await cache.match(new URL(file,location.href).href))missing.push(file);
  if(worker && !missing.length){status.textContent='✓ Ready for offline use on this device. Test airplane mode now.';return;}
  const states=['installing','waiting','active'].map(k=>k+': '+(registration[k]?.state||'none')).join(', ');
  let diagnostics=[];
  for(const file of missing.slice(0,3)){
   try{
    const response=await bounded(fetch(new URL(file,location.href),{cache:'no-store'}),4000);
    diagnostics.push(file+': HTTP '+response.status+' '+(response.headers.get('content-type')||''));
   }catch(err){diagnostics.push(file+': '+err.message);}
  }
  status.textContent='Not ready: '+(missing.length?'uncached '+missing.join(', '):'worker not active')+'. Worker states: '+states+'. '+(diagnostics.length?'File checks: '+diagnostics.join('; ')+'. ':'')+'If files are reachable, try removing the old installed Pool app and revisiting this page.';
 }catch(err){status.textContent='Not ready: '+(err?.message||String(err))+'.';}
}
async function start(){db=await openDB();try{await navigator.storage?.persist?.();}catch{}
$('networkStatus').textContent=navigator.onLine?'Local database':'Offline · Local database';window.addEventListener('online',()=>{$('networkStatus').textContent='Local database';});window.addEventListener('offline',()=>{$('networkStatus').textContent='Offline · Local database';});
$('newTournamentBtn').onclick=()=>{$('newTournamentPanel').hidden=false;$('tournamentChooser').hidden=true;};$('cancelNew').onclick=home;
$('newTournamentForm').onsubmit=async e=>{e.preventDefault();try{const f=new FormData(e.target),names=String(f.get('players')).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);if(names.length<2)throw Error('Enter at least two players.');if(names.length>100)throw Error('Limit this preview to 100 players.');const players=names.map(name=>({id:id(),name,handicap:null})),standard=Number(f.get('standard'));if(!Number.isInteger(standard)||standard<1)throw Error('Invalid standard score.');const t={id:id(),name:String(f.get('name')).trim(),direction:String(f.get('direction')),standard,players,matches:makeMatches(players),updatedAt:Date.now()};await put(t);e.target.reset();currentId=t.id;currentTab='matches';await renderTournament();}catch(err){notice(err.message);}};
$('tournamentList').onclick=e=>{const b=e.target.closest('[data-open]');if(b){currentId=b.dataset.open;currentTab='matches';renderTournament();}};
$('backBtn').onclick=home;document.querySelector('.tabs').onclick=e=>{const b=e.target.closest('[data-tab]');if(b){currentTab=b.dataset.tab;renderTournament();}};
$('matchesList').onclick=e=>{const b=e.target.closest('[data-score]');if(b)openScore(b.dataset.score);};
$('scoreForm').onsubmit=async e=>{e.preventDefault();try{await saveScore();}catch(err){notice(err.message);}};
$('cancelScoreBtn').onclick=()=>$('scoreDialog').close();$('clearScoreBtn').onclick=async()=>{const matchId=$('scoreForm').elements.matchId.value;await change(t=>{const m=t.matches.find(m=>m.id===matchId);Object.assign(m,{scoreA:null,scoreB:null,winner:null});});$('scoreDialog').close();};
$('regenerateBtn').onclick=async()=>{if(!confirm('Recreate every round-robin match? All entered results for this tournament will be lost.'))return;await change(t=>{t.matches=makeMatches(t.players);});};
$('playersList').onclick=async e=>{const b=e.target.closest('[data-save-handicap]');if(!b)return;const field=$('playersList').querySelector(`[data-handicap="${CSS.escape(b.dataset.saveHandicap)}"]`),raw=field.value.trim(),num=raw?Number(raw):null;if(num!==null&&(!Number.isInteger(num)||num<1||num>1000000)){notice('Handicap must be a positive whole number.');return;}await change(t=>{const p=t.players.find(x=>x.id===b.dataset.saveHandicap);p.handicap=num;});notice('Handicap saved. Existing match results are unchanged; review them if needed.');};
$('addPlayerBtn').onclick=async()=>{const name=prompt('New player name:')?.trim();if(!name)return;await change(t=>{if(t.matches.some(m=>m.winner))throw Error('Cannot add a player after results have been saved.');const p={id:id(),name,handicap:null};for(const other of t.players)t.matches.push({id:id(),a:other.id,b:p.id,scoreA:null,scoreB:null,winner:null});t.players.push(p);});};
$('deleteTournamentBtn').onclick=async()=>{if(!confirm('Delete this offline tournament permanently? Export a backup first if you need it.'))return;await remove(currentId);await home();};
$('exportBtn').onclick=async()=>download(`pool-offline-backup-${new Date().toISOString().slice(0,10)}.json`,JSON.stringify({format:'pool-offline-preview-v1',exportedAt:new Date().toISOString(),tournaments:await all()},null,2));
$('importFile').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>20*1024*1024)throw Error('Backup exceeds 20 MB.');const data=validateImport(JSON.parse(await f.text()));if(!confirm(`Import ${data.length} tournament(s)? Existing tournaments with matching IDs will be replaced.`))return;for(const t of data)await put(t);await home();notice(`${data.length} tournament(s) imported.`);}catch(err){notice(err.message);}finally{e.target.value='';}};
$('offlineMode').onclick=()=>notice('Offline mode is active. All data is stored on this device.');$('onlineMode').onclick=()=>{const saved=localStorage.getItem('pool-online-url')||'';const input=prompt('Enter the HTTPS address of your existing online Pool site (for example https://your-server.example/matches.html). The online server must be reachable.',saved);if(input===null)return;const value=input.trim();if(!value)return notice('Enter your online Pool site URL to use online mode.');try{const u=new URL(value);if(!['https:','http:'].includes(u.protocol))throw Error('Invalid protocol');localStorage.setItem('pool-online-url',u.href);location.href=u.href;}catch{notice('Please enter a valid http:// or https:// web address.');}};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstallPrompt=e;$('installBtn').hidden=false;});$('installBtn').onclick=async()=>{if(deferredInstallPrompt){await deferredInstallPrompt.prompt();deferredInstallPrompt=null;$('installBtn').hidden=true;}};
await home();}
$('retryOfflineCache').onclick=checkOfflineCache;void checkOfflineCache();
start().catch(e=>{notice('Could not open the local database: '+e.message);console.error(e);});
