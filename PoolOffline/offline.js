'use strict';
// Standalone offline prototype: intentionally separate from PoolApi and its SQL database.
const DB_NAME='pool-offline-preview', STORE='tournaments', DB_VERSION=1;
let db, currentId=null, currentTab='matches', deferredInstallPrompt=null;
const $=id=>document.getElementById(id);
const id=()=>crypto.randomUUID?.()||'p'+Date.now()+Math.random().toString(36).slice(2);
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function notice(message){$('notice').textContent=message;$('notice').hidden=false;}
function transaction(mode,operation){return new Promise((resolve,reject)=>{let tx=db.transaction(STORE,mode),store=tx.objectStore(STORE),req=operation(store);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);tx.onerror=()=>reject(tx.error);});}
const all=async()=>{const ts=await transaction('readonly',s=>s.getAll());return ts.map(t=>PoolEngine.migrate(t));};
const get=async k=>{const t=await transaction('readonly',s=>s.get(k));return t?PoolEngine.migrate(t):t;};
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
function standings(t){const ps=PoolEngine.active(t).players;const rows=t.players.filter(p=>ps.includes(p.id)).map(p=>({id:p.id,name:p.name,played:0,wins:0,losses:0,margin:0}));const index=new Map(rows.map(r=>[r.id,r]));
for(const m of t.matches){if(!m.winner)continue;const a=index.get(m.a),b=index.get(m.b);if(!a||!b)continue;a.played++;b.played++;(m.winner===m.a?a:b).wins++;(m.winner===m.a?b:a).losses++;
const diff=t.direction==='down'?(m.scoreB-m.scoreA):(m.scoreA-m.scoreB);a.margin+=diff;b.margin-=diff;}
rows.sort((a,b)=>b.wins-a.wins||b.margin-a.margin||a.name.localeCompare(b.name));const stage=PoolEngine.active(t);if(stage.format==='beerpot'&&stage.placements.length===stage.players.length)rows.sort((a,b)=>stage.placements.indexOf(a.id)-stage.placements.indexOf(b.id));
rows.forEach((r,i)=>{const prev=rows[i-1];r.place=stage.format==='beerpot'&&stage.placements.length===stage.players.length?i+1:(i>0&&prev.wins===r.wins&&prev.margin===r.margin?prev.place:i+1);});return rows;}
async function renderList(){const tournaments=(await all()).sort((a,b)=>b.updatedAt-a.updatedAt);$('tournamentList').innerHTML=tournaments.length?tournaments.map(t=>`<div class="tournament"><div><strong>${safe(t.name)}</strong><div class="muted-line">${t.players.length} players · ${t.matches.filter(m=>m.winner).length}/${t.matches.length} finished · ${t.direction==='down'?'Down to 0':'Up to target'} · ${safe(formatDate(t.updatedAt))}</div></div><button data-open="${safe(t.id)}">Open</button></div>`).join(''):'<p class="muted">No local tournaments yet. Create one to start.</p>';}
async function renderTournament(){if(!currentId)return;const t=await get(currentId);if(!t){currentId=null;return home();}// Also resume tournaments completed under v10 before automatic advancement existed.
const resumed=autoAdvancePlannedStage(t);
if(resumed?.success){t.updatedAt=Date.now();await put(t);notice(resumed.message);}
const stage=PoolEngine.active(t);$('tournamentChooser').hidden=true;$('newTournamentPanel').hidden=true;$('tournamentView').hidden=false;$('currentName').textContent=t.name;$('currentInfo').textContent=`${stage.name} · ${stage.players.length} players · ${t.matches.filter(m=>m.winner).length}/${t.matches.length} results · ${t.direction==='down'?'Play down to zero':'Play upward'} · Standard ${t.standard}`;
for(const tab of ['matches','standings','players','stages','visualization']){$(tab+'Tab').hidden=tab!==currentTab;document.querySelector(`[data-tab="${tab}"]`).classList.toggle('selected',tab===currentTab);}
$('matchFormatInfo').textContent=`${stage.format.toUpperCase()} · ${stage.players.length} participants. ${stage.format==='swiss'?'Swiss pairings use a basic non-repeat heuristic, not PoolApi tie-break rules.':stage.format==='beerpot'?'Enter finishing places in the Beer Pot results table below.':stage.format==='multipot'?'Enter finishing places for each Multi Pot table below.':'Results are local to this stage.'}`;$('nextSwissRoundBtn').hidden=!(stage.pools?.some(p=>p.format==='swiss'&&p.round<=p.roundLimit)||stage.format==='swiss');$('nextSwissRoundBtn').disabled=false;$('advanceKnockoutBtn').hidden=!(stage.pools?.some(p=>p.format==='knockout'&&!PoolEngine.ready(p))||stage.format==='knockout');$('matchesList').innerHTML=t.matches.length?t.matches.map((m,i)=>`<div class="match"><div><div class="muted-line">${safe(stage.pools?.find(p=>p.matches.some(x=>x.id===m.id))?.name||stage.name)}${m.round&&['swiss','multipot'].includes(stage.pools?.find(p=>p.matches.some(x=>x.id===m.id))?.format||stage.format)?' · Round '+m.round:''} · Match ${i+1}</div><strong>${safe(playerName(t,m.a))} vs ${safe(playerName(t,m.b))}</strong><div class="muted-line">${knockoutMatch(t,m)?`Best of ${m.bestOf||knockoutMatch(t,m).bestOf||1} · ${m.scoreA??0}-${m.scoreB??0} games · ${m.winner?'Winner: '+safe(playerName(t,m.winner)):'In progress'}`:m.winner?`${safe(String(m.scoreA))} : ${safe(String(m.scoreB))} · Winner: ${safe(playerName(t,m.winner))}`:'Not played'}</div></div><button data-score="${safe(m.id)}">${m.winner?'Edit result':'Enter result'}</button></div>`).join(''):(stage.pools?.length?stage.pools.every(p=>['beerpot','multipot'].includes(p.format)):['beerpot','multipot'].includes(stage.format))?'':'<p class="muted">No regular matches yet. Use the pool results section below.</p>';
$('standingsBody').innerHTML=(stage.pools?.length?PoolEngine.results(stage).map(r=>({...r,name:playerName(t,r.id)})):standings(t)).map(r=>`<tr><td>${r.place}</td><td>${safe(r.name)}${r.poolName?' · '+safe(r.poolName):''}</td><td>${r.played}</td><td>${r.wins}</td><td>${r.losses}</td><td>${r.margin>0?'+':''}${r.margin}</td></tr>`).join('');
renderPoolMatrices(t);
if(typeof renderPoolVisualization==='function')renderPoolVisualization(t);
$('playersList').innerHTML=t.players.map((p,seat)=>`<div class="player"><div class="muted-line">Starting seat ${seat+1}</div><label class="muted-line">Name <input type="text" maxlength="100" value="${safe(p.name)}" data-rename="${safe(p.id)}"></label><div class="player-fields"><label class="muted-line">Handicap <input type="number" min="1" max="1000000" placeholder="Standard" value="${p.handicap??''}" data-handicap="${safe(p.id)}"></label><button data-save-handicap="${safe(p.id)}">Save player</button></div></div>`).join('');renderStages(t);}

function renderStages(t){
 const active=PoolEngine.active(t);
 const selection=t.stages.map((s,i)=>`<button data-stage="${safe(s.id)}" class="${s.id===active.id?'primary':''}">${safe(s.name)} · ${s.players.length} players</button>`).join(' ');
 const pools=active.pools?.length?active.pools:[active];
 const poolCards=pools.map((p,i)=>{
  const finished=PoolEngine.ready(p),rank=PoolEngine.ranking(p),selected=Array.isArray(p.selectedAdvancers)?p.selectedAdvancers:rank.slice(0,p.advanceCount??active.qualifiers);
  const places=p.format==='beerpot'?`<div class="pool-places"><p class="muted compact">Set the finishing order for this Beer Pot pool.</p>${(p.placements.length?p.placements:p.players).map((pid,j)=>`<label>Place ${j+1}<select data-beer-place="${safe(p.id)}">${p.players.map(x=>`<option value="${safe(x)}" ${pid===x?'selected':''}>${safe(playerName(t,x))}</option>`).join('')}</select></label>`).join('')}<button type="button" data-save-place="${safe(p.id)}">Save places</button></div>`:'';
  const finalLabels=finished&&!t.stagePlans?.[t.stages.indexOf(active)+1]?`<p class="muted compact">${rank.map((pid,j)=>`${j===0?'Winner':j===1?'Second place':j===2?'Third place':`Place ${j+1}`}: ${safe(playerName(t,pid))}`).join(' · ')}</p>`:'';
  const qualifierRows=finished?`<form class="qualifier-form" data-qualifier-pool="${safe(p.id)}"><p class="muted compact">Select exactly ${p.advanceCount??0} advancing players. The others are eliminated.</p>${rank.map((pid,j)=>`<label class="qualifier-choice"><input type="checkbox" value="${safe(pid)}" ${selected.includes(pid)?'checked':''}><span>${j+1}. ${safe(playerName(t,pid))}</span><span class="${selected.includes(pid)?'advancing':'eliminated'}">${selected.includes(pid)?'Progressing':'Eliminated'}</span></label>`).join('')}<button type="submit">Save qualified players</button></form>`:'<p class="muted compact">Finish all results in this pool to select who progresses and who is eliminated.</p>';
  const placeRoutes=t.stagePlans?.[active.planIndex??t.stages.indexOf(active)]?.pools?.[i]?.routes;
  const routedRows=placeRoutes?(finished?`<form class="pool-places" data-route-pool="${safe(p.id)}"><p class="muted compact">Set each player's destination. The number of places routed to each stage must match the builder.</p>${rank.map((pid,j)=>`<label class="qualifier-choice"><span>${j+1}. ${safe(playerName(t,pid))}</span><select data-route-player="${safe(pid)}">${[...new Set(['eliminated',...placeRoutes])].map(dest=>`<option value="${safe(dest)}" ${(p.routeOverrides?.[pid]??placeRoutes[j])===dest?'selected':''}>${dest==='eliminated'?'Eliminated':'Progress to '+safe(t.stagePlans[Number(dest)]?.name||'Unknown stage')}</option>`).join('')}</select></label>`).join('')}<button type="submit">Save player destinations</button></form>`:`<div class="pool-places"><p class="muted compact">Destinations are assigned by finishing place after all results are complete.</p></div>`):qualifierRows;
  return `<div class="pool-config"><div class="plan-heading"><strong>${safe(p.name||'Pool '+(i+1))}</strong><span>${p.players.length} players · ${p.advanceCount??0} advance · ${p.players.length-(p.advanceCount??0)} eliminated</span></div><p class="muted compact">${safe(p.format)}${['swiss','multipot'].includes(p.format)?' · '+p.roundLimit+' rounds':''} · ${finished?'Results complete':'Matches pending'}</p>${places}${finalLabels}${routedRows}</div>`;
 }).join('');
 const stageIndex=active.planIndex??t.stages.indexOf(active), wildcardSlots=t.stagePlans?.[stageIndex]?.wildcards||[];
 const sourceReady=PoolEngine.ready(active);
 const eliminatedPlayers=sourceReady?pools.flatMap((p,i)=>{const rank=PoolEngine.ranking(p),routes=t.stagePlans?.[stageIndex]?.pools?.[i]?.routes||[];return rank.filter((pid,k)=>(p.routeOverrides?.[pid]??routes[k])==='eliminated');}):[];
 const used=new Set(Object.values(active.wildcardSelections||{}));
 const wildcardControls=wildcardSlots.length?`<section class="wildcard-builder"><h3>Wildcards</h3><p class="muted compact">Choose one eliminated player for each wildcard after all pools finish. These players join the selected destination stage.</p>${wildcardSlots.map((w,j)=>`<label class="wildcard-pick">Wildcard ${j+1} → ${safe(t.stagePlans[Number(w.destination)]?.name||'Stage')}<select data-wildcard-pick="${safe(w.id)}" ${sourceReady?'':'disabled'}><option value="">Choose eliminated player</option>${eliminatedPlayers.map(pid=>`<option value="${safe(pid)}" ${(active.wildcardSelections?.[w.id]||'')===pid?'selected':''} ${used.has(pid)&&active.wildcardSelections?.[w.id]!==pid?'disabled':''}>${safe(playerName(t,pid))}</option>`).join('')}</select></label>`).join('')}<button type="button" data-save-wildcards ${sourceReady?'':'disabled'}>Save wildcards and advance</button>${sourceReady?'':'<p class="muted compact">Finish all pools to choose wildcard players.</p>'}</section>`:'';
 $('stagesList').innerHTML=`<div class="actions">${selection}</div><p class="muted compact">${safe(active.name)} · ${active.players.length} players remaining · ${PoolEngine.ready(active)?'All pools finished':'In progress'}</p><div class="pool-config-grid">${poolCards}</div>${wildcardControls}`;
 $('plannedStageProgress').innerHTML=formatPlannedProgress(t);
 $('nextStageForm').querySelector('[name="count"]').max=active.players.length;
 $('nextStageForm').hidden=!!t.stagePlans?.length; // The planned pool-routing controls take precedence.

}

async function home(){$('tournamentChooser').hidden=false;$('newTournamentPanel').hidden=true;$('tournamentView').hidden=true;currentId=null;await renderList();}
// Advance a completed planned stage immediately, using the pool-specific qualified players.
// A tied cutoff is never silently resolved: the user can explicitly select qualifiers.
function usesPlaceRouting(t){return !!t.stagePlans?.some(plan=>plan.pools?.some(pool=>Array.isArray(pool.routes)));}
// Routed participants remain in the local tournament until the specified later stage starts.
function autoAdvanceRoutedStage(t){
 const active=PoolEngine.active(t);
 if(!PoolEngine.ready(active))return null;
 const currentIndex=Number.isInteger(active.planIndex)?active.planIndex:t.stages.length-1;
 if(active.routesCommitted)return null;
 const plans=t.stagePlans||[];
 const ledger=structuredClone(t.routedEntrants||{});
 const pools=active.pools?.length?active.pools:[active];
 try{
  pools.forEach((pool,poolIndex)=>{
   const plan=plans[currentIndex]?.pools?.[poolIndex];
   if(!plan?.routes)throw Error('Missing placement routes for '+pool.name);
   const ranked=PoolEngine.ranking(pool);
   if(ranked.length!==plan.routes.length)throw Error('The saved routing does not match '+pool.name+' size.');
   const override=pool.routeOverrides;
   if(!override&&['swiss','roundrobin'].includes(pool.format)){
    const rows=PoolEngine.results(pool);
    for(let i=1;i<rows.length;i++)if(rows[i-1].wins===rows[i].wins&&rows[i-1].margin===rows[i].margin&&plan.routes[i-1]!==plan.routes[i])throw Error('Resolve the tied destinations in '+pool.name+' before advancing.');
   }
   if(override){
    const count=x=>Object.values(override).filter(v=>v===x).length;
    for(const dest of new Set(plan.routes))if(count(dest)!==plan.routes.filter(x=>x===dest).length)throw Error('Destination totals changed in '+pool.name);
    if(Object.keys(override).length!==ranked.length||ranked.some(pid=>!Object.hasOwn(override,pid)))throw Error('Incomplete player destinations in '+pool.name);
   }
   ranked.forEach((pid,i)=>{const dest=override?.[pid]??plan.routes[i];if(dest==='eliminated')return;
    const stageNum=Number(dest);
    if(!Number.isInteger(stageNum)||stageNum<=currentIndex||stageNum>=plans.length)throw Error('Invalid destination for place '+(i+1)+' in '+pool.name);
    (ledger[stageNum]??=[]).push(pid);
   });
  });
  const wildcardSlots=plans[currentIndex]?.wildcards||[];
  if(wildcardSlots.length){
   const eligible=new Set(pools.flatMap((pool,i)=>{const rank=PoolEngine.ranking(pool),plan=plans[currentIndex]?.pools?.[i];return rank.filter((pid,k)=>(pool.routeOverrides?.[pid]??plan.routes[k])==='eliminated');}));
   const chosen=active.wildcardSelections||{};
   if(wildcardSlots.some(w=>!chosen[w.id]))throw Error('Choose the wildcard players under Stages before advancing.');
   const ids=wildcardSlots.map(w=>chosen[w.id]);
   if(new Set(ids).size!==ids.length||ids.some(pid=>!eligible.has(pid)))throw Error('Each wildcard must select a different eliminated player.');
   for(const w of wildcardSlots){const target=Number(w.destination);if(target<=currentIndex||target>=plans.length)throw Error('Invalid wildcard destination.');(ledger[target]??=[]).push(chosen[w.id]);}
  }
  for(const key of Object.keys(ledger))if(new Set(ledger[key]).size!==ledger[key].length)throw Error('A player is routed more than once into '+plans[Number(key)]?.name);
  let nextIndex=currentIndex+1;
  while(nextIndex<plans.length && !(ledger[nextIndex]?.length))nextIndex++;
  let next=null;
  if(nextIndex<plans.length){
    const incoming=ledger[nextIndex];const nextPlan=plans[nextIndex];
    if(incoming.length<2)throw Error(nextPlan.name+' has only one advancing player. At least two are required.');
    const configuredSize=nextPlan.pools.reduce((n,p)=>n+p.size,0);
    if(configuredSize!==incoming.length)throw Error(nextPlan.name+' expects '+configuredSize+' players but received '+incoming.length+'.');
    next=PoolEngine.createMultiStage(nextPlan.name,nextPlan.pools,incoming,t.direction);
    next.planIndex=nextIndex;
  }
  t.routedEntrants=ledger;active.routesCommitted=true;
  if(next){t.stages.push(next);PoolEngine.select(t,next.id);return {success:true,message:next.name+' started automatically with '+next.players.length+' routed players.'};}
  return {success:true,message:'All planned stages finished; remaining players are eliminated or placed.'};
 }catch(err){return {success:false,message:'Stage complete but routing is blocked: '+err.message};}
}
function autoAdvancePlannedStage(t){
 if(usesPlaceRouting(t))return autoAdvanceRoutedStage(t);
 const active=PoolEngine.active(t);
 const currentIndex=t.stages.findIndex(s=>s.id===active.id);
 if(currentIndex!==t.stages.length-1||!t.stagePlans?.[currentIndex+1]||!PoolEngine.ready(active))return null;
 const next=t.stagePlans[currentIndex+1];
 try{PoolEngine.createNext(t,next.name,next.format,next.qualifiers,next.pools);return {success:true,message:next.name+' started automatically with '+PoolEngine.active(t).players.length+' qualifying players.'};}
 catch(err){return {success:false,message:'Stage complete, but progression failed: '+err.message};}
}
function stageHasResults(s){return !!s.matches?.some(m=>m.winner)||!!s.pools?.some(p=>p.placements?.length||p.selectedAdvancers?.length||p.multiPotTables?.some(tb=>tb.places?.length));}
// Safely rebuild an unplayed destination stage when the previous pool qualifiers change.
function updateNextForQualifiers(t,currentIndex){
 if(currentIndex<0||currentIndex>=t.stages.length-1)return;
 if(currentIndex!==t.stages.length-2)throw Error('Cannot change qualifiers after later stages have started.');
 const next=t.stages[currentIndex+1];
 if(stageHasResults(next))throw Error('Cannot change qualifiers because the next stage already has results. Back up your tournament before changing completed stages.');
 const plan=t.stagePlans?.[currentIndex+1];
 if(!plan)throw Error('Cannot update the next stage without its saved stage plan.');
 const ids=PoolEngine.qualified(t.stages[currentIndex]);
 const rebuilt=PoolEngine.createMultiStage(plan.name,plan.pools,ids,t.direction);
 // Reuse stage ID so links and stage history remain stable; regenerate only unplayed matches.
 rebuilt.id=next.id;
 t.stages[currentIndex+1]=rebuilt;
 if(t.activeStageId===next.id)t.matches=rebuilt.matches;
}
async function change(mutator){const t=await get(currentId);if(!t)return;await mutator(t);t.updatedAt=Date.now();await put(t);await renderTournament();}
function knockoutGameWinner(t,m,a,b){return scoreWinner(t,m,a,b);}
function knockoutSeriesState(t,m,games,bestOf){
 const required=Math.floor(bestOf/2)+1;
 let aWins=0,bWins=0;
 let ended=false;
 for(const g of games){
  if(ended)throw Error('There cannot be further games after the Best Of series is decided.');
  const winner=knockoutGameWinner(t,m,g.a,g.b);
  if(winner===m.a)aWins++;else bWins++;
  ended=aWins>=required||bWins>=required;
 }
 return {aWins,bWins,winner:ended?(aWins>bWins?m.a:m.b):null,required};
}
function knockoutMatch(t,m){const st=PoolEngine.active(t);return (st.pools?.find(p=>p.format==='knockout'&&p.matches.some(x=>x.id===m.id)))||(st.format==='knockout'?st:null);}
async function openScore(matchId){const t=await get(currentId),m=t.matches.find(m=>m.id===matchId);if(!m)return;
 $('scoreForm').elements.matchId.value=m.id;$('scoreMatchTitle').textContent=`${playerName(t,m.a)} vs ${playerName(t,m.b)}`;
 const pool=knockoutMatch(t,m);const bestOf=pool?Number(m.bestOf||pool.bestOf||1):1;
 if(pool){
  const needed=Math.floor(bestOf/2)+1;
  const games=Array.isArray(m.games)?m.games:[];
  const existing=games.length?games:(m.winner&&m.scoreA!==null&&m.scoreB!==null?[{a:m.scoreA,b:m.scoreB}]:[]);
  const rows=Array.from({length:bestOf},(_,i)=>{
   const g=existing[i];return `<div class="bestof-game"><strong>Game ${i+1}</strong><label>${safe(playerName(t,m.a))}<input data-series-a="${i}" type="number" min="0" step="1" value="${g?.a??''}" placeholder="Score"></label><label>${safe(playerName(t,m.b))}<input data-series-b="${i}" type="number" min="0" step="1" value="${g?.b??''}" placeholder="Score"></label></div>`;
  }).join('');
  $('scoreFields').innerHTML=`<div class="bestof-summary"><strong>Best of ${bestOf}</strong> · first to ${needed} game wins</div>${rows}<p class="muted compact">Leave unused games empty. Enter games in order.</p>`;
 }else $('scoreFields').innerHTML=[m.a,m.b].map((pid,i)=>{const p=t.players.find(p=>p.id===pid);return `<label>${safe(p.name)} · ${t.direction==='down'?'Starts at':'Wins at'} ${playerTarget(t,p)}<input name="score${i}" type="number" min="0" step="1" required value="${[m.scoreA,m.scoreB][i]??''}" placeholder="Final score"></label>`;}).join('');
 $('scoreRule').textContent=t.direction==='down'?'Playing down: winning score is always 0, even with a handicap.':'Playing up: the winner reaches their own handicap target (or the standard target).';$('scoreDialog').showModal();
}
async function saveScore(){const form=$('scoreForm'),matchId=form.elements.matchId.value;let transition=null;
 await change(t=>{
  const stage=PoolEngine.active(t);if(t.stages.indexOf(stage)<t.stages.length-1)throw Error('This stage already has a following stage. Its results cannot be edited until you remove or reset the later stage.');
  const m=t.matches.find(m=>m.id===matchId);if(!m)throw Error('Match missing.');
  const pool=knockoutMatch(t,m);
  if(pool){
   const bestOf=Number(m.bestOf||pool.bestOf||1),games=[];
   for(let i=0;i<bestOf;i++){
    const av=form.querySelector(`[data-series-a="${i}"]`)?.value.trim()??'',bv=form.querySelector(`[data-series-b="${i}"]`)?.value.trim()??'';
    if(av===''&&bv===''){if([...form.querySelectorAll('[data-series-a]')].slice(i+1).some(x=>x.value.trim()!==''||form.querySelector(`[data-series-b=\"${x.dataset.seriesA}\"]`)?.value.trim()!==''))throw Error('Fill games in order without skipping a game.');continue;}
    if(av===''||bv==='')throw Error('Enter both player scores in game '+(i+1)+'.');
    const a=Number(av),b=Number(bv);if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0)throw Error('Invalid game '+(i+1)+' score.');
    games.push({a,b});
   }
   const result=knockoutSeriesState(t,m,games,bestOf);
   // A partial series must not advance anyone; preserve its games on disk.
   Object.assign(m,{games,bestOf,scoreA:result.aWins,scoreB:result.bWins,winner:result.winner});
  }else{
   const av=form.elements.score0.value,bv=form.elements.score1.value;
   if(av===''||bv==='')throw Error('Enter both final scores.');
   const a=Number(av),b=Number(bv),winner=scoreWinner(t,m,a,b);Object.assign(m,{scoreA:a,scoreB:b,winner});
  }
  transition=autoAdvancePlannedStage(t);
 });
 $('scoreDialog').close();if(transition){currentTab=transition.success?'matches':'stages';await renderTournament();notice(transition.message);}
}
function download(name,data){const blob=new Blob([data],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function validateImport(data){if(!data||data.format!=='pool-offline-preview-v1'||!Array.isArray(data.tournaments))throw Error('Not a valid Pool Offline backup.');if(data.tournaments.length>10000)throw Error('Backup is too large.');for(const t of data.tournaments){if(!t||typeof t.id!=='string'||typeof t.name!=='string'||!['up','down'].includes(t.direction)||!Number.isInteger(t.standard)||t.standard<1||!Array.isArray(t.players)||!Array.isArray(t.matches)||t.players.length>10000||t.matches.length>100000)throw Error('Backup contains invalid tournament data.');const pids=new Set(t.players.map(p=>p.id));if(pids.size!==t.players.length||t.players.some(p=>typeof p.id!=='string'||typeof p.name!=='string'||(p.handicap!==null&&p.handicap!==undefined&&(!Number.isInteger(p.handicap)||p.handicap<1)))||t.matches.some(m=>!pids.has(m.a)||!pids.has(m.b)||m.a===m.b||(m.winner!==null&&m.winner!==undefined&&m.winner!==m.a&&m.winner!==m.b)))throw Error('Invalid players or match data.');}return data.tournaments;}
async function checkOfflineCache(){
 const status=$('offlineCacheStatus');if(!status)return;
 const files=['./index.html','./offline.html','./offline.css','./pool-online.css','./pool-match-results.css','./offline-engine.js?v=25','./offline-visualization.js?v=25','./offline.js?v=25','./offline-visualization.css','./offline.webmanifest','./offline-icon-192.png','./offline-icon-512.png'];
 const CACHE='pool-offline-preview-v25';
 status.textContent='Checking and downloading offline app files…';
 if(!window.isSecureContext){status.textContent='Not ready: open on localhost or HTTPS.';return;}
 if(!('serviceWorker' in navigator)){status.textContent='Not ready: service workers are unavailable in this browser.';return;}
 const bounded=(promise,ms)=>Promise.race([promise,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Timed out after '+ms+' ms')),ms))]);
 try{
  const registration=await bounded(navigator.serviceWorker.register('./offline-sw.js?v=25',{updateViaCache:'none'}),12000);
  await registration.update();
  let worker=null;
  for(let i=0;i<35;i++){
   if(registration.active?.state==='activated'){worker=registration.active;break;}
   await new Promise(resolve=>setTimeout(resolve,200));
  }
  if(!worker){
   const states=['installing','waiting','active'].map(k=>k+': '+(registration[k]?.state||'none')).join(', ');
   status.textContent='Not ready: service worker not activated. '+states;return;
  }
  const cache=await caches.open(CACHE);
  const failures=[];
  for(const file of files){
   const url=new URL(file,location.href);
   try{
    const previous=await cache.match(url.href);
    if(previous && previous.ok)continue;
    const res=await bounded(fetch(url.href,{cache:'no-store',credentials:'same-origin'}),8000);
    const mime=(res.headers.get('content-type')||'').toLowerCase();
    const isJs=url.pathname.endsWith('.js');
    const isCss=url.pathname.endsWith('.css');
    if(!res.ok || (isJs && !/javascript|ecmascript/.test(mime)) || (isCss && !mime.includes('text/css')) || (isJs && mime.includes('html'))){
     failures.push(file+': HTTP '+res.status+', Content-Type '+(mime||'(none)'));
     continue;
    }
    await cache.put(url.href,res.clone());
   }catch(e){failures.push(file+': '+(e?.message||String(e)));}
  }
  const missing=[];
  for(const file of files)if(!await cache.match(new URL(file,location.href).href))missing.push(file);
  if(!missing.length && !failures.length){
   status.textContent='✓ Ready for offline use on this device. Test airplane mode now.';
   return;
  }
  status.textContent='Not ready: '+(failures.join('; ')||'Missing cached files: '+missing.join(', '))+'. Cached '+(files.length-missing.length)+'/'+files.length+'.';
 }catch(err){status.textContent='Not ready: '+(err?.message||String(err))+'.';}
}
// Stage planner is part of the creation form, not a second application.
const STAGE_FORMATS=[['roundrobin','Round robin'],['swiss','Swiss'],['knockout','Knockout'],['beerpot','Beer Pot'],['multipot','Multi Pot']];
let plannedStageRows=[];
function makePlan(format='roundrobin',qualifiers=2){return {key:id(),name:'Stage '+(plannedStageRows.length+1),wildcards:[],format,poolCount:1,pools:[{key:id(),name:'Pool 1',format,advance:qualifiers,rounds:3,tableSize:4,bestOf:1,pointOrder:'descending'}]};}
function evenSizes(total,count){return Array.from({length:count},(_,i)=>Math.floor(total/count)+(i<total%count?1:0));}
function ensureRoutes(pool,stageIndex,size){
 if(stageIndex===plannedStageRows.length-1){pool.routes=null;return;}
 if(!Array.isArray(pool.routes))pool.routes=Array.from({length:size},(_,i)=>i<(Number(pool.advance)||0)?String(stageIndex+1):'eliminated');
 pool.routes=pool.routes.slice(0,size);
 while(pool.routes.length<size)pool.routes.push('eliminated');
 pool.routes=pool.routes.map(x=>x==='eliminated'||(Number.isInteger(Number(x))&&Number(x)>stageIndex&&Number(x)<plannedStageRows.length)?String(x):'eliminated');
 pool.advance=pool.routes.filter(x=>x!=='eliminated').length;
}
function planIncoming(i,total){
 if(i===0)return total;
 let n=0;
 for(let k=0;k<i;k++){
  n+=(plannedStageRows[k].wildcards||[]).filter(w=>Number(w.destination)===i).length;
  for(const p of plannedStageRows[k].pools){
   if(Array.isArray(p.routes))n+=p.routes.filter(x=>Number(x)===i).length;
   else if(k===i-1)n+=Number(p.advance)||0;
  }
 }
 return n;
}
function normalizePlan(s,incoming,stageIndex=plannedStageRows.indexOf(s)){
 if(incoming<2){s.poolCount=0;s.pools=[];return s;}
 const count=Math.max(1,Math.min(Math.floor(incoming/2)||1,Number(s.poolCount)||1));s.poolCount=count;
 while(s.pools.length<count)s.pools.push({key:id(),name:'Pool '+(s.pools.length+1),format:s.format||'roundrobin',advance:1,rounds:3,tableSize:4,bestOf:1,pointOrder:'descending'});
 s.pools=s.pools.slice(0,count);const sizes=evenSizes(incoming,count);
 s.pools.forEach((pool,i)=>{pool.size=sizes[i];pool.advance=Math.max(0,Math.min(sizes[i],Number(pool.advance)||0));pool.rounds=Math.max(1,Number(pool.rounds)||3);pool.bestOf=[1,3,5,7,9,11].includes(Number(pool.bestOf))?Number(pool.bestOf):1;pool.name ||= 'Pool '+(i+1);ensureRoutes(pool,stageIndex,pool.size);});
 return s;
}
function renderCreationPlayers(previous=[]){
 const count=Number($('playerCount').value);
 if(!Number.isInteger(count)||count<2||count>100){notice('Number of players must be between 2 and 100.');return;}
 const names=previous.length?previous:[...$('creationPlayerList').querySelectorAll('input[data-created-player]')].map(x=>x.value.trim());
 $('creationPlayerList').innerHTML=Array.from({length:count},(_,i)=>`<label class="generated-player"><span>${i+1}</span><input data-created-player="${i}" maxlength="100" required aria-label="Player ${i+1} name" value="${safe(names[i]||'Player'+(i+1))}"></label>`).join('');renderPlannedStages();
}
function capturePlannedStages(){
 for(const row of $('plannedStages').querySelectorAll('[data-plan-row]')){
  const item=plannedStageRows.find(x=>x.key===row.dataset.planRow);if(!item)continue;
  if(row.querySelector('[data-plan-name]'))item.name=row.querySelector('[data-plan-name]').value;
  for(const sel of row.querySelectorAll('[data-wildcard-dest]')){const w=(item.wildcards||[]).find(w=>w.key===sel.dataset.wildcardDest);if(w)w.destination=sel.value;}if(row.querySelector('[data-pool-count]'))item.poolCount=Number(row.querySelector('[data-pool-count]').value);
  for(const node of row.querySelectorAll('[data-plan-pool]')){const pool=item.pools.find(x=>x.key===node.dataset.planPool);if(!pool)continue;
   pool.name=node.querySelector('[data-pool-name]').value;pool.format=node.querySelector('[data-pool-format]').value;const advanceField=node.querySelector('[data-pool-advance]');if(advanceField)pool.advance=Number(advanceField.value);const routeFields=[...node.querySelectorAll('[data-place-route]')];if(routeFields.length){pool.routes=routeFields.map(x=>x.value);pool.advance=pool.routes.filter(x=>x!=='eliminated').length;}const bestOfField=node.querySelector('[data-pool-bestof]');if(bestOfField)pool.bestOf=Number(bestOfField.value);const roundsField=node.querySelector('[data-pool-rounds]');if(roundsField)pool.rounds=Number(roundsField.value);const tableSize=node.querySelector('[data-multipot-size]');if(tableSize)pool.tableSize=Number(tableSize.value);const points=node.querySelector('[data-multipot-points]');if(points)pool.pointOrder=points.value;
  }
 }
}
function renderPlannedStages(){
 const total=Number($('playerCount').value)||2;
 $('plannedStages').innerHTML=plannedStageRows.map((s,i)=>{
  const incoming=planIncoming(i,total);
  if(incoming>=2)normalizePlan(s,incoming,i);
  const sizes=incoming>=2?evenSizes(incoming,s.poolCount):[];
  const out=s.pools.reduce((n,p)=>n+p.advance,0);
  const pools=s.pools.map((p,j)=>{
   const destinations=plannedStageRows.slice(i+1).map((next,off)=>({index:i+1+off,name:next.name}));
   const routes=destinations.length?`<div class="place-route-grid"><strong>Finishing place</strong><strong>Destination</strong>${p.routes.map((dest,k)=>`<label class="place-route-label">Place ${k+1}</label><select data-place-route="${k}" aria-label="Place ${k+1} destination"><option value="eliminated" ${dest==='eliminated'?'selected':''}>Eliminated</option>${destinations.map(st=>`<option value="${st.index}" ${dest===String(st.index)?'selected':''}>Progress to ${safe(st.name)}</option>`).join('')}</select>`).join('')}</div>`:'<p class="muted compact">Final stage — finishing places determine the ranking.</p>';
   return `<div class="pool-config" data-plan-pool="${safe(p.key)}"><div class="pool-config-title">${safe(p.name)} · ${sizes[j]} players</div><div class="planned-grid"><label>Pool name<input data-pool-name maxlength="100" value="${safe(p.name)}" required></label><label>Match format<select data-pool-format>${STAGE_FORMATS.map(([v,n])=>`<option value="${v}" ${v===p.format?'selected':''}>${n}</option>`).join('')}</select></label>${['swiss','multipot'].includes(p.format)?`<label>Rounds<input data-pool-rounds type="number" min="1" max="50" value="${p.rounds}" required></label>`:''}${p.format==='knockout'?`<label class="knockout-bestof-setting">Knockout · Best Of<select data-pool-bestof>${[1,3,5,7,9,11].map(n=>`<option value="${n}" ${Number(p.bestOf||1)===n?'selected':''}>Best of ${n}</option>`).join('')}</select></label>`:''}${p.format==='multipot'?`<label>Players per table<input data-multipot-size type="number" min="3" max="12" value="${p.tableSize||4}" required></label><label>Points<select data-multipot-points><option value="descending" ${p.pointOrder!=='ascending'?'selected':''}>N to 1 (high wins)</option><option value="ascending" ${p.pointOrder==='ascending'?'selected':''}>1 to N (low wins)</option></select></label>`:''}</div>${routes}<p class="muted compact">${sizes[j]-p.advance} eliminated · ${p.advance} routed to later stages</p></div>`;
  }).join('');
  const remaining=Math.max(0,incoming-out);const wildcardDestinations=plannedStageRows.slice(i+1).map((next,off)=>({index:i+off+1,name:next.name}));
  const wildcards=wildcardDestinations.length?`<section class="wildcard-builder"><div class="plan-heading"><strong>Wildcards</strong><button type="button" data-add-wildcard="${safe(s.key)}" ${ (s.wildcards||[]).length>=remaining?'disabled':''}>+ Add wildcard</button></div><p class="muted compact">${(s.wildcards||[]).length} wildcard(s) configured · ${remaining} eliminated places available</p>${(s.wildcards||[]).map((w,j)=>`<div class="wildcard-builder-row"><div><strong>Wildcard ${j+1}</strong><small>Player chosen after this stage is complete</small></div><label>Progress to<select data-wildcard-dest="${safe(w.key)}">${wildcardDestinations.map(d=>`<option value="${d.index}" ${String(w.destination)===String(d.index)?'selected':''}>${safe(d.name)}</option>`).join('')}</select></label><button type="button" data-remove-wildcard="${safe(w.key)}" aria-label="Remove wildcard">✕</button></div>`).join('')}</section>`:'';
  return `<div class="planned-stage" data-plan-row="${safe(s.key)}"><div class="plan-heading"><span class="stage-number">STAGE ${i+1}</span><strong>${incoming} players remaining</strong>${i?'':'<span class="first-stage">Starting stage</span>'}${i===0?'':`<button type="button" data-remove-plan="${safe(s.key)}">Remove</button>`}</div>${incoming===1?'<p class="muted compact" style="color:#b45309">Only one player routed here; change a destination or eliminate this route.</p>':''}${incoming===0?'<p class="muted compact">No players routed here. This stage will be skipped.</p>':`<div class="planned-grid"><label>Stage name<input data-plan-name maxlength="100" value="${safe(s.name)}" required></label><label>Number of pools<input type="number" data-pool-count min="1" max="${Math.max(1,Math.floor(incoming/2))}" value="${s.poolCount}" required></label></div><div class="pool-config-grid">${pools}</div>`}<p class="stage-flow">${out} progress · ${incoming-out} eliminated (${(s.wildcards||[]).length} wildcard places reserved)</p>${wildcards}</div>`;
 }).join('');
}
function readPlans(){
 capturePlannedStages();const total=Number($('playerCount').value);if(!plannedStageRows.length)throw Error('Choose at least one stage.');let result=[];
 for(let i=0;i<plannedStageRows.length;i++){
  const s=plannedStageRows[i],incoming=planIncoming(i,total);
  if(incoming===1)throw Error(s.name+' has exactly one player; route another player there or eliminate that route.');
  if(!i&&incoming<2)throw Error('The starting stage needs at least two players.');
  if(incoming>=2)normalizePlan(s,incoming,i);
  const pools=s.pools.map((p,j)=>({name:p.name.trim()||'Pool '+(j+1),format:p.format,size:p.size,advance:Number(p.advance),rounds:Number(p.rounds),bestOf:Number(p.bestOf)||1,tableSize:Number(p.tableSize)||4,pointOrder:p.pointOrder||'descending',routes:Array.isArray(p.routes)?[...p.routes]:Array.from({length:p.size},()=> 'eliminated')}));
  if(!s.name.trim())throw Error('Every stage needs a name.');
  for(const pool of pools){if(!PoolEngine.supported.includes(pool.format))throw Error('Unknown format.');if(pool.routes.length!==pool.size)throw Error('Set a route for every place in '+pool.name);if(pool.routes.some(x=>x!=='eliminated'&&(!Number.isInteger(Number(x))||Number(x)<=i||Number(x)>=plannedStageRows.length)))throw Error('Invalid destination in '+pool.name);if(['swiss','multipot'].includes(pool.format)&&(!Number.isInteger(pool.rounds)||pool.rounds<1||pool.rounds>(pool.format==='multipot'?20:50)))throw Error('Invalid rounds in '+pool.name);if(pool.format==='knockout'&&![1,3,5,7,9,11].includes(pool.bestOf))throw Error('Choose a valid Best Of for '+pool.name);if(pool.format==='multipot'&&(!Number.isInteger(pool.tableSize)||pool.tableSize<3||pool.tableSize>12))throw Error('Multi Pot table size must be 3 to 12 in '+pool.name);}
  const wildcards=(s.wildcards||[]).map(w=>({id:w.key,destination:String(w.destination)}));
  const eliminated=pools.reduce((n,p)=>n+p.routes.filter(x=>x==='eliminated').length,0);
  if(wildcards.length>eliminated)throw Error(s.name+' has more wildcards than eliminated players.');
  if(wildcards.some(w=>!Number.isInteger(Number(w.destination))||Number(w.destination)<=i||Number(w.destination)>=plannedStageRows.length))throw Error('Invalid wildcard destination in '+s.name);
  result.push({wildcards,name:s.name.trim(),pools,qualifiers:pools.reduce((n,p)=>n+p.advance,0),format:pools.length===1?pools[0].format:'mixed',incoming});
 }
 return result;
}
function formatPlannedProgress(t){
 const plans=t.stagePlans||[];if(!plans.length)return '<p class="muted compact">No planned stages.</p>';
 const active=PoolEngine.active(t),completed=t.stages.length;
 const cards=plans.map((s,i)=>`<div class="planned-stage"><div class="plan-heading"><span class="stage-number">STAGE ${i+1}</span><strong>${s.incoming??'?'} players remaining</strong><span class="muted-line">${i<completed?'Created':'Planned'}</span></div><strong>${safe(s.name)}</strong><div class="muted-line">${(s.pools||[]).map(p=>`${safe(p.name)}: ${p.size} players, ${p.advance} progress, ${p.size-p.advance} eliminated`).join(' · ')||'Legacy single-pool stage'} · ${(s.wildcards||[]).length} wildcard(s)</div></div>`).join('');
 const next=usesPlaceRouting(t)?null:plans[completed];return `<h3>Stage plan</h3><div class="planned-stages">${cards}</div>${next?`<button id="activatePlannedStage" type="button" class="primary" ${PoolEngine.ready(active)?'':'disabled'}>Create ${safe(next.name)} from qualifying players</button><p class="muted compact">${PoolEngine.ready(active)?'The next stage will start automatically when this stage finishes. If qualification is tied, choose players in each pool.':'Finish all pools to start the next stage automatically.'}</p>`:'<p class="muted compact">All planned stages have been created.</p>'}`;
}
async function start(){db=await openDB();try{await navigator.storage?.persist?.();}catch{}
$('networkStatus').textContent=navigator.onLine?'Local database':'Offline · Local database';window.addEventListener('online',()=>{$('networkStatus').textContent='Local database';});window.addEventListener('offline',()=>{$('networkStatus').textContent='Offline · Local database';});
$('newTournamentBtn').onclick=()=>{plannedStageRows=[makePlan('roundrobin',3)];$('newTournamentPanel').hidden=false;$('tournamentChooser').hidden=true;renderCreationPlayers();};$('cancelNew').onclick=home;
$('playerCount').onchange=()=>{capturePlannedStages();renderCreationPlayers();};
$('generatePlayerNames').onclick=()=>{const count=Number($('playerCount').value);if(count<2||count>100)return notice('Enter a number from 2 to 100.');renderCreationPlayers(Array.from({length:count},(_,i)=>'Player'+(i+1)));};
$('addPlannedStage').onclick=()=>{capturePlannedStages();if(plannedStageRows.length>=12)return notice('Up to 12 stages can be planned in this version.');const previous=plannedStageRows[plannedStageRows.length-1];const next=makePlan('knockout',Math.max(0,Math.min(2,previous.pools.reduce((n,p)=>n+p.advance,0))));next.name='Stage '+(plannedStageRows.length+1);plannedStageRows.push(next);renderPlannedStages();};
$('plannedStages').addEventListener('click',e=>{
 const add=e.target.closest('[data-add-wildcard]'),remove=e.target.closest('[data-remove-wildcard]'),b=e.target.closest('[data-remove-plan]');if(!add&&!remove&&!b)return;
 capturePlannedStages();
 if(add){const index=plannedStageRows.findIndex(s=>s.key===add.dataset.addWildcard),stage=plannedStageRows[index];const incoming=planIncoming(index,Number($('playerCount').value));const eliminated=incoming-stage.pools.reduce((n,p)=>n+p.advance,0);stage.wildcards??=[];if(stage.wildcards.length>=eliminated)return notice('No eliminated places available for another wildcard.');stage.wildcards.push({key:id(),destination:String(index+1)});}
 if(remove){for(const stage of plannedStageRows)stage.wildcards=(stage.wildcards||[]).filter(w=>w.key!==remove.dataset.removeWildcard);}
 if(b)plannedStageRows=plannedStageRows.filter(s=>s.key!==b.dataset.removePlan);
 renderPlannedStages();});
$('plannedStages').addEventListener('change',e=>{capturePlannedStages();if(e.target.matches('[data-pool-count],[data-place-route],[data-pool-format],[data-wildcard-dest]')){renderPlannedStages();if(e.target.matches('[data-pool-format]')){const field=$('plannedStages').querySelector('[data-pool-bestof]');if(e.target.value==='knockout' && !field)notice('Best Of setting could not be displayed; reload Pool v25.');}}});
$('newTournamentForm').onsubmit=async e=>{e.preventDefault();try{const f=new FormData(e.target),requested=Number(f.get('playerCount')),names=[...$('creationPlayerList').querySelectorAll('input[data-created-player]')].map(x=>x.value.trim());if(!Number.isInteger(requested)||requested<2||requested>100||names.length!==requested)throw Error('Choose between 2 and 100 players.');if(names.some(x=>!x))throw Error('Every player needs a name.');const plans=readPlans();const players=names.map(name=>({id:id(),name,handicap:null})),standard=Number(f.get('standard'));if(!Number.isInteger(standard)||standard<1)throw Error('Invalid standard score.');const first=plans[0],st=PoolEngine.createMultiStage(first.name,first.pools,players.map(p=>p.id),String(f.get('direction')));st.planIndex=0;const t={id:id(),name:String(f.get('name')).trim(),direction:String(f.get('direction')),standard,players,matches:st.matches,stages:[st],stagePlans:plans,routedEntrants:{},activeStageId:st.id,updatedAt:Date.now()};await put(t);e.target.reset();currentId=t.id;currentTab='matches';await renderTournament();}catch(err){notice(err.message);}};
$('tournamentList').onclick=e=>{const b=e.target.closest('[data-open]');if(b){currentId=b.dataset.open;currentTab='matches';renderTournament();}};
$('backBtn').onclick=home;document.querySelector('.tabs').onclick=e=>{const b=e.target.closest('[data-tab]');if(b){currentTab=b.dataset.tab;renderTournament();}};
$('matchesList').onclick=e=>{const b=e.target.closest('[data-score]');if(b)openScore(b.dataset.score);};
$('scoreForm').onsubmit=async e=>{e.preventDefault();try{await saveScore();}catch(err){notice(err.message);}};
$('cancelScoreBtn').onclick=()=>$('scoreDialog').close();$('clearScoreBtn').onclick=async()=>{const matchId=$('scoreForm').elements.matchId.value;await change(t=>{if(t.stages.indexOf(PoolEngine.active(t))<t.stages.length-1)throw Error('Cannot clear results after the next stage is created.');const m=t.matches.find(m=>m.id===matchId);Object.assign(m,{scoreA:null,scoreB:null,winner:null,games:[]});});$('scoreDialog').close();};
$('regenerateBtn').onclick=async()=>{if(!confirm('Reset all results in this stage? This cannot be undone.'))return;await change(t=>{const st=PoolEngine.active(t);if(t.stages.indexOf(st)<t.stages.length-1)throw Error('Cannot reset an earlier stage while later stages exist.');if(st.pools?.length){for(const p of st.pools){const re=PoolEngine.stage(p.name,p.format,p.players,['swiss','multipot'].includes(p.format)?p.roundLimit:p.advanceCount);if(p.format==='multipot'){re.multiPotSize=p.multiPotSize||4;re.multiPotPointOrder=p.multiPotPointOrder||'descending';re.multiPotTables=[];PoolEngine.multiPotCreateRound(re);}Object.assign(p,{matches:re.matches,round:re.round,roundLimit:re.roundLimit,bracketStep:re.bracketStep,byes:re.byes,placements:[],selectedAdvancers:null,multiPotTables:re.multiPotTables,multiPotPlayoff:null,multiPotLegacy:false});}PoolEngine.syncMulti(st);}else{const re=PoolEngine.stage(st.name,st.format,st.players,['swiss','multipot'].includes(st.format)?st.roundLimit:st.qualifiers);Object.assign(st,{matches:re.matches,round:re.round,roundLimit:re.roundLimit,bracketStep:re.bracketStep,byes:re.byes,placements:[],multiPotTables:re.multiPotTables,multiPotPlayoff:null});}t.matches=st.matches;});};
$('playersList').onclick=async e=>{const b=e.target.closest('[data-save-handicap]');if(!b)return;const field=$('playersList').querySelector(`[data-handicap="${CSS.escape(b.dataset.saveHandicap)}"]`),rename=$('playersList').querySelector(`[data-rename="${CSS.escape(b.dataset.saveHandicap)}"]`),name=rename.value.trim(),raw=field.value.trim(),num=raw?Number(raw):null;if(!name){notice('Player name cannot be empty.');return;}if(num!==null&&(!Number.isInteger(num)||num<1||num>1000000)){notice('Handicap must be a positive whole number.');return;}await change(t=>{const p=t.players.find(x=>x.id===b.dataset.saveHandicap);p.name=name;p.handicap=num;});notice('Player saved. Existing match results are unchanged; review them if needed.');};
$('addPlayerBtn').onclick=async()=>{const name=prompt('New player name:')?.trim();if(!name)return;await change(t=>{if(t.stages.some(st=>st.pools?.length)||t.stages.length>1||t.stages.some(st=>st.matches.some(m=>m.winner)))throw Error('Cannot add a player after results have been saved or stages have advanced.');const p={id:id(),name,handicap:null};t.players.push(p);const st=PoolEngine.active(t);st.players.push(p.id);const fresh=PoolEngine.stage(st.name,st.format,st.players,st.roundLimit);fresh.direction=t.direction;Object.assign(st,{matches:fresh.matches,round:fresh.round,roundLimit:fresh.roundLimit,bracketStep:fresh.bracketStep,byes:fresh.byes});t.matches=st.matches;});};
// Shuffle seat assignments, not the player records: names and handicaps follow IDs.
// Works with one or several pools, including Multi Pot placement tables.
function shuffleInitialSeats(t){
 if(t.stages.length!==1)throw Error('Shuffle starting seats before advancing to another stage.');
 const first=t.stages[0];
 const pools=first.pools?.length?first.pools:[first];
 if(pools.some(stageHasResults)||first.routesCommitted||Object.values(first.wildcardSelections||{}).some(Boolean)||Object.values(t.routedEntrants||{}).some(ids=>Array.isArray(ids)&&ids.length))
  throw Error('Shuffle is available only before entering results or choosing qualifiers/wildcards.');
 const seats=[...first.players];
 if(seats.length<2)throw Error('At least two players are required to shuffle.');
 const shuffled=[...seats];
 // Fisher-Yates with an explicit guarantee that a shuffle changes the order.
 for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
 if(shuffled.every((pid,i)=>pid===seats[i]))[shuffled[0],shuffled[1]]=[shuffled[1],shuffled[0]];
 const configs=pools.map((p,i)=>({
  name:p.name||`Pool ${i+1}`,format:p.format,size:p.players.length,
  advance:p.advanceCount??Math.min(p.players.length,2),
  rounds:p.roundLimit??3,tableSize:p.multiPotSize??4,
  pointOrder:p.multiPotPointOrder??'descending'
 }));
 // Use the same generator as tournament creation, preserving formats, pool sizes
 // and planned routes. New games receive fresh IDs; no results existed to lose.
 const rebuilt=PoolEngine.createMultiStage(first.name,configs,shuffled,t.direction);
 rebuilt.id=first.id;
 rebuilt.planIndex=first.planIndex??0;
 rebuilt.wildcardSelections={};
 rebuilt.routesCommitted=false;
 rebuilt.pools.forEach((pool,i)=>{
  pool.id=pools[i].id; // Keep stable pool identity for existing route/UI references.
  pool.multiPotCutoffPlace=pools[i].multiPotCutoffPlace??pool.advanceCount;
 });
 PoolEngine.syncMulti(rebuilt);
 t.stages[0]=rebuilt;
 t.activeStageId=rebuilt.id;
 t.matches=rebuilt.matches;
 // Player Names now follows the visible starting-seat order. Each player object
 // retains its original ID, name and handicap as one unit.
 const byId=new Map(t.players.map(p=>[p.id,p]));
 t.players=[...shuffled.map(pid=>byId.get(pid)),...t.players.filter(p=>!shuffled.includes(p.id))];
 return shuffled;
}
$('shufflePlayersBtn').onclick=async()=>{
 if(!confirm('Randomize starting seats in all first-stage pools and regenerate their matches? Only possible before results have been entered.'))return;
 try{await change(shuffleInitialSeats);notice('Starting seats shuffled across all pools. Player names and handicaps stayed together.');}
 catch(err){notice(err.message||String(err));}
};
$('deleteTournamentBtn').onclick=async()=>{if(!confirm('Delete this offline tournament permanently? Export a backup first if you need it.'))return;await remove(currentId);await home();};
$('exportBtn').onclick=async()=>download(`pool-offline-backup-${new Date().toISOString().slice(0,10)}.json`,JSON.stringify({format:'pool-offline-preview-v1',exportedAt:new Date().toISOString(),tournaments:await all()},null,2));
$('importFile').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>20*1024*1024)throw Error('Backup exceeds 20 MB.');const data=validateImport(JSON.parse(await f.text()));if(!confirm(`Import ${data.length} tournament(s)? Existing tournaments with matching IDs will be replaced.`))return;for(const t of data)await put(t);await home();notice(`${data.length} tournament(s) imported.`);}catch(err){notice(err.message);}finally{e.target.value='';}};
$('nextSwissRoundBtn').onclick=async()=>{try{await change(t=>PoolEngine.appendSwiss(PoolEngine.active(t)));}catch(e){notice(e.message);}};
$('advanceKnockoutBtn').onclick=async()=>{try{await change(t=>PoolEngine.advanceKnockout(PoolEngine.active(t)));}catch(e){notice(e.message);}};
$('plannedStageProgress').onclick=async e=>{if(!e.target.closest('#activatePlannedStage'))return;try{await change(t=>{const next=t.stagePlans?.[t.stages.length];if(!next)throw Error('No more planned stages.');if(usesPlaceRouting(t)){const outcome=autoAdvancePlannedStage(t);if(!outcome?.success)throw Error(outcome?.message||'Cannot route players yet.');}else PoolEngine.createNext(t,next.name,next.format,next.qualifiers,next.pools);});currentTab='matches';notice('Planned stage created from the previous standings.');}catch(err){notice(err.message);}};
$('nextStageForm').onsubmit=async e=>{e.preventDefault();try{const f=new FormData(e.target);await change(t=>PoolEngine.createNext(t,String(f.get('name')).trim(),String(f.get('format')),Number(f.get('count'))));notice('Next stage created with the advancing players.');}catch(err){notice(err.message);}};
$('stagesList').onclick=async e=>{
 if(e.target.closest('[data-save-wildcards]')){try{let transition;const selections=[...$('stagesList').querySelectorAll('[data-wildcard-pick]')].map(sel=>[sel.dataset.wildcardPick,sel.value]);await change(t=>{const stage=PoolEngine.active(t),slots=t.stagePlans?.[stage.planIndex??t.stages.indexOf(stage)]?.wildcards||[];if(!PoolEngine.ready(stage))throw Error('Complete every pool first.');if(selections.length!==slots.length||selections.some(x=>!x[1])||new Set(selections.map(x=>x[1])).size!==selections.length)throw Error('Choose a different eliminated player for each wildcard.');stage.wildcardSelections=Object.fromEntries(selections);transition=autoAdvancePlannedStage(t);if(transition&&!transition.success)throw Error(transition.message);});
   // change() rendered while we were still on Stages. Render again after changing
   // the visible tab so the destination stage's actual matches become visible.
   currentTab='matches';
   await renderTournament();
   document.getElementById('matchesTab')?.scrollIntoView({block:'start'});
   notice(transition?.message||'Wildcard selections saved.');
  }catch(err){notice(err.message);}return;}

 const b=e.target.closest('[data-stage]');if(b){await change(t=>PoolEngine.select(t,b.dataset.stage));return;}
 const save=e.target.closest('[data-save-place]');if(save){const poolId=save.dataset.savePlace;const fields=[...$('stagesList').querySelectorAll(`[data-beer-place="${CSS.escape(poolId)}"]`)];try{let transition=null;await change(t=>{if(t.stages.indexOf(PoolEngine.active(t))<t.stages.length-1)throw Error('The next stage has already started.');PoolEngine.setPlacement(PoolEngine.active(t),fields.map(f=>f.value),poolId);transition=autoAdvancePlannedStage(t);});if(transition){currentTab=transition.success?'matches':'stages';await renderTournament();}notice(transition?.message||'Finishing positions saved.');}catch(err){notice(err.message);}return;}
};
$('stagesList').addEventListener('submit',async e=>{
 const form=e.target.closest('[data-route-pool]');if(!form)return;
 e.preventDefault();
 try{
  let transition=null;
  await change(t=>{
   const stage=PoolEngine.active(t);
   if(t.stages.indexOf(stage)<t.stages.length-1)throw Error('Cannot change destinations after another stage has started.');
   const pool=stage.pools?.find(p=>p.id===form.dataset.routePool);
   if(!pool||!PoolEngine.ready(pool))throw Error('Finish this pool before setting destinations.');
   const planned=t.stagePlans?.[stage.planIndex??t.stages.indexOf(stage)]?.pools?.[stage.pools.indexOf(pool)];
   if(!planned?.routes)throw Error('Pool destinations not configured.');
   const fields=[...form.querySelectorAll('[data-route-player]')];
   const overrides=Object.fromEntries(fields.map(f=>[f.dataset.routePlayer,f.value]));
   for(const dest of new Set(planned.routes)){
    const expected=planned.routes.filter(x=>x===dest).length;
    const actual=Object.values(overrides).filter(x=>x===dest).length;
    if(expected!==actual)throw Error('Expected '+expected+' player(s) for '+(dest==='eliminated'?'Eliminated':t.stagePlans[Number(dest)]?.name)+', but selected '+actual+'.');
   }
   pool.routeOverrides=overrides;
   transition=autoAdvancePlannedStage(t);
  });
  if(transition){currentTab=transition.success?'matches':'stages';await renderTournament();}
  notice(transition?.message||'Player destinations saved.');
 }catch(err){notice(err.message);}
});
$('stagesList').addEventListener('submit',async e=>{
 const form=e.target.closest('[data-qualifier-pool]');if(!form)return;e.preventDefault();
 try{const poolId=form.dataset.qualifierPool;const selected=[...form.querySelectorAll('input[type="checkbox"]:checked')].map(x=>x.value);
  let transition=null;await change(t=>{
   const active=PoolEngine.active(t),index=t.stages.indexOf(active);
   // Validate destination safety before changing any qualifier selection.
   if(index<t.stages.length-1){
    const next=t.stages[index+1];
    if(index!==t.stages.length-2||stageHasResults(next))throw Error('Cannot change qualifiers after the next stage has results.');
   }
   PoolEngine.chooseQualifiers(active,poolId,selected);
   if(index<t.stages.length-1){updateNextForQualifiers(t,index);}
   else transition=autoAdvancePlannedStage(t);
  });
  if(transition){currentTab=transition.success?'matches':'stages';await renderTournament();}
  notice(transition?.message||'Qualifying and eliminated players saved; the unplayed next stage has been updated if necessary.');}catch(err){notice(err.message);}
});

$('offlineMode').onclick=()=>notice('Offline mode is active. All data is stored on this device.');$('onlineMode').onclick=()=>{const saved=localStorage.getItem('pool-online-url')||'';const input=prompt('Enter the HTTPS address of your existing online Pool site (for example https://your-server.example/matches.html). The online server must be reachable.',saved);if(input===null)return;const value=input.trim();if(!value)return notice('Enter your online Pool site URL to use online mode.');try{const u=new URL(value);if(!['https:','http:'].includes(u.protocol))throw Error('Invalid protocol');localStorage.setItem('pool-online-url',u.href);location.href=u.href;}catch{notice('Please enter a valid http:// or https:// web address.');}};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstallPrompt=e;$('installBtn').hidden=false;});$('installBtn').onclick=async()=>{if(deferredInstallPrompt){await deferredInstallPrompt.prompt();deferredInstallPrompt=null;$('installBtn').hidden=true;}};
await home();}
$('retryOfflineCache').onclick=checkOfflineCache;void checkOfflineCache();
start().catch(e=>{notice('Could not open the local database: '+e.message);console.error(e);});

// Online-style navigation, with local/offline data preserved.
function updatePoolNavigation(){
 const active=currentId?(currentTab==='stages'?'builder':'matches'):'builder';
 for(const name of ['builder','matches']) document.getElementById('nav-'+name)?.classList.toggle('selectedbutton',active===name);
 const title=document.getElementById('pageTitle'),subtitle=document.getElementById('pageSubtitle');
 if(title)title.textContent=active==='builder'?'Tournament builder':'Matches';
 if(subtitle)subtitle.textContent=active==='builder'?'Build the tournament from stages. Player counts and results are stored on this device.':'View pools, match results, standings and players. All changes stay in the local database.';
}
document.querySelector('.slidebar')?.addEventListener('click',async e=>{
 const link=e.target.closest('[data-nav]');if(!link)return;e.preventDefault();
 const target=link.dataset.nav;
 if(target==='settings'){document.getElementById('databasePanel')?.scrollIntoView({behavior:'smooth'});return;}
 if(target==='builder'){
  if(currentId){currentTab='stages';await renderTournament();}
  else await home();
 }else if(target==='matches'){
  if(currentId){currentTab='matches';await renderTournament();}
  else {await home();notice('Select or create a tournament to see matches.');}
 }
 updatePoolNavigation();window.scrollTo({top:0,behavior:'smooth'});
});
// Keep header in sync after each database render.
const oldRenderTournament=renderTournament;
renderTournament=async function(){const result=await oldRenderTournament();updatePoolNavigation();return result;};
const oldHome=home;
home=async function(){const result=await oldHome();updatePoolNavigation();return result;};
function matrixRender(t,poolId){
 const st=PoolEngine.active(t),scope=st.pools?.find(p=>p.id===poolId)||st;
 const matches=scope.matches,players=scope.players.map(pid=>t.players.find(p=>p.id===pid)).filter(Boolean);
 const rank=PoolEngine.results(scope),byPlayer=new Map(rank.map(r=>[r.id,r]));
 const byPair=new Map();for(const m of matches)byPair.set([m.a,m.b].sort().join('::'),m);
 const makeCell=(p,q)=>{
  if(p.id===q.id)return '<td class="diagonal">—</td>';
  const m=byPair.get([p.id,q.id].sort().join('::'));
  if(!m)return '<td>—</td>';
  if(scope.format==='knockout'){const num=m.a===p.id?(m.scoreA??0):(m.scoreB??0);const cls=m.winner===p.id?'winning':m.winner?'losing':'';return `<td class="${cls}"><button type="button" data-score="${safe(m.id)}" class="series-matrix-cell">${m.games?.length||m.winner?num+' wins':'Best of '+(m.bestOf||scope.bestOf||1)}</button></td>`;}
  const first=m.a===p.id,value=first?m.scoreA:m.scoreB,winning=m.winner===p.id,losing=!!m.winner&&!winning;
  return `<td class="${winning?'winning':losing?'losing':''}"><input type="number" step="1" min="0" aria-label="${safe(p.name)} against ${safe(q.name)}" data-matrix-match="${safe(m.id)}" data-matrix-player="${safe(p.id)}" value="${value??''}"></td>`;
 };
 return '<thead><tr><th></th>'+players.map(p=>`<th>${safe(p.name)}</th>`).join('')+'<th>Point</th><th>Placing</th></tr></thead><tbody>'+players.map(p=>{
  const r=rank.find(r=>r.id===p.id);
  return `<tr><th class="player-label">${safe(p.name)}${p.handicap?`<div class="handicap">Play to ${p.handicap}</div>`:''}</th>${players.map(q=>makeCell(p,q)).join('')}<td>${r?.wins??0}</td><td class="place">${r?.place??'—'}</td></tr>`;
 }).join('')+'</tbody>';
}
// A separate live matrix is displayed for each pool, rather than one shared matrix.
function beerPotPlacementTable(t,stage,pool,poolIndex){
 // Beer Pot is decided by ordered placements, not pairwise score entries.
 const saved=pool.placements?.length===pool.players.length;
 const ids=saved?pool.placements:pool.players;
 const currentIndex=stage.planIndex??t.stages.indexOf(stage);
 const routes=t.stagePlans?.[currentIndex]?.pools?.[poolIndex]?.routes;
 const routeName=(dest)=>dest==='eliminated'?'Eliminated':
   (t.stagePlans?.[Number(dest)]?.name?('Progress to '+t.stagePlans[Number(dest)].name):'Progress');
 const rows=ids.map((pid,i)=>{
  const dest=routes?.[i];
  const label=dest===undefined?(saved?'Placed':'Pending'):routeName(dest);
  const resultClass=saved?(dest==='eliminated'?'beer-eliminated':'beer-advancing'):'beer-pending';
  return `<tr><th>Place ${i+1}</th><td><select data-beer-result-place="${safe(pool.id)}" aria-label="Place ${i+1} player">${pool.players.map(x=>`<option value="${safe(x)}" ${pid===x?'selected':''}>${safe(playerName(t,x))}</option>`).join('')}</select></td><td class="${resultClass}">${safe(label)}</td></tr>`;
 }).join('');
 return `<div class="matrix-scroll"><table class="resultMatrix beer-results-matrix"><thead><tr><th>Placing</th><th>Player</th><th>Destination</th></tr></thead><tbody>${rows}</tbody></table></div>
 <p class="muted compact matrix-hint">Select one different player for every finishing place, then save. Green = progressing; red = eliminated. A Beer Pot pool has no match scores.</p>`;
}
// Show one separate, editable results table per pool, including Beer Pot placements.
function renderPoolMatrices(t){
 const host=document.getElementById('poolMatrices');if(!host)return;
 const st=PoolEngine.active(t),pools=st.pools?.length?st.pools:[st];
 host.innerHTML=pools.map((p,i)=>{
  const beer=p.format==='beerpot',multi=p.format==='multipot',saved=beer&&p.placements?.length===p.players.length;
  const finished=beer?(saved?'Placements saved':'Awaiting placements'):multi?(!Array.isArray(p.multiPotTables)?'Legacy pairwise Multi Pot (reset required)':`Round ${Math.max(...p.multiPotTables.map(x=>x.round),1)} / ${p.roundLimit} · ${p.multiPotTables.filter(x=>PoolEngine.multiPotCompleteTable(x)).length} tables completed`):`${p.matches.filter(m=>m.winner).length} / ${p.matches.length} match results`;
  return `<article class="pool-matrix-card" data-matrix-pool="${safe(p.id)}">
  <div class="pool-matrix-heading"><div><h3>${safe(p.name||'Pool '+(i+1))}</h3>
  <p class="muted compact">${p.players.length} players · ${finished}</p></div>
  <button type="button" class="primary" ${beer?`data-save-beer="${safe(p.id)}"`:multi||p.format==='knockout'?'hidden':`data-save-pool="${safe(p.id)}"`}>${beer?'Save '+safe(p.name||'pool')+' placements':multi?'Multi Pot tables':p.format==='knockout'?'Open a match to edit Best Of':'Save '+safe(p.name||'pool')+' results'}</button></div>
  ${beer?beerPotPlacementTable(t,st,p,i):multi?renderMultiPot(t,st,p):p.matches.length?`<div class="matrix-scroll"><table class="resultMatrix">${matrixRender(t,p.id)}</table></div>`:'<p class="muted compact">No matches generated for this pool yet.</p>'}
  ${beer||multi?'':`<p class="muted compact matrix-hint">${p.format==='knockout'?'Click a Best Of cell to enter each game. First player to win the required number of games wins the match.':'Green = winner · Red = loser. Playing down: winners finish at 0. Playing up: winners reach their target. An opposite winning score fills automatically when you enter a losing score.'}</p>`}
 </article>`;}).join('');
}
async function saveBeerPotMatrix(poolId,root){
 const fields=[...root.querySelectorAll('[data-beer-result-place]')];
 const ids=fields.map(f=>f.value);
 const button=root.querySelector('[data-save-beer]');if(button)button.disabled=true;
 try{
  if(!ids.length||new Set(ids).size!==ids.length)throw Error('Choose a different player for each finishing place.');
  let transition=null;
  await change(t=>{
   const stage=PoolEngine.active(t);
   if(t.stages.indexOf(stage)<t.stages.length-1)throw Error('The next stage has already started.');
   PoolEngine.setPlacement(stage,ids,poolId);
   transition=autoAdvancePlannedStage(t);
  });
  if(transition){currentTab=transition.success?'matches':'stages';await renderTournament();}
  notice(transition?.message||'Beer Pot finishing places saved.');
 }catch(err){notice('Could not save Beer Pot placements: '+err.message);alert('Could not save Beer Pot placements: '+err.message);}
 finally{if(button&&document.contains(button))button.disabled=false;}
}
// Multi Pot uses multi-player placings per table and cumulative rank points.
function renderMultiPot(t,stage,p){
 if(!Array.isArray(p.multiPotTables))return '<p class="muted">This existing Multi Pot pool uses the old two-player format. Export a backup and use Reset this stage to convert it. Existing results will be cleared.</p>';
 const rank=PoolEngine.results(p),pointOrder=p.multiPotPointOrder==='ascending'?'1 to N (lowest total first)':'N to 1 (highest total first)';
 const tableHTML=(table,playoff=false)=>{
  const saved=table.places.length===table.players.length;
  const ordered=saved?table.places:table.players;
  const editable=playoff||!p.multiPotTables.some(t=>t.round>table.round);
  return `<div class="multipot-table"><div class="plan-heading"><strong>${playoff?'Qualification playoff':`Round ${table.round} · Table ${p.multiPotTables.filter(x=>x.round===table.round).indexOf(table)+1}`}</strong><span>${table.players.length} players${saved?' · Complete':''}</span></div>
  <div class="matrix-scroll"><table class="resultMatrix"><thead><tr><th>Place</th><th>Player</th><th>Points</th></tr></thead><tbody>${ordered.map((pid,i)=>`<tr><th>${i+1}</th><td><select ${editable?'':'disabled'} data-multipot-place="${safe(table.id||'playoff')}" aria-label="Place ${i+1}">${table.players.map(id=>`<option value="${safe(id)}" ${pid===id?'selected':''}>${safe(playerName(t,id))}</option>`).join('')}</select></td><td>${playoff?'No points':p.multiPotPointOrder==='ascending'?i+1:table.players.length-i}</td></tr>`).join('')}</tbody></table></div>
   <button type="button" class="primary" data-save-multipot="${safe(p.id)}" data-multipot-table="${safe(table.id||'playoff')}" ${editable?'':'disabled'}>Save ${playoff?'playoff':'table'} places</button></div>`;
 };
 const cutoff=p.multiPotTables.length&&p.multiPotTables.every(x=>PoolEngine.multiPotCompleteTable(x))&&Math.max(...p.multiPotTables.map(x=>x.round))===p.roundLimit?PoolEngine.multiPotCutoff(p):null;
 const playoff=cutoff?{id:'playoff',players:cutoff.players,places:p.multiPotPlayoff?.places||[]}:null;
 return `<p class="muted compact">Multi Pot · ${p.roundLimit} rounds · tables of about ${p.multiPotSize||4} players · ${pointOrder}. Enter one unique finishing place for every player at each table.</p>
 <div class="multipot-tables">${p.multiPotTables.filter(x=>x.round===Math.max(...p.multiPotTables.map(y=>y.round))).map(x=>tableHTML(x)).join('')}</div>
 ${cutoff?`<p class="muted">Qualification cutoff tie: ${cutoff.players.length} tied players compete for ${cutoff.needed} advancing places. The playoff awards no extra points.</p>${tableHTML(playoff,true)}`:''}
 <div class="matrix-scroll"><table class="resultMatrix"><thead><tr><th>Rank</th><th>Player</th><th>Played</th><th>Points</th></tr></thead><tbody>${rank.map((r,i)=>`<tr><td>${i+1}</td><td>${safe(playerName(t,r.id))}</td><td>${r.played}</td><td>${r.points}</td></tr>`).join('')}</tbody></table></div>`;
}
async function saveMultiPotTable(button){
 const root=button.closest('.pool-matrix-card'),poolId=button.dataset.saveMultipot,tableId=button.dataset.multipotTable;
 const selects=[...root.querySelectorAll('[data-multipot-place]')].filter(el=>el.dataset.multipotPlace===tableId);
 const places=selects.map(x=>x.value);
 if(new Set(places).size!==places.length){notice('Select every player exactly once in this table.');return;}
 try{let transition=null;await change(t=>{
  const stage=PoolEngine.active(t),pool=stage.pools?.find(p=>p.id===poolId);
  if(!pool)throw Error('Pool not found.');if(t.stages.indexOf(stage)<t.stages.length-1)throw Error('Cannot change results after the next stage has started.');
  if(tableId==='playoff')PoolEngine.multiPotSavePlayoff(pool,places);else PoolEngine.multiPotSaveTable(pool,tableId,places);
  PoolEngine.syncMulti(stage);transition=autoAdvancePlannedStage(t);
 });if(transition){currentTab=transition.success?'matches':'stages';await renderTournament();notice(transition.message);}else notice('Multi Pot placements saved.');
 }catch(err){notice('Multi Pot: '+err.message);alert(err.message);}
}
// Scores are entered once per cell. When the typed score clearly indicates that
// the other player won, fill the other player's winning score, never a guess about
// the loser's remaining score.
function winningTarget(t,playerId){return t.direction==='down'?0:playerTarget(t,t.players.find(p=>p.id===playerId));}
function classifyEnteredScore(t,playerId,value){
 if(value==='')return 'empty';const n=Number(value);
 if(!Number.isInteger(n)||n<0)return 'invalid';
 const target=winningTarget(t,playerId);
 return t.direction==='down'?(n===0?'winner':'loser'):(n>=target?'winner':'loser');
}
function colorMatrixPair(t,matchId,root){
 const m=t.matches.find(m=>m.id===matchId);if(!m)return;
 const inputs=[...root.querySelectorAll('[data-matrix-match]')].filter(el=>el.dataset.matrixMatch===matchId);
 const a=inputs.find(el=>el.dataset.matrixPlayer===m.a),b=inputs.find(el=>el.dataset.matrixPlayer===m.b);
 if(!a||!b)return;
 const ca=classifyEnteredScore(t,m.a,a.value.trim()),cb=classifyEnteredScore(t,m.b,b.value.trim());
 let valid=false,winner=null;
 if(ca==='winner'&&cb==='loser'){valid=true;winner=m.a;}
 if(cb==='winner'&&ca==='loser'){valid=true;winner=m.b;}
 for(const field of [a,b]){
  const cell=field.closest('td');cell?.classList.remove('winning','losing','pending-result');
  if(valid)cell?.classList.add(field.dataset.matrixPlayer===winner?'winning':'losing');
  else if(a.value!==''||b.value!=='')cell?.classList.add('pending-result');
 }
}
async function autoCompleteMatchCell(input,root){
 const t=await get(currentId);if(!t||!document.contains(input))return;
 const m=t.matches.find(m=>m.id===input.dataset.matrixMatch);if(!m)return;
 const otherId=m.a===input.dataset.matrixPlayer?m.b:m.a;
 const other=[...root.querySelectorAll('[data-matrix-match]')].find(el=>el.dataset.matrixMatch===m.id&&el.dataset.matrixPlayer===otherId);
 if(!other)return;
 const entered=input.value.trim(),classification=classifyEnteredScore(t,input.dataset.matrixPlayer,entered);
 if(classification==='loser'&&other.value.trim()==='')other.value=String(winningTarget(t,otherId));
 colorMatrixPair(t,m.id,root);
}
async function savePoolMatrix(poolId,root){
 const button=root.querySelector('[data-save-pool]');if(button)button.disabled=true;
 try{
  const entries=new Map();
  for(const field of root.querySelectorAll('[data-matrix-match]')){
   const key=field.dataset.matrixMatch;
   if(!entries.has(key))entries.set(key,{});
   entries.get(key)[field.dataset.matrixPlayer]=field.value.trim();
  }
  let transition=null;
  await change(t=>{
   const active=PoolEngine.active(t),index=t.stages.indexOf(active);
   if(index<t.stages.length-1)throw Error('This stage has already progressed. Results cannot be edited after the next stage begins.');
   const pool=(active.pools?.find(p=>p.id===poolId))||(active.id===poolId?active:null);
   if(!pool)throw Error('Pool no longer exists.');
   for(const m of pool.matches){
    if(pool.format==='knockout')continue;
    const e=entries.get(m.id);if(!e)continue;
    const av=e[m.a]??'',bv=e[m.b]??'';
    if(av===''&&bv===''){Object.assign(m,{scoreA:null,scoreB:null,winner:null});continue;}
    if(av===''||bv==='')throw Error('Enter both scores for '+playerName(t,m.a)+' vs '+playerName(t,m.b)+'.');
    const a=Number(av),b=Number(bv),winner=scoreWinner(t,m,a,b);
    Object.assign(m,{scoreA:a,scoreB:b,winner});
   }
   transition=autoAdvancePlannedStage(t);
  });
  if(transition){currentTab=transition.success?'matches':'stages';await renderTournament();notice(transition.message);}
  else notice('Results saved for '+(root.querySelector('h3')?.textContent||'pool')+'.');
 }catch(err){notice('Could not save pool results: '+err.message);alert('Could not save pool results: '+err.message);}
 finally{if(button&&document.contains(button))button.disabled=false;}
}
// Inline matrices, one independent save action for each pool.
document.getElementById('poolMatrices')?.addEventListener('input',e=>{
 const input=e.target.closest('[data-matrix-match]');if(input)void autoCompleteMatchCell(input,input.closest('.pool-matrix-card'));
});
document.getElementById('poolMatrices')?.addEventListener('click',e=>{
 const series=e.target.closest('[data-score]');if(series){void openScore(series.dataset.score);return;}
 const multipot=e.target.closest('[data-save-multipot]');if(multipot){void saveMultiPotTable(multipot);return;}
 const beer=e.target.closest('[data-save-beer]');
 if(beer){void saveBeerPotMatrix(beer.dataset.saveBeer,beer.closest('.pool-matrix-card'));return;}
 const button=e.target.closest('[data-save-pool]');if(!button)return;
 const card=button.closest('.pool-matrix-card');void savePoolMatrix(button.dataset.savePool,card);
});
function matrixOrBeerRender(t,poolId){
 const st=PoolEngine.active(t),pools=st.pools?.length?st.pools:[st],index=pools.findIndex(p=>p.id===poolId);
 const p=pools[index];if(!p)return '';
 if(p.format==='multipot')return '<tbody><tr><td>Use the Multi Pot placement tables on the Matches page.</td></tr></tbody>';
 if(p.format==='beerpot'){
  const tmp=document.createElement('div');tmp.innerHTML=beerPotPlacementTable(t,st,p,index);
  return tmp.querySelector('table')?.innerHTML||'';
 }
 return matrixRender(t,poolId);
}
// Keep the pop-up matrix as an alternative view and use the exact same validation.
const matrixDlg=document.getElementById('matrixDialog');
document.getElementById('openMatrixBtn')?.addEventListener('click',async()=>{
 const t=await get(currentId);if(!t)return;
 const st=PoolEngine.active(t),selector=document.getElementById('matrixPoolSelector');
 document.getElementById('matrixTitle').textContent=st.name;
 selector.hidden=!(st.pools?.length>1);
 selector.innerHTML=(st.pools?.length?st.pools:[st]).map(p=>`<option value="${safe(p.id)}">${safe(p.name)}</option>`).join('');
 document.getElementById('matrixTable').innerHTML=matrixOrBeerRender(t,selector.value);
 matrixDlg.showModal();
});
document.getElementById('matrixPoolSelector')?.addEventListener('change',async e=>{
 const t=await get(currentId);if(t)document.getElementById('matrixTable').innerHTML=matrixOrBeerRender(t,e.target.value);
});
for(const btnId of ['closeMatrixBtn','closeMatrixTop'])document.getElementById(btnId)?.addEventListener('click',()=>matrixDlg.close());
document.getElementById('matrixTable')?.addEventListener('click',e=>{const b=e.target.closest('[data-score]');if(b){matrixDlg.close();void openScore(b.dataset.score);}});
document.getElementById('matrixTable')?.addEventListener('input',e=>{
 const input=e.target.closest('[data-matrix-match]');if(input)void autoCompleteMatchCell(input,document.getElementById('matrixTable'));
});
document.getElementById('saveMatrixBtn')?.addEventListener('click',async()=>{
 const selector=document.getElementById('matrixPoolSelector'),table=document.getElementById('matrixTable');
 const wrap=document.createElement('div');wrap.append(table.cloneNode(true));
 const live=await get(currentId),scope=PoolEngine.active(live),pool=scope.pools?.find(p=>p.id===selector.value)||(scope.id===selector.value?scope:null);
 if(pool?.format==='beerpot'){await saveBeerPotMatrix(selector.value,wrap);matrixDlg.close();return;}
 if(pool?.format==='knockout'){matrixDlg.close();notice('Edit Best Of game scores by clicking a match or its cell in the pool matrix.');return;}
 // Save the popup's inputs using the same routine as the inline pool card.
 const button=document.createElement('button');button.dataset.savePool=selector.value;wrap.append(button);
 await savePoolMatrix(selector.value,wrap);
 matrixDlg.close();
});
// Offer the same predictable score completion in individual match entry.
document.getElementById('scoreFields')?.addEventListener('input',async e=>{
 const seriesInput=e.target.closest('input[data-series-a],input[data-series-b]');
 if(seriesInput){
  const t=await get(currentId);if(!t)return;
  const m=t.matches.find(m=>m.id===document.getElementById('scoreForm').elements.matchId.value);if(!m)return;
  const side=seriesInput.dataset.seriesA!==undefined?'a':'b',index=seriesInput.dataset.seriesA??seriesInput.dataset.seriesB;
  const opposite=document.querySelector(`#scoreFields [data-series-${side==='a'?'b':'a'}=\"${index}\"]`);
  const ownId=side==='a'?m.a:m.b,otherId=side==='a'?m.b:m.a;
  if(opposite?.value.trim()===''&&classifyEnteredScore(t,ownId,seriesInput.value.trim())==='loser')opposite.value=String(winningTarget(t,otherId));
  return;
 }
 const input=e.target.closest('input[name^="score"]');if(!input)return;
 const t=await get(currentId);if(!t||!document.contains(input))return;
 const m=t.matches.find(m=>m.id===document.getElementById('scoreForm').elements.matchId.value);if(!m)return;
 const index=input.name==='score0'?0:1,ownId=index===0?m.a:m.b,otherId=index===0?m.b:m.a;
 const opposite=document.getElementById('scoreForm').elements['score'+(1-index)];
 if(opposite.value.trim()===''&&classifyEnteredScore(t,ownId,input.value.trim())==='loser')opposite.value=String(winningTarget(t,otherId));
});

// The offline visualization always renders from the same IndexedDB tournament record.
document.getElementById('vizRefresh')?.addEventListener('click',()=>renderTournament());
document.getElementById('offlineVisualization')?.addEventListener('click', async event=>{
 const button=event.target.closest('[data-viz-action]');if(!button||!currentId)return;
 const action=button.dataset.vizAction,stageId=button.dataset.vizStage,poolId=button.dataset.vizPool;
 try{
  const t=await get(currentId),stage=t?.stages.find(s=>s.id===stageId);
  if(!stage){notice('This stage is planned but has not started yet.');return;}
  await change(record=>PoolEngine.select(record,stageId));
  if(action==='matches'){
   currentTab='matches';await renderTournament();
   const target=[...document.querySelectorAll('#poolMatrices [data-matrix-pool]')].find(x=>x.dataset.matrixPool===poolId);
   (target||document.getElementById('matchesTab'))?.scrollIntoView({behavior:'smooth',block:'start'});
  }else if(action==='routing'){
   currentTab='stages';await renderTournament();
   document.getElementById('stagesList')?.scrollIntoView({behavior:'smooth',block:'start'});
  }else if(action==='stage'){
   // View Stage must navigate to its stage editor; merely repainting the
   // visualization looked like a button that did nothing.
   currentTab='stages';
   await renderTournament();
   document.getElementById('stagesTab')?.scrollIntoView({behavior:'smooth',block:'start'});
  }else{
   notice('Unknown visualization action.');
  }
 }catch(error){notice(error.message||String(error));}
});
