/* Pool offline v21: read-only overview backed by the same saved tournament data. */
'use strict';
function renderPoolVisualization(t){
 const host=document.getElementById('offlineVisualization');if(!host||!t)return;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const names=new Map((t.players||[]).map(p=>[p.id,p.name]));
 const name=id=>esc(names.get(id)||'Player');
 const plans=t.stagePlans?.length?t.stagePlans:t.stages.map(s=>({name:s.name,pools:(s.pools?.length?s.pools:[s]).map(p=>({name:p.name,format:p.format,size:p.players.length,routes:null})),wildcards:[]}));
 const actualByPlan=new Map(t.stages.map((s,i)=>[Number.isInteger(s.planIndex)?s.planIndex:i,s]));
 const current=t.activeStageId;
 const fmt={roundrobin:'Round Robin',beerpot:'Beer Pot',multipot:'Multi Pot',swiss:'Swiss',knockout:'Knockout'};
 const destination=(route)=>route==='eliminated'?'Eliminated':plans[Number(route)]?.name||'Stage '+(Number(route)+1);
 function placeName(n,final){return final?(n===1?'Winner':n===2?'Second place':n===3?'Third place':`Place ${n}`):`${n}.`}
 function poolHtml(p,planPool,stage,stageIndex,poolIndex){
  const ready=!!p&&PoolEngine.ready(p),people=p?.players||[],total=people.length||Number(planPool?.size)||0;
  const matches=p?.matches||[],done=matches.filter(m=>m.winner||m.draw).length;
  const multi=Array.isArray(p?.multiPotTables)?p.multiPotTables:null;
  const tables=multi?.length||0,completed=multi?.filter(x=>PoolEngine.multiPotCompleteTable(x)).length||0;
  const stat=p?.format==='beerpot'?(ready?'Placements saved':'Awaiting placements'):multi?`${completed}/${tables} tables completed`:p?.format==='swiss'?`${done}/${matches.length} matches · Round ${Math.min(p.round||1,p.roundLimit||1)}/${p.roundLimit||1}`:`${done}/${matches.length} matches`;
  const routes=planPool?.routes||null;
  const isFinal=stageIndex===plans.length-1;
  const ranked=ready?PoolEngine.ranking(p):people;
  const rows=ranked.map((id,i)=>{
    const route=p?.routeOverrides?.[id]??routes?.[i];
    const reserved=stage?.wildcardSelections&&Object.values(stage.wildcardSelections).includes(id);
    const state=reserved?'wildcard':(ready?(route==='eliminated'?'eliminated':routes?'progress':'placed'):'pending');
    const label=reserved?'Wildcard to later stage':isFinal&&ready?placeName(i+1,true):ready&&routes?destination(route):'Not decided';
    return `<div class="viz-player ${state}"><span class="viz-player-rank">${i+1}</span><span class="viz-player-name">${name(id)}</span><span class="viz-player-dest">${esc(label)}</span></div>`;
  }).join('');
  const routesPreview=!p&&Array.isArray(routes)?`<div class="viz-route-summary">${routes.filter(x=>x!=='eliminated').length} advance · ${routes.filter(x=>x==='eliminated').length} eliminated</div>`:'';
  const lastMatches=matches.slice(0,7).map(m=>`<div class="viz-match"><span>${esc(planPool?.name||p?.name||"Pool")} · ${esc(stage?.name||plans[stageIndex]?.name||"Stage "+(stageIndex+1))}: ${name(m.a)} – ${name(m.b)}</span><span>${m.draw?'Draw':m.winner?(t.resultMode==='outcome'?name(m.winner)+' wins':`${m.scoreA} : ${m.scoreB}`):'Pending'}</span></div>`).join('');
  const tableSummary=multi?`<div class="viz-match">${multi.length} tables · ${p.roundLimit||1} rounds</div>`:'';
  const btn=p?`<div class="viz-pool-actions"><button type="button" data-viz-action="matches" data-viz-stage="${esc(stage.id)}" data-viz-pool="${esc(p.id)}">Results</button><button type="button" data-viz-action="routing" data-viz-stage="${esc(stage.id)}" data-viz-pool="${esc(p.id)}">Players & routes</button></div>`:'';
  return `<article class="viz-pool ${ready?'viz-pool-ready':''}"><div class="viz-pool-top"><div><div class="viz-small-heading">POOL ${poolIndex+1} · ${esc(fmt[p?.format||planPool?.format]||'Pool')}</div><strong>${esc(p?.name||planPool?.name||'Pool '+(poolIndex+1))}</strong></div><span class="viz-status ${ready?'complete':p?'live':'waiting'}">${ready?'Done':p?'In progress':'Planned'}</span></div><div class="viz-meta">${total} players · ${esc(p?stat:'Not started')}</div>${rows?`<div class="viz-players"><div class="viz-section-label">PLAYERS</div>${rows}</div>`:''}${routesPreview}${lastMatches||tableSummary?`<div class="viz-matches"><div class="viz-section-label">MATCHES / RESULTS</div>${lastMatches}${matches.length>7?`<div class="viz-extra">+ ${matches.length-7} more matches</div>`:''}${tableSummary}</div>`:''}${btn}</article>`;
 }
 host.innerHTML=`<div class="viz-scroll"><div class="viz-stages">${plans.map((plan,index)=>{
  const actual=actualByPlan.get(index),pools=actual?.pools?.length?actual.pools:actual?[actual]:[];
  const configs=plan.pools||[];
  const total=actual?.players.length||configs.reduce((n,p)=>n+Number(p.size||0),0);
  const complete=!!actual&&PoolEngine.ready(actual);
  const next=plans.length-1>index;
  const routeCount=configs.reduce((n,p)=>n+(p.routes?.filter(r=>r!=='eliminated').length??(Number(p.advance)||0)),0);
  const wildcards=plan.wildcards||[];
  const wildcardHtml=wildcards.length?`<div class="viz-wildcards"><div class="viz-section-label">WILDCARDS</div>${wildcards.map((w,j)=>`<div class="viz-wildcard">Wildcard ${j+1}: ${actual?.wildcardSelections?.[w.id]?name(actual.wildcardSelections[w.id]):'Not selected'} → ${esc(destination(w.destination))}</div>`).join('')}</div>`:'';
  return `<section class="viz-stage ${actual?.id===current?'selected':''} ${complete?'complete':''}"><div class="viz-stage-head"><div class="viz-stage-number">STAGE ${index+1}</div><div class="viz-stage-title">${esc(plan.name||actual?.name||'Stage '+(index+1))}</div><div class="viz-stage-count">${total} players ${complete?'· Complete':actual?'· Active / started':'· Planned'}</div>${next?`<div class="viz-stage-flow">${routeCount} regular routes · ${wildcards.length} wildcard slots</div>`:''}</div><div class="viz-stage-pools">${(configs.length?configs:pools).map((cfg,i)=>poolHtml(pools[i],cfg,actual,index,i)).join('')}</div>${wildcardHtml}${actual?`<button class="viz-stage-button" type="button" data-viz-action="stage" data-viz-stage="${esc(actual.id)}">View stage</button>`:''}</section>`;
 }).join('<div class="viz-connector" aria-hidden="true"><span>→</span></div>')}</div></div><p class="viz-footnote">Green = progressing or completed · Red = eliminated · Blue = wildcard · Gray = pending. Data updates after saved results. Select a started stage to inspect its pools.</p>`;
}
