/* Self-contained local tournament stage engine. No network or PoolApi calls. */
'use strict';
const PoolEngine=(()=>{
 const uuid=()=>crypto.randomUUID?.()||'s'+Date.now()+Math.random().toString(36).slice(2);
 const pair=(ids,round=1)=>{const a=[];for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)a.push({id:uuid(),a:ids[i],b:ids[j],scoreA:null,scoreB:null,winner:null,round});return a;};
 const match=(a,b,round)=>({id:uuid(),a,b,...(round==null?{}:{round}),scoreA:null,scoreB:null,winner:null});
 // Multi Pot rounds use a circle schedule; Round Robin games have no rounds.
 function multiPotMatches(ids,roundLimit){const slots=[...ids];if(slots.length%2)slots.push(null);const cycle=slots.length-1, all=[];let positions=[...slots];for(let round=1;round<=roundLimit;round++){for(let i=0;i<positions.length/2;i++){const a=positions[i],b=positions[positions.length-1-i];if(a&&b)all.push(match(a,b,round));}positions=[positions[0],positions[positions.length-1],...positions.slice(1,-1)];}return all;}
 const supported=['roundrobin','swiss','knockout','beerpot','multipot'];
 function stage(name,format,ids,count=3){if(!supported.includes(format))throw Error('Unsupported stage format.');if(ids.length<2)throw Error('At least two players required.');const usesRounds=['swiss','multipot'].includes(format);const s={id:uuid(),name,format,players:[...ids],matches:[],qualifiers:Math.max(1,Number(count)||2),byes:[],placements:[]};if(usesRounds){s.round=1;s.roundLimit=Math.max(1,Number(count)||3);}if(format==='roundrobin')s.matches=pair(ids).map(({round,...m})=>m);if(format==='multipot'){s.matches=[];s.multiPotTables=[];s.multiPotSize=4;s.multiPotPointOrder='descending';multiPotCreateRound(s);}if(format==='swiss')appendSwiss(s);if(format==='knockout'){s.bracketStep=1;appendKnockout(s,ids);}return s;}
 function migrate(t){if(!Array.isArray(t.stages)||!t.stages.length){const s={id:uuid(),name:'Stage 1',format:'roundrobin',players:t.players.map(p=>p.id),matches:t.matches||[],round:1,roundLimit:3,qualifiers:2,byes:[],placements:[]};t.stages=[s];t.activeStageId=s.id;}for(const s of t.stages){s.matches??=[];s.byes??=[];s.placements??=[];if(['swiss','multipot'].includes(s.format)){s.round??=1;s.roundLimit??=3;}else if(s.format==='knockout'){s.bracketStep??=s.round??1;for(const m of s.matches){m.bracketStep??=m.round??1;m.bestOf??=s.bestOf||1;m.games??=[];delete m.round;}delete s.round;delete s.roundLimit;}else {delete s.round;delete s.roundLimit;for(const m of s.matches)delete m.round;}s.qualifiers??=2;}if(!t.stages.some(s=>s.id===t.activeStageId))t.activeStageId=t.stages[0].id;for(const s of t.stages)s.direction=t.direction;t.matches=active(t).matches;return t;}
 function active(t){return t.stages?.find(s=>s.id===t.activeStageId)||t.stages?.[0];}
 function select(t,id){if(!t.stages.some(s=>s.id===id))throw Error('Unknown stage.');t.activeStageId=id;t.matches=active(t).matches;}
 function results(s){if(s.format==='multipot'&&Array.isArray(s.multiPotTables))return multiPotResults(s);let rows=s.players.map((id,i)=>({id,seed:i+1,played:0,wins:0,losses:0,margin:0,place:null}));const map=new Map(rows.map(r=>[r.id,r]));for(const m of s.matches){if(!m.winner&&!m.draw)continue;const a=map.get(m.a),b=map.get(m.b);if(!a||!b)continue;a.played++;b.played++;if(m.draw){a.draws=(a.draws||0)+1;b.draws=(b.draws||0)+1;continue;}map.get(m.winner).wins++;map.get(m.winner===m.a?m.b:m.a).losses++;const d=s.direction==='down'?Number(m.scoreB)-Number(m.scoreA):Number(m.scoreA)-Number(m.scoreB);a.margin+=d;b.margin-=d;}for(const r of rows)r.points=r.wins*3+(r.draws||0);rows.sort((a,b)=>s.resultMode==='outcome'?(b.points-a.points||b.wins-a.wins||a.seed-b.seed):(b.wins-a.wins||b.margin-a.margin||a.seed-b.seed));rows.forEach((r,i)=>r.place=i+1);if(s.placements.length){rows.sort((a,b)=>{const ia=s.placements.indexOf(a.id),ib=s.placements.indexOf(b.id);return (ia<0?1e6:ia)-(ib<0?1e6:ib)||a.seed-b.seed;});rows.forEach((r,i)=>r.place=i+1);}return rows;}
 function appendSwiss(s){if(s.format!=='swiss')throw Error('Not Swiss.');if(s.round>1&&s.matches.some(m=>m.round===s.round-1&&!m.winner&&!m.draw))throw Error('Complete the previous round first.');if(s.round> s.roundLimit)throw Error('Configured Swiss round limit reached.');const ids=(s.round===1?[...s.players]:results(s).map(r=>r.id));const used=new Set(s.matches.map(m=>[m.a,m.b].sort().join('|')));const paired=new Set();const remaining=[...ids];let byes=[];if(remaining.length%2){const id=[...remaining].reverse().find(x=>!s.byes.includes(x))||remaining[remaining.length-1];remaining.splice(remaining.indexOf(id),1);byes=[id];s.byes.push(id);}const created=[];while(remaining.length){const a=remaining.shift();let j=remaining.findIndex(b=>!used.has([a,b].sort().join('|')));if(j<0)j=0;const b=remaining.splice(j,1)[0];created.push(match(a,b,s.round));}s.matches.push(...created);s.round++;return {matches:created,byes};}
 function appendKnockout(s,ids){if(ids.length<2)throw Error('Need two players for knockout round.');const step=s.bracketStep||1;const created=[];const byes=[];for(let i=0;i<ids.length;i+=2){if(ids[i+1])created.push({...match(ids[i],ids[i+1]),bracketStep:step,bestOf:s.bestOf||1,games:[]});else byes.push(ids[i]);}s.matches.push(...created);s.byes=byes;s.bracketStep=step+1;return created;}
 function advanceKnockout(s){if(s.format!=='knockout')throw Error('Not knockout.');const last=s.bracketStep-1;const list=s.matches.filter(m=>m.bracketStep===last);if(list.some(m=>!m.winner))throw Error('Complete all matches in the current knockout round.');const winners=[...list.map(m=>m.winner),...s.byes];if(winners.length<=1)throw Error('Knockout stage is complete.');appendKnockout(s,winners);return winners;}
 function ready(s){if(s.format==='multipot'&&Array.isArray(s.multiPotTables))return multiPotReady(s);if(s.format==='beerpot')return s.placements.length===s.players.length;if(s.format==='swiss')return s.round>s.roundLimit&&s.matches.every(m=>m.winner||m.draw);if(s.format==='knockout'){const r=s.bracketStep-1,ms=s.matches.filter(m=>m.bracketStep===r);return ms.length===1&&ms[0].winner&&!s.byes.length;}return s.matches.every(m=>m.winner||m.draw);}
 function ranking(s){if(s.format==='multipot'&&Array.isArray(s.multiPotTables))return multiPotResults(s).map(r=>r.id);if(s.format==='knockout'){const last=s.matches.filter(m=>m.bracketStep===s.bracketStep-1);if(last.length===1&&last[0].winner){const winner=last[0].winner,runner=last[0].a===winner?last[0].b:last[0].a;const rest=results(s).map(r=>r.id).filter(id=>id!==winner&&id!==runner);return [winner,runner,...rest];}}return results(s).map(r=>r.id);}
 function createNext(t,name,format,count){const prev=active(t);if(!ready(prev))throw Error('Finish this stage before advancing players.');if(prev.format!=='beerpot'&&['roundrobin','multipot','swiss'].includes(prev.format)){const rows=results(prev),cut=Math.min(count,rows.length);if(cut<rows.length&&((prev.resultMode==='outcome'&&rows[cut-1].points===rows[cut].points)||(prev.resultMode!=='outcome'&&rows[cut-1].wins===rows[cut].wins&&rows[cut-1].margin===rows[cut].margin)))throw Error('A tie at the advancement cutoff needs to be resolved before proceeding.');}if(!Number.isInteger(count)||count<2||count>prev.players.length)throw Error('Invalid number of advancing players.');const ids=ranking(prev).slice(0,count);const next=stage(name,format,ids,3);next.direction=t.direction;t.stages.push(next);select(t,next.id);return next;}
 function setPlacement(s,ids){if(s.format!=='beerpot')throw Error('Placements are only manually set for Beer Pot.');if(ids.length!==s.players.length||new Set(ids).size!==ids.length||ids.some(x=>!s.players.includes(x)))throw Error('Each participant must appear exactly once.');s.placements=[...ids];}

 // Multi-pool stage representation: independent results and qualifying routes.
 function createMultiStage(name,configs,ids,direction){
  if(!Array.isArray(configs)||!configs.length)throw Error('A stage needs at least one pool.');
  if(configs.reduce((sum,c)=>sum+Number(c.size),0)!==ids.length)throw Error('The pool sizes do not match the incoming players.');
  const pools=[];let offset=0;
  for(let i=0;i<configs.length;i++){
   const c=configs[i],participants=ids.slice(offset,offset+c.size);offset+=c.size;
   if(participants.length<2)throw Error('Each pool must contain at least two players.');
   if(!Number.isInteger(c.advance)||c.advance<0||c.advance>participants.length)throw Error('Invalid advance count in pool '+(i+1));
   const pool=stage(c.name||'Pool '+(i+1),c.format,participants,['swiss','multipot'].includes(c.format)?Math.max(1,c.rounds||3):c.advance||2);if(c.format==='multipot'){pool.multiPotSize=Math.min(12,Math.max(3,Number(c.tableSize)||4));pool.multiPotPointOrder=c.pointOrder==='ascending'?'ascending':'descending';if(c.pointTables)pool.multiPotPointTables=structuredClone(c.pointTables);pool.multiPotSchedule=c.scheduleMode==='balanced'?'balanced':'rounds';pool.multiPotTables=[];if(pool.multiPotSchedule==='balanced')multiPotCreateBalancedSchedule(pool);else multiPotCreateRound(pool);}
   pool.bestOf=c.format==='knockout'?(Number(c.bestOf)||1):1; if(c.format==='knockout')for(const m of pool.matches){m.bestOf=pool.bestOf;m.games??=[];}pool.advanceCount=c.advance;pool.multiPotCutoffPlace=Array.isArray(c.routes)?Math.max(0,...c.routes.map((v,i)=>v==='eliminated'?0:i+1)):c.advance;pool.direction=direction;pool.selectedAdvancers=null;
   pools.push(pool);
  }
  const out={id:uuid(),name,format:pools.length===1?pools[0].format:'mixed',players:[...ids],pools,matches:[],qualifiers:pools.reduce((n,x)=>n+x.advanceCount,0),direction,byes:[],placements:[]};
  syncMulti(out);return out;
 }
 function syncMulti(s){if(s.pools?.length){s.matches=s.pools.flatMap(p=>p.matches);s.players=s.pools.flatMap(p=>p.players);s.qualifiers=s.pools.reduce((n,p)=>n+p.advanceCount,0);}return s;}
 function migrateMulti(t){
  migrate(t);
  for(const s of t.stages){s.resultMode=t.resultMode||'score';if(s.pools?.length){for(const p of s.pools){p.resultMode=t.resultMode||'score';p.advanceCount??=Math.min(p.players.length,2);p.selectedAdvancers??=null;p.direction=t.direction;p.matches??=[];
    if(p.format==='knockout'){p.bestOf??=1;p.bracketStep??=p.round??1;for(const m of p.matches){m.bracketStep??=m.round??1;m.bestOf??=p.bestOf;m.games??=[];delete m.round;}delete p.round;delete p.roundLimit;}
    else if(p.format==='roundrobin'||p.format==='beerpot'){delete p.round;delete p.roundLimit;for(const m of p.matches)delete m.round;}
    else if(['swiss','multipot'].includes(p.format)){p.round??=1;p.roundLimit??=3;if(p.format==='multipot'){p.multiPotSize??=4;p.multiPotPointOrder??='descending';p.multiPotSchedule??='rounds';if(!Array.isArray(p.multiPotTables)&&p.matches.every(m=>!m.winner)){p.matches=[];p.multiPotTables=[];multiPotCreateRound(p);}p.multiPotLegacy= !Array.isArray(p.multiPotTables);}}}syncMulti(s);}}
  t.matches=active(t).matches;return t;
 }
 function readyMulti(s){return s.pools?.length?s.pools.every(p=>ready(p)):ready(s);}
 function rankingMulti(s){if(!s.pools?.length)return ranking(s);return s.pools.flatMap(p=>ranking(p));}
 function resultsMulti(s){if(!s.pools?.length)return results(s);return s.pools.flatMap(p=>results(p).map(r=>({...r,poolId:p.id,poolName:p.name})));}
 // A Win/Loss/Draw result is ranked first by points, then wins. A seeded
 // ordering is only a display fallback, not a way to resolve a qualifying tie.
 function tiedInStandings(a,b,resultMode){
  return resultMode==='outcome'
   ? a.points===b.points&&a.wins===b.wins
   : a.wins===b.wins&&a.margin===b.margin;
 }
 function selectedFromPool(p){
  const ids=p.selectedAdvancers;
  if(Array.isArray(ids)){
   if(ids.length!==p.advanceCount||new Set(ids).size!==ids.length||ids.some(x=>!p.players.includes(x)))throw Error('Invalid selected qualifiers in '+p.name);
   return ids;
  }
  const ranks=ranking(p);
  if(p.advanceCount>0&&p.advanceCount<ranks.length&&['swiss','roundrobin','multipot'].includes(p.format)){
   const rows=results(p),a=rows[p.advanceCount-1],b=rows[p.advanceCount];
   if(tiedInStandings(a,b,p.resultMode))throw Error('A tie at the qualification boundary in '+p.name+' must be resolved.');
  }
  return ranks.slice(0,p.advanceCount);
 }
 function qualified(s){if(!readyMulti(s))throw Error('Finish every pool in this stage before advancing.');return s.pools?.length?s.pools.flatMap(p=>selectedFromPool(p)):ranking(s).slice(0,s.qualifiers);}
 function chooseQualifiers(s,poolId,ids){
  const p=s.pools?.find(p=>p.id===poolId);
  if(!p)throw Error('Pool not found.');
  if(!ready(p))throw Error('Finish matches in '+p.name+' first.');
  if(ids.length!==p.advanceCount||new Set(ids).size!==ids.length||ids.some(x=>!p.players.includes(x)))throw Error('Select exactly '+p.advanceCount+' players from '+p.name+'.');
  p.selectedAdvancers=[...ids];
 }
 function createNextMulti(t,name,format,count,configs){
  const prev=active(t);
  if(!prev.pools?.length&&!configs)return createNext(t,name,format,count);
  const selected=prev.pools?.length?qualified(prev):ranking(prev).slice(0,count);
  if(!readyMulti(prev))throw Error('Finish the previous stage first.');
  if(selected.length<2)throw Error('At least two players must advance to create another stage.');
  let next;
  if(configs?.length)next=createMultiStage(name,configs,selected,t.direction);
  else next=createMultiStage(name,[{name:'Pool 1',format,size:selected.length,advance:Math.min(count,selected.length)}],selected,t.direction);
  next.resultMode=t.resultMode||'score';for(const p of next.pools||[])p.resultMode=next.resultMode;t.stages.push(next);select(t,next.id);t.matches=next.matches;return next;
 }
 function appendSwissMulti(s){if(!s.pools?.length)return appendSwiss(s);for(const p of s.pools.filter(p=>p.format==='swiss')){if(p.round<=p.roundLimit)appendSwiss(p);}syncMulti(s);}
 function advanceKnockoutMulti(s){if(!s.pools?.length)return advanceKnockout(s);for(const p of s.pools.filter(p=>p.format==='knockout'))if(!ready(p))advanceKnockout(p);syncMulti(s);}
 function setPlacementMulti(s,ids,poolId){if(!s.pools?.length)return setPlacement(s,ids);const p=s.pools.find(p=>p.id===poolId);if(!p)throw Error('Pool not found.');setPlacement(p,ids);syncMulti(s);}
 // Multi Pot: one multi-player placement result per table, not a pairwise score.
 function multiPotSizes(n,preferred){const groups=Math.min(Math.max(1,Math.floor(n/3)),Math.max(1,Math.floor(n/preferred+0.5)));return Array.from({length:groups},(_,i)=>Math.floor(n/groups)+(i<n%groups?1:0));}
 const multiPotPairKey=(a,b)=>[a,b].sort().join('|');
 // In balanced mode, 'rounds' means appearances per player, not disjoint table rounds.
 // Find a near-target partition of all n*rounds appearances into full tables.
 function multiPotBalancedSizes(n,preferred,appearances){
  const total=n*appearances, target=Math.min(n,Math.max(3,preferred));
  const candidates=[...new Set([target,target+1,target-1,target+2,target-2].filter(v=>v>=3&&v<=12&&v<=n))];
  // Prefer one-size-bigger tables to repeated undersized tables.
  const best=Array(total+1).fill(null);best[0]={cost:0,sizes:[]};
  for(let seats=1;seats<=total;seats++)for(const size of candidates){
   const earlier=best[seats-size];if(!earlier)continue;
   const cost=earlier.cost+Math.abs(size-target)*10+(size<target?3:0)+0.01;
   if(!best[seats]||cost<best[seats].cost)best[seats]={cost,sizes:[...earlier.sizes,size]};
  }
  if(!best[total])throw Error('Cannot create full Multi Pot tables for this player count and table size.');
  // Large tables first eases the final seating constraints, without fixing player order.
  return best[total].sizes.sort((a,b)=>b-a);
 }
 function multiPotCreateBalancedSchedule(p){
  if(!Array.isArray(p.multiPotTables)||p.multiPotTables.some(t=>t.places?.length))throw Error('Reset this Multi Pot pool before changing its schedule.');
  const ids=p.players, rounds=p.roundLimit, sizes=multiPotBalancedSizes(ids.length,p.multiPotSize||4,rounds);
  if(sizes.length<rounds)throw Error('Not enough tables for everyone to play the requested games.');
  const tries=Math.min(300,Math.max(40,Math.floor(6000/(sizes.length+1))));
  let best=null,lowest=Infinity;
  for(let attempt=0;attempt<tries;attempt++){
   const remain=new Map(ids.map(id=>[id,rounds])),seen=new Map(),assign=[];let penalty=0,valid=true;
   for(let ti=0;ti<sizes.length;ti++){
    const needed=sizes[ti],after=sizes.length-ti-1;
    const mandatory=ids.filter(id=>remain.get(id)>after);
    if(mandatory.length>needed){valid=false;break;}
    const chosen=[...mandatory];
    while(chosen.length<needed){
     const choices=ids.filter(id=>remain.get(id)>0&&!chosen.includes(id));
     if(!choices.length){valid=false;break;}
     choices.sort((a,b)=>{
      const weight=id=>-remain.get(id)*80+chosen.reduce((acc,pid)=>acc+(seen.get(multiPotPairKey(id,pid))||0)*35,0);
      return weight(a)-weight(b)+(Math.random()-.5)*35;
     });
     chosen.push(choices[0]);
    }
    if(!valid)break;
    for(let i=0;i<chosen.length;i++)for(let j=i+1;j<chosen.length;j++){
     const key=multiPotPairKey(chosen[i],chosen[j]),old=seen.get(key)||0;
     penalty+=old*old+old;seen.set(key,old+1);
    }
    for(const pid of chosen)remain.set(pid,remain.get(pid)-1);
    if(ids.some(pid=>remain.get(pid)>after)){valid=false;break;}
    assign.push(chosen);
   }
   if(!valid||ids.some(id=>remain.get(id)!==0))continue;
   if(penalty<lowest){lowest=penalty;best=assign;}
   if(penalty===0)break;
  }
  if(!best)throw Error('Unable to build a balanced schedule. Try another table size or game count.');
  p.multiPotTables=best.map((players,i)=>({id:uuid(),round:i+1,players,places:[]}));
  p.round=1;
 }

 function multiPotCreateRound(p){
  if(!Array.isArray(p.multiPotTables))throw Error('Legacy Multi Pot scores require a reset before using table-based results. Export a backup first.');
  const next=1+Math.max(0,...p.multiPotTables.map(t=>t.round));
  if(next>p.roundLimit)return;
  const sizes=multiPotSizes(p.players.length,p.multiPotSize||4),prior=new Map();
  for(const tb of p.multiPotTables){for(let i=0;i<tb.players.length;i++)for(let j=i+1;j<tb.players.length;j++){const key=multiPotPairKey(tb.players[i],tb.players[j]);prior.set(key,(prior.get(key)||0)+1);}}
  let best=null,bestCost=Infinity;
  for(let trial=0;trial<Math.min(150,p.players.length*12);trial++){
   const order=[...p.players];if(trial>0)for(let k=order.length-1;k>0;k--){const j=Math.floor(Math.random()*(k+1));[order[k],order[j]]=[order[j],order[k]];}
   let at=0,cost=0;
   for(const size of sizes){const group=order.slice(at,at+size);at+=size;for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++){const seen=prior.get(multiPotPairKey(group[i],group[j]))||0;cost+=seen*seen;}}
   if(cost<bestCost){bestCost=cost;best=order;}if(cost===0)break;
  }
  let offset=0;
  for(const size of sizes){p.multiPotTables.push({id:uuid(),round:next,players:best.slice(offset,offset+size),places:[]});offset+=size;}
  p.round=next;
 }
 function multiPotCompleteTable(table){return table.places.length===table.players.length&&new Set(table.places).size===table.players.length&&table.places.every(id=>table.players.includes(id));}
 // Point awards are per table size: {"3":[5,3,2],"4":[5,3,2,1],"5":[5,3,2,1,0]}.
 // Previously saved tournaments without these settings retain their original N-to-1 / 1-to-N rule.
 function multiPotPointsForPlace(pool,tableSize,index){
  const values=pool.multiPotPointTables?.[String(tableSize)];
  if(Array.isArray(values)&&values.length===tableSize&&values.every(x=>Number.isFinite(x)))return values[index];
  return pool.multiPotPointOrder==='ascending'?index+1:tableSize-index;
 }
 function multiPotResults(p){
  const totals=new Map(p.players.map((id,i)=>[id,{id,seed:i+1,played:0,wins:0,losses:0,margin:0,points:0,place:0}]));
  for(const tb of p.multiPotTables){if(!multiPotCompleteTable(tb))continue;tb.places.forEach((pid,i)=>{const r=totals.get(pid);r.played++;r.points+=multiPotPointsForPlace(p,tb.players.length,i);});}
  const rows=[...totals.values()];rows.forEach(x=>x.wins=x.points);
  const high=p.multiPotPointOrder!=='ascending';rows.sort((a,b)=>(high?b.points-a.points:a.points-b.points)||a.seed-b.seed);
  if(p.multiPotPlayoff&&p.multiPotPlayoff.players.length&&multiPotCompleteTable(p.multiPotPlayoff)){
   const ranks=new Map(p.multiPotPlayoff.places.map((id,i)=>[id,i]));
   rows.sort((a,b)=>(high?b.points-a.points:a.points-b.points)||((ranks.get(a.id)??10000)-(ranks.get(b.id)??10000))||a.seed-b.seed);
  }
  rows.forEach((x,i)=>x.place=i+1);return rows;
 }
 function multiPotCutoff(p){
  const rows=multiPotResults(p),n=p.multiPotCutoffPlace??p.advanceCount??p.qualifiers??0;
  if(!n||n>=rows.length)return null;
  const score=rows[n-1].points;if(score!==rows[n].points)return null;
  const group=rows.filter(r=>r.points===score).map(r=>r.id),above=rows.filter(r=>p.multiPotPointOrder==='ascending'?r.points<score:r.points>score).length;
  return {players:group,needed:n-above};
 }
 function multiPotReady(p){
  if(!p.multiPotTables.length)return false;
  const max=Math.max(...p.multiPotTables.map(t=>t.round));
  if((p.multiPotSchedule==='balanced'?p.multiPotTables.some(t=>!multiPotCompleteTable(t)):max!==p.roundLimit||p.multiPotTables.some(t=>!multiPotCompleteTable(t))))return false;
  const cutoff=multiPotCutoff(p);
  return !cutoff||!!p.multiPotPlayoff&&multiPotCompleteTable(p.multiPotPlayoff)&&p.multiPotPlayoff.players.length===cutoff.players.length&&cutoff.players.every(id=>p.multiPotPlayoff.players.includes(id));
 }
 function multiPotSaveTable(p,tableId,places){
  if(p.format!=='multipot'||!Array.isArray(p.multiPotTables))throw Error('Not a new-style Multi Pot pool. Reset legacy Multi Pot after backing up.');
  const table=p.multiPotTables.find(x=>x.id===tableId);if(!table)throw Error('Multi Pot table not found.');
  if(places.length!==table.players.length||new Set(places).size!==places.length||places.some(id=>!table.players.includes(id)))throw Error('Select every player exactly once for this table.');
  if(p.multiPotSchedule!=='balanced'&&p.multiPotTables.some(x=>x.round>table.round))throw Error('Earlier rounds cannot be changed after later rounds start. Reset this pool to change them.');
  table.places=[...places];p.multiPotPlayoff=null;p.routeOverrides=null;
  if(p.multiPotSchedule!=='balanced'&&p.multiPotTables.filter(x=>x.round===table.round).every(multiPotCompleteTable)&&table.round<p.roundLimit)multiPotCreateRound(p);
  return multiPotCutoff(p);
 }
 function multiPotSavePlayoff(p,places){
  if(p.multiPotTables.some(t=>!multiPotCompleteTable(t))||(p.multiPotSchedule!=='balanced'&&Math.max(...p.multiPotTables.map(x=>x.round))<p.roundLimit))throw Error('Complete every Multi Pot round first.');
  const cut=multiPotCutoff(p);if(!cut)throw Error('No qualification-cutoff tie requires a playoff.');
  if(places.length!==cut.players.length||new Set(places).size!==places.length||places.some(x=>!cut.players.includes(x)))throw Error('Each tied player must have a unique playoff placing.');
  p.multiPotPlayoff={players:[...cut.players],places:[...places]};
 }
 return {stage,createMultiStage,syncMulti,tiedInStandings,migrate:migrateMulti,active,select,results:resultsMulti,appendSwiss:appendSwissMulti,advanceKnockout:advanceKnockoutMulti,ready:readyMulti,ranking:rankingMulti,qualified,chooseQualifiers,createNext:createNextMulti,setPlacement:setPlacementMulti,supported,multiPotSaveTable,multiPotSavePlayoff,multiPotCutoff,multiPotCompleteTable,multiPotCreateRound,multiPotCreateBalancedSchedule,multiPotBalancedSizes};
})();
