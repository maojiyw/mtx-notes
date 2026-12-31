/* =====================================================================
   儀表板v2（網站首頁 index.html；2026-11-30 起。原本的 dashboard-v2.html 只剩轉址）
   參考 Keyspace 的分類方式：左側選單分成 總覽／籌碼／訊號／事件紀錄／復盤／設定，
   籌碼、訊號、事件紀錄、復盤都是「左邊清單、右邊詳細」；Ctrl+K 搜尋面板可以跳到任何指標、燈號、復盤或日期。
   網址記住目前位置（#/chips/bp、#/signals/bcy、#/log/2026-11-24、#/reviews/20261127）。
   格式、圖表、燈號判斷都沿用 app.js（window.MTXUI）與 backtest.js，不另外寫一套。
   ===================================================================== */
(function(){
'use strict';
const U=window.MTXUI, D=U.D, S=window.MTXSheet, BT=window.MTXBacktest;
const {fmt,cls,sign,ymd,weekday,dayNumOf,n0,yi,SIG_COLOR}=U;
const esc=U.escTxt;
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const md=s=>s.slice(5).replace('-','/');
/* 顏色一律讀目前主題的 CSS 變數（dash2.css：Keyspace 深色／淺色、計分板），切換主題後重畫就會換色 */
const cv=n=>getComputedStyle(document.body).getPropertyValue(n).trim();
const rgba=(hex,a)=>{ const h=String(hex).replace('#',''); if(!/^[0-9a-f]{6}$/i.test(h)) return hex; return `rgba(${parseInt(h.slice(0,2),16)},${parseInt(h.slice(2,4),16)},${parseInt(h.slice(4,6),16)},${a})`; };
const COL=()=>({acc:cv('--acc'),up:cv('--up'),down:cv('--down'),purple:cv('--purple'),amber:cv('--amber'),blue:cv('--k-blue')});
const THEMES=[['dark','深色','Keyspace 的深色：石墨灰底、磷光青'],['light','淺色','Keyspace 的淺色'],['paper','計分板','米白紙張底、粗黑框，儀表板v1 的風格']];

/* ---------- 分類（左側選單）---------- */
// 第 4 欄：線條圖示（24×24、stroke＝目前文字顏色，同 Keyspace 的線條風格；選中時變成重點色）
const svg=p=>`<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const AREAS=[
  ['overview','總覽','今天的盤勢、燈號與事件',svg('<rect x="3.5" y="3.5" width="7" height="8" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="5" rx="1.5"/><rect x="13.5" y="11.5" width="7" height="9" rx="1.5"/><rect x="3.5" y="14.5" width="7" height="6" rx="1.5"/>')],
  ['chips','籌碼','逐項看指標與歷史位置',svg('<path d="M4 20h16"/><path d="M7.5 16v-4"/><path d="M12 16V6"/><path d="M16.5 16V9"/>')],
  ['signals','訊號','燈號狀態與回測摘要',svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>')],
  ['log','事件紀錄','亮燈、熄燈、加減碼、短評',svg('<path d="M3 12h4l2.5-6.5 5 13L17 12h4"/>')],
  ['reviews','復盤','每週復盤與部位',svg('<path d="M6.5 3.5h8l3.5 3.5v13.5h-11.5z"/><path d="M14 3.5V7.5h4"/><path d="M9.5 12.5h5M9.5 16.5h5"/>')],
  ['settings','設定','主題、預設區間、資料',svg('<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>')]
];
const RANGES=[['3M',90],['6M',182],['1Y',365],['3Y',1095],['全部',0]], RSEG=RANGES.map(([k])=>[k]);

/* ---------- 偏好（存在瀏覽器）---------- */
const PREF_KEY='mtx-v2-prefs';
const prefs=Object.assign({theme:'dark',range:'1Y'},(()=>{ try{ return JSON.parse(localStorage.getItem(PREF_KEY))||{}; }catch(e){ return {}; } })());
const savePrefs=()=>{ try{ localStorage.setItem(PREF_KEY,JSON.stringify(prefs)); }catch(e){} };
// 手機瀏覽器的網址列／狀態列顏色（theme-color）跟著主題，和上方標題列（--side）同色
const applyTheme=()=>{ document.documentElement.dataset.theme=prefs.theme; const m=document.querySelector('meta[name="theme-color"]'); if(m) m.content=cv('--side')||'#0F1316'; };

/* ---------- 狀態 ---------- */
const ST={d:null, M:null, L:null, lights:null, bt:null, events:null, charts:[], ros:[], area:null, log:{types:null, light:'all', q:'', period:'1Y', limit:300},
  curA:{}, scrollMem:{}, lastKey:null, nav:0};   // 手機版：各分類上次看的項目、各頁捲動位置、在儀表板裡換過幾次頁（決定「‹」用瀏覽紀錄返回）

/* ---------- 籌碼指標 ----------
   k：試算表欄位（m_ 開頭＝信用交易試算表）；sc：換單位（選擇權金額千元 ×1e-5 ＝ 億）；sg：正負有意義（紅正綠負）；thr：畫 BP紅燈門檻 */
const IND=[
  {k:'idx',n:'加權指數',g:'大盤',dp:2,type:'area',desc:'加權指數收盤。'},
  {k:'vol',n:'成交金額',g:'大盤',u:'億',type:'hist',desc:'加權指數成交金額（試算表，來源 HiStock）。'},
  {k:'fiSpot',n:'外資現貨買賣超',g:'大盤',u:'億',dp:2,sg:1,type:'hist',desc:'外資當天在現貨市場的買賣超金額。'},
  {k:'fiRel',n:'外資期貨（相對結算）',g:'外資期貨',u:'口',sg:1,type:'hist',desc:'外資大小台期貨未平倉，相對上次結算日的變化。'},
  {k:'fiOI',n:'外資期貨總未平倉',g:'外資期貨',u:'口',sg:1,type:'hist',desc:'外資大小台期貨未平倉淨口數。'},
  {k:'fiDelta',n:'外資期貨較前日',g:'外資期貨',u:'口',sg:1,type:'hist',desc:'外資期貨未平倉和前一個交易日相比的增減。'},
  {k:'bp',n:'外資 BP 金額',g:'外資選擇權',u:'億',sc:1e-5,dp:1,type:'hist',thr:1,desc:'外資買進賣權（BP）未平倉金額。當天以前所有資料的前 2%＝BP極端過熱紅燈，前 10%＝BP過熱紫燈。紅色虛線是逐日的 BP紅燈門檻。'},
  {k:'sp',n:'外資 SP 金額',g:'外資選擇權',u:'億',sc:1e-5,dp:1,type:'hist',desc:'外資賣出賣權（SP）未平倉金額。'},
  {k:'bc',n:'外資 BC 金額',g:'外資選擇權',u:'億',sc:1e-5,dp:1,type:'hist',desc:'外資買進買權（BC）未平倉金額。前 10%＝BC過熱黃燈，前 1%＝BC極端過熱綠燈。'},
  {k:'sc',n:'外資 SC 金額',g:'外資選擇權',u:'億',sc:1e-5,dp:1,type:'hist',desc:'外資賣出買權（SC）未平倉金額。'},
  {k:'bpRel',n:'外資 BP 與結算比',g:'外資選擇權',u:'億',sc:1e-5,dp:1,sg:1,type:'hist',desc:'外資 BP 未平倉金額相對上次結算日的變化，結算日歸零。前 1%＝BP紫爆。'},
  {k:'bcRel',n:'外資 BC 與結算比',g:'外資選擇權',u:'億',sc:1e-5,dp:1,sg:1,type:'hist',desc:'外資 BC 未平倉金額相對上次結算日的變化，結算日歸零。前 1%＝BC紫爆。'},
  {k:'mxLong',n:'微台多單',g:'散戶',u:'口',type:'hist',desc:'微台散戶多單口數（網站的散戶多空一律用微台）。'},
  {k:'mxShort',n:'微台空單',g:'散戶',u:'口',type:'hist',desc:'微台散戶空單口數。'},
  {k:'rtLong',n:'小+微多單',g:'散戶',u:'口',type:'hist',desc:'小台加微台的散戶多單（微台 ÷5 折成小台）。'},
  {k:'rtShort',n:'小+微空單',g:'散戶',u:'口',type:'hist',desc:'小台加微台的散戶空單（微台 ÷5 折成小台）。'},
  {k:'rtLongPct',n:'微台多單持倉百分位',g:'散戶',u:'%',type:'line',desc:'微台多單持倉占比的百分位。'},
  {k:'rtShortPct',n:'微台空單持倉百分位',g:'散戶',u:'%',type:'line',desc:'微台空單持倉占比的百分位。'},
  {k:'m_ratio',n:'融資維持率',g:'信用交易',u:'%',dp:2,type:'line',from:'margin',desc:'大盤融資維持率（上市扣除 ETF，玩股網數字，人工每天填），2024/11 起。'},
  {k:'m_loan',n:'上市融資餘額',g:'信用交易',u:'億',dp:0,type:'line',from:'margin',desc:'上市融資餘額（證交所）。'},
  {k:'m_short',n:'上市融券餘額',g:'信用交易',u:'張',type:'line',from:'margin',desc:'上市融券餘額（證交所）。'},
  {k:'m_etf_00631L',n:'00631L 融資餘額',g:'信用交易',u:'張',type:'line',from:'margin',desc:'元大台灣50正2 的融資餘額。'},
  {k:'m_etf_00685L',n:'00685L 融資餘額',g:'信用交易',u:'張',type:'line',from:'margin',desc:'群益臺灣加權正2 的融資餘額。'}
];
const indOf=k=>IND.find(I=>I.k===k);
function series(I){
  if(I._s) return I._s;
  if(I.from==='margin'){
    const M=ST.M; if(!M) return [];   // 還沒讀到時不快取
    const C=M.credit;
    if(I.k==='m_ratio') return I._s=M.ratio.map(r=>({t:r[0],v:r[1]}));
    if(I.k==='m_loan') return I._s=C.filter(c=>c.twse&&c.twse.loan!=null).map(c=>({t:c.d,v:c.twse.loan}));
    if(I.k==='m_short') return I._s=C.filter(c=>c.twse&&c.twse.short!=null).map(c=>({t:c.d,v:c.twse.short}));
    const code=I.k.slice(6); return I._s=C.filter(c=>c.etf[code]&&c.etf[code].loan!=null).map(c=>({t:c.d,v:c.etf[code].loan}));
  }
  const sc=I.sc||1; return I._s=ST.d.rows.filter(r=>r[I.k]!=null).map(r=>({t:r.date,v:r[I.k]*sc}));
}
const fv=(I,v)=>v==null?'—':(I.sg&&v>0?'+':'')+fmt(v,I.dp??0);
const unit=I=>I.u?`<small>${I.u}</small>`:'';
// 今天在歷史的位置：2012 年起（或資料開始以後）比今天高的日子占幾 %（和燈號的「前 p%」同一個說法）
function stats(I){
  const s=series(I); if(!s.length) return null;
  const L=s[s.length-1], P=s[s.length-2]||null;
  const hist=s.filter(x=>x.t>='2012-01-01'), H=hist.length?hist:s;
  const above=H.filter(x=>x.v>L.v).length, top=(above+1)/H.length*100;
  const back=n=>{ const t=dayNumOf(L.t)-n; let b=null; for(const x of s){ if(dayNumOf(x.t)<=t) b=x; else break; } return b; };
  const yr=s.filter(x=>dayNumOf(x.t)>dayNumOf(L.t)-365);
  const ext=(a,f)=>a.reduce((m,x)=>f(x.v,m.v)?x:m,a[0]);
  return {L,P,top,n:H.length,from:H[0].t,back:{7:back(7),30:back(30),90:back(90),365:back(365)},yhi:ext(yr,(a,b)=>a>b),ylo:ext(yr,(a,b)=>a<b),max:ext(H,(a,b)=>a>b),min:ext(H,(a,b)=>a<b)};
}
// 歷史位置長條：前 10% 以內是紅色＋往右流動的斜線，越前面流得越快（前 0.4% 約 0.5 秒一格、前 10% 約 1.3 秒）
const posBar=top=>{ const w=Math.max(2,100-top).toFixed(0);
  return top<=10?`<div class="v2-bar"><i class="hot" style="width:${w}%;--spd:${(0.45+top*0.085).toFixed(2)}s"></i></div>`:`<div class="v2-bar"><i style="width:${w}%"></i></div>`; };
const topTxt=t=>t==null?'—':t<=50?`前 ${t<1?t.toFixed(1):t.toFixed(0)}%`:`後 ${(100-t)<1?(100-t).toFixed(1):(100-t).toFixed(0)}%`;

/* ---------- 燈號 ---------- */
const CORE=[['落底',['strong']],['BP過熱',['bpv','bp','bpx']],['BC過熱',['bcy','bcg','bcx']]];
const LNAME={strong:'強烈落底',bpv:'BP過熱紫燈',bp:'BP極端過熱紅燈',bpx:'BP紫爆',bcy:'BC過熱黃燈',bcg:'BC極端過熱綠燈',bcx:'BC紫爆'};
const sigGroups=()=>[...CORE,['研發處',BT.SIGNALS.filter(s=>s.lab&&s.kind!=='study').map(s=>s.id)]];
const sigName=id=>LNAME[id]||(BT.SIGNALS.find(s=>s.id===id)||{}).name||id;
const sigColor=id=>SIG_COLOR[id]||'#3B82F6';
function lightStatus(id){
  const s=ST.lights.out[id]; if(!s) return null;
  if(s.miss) return {txt:'今日無資料',on:false};
  return s.on?{txt:`亮燈中・連 ${s.streak} 天`,on:true}:{txt:s.last?`上次 ${ymd(s.last)}`:'2012 年以來未亮',on:false};
}

/* ---------- 事件紀錄：亮燈、熄燈、強烈落底、復盤、短評 ---------- */
// 類型顏色對應 Keyspace 的狀態色：亮燈＝expiring 琥珀、強烈落底＝error 紅、復盤＝string 藍、短評＝accent 青
const TYPES={on:['亮燈','var(--amber)'],off:['熄燈','var(--muted)'],strong:['強烈落底','var(--up)'],review:['復盤','var(--k-blue)'],note:['短評','var(--acc)']};
const grpTxt=r=>[r.g1,r.g2].filter(g=>g&&g.n).sort((a,b)=>b.n-a.n).map(g=>`${g.n}｜${g.items.join('、')}`)[0]||'';
function buildEvents(){
  if(ST.events) return ST.events;
  const mk=ST.lights.mk, R=mk.rows, n=R.length, E=[];
  Object.entries(ST.lights.out).forEach(([id,s])=>{
    if(id==='strong'){ s.lit.forEach(i=>E.push({t:R[i].date,type:'strong',id,label:'強烈落底',txt:grpTxt(R[i])})); return; }
    const set=new Set(s.lit); let run=0, lastLit=-1e9;
    for(let i=0;i<n;i++){
      const on=set.has(i), prev=i>0&&set.has(i-1);
      if(on&&!prev){ E.push({t:R[i].date,type:'on',id,label:LNAME[id],txt:i-lastLit>=10?'訊號首日（距上次亮燈滿 10 個交易日）':''}); run=1; }
      else if(on) run++;
      else if(prev&&!(i===n-1&&s.miss)) E.push({t:R[i].date,type:'off',id,label:LNAME[id],txt:`連亮 ${run} 天後熄燈`});
      if(on) lastLit=i;
    }
  });
  D.reviews.forEach(r=>E.push({t:r.date,type:'review',id:r.id,label:r.act||'復盤',txt:r.title,act:r.act}));
  R.forEach(r=>{ if(!r.note) return; const t=U.noteTag(r.note); E.push({t:r.date,type:'note',id:'note',label:t.dir?t.label:'短評',txt:t.text,dir:t.dir}); });
  const ord={review:0,strong:1,on:2,off:3,note:4};
  E.sort((a,b)=>a.t<b.t?1:a.t>b.t?-1:ord[a.type]-ord[b.type]);
  return ST.events=E;
}
const chip=(type,label)=>`<span class="v2-ev" style="--ec:${TYPES[type][1]}">${esc(label||TYPES[type][0])}</span>`;

/* ---------- 小工具 ---------- */
// 某欄最近一個有資料的列：試算表當天還沒填的欄位，退回之前最近一個有資料的交易日
const lastRow=k=>{ const R=ST.d.rows; for(let i=R.length-1;i>=0;i--) if(R[i][k]!=null) return R[i]; return null; };
const pendTxt=date=>`<span class="v2-stale">${md(date)} 尚未填入</span>`;   // 橘色＝尚未發生（網站規則）
function spark(vals,{color='var(--acc)',w=120,h=30,zero=false,thr=null}={}){
  const v=vals.filter(x=>x!=null&&isFinite(x)); if(v.length<2) return '';
  let mn=Math.min(...v), mx=Math.max(...v); if(thr!=null){ mn=Math.min(mn,thr); mx=Math.max(mx,thr); } if(zero){ mn=Math.min(mn,0); mx=Math.max(mx,0); } if(mx===mn) mx=mn+1;
  const X=i=>(i/(v.length-1)*w).toFixed(1), Y=x=>(h-2-(x-mn)/(mx-mn)*(h-4)).toFixed(1);
  const pts=v.map((x,i)=>X(i)+','+Y(x)).join(' ');
  return `<svg class="spk" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,${h} ${pts} ${w},${h}" fill="${color}" opacity=".13"/>`+
    (thr!=null?`<line x1="0" x2="${w}" y1="${Y(thr)}" y2="${Y(thr)}" stroke="var(--up)" stroke-dasharray="3 3" stroke-width="1" vector-effect="non-scaling-stroke"/>`:'')+
    `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
}
const seg=(name,items,cur)=>`<span class="v2-seg" data-seg="${name}">${items.map(([k,l])=>`<button type="button" data-v="${k}"${k===cur?' class="on"':''}>${l||k}</button>`).join('')}</span>`;
function killCharts(){ ST.charts.forEach(c=>{ try{ c.remove(); }catch(e){} }); ST.charts=[]; ST.ros.forEach(r=>r.disconnect()); ST.ros=[]; }
/* 疊在一起、共用時間軸的圖：specs 由上到下，最後一張顯示時間軸；回傳 apply(range) 套用區間 */
function stackCharts(el,specs){
  if(!window.LightweightCharts){ el.innerHTML='<p class="v2-empty">圖表載入失敗（需要網路連線）</p>'; return ()=>{}; }
  el.innerHTML=specs.map(s=>`<div class="v2-c" style="flex:${s.flex||1}"><span class="v2-clab">${s.label}</span></div>`).join('');
  const K=COL(), divs=$$('.v2-c',el), charts=specs.map((s,i)=>{
    // 手機價格欄窄一點，把寬度留給圖（數字較長時仍會自動加寬）
    const ch=U.baseChart(divs[i],{rightPriceScale:{minimumWidth:isM()?52:80},timeScale:{visible:i===specs.length-1}});
    const dp=s.dp??0, pf={type:'price',precision:dp,minMove:Math.pow(10,-dp)}, lc=s.color||K.blue;
    const ser=s.type==='hist'?ch.addHistogramSeries({priceFormat:pf,color:rgba(K.acc,.55),priceLineVisible:false})
      : s.type==='area'?ch.addAreaSeries({lineColor:lc,topColor:rgba(lc,.18),bottomColor:rgba(lc,.02),lineWidth:2,priceFormat:pf})
      : ch.addLineSeries({color:s.color||K.acc,lineWidth:2,priceFormat:pf});
    ser.setData(s.data);
    if(s.line){ const l=ch.addLineSeries({color:K.up,lineStyle:2,lineWidth:1,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false,priceFormat:pf}); l.setData(s.line); }
    if(s.markers&&s.markers.length) ser.setMarkers(s.markers.slice().sort((a,b)=>a.time<b.time?-1:1));
    return ch;
  });
  ST.charts.push(...charts);
  const sync=U.syncCharts(charts), lastD=specs.map(s=>s.data.length?s.data[s.data.length-1].time:'').sort().pop(), firstD=specs.map(s=>s.data.length?s.data[0].time:'9').sort()[0];
  let cur=prefs.range;
  // 疊在一起的圖價格欄寬度要一樣，時間軸才會上下對齊（手機價格欄最小寬度較窄，數字長短不同時會不一樣寬）
  const align=()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{ if(charts.length<2) return;
    try{ const w=Math.max(...charts.map(c=>c.priceScale('right').width())); if(w>0) charts.forEach(c=>c.applyOptions({rightPriceScale:{minimumWidth:w}})); }catch(e){} }));
  const apply=k=>{ if(k) cur=k; const days=(RANGES.find(x=>x[0]===cur)||RANGES[2])[1];
    const from=days?new Date((dayNumOf(lastD)-days)*864e5).toISOString().slice(0,10):firstD; sync.set(from<firstD?firstD:from,lastD); align(); };
  apply();
  // 圖表建立當下常量不到寬度，setVisibleRange 會失效：量到寬度後再套用一次
  const ro=new ResizeObserver(es=>{ if(es[0].contentRect.width>0){ ro.disconnect(); requestAnimationFrame(()=>apply()); } }); ro.observe(divs[0]); ST.ros.push(ro);
  return apply;
}
const idxData=()=>ST.d.rows.map(r=>({time:r.date,value:r.idx}));
function bindRange(root,apply){ $$('.v2-seg[data-seg="range"] button',root).forEach(b=>b.onclick=()=>{ $$('button',b.parentNode).forEach(x=>x.classList.toggle('on',x===b)); apply(b.dataset.v); }); }

/* 左上角（手機版標題列）的加權指數：用證交所即時報價（和其他頁導覽列同一個來源，app.js 的 onQuote，盤中每 15 秒更新）；
   讀不到報價時退回試算表最新收盤 */
function idxNow(){
  const q=ST.q, L=ST.L;
  if(q) return {px:q.px, chg:q.chg, pct:q.pct, tip:q.live?`證交所即時報價（約 5 秒延遲），盤中 ${q.time.slice(0,5)}`:`證交所 ${q.date.slice(4,6)}/${q.date.slice(6,8)} 收盤`, live:q.live};
  return L?{px:L.idx, chg:L.chg, pct:L.pct, tip:`每日籌碼試算表 ${md(L.date)} 收盤`}:null;
}
function idxHtml(short){
  const x=idxNow(); if(!x) return short?'':'<span>加權指數</span><b class="num">—</b>';
  const c=cls(x.chg), pct=x.pct==null?'':sign(x.pct)+x.pct.toFixed(2)+'%';
  return short?`<b class="${c}">${fmt(x.px,0)}</b><em class="${c}">${pct}</em>`
    :`<span>${x.live?'<i class="live"></i>':''}加權指數</span><b class="num ${c}">${fmt(x.px)}</b><em class="num ${c}">${pct}</em>`;
}
function paintIdx(){
  const x=idxNow(), a=$('#srcIdx'), b=$('#topIdx');
  if(a){ a.innerHTML=idxHtml(); a.title=x?x.tip:''; }
  if(b){ b.innerHTML=idxHtml(true); b.title=x?x.tip:''; }
}
/* =====================================================================
   版面：左側選單
   ===================================================================== */
function sidebar(){
  const L=ST.L;
  $('#side').innerHTML=`
    <div class="v2-brand"><a href="#/overview" class="v2-logo" title="總覽">MTX</a><b>復盤筆記</b><span class="v2-tag">儀表板v2</span></div>
    <div class="v2-src" id="srcIdx">${idxHtml()}</div>
    <nav class="v2-nav">${AREAS.map(([k,t,s,ic],i)=>`<a href="#/${k}" data-a="${k}"><i class="v2-ico">${ic}</i><span><b>${t}</b><em>${s}</em></span><kbd>${i+1}</kbd></a>`).join('')}</nav>
    <div class="v2-foot">
      <div class="v2-status"><i class="live"></i><span>${L?`資料更新至 ${ymd(L.date)}（${weekday(L.date)}）`:'讀取中…'}</span></div>
      <button type="button" class="v2-search" id="palBtn"><span>⌕ 搜尋、跳到…</span><kbd>Ctrl K</kbd></button>
      <div class="v2-links"><a href="home.html">原主頁</a><a href="chips.html">每日籌碼</a><a href="signals.html">訊號回測</a><a href="dashboard-v1.html">儀表板v1</a></div>
    </div>`;
  $('#palBtn').onclick=openPal;
  // 手機版（視窗寬 1099px 以下）：左側選單改成下方固定的五個分頁；設定放在上方標題列右邊
  $('#tabs').innerHTML=AREAS.filter(([k])=>k!=='settings').map(([k,t,,ic])=>`<a href="#/${k}" data-a="${k}"><i class="v2-ico">${ic}</i><span>${k==='log'?'事件':t}</span></a>`).join('');
}
/* 手機版上方標題列：清單層顯示分類名稱；詳細層左邊多一個「‹」回上一頁（在儀表板裡點進來的照瀏覽紀錄返回，直接開網址的回到分類清單） */
const ICO_SEARCH=svg('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>'), ICO_BACK=svg('<path d="m14.5 5-7 7 7 7"/>');
function topbar(area,det){
  const L=ST.L, A=AREAS.find(x=>x[0]===area);
  $('#top').innerHTML=`${det?`<a class="v2-top-btn v2-back" id="back" href="#/${area}" aria-label="返回" title="返回">${ICO_BACK}</a>`:`<a class="v2-logo" href="#/overview" aria-label="總覽">MTX</a>`}
    <b class="v2-top-t">${A[1]}</b>
    <span class="v2-top-idx num" id="topIdx">${idxHtml(true)}</span>
    <button type="button" class="v2-top-btn" id="topPal" aria-label="搜尋、跳到…" title="搜尋、跳到…">${ICO_SEARCH}</button>
    <a class="v2-top-btn${area==='settings'?' on':''}" href="#/settings" aria-label="設定" title="設定">${AREAS[5][3]}</a>`;
  $('#topPal').onclick=openPal;
  const b=$('#back'); if(b) b.onclick=e=>{ if(ST.nav>0){ e.preventDefault(); history.back(); } };
}
const markNav=a=>$$('.v2-nav a, .v2-tabs a').forEach(x=>x.classList.toggle('on',x.dataset.a===a));
const head=(t,sub,right='')=>`<header class="v2-head"><div><h1>${t}</h1>${sub?`<p>${sub}</p>`:''}</div>${right?`<div class="v2-head-r">${right}</div>`:''}</header>`;

/* =====================================================================
   總覽
   ===================================================================== */
function vOverview(){
  const L=ST.L, lt=ST.lights, pos=U.posLev(L), hi=D.campaign.high, lo=D.campaign.low, R=ST.d.rows;
  const last60=k=>R.slice(-60).map(r=>r[k]);
  const thr=lt.redThr, red=L.bp!=null&&thr&&L.bp>=thr;
  const card=(href,t,v,sub,sp='',c='')=>`<a class="v2-kpi" href="${href}"><span>${t}</span><b class="num ${c}">${v}</b><em>${sub}</em>${sp}</a>`;
  const mr=ST.M&&ST.M.ratio.length?ST.M.ratio:null, mL=mr&&mr[mr.length-1], mP=mr&&mr[mr.length-2];
  const span=hi.value-lo.value, posPct=Math.max(0,Math.min(100,(L.idx-lo.value)/span*100));
  const chg=(v,txt)=>v==null?'—':`<span class="num ${cls(v)}">${txt}</span>`;   // 漲跌數字照網站規則紅漲綠跌，比灰字好讀
  // 當天試算表還沒填的欄位：顯示最近一個有資料的日子，標題加上那天的日期，小字用橘色寫「MM/DD 尚未填入」
  const at=k=>{ const r=lastRow(k); return {r:r||{}, stale:r&&r.date!==L.date}; };
  const ttl=(t,o)=>o.stale?`${t}（${md(o.r.date)}）`:t;
  const sub=(o,txt)=>o.stale?`${pendTxt(L.date)}・${txt}`:txt;
  const B=at('bp'), F=at('fiRel'), P=at('fiSpot'), X=at('mxLong'), redB=B.r.bp!=null&&thr&&B.r.bp>=thr;
  // 較前日：和那一列之前最近一個有資料的交易日比（試算表沒有現成的增減欄時自己算）
  const prevOf=(k,row)=>{ for(let j=R.indexOf(row)-1;j>=0;j--) if(R[j][k]!=null) return R[j][k]; return null; };
  const dlt=(k,o,f)=>{ const a=o.r[k], b=prevOf(k,o.r); return a==null||b==null?'—':chg(a-b,sign(a-b)+f(a-b)); };
  const mStale=mL&&mL[0]<L.date;
  const kpis=[
    card('#/chips/idx',`加權指數（${md(L.date)}）`,fmt(L.idx),chg(L.chg,`${sign(L.chg)}${fmt(L.chg)}（${L.pct==null?'—':sign(L.pct)+L.pct.toFixed(2)+'%'}）`),spark(last60('idx')),cls(L.chg)),
    card('#/reviews','目前部位（推算）',pos?pos.lev.toFixed(2)+'x':(D.reviews[0].position||'—'),pos?`${md(pos.P.date)} ${pos.P.txt||`以 ${pos.P.lev} 倍進場`}`:'依最新一篇復盤'),
    card('#/chips/bp',ttl('外資 BP 金額',B),yi(B.r.bp),sub(B,`較前日 ${dlt('bp',B,v=>(v/1e5).toFixed(1)+' 億')}・BP紅燈門檻 ${yi(thr)}`),spark(last60('bp'),{color:'var(--purple)',thr}),redB?'purple':''),
    card('#/chips/fiRel',ttl('外資期貨（相對結算）',F),`${n0(F.r.fiRel)} <small>口</small>`,sub(F,`較前日 ${chg(F.r.fiDelta,sign(F.r.fiDelta)+fmt(F.r.fiDelta,0))}`),spark(last60('fiRel'),{zero:true}),cls(F.r.fiRel)),
    card('#/chips/fiSpot',ttl('外資現貨',P),`${P.r.fiSpot==null?'—':sign(P.r.fiSpot)+fmt(P.r.fiSpot)} <small>億</small>`,sub(P,'買賣超'),spark(last60('fiSpot'),{zero:true}),cls(P.r.fiSpot)),
    card('#/chips/mxLong',ttl('微台多單',X),`${n0(X.r.mxLong)} <small>口</small>`,sub(X,`較前日 ${dlt('mxLong',X,v=>fmt(v,0))}・空單 ${n0(X.r.mxShort)}・百分位 ${X.r.rtLongPct==null?'—':X.r.rtLongPct.toFixed(0)+'%'}`),spark(last60('mxLong'))),
    card('#/chips/m_ratio',mStale?`融資維持率（${md(mL[0])}）`:'融資維持率',mL?mL[1].toFixed(2)+'%':'—',mL?`${mStale?pendTxt(L.date)+'・':''}較前日 ${mP?chg(mL[1]-mP[1],sign(mL[1]-mP[1])+(mL[1]-mP[1]).toFixed(2)):'—'}`:'讀不到信用交易試算表',mr?spark(mr.slice(-60).map(r=>r[1]),{}):''),
    `<a class="v2-kpi" href="#/chips/idx"><span>波段位置</span><b class="num ${cls(L.idx-hi.value)}">${((L.idx/hi.value-1)*100).toFixed(1)}%</b><em>距前高 ${fmt(hi.value,0)}（${md(hi.date)}）</em>
      <div class="v2-cap"><i style="width:${posPct.toFixed(0)}%"></i></div><em class="v2-cap-l"><span>低點 ${fmt(lo.value,0)}</span><span>前高</span></em></a>`
  ].join('');
  const lights=CORE.map(([g,ids])=>`<div class="v2-lg">${g}</div>`+ids.map(id=>{ const s=lightStatus(id), o=lt.out[id];
    const p=o&&o.val!=null&&o.thr&&!o.miss?o.val/o.thr*100:null;
    return `<a class="v2-li${s.on?' on':''}" href="#/signals/${id}" style="--sc:${sigColor(id)}"><i class="v2-dot"></i><b>${LNAME[id]}</b><span>${s.txt}</span>${p==null?'<em></em>':`<em class="num">${p<0?'負值':p.toFixed(0)+'%'}</em>`}</a>`; }).join('')).join('');
  const POSK=['bp','sp','bc','sc','bpRel','bcRel','fiRel','mxLong','mxShort','vol','m_ratio'];
  const posRows=POSK.map(k=>{ const I=indOf(k), st=stats(I); if(!st) return '';
    return `<a class="v2-pos" href="#/chips/${k}"><span class="v2-pn"><i>${I.n}</i>${st.L.t<L.date?` <small class="v2-stale" title="${md(L.date)} 尚未填入，顯示 ${md(st.L.t)} 的位置">${md(st.L.t)}</small>`:''}</span>${posBar(st.top)}<b class="num">${topTxt(st.top)}</b></a>`; }).join('');
  const ev=buildEvents().slice(0,14);
  $('#view').innerHTML=head('總覽',`資料更新至 ${ymd(L.date)}（${weekday(L.date)}）・每日籌碼試算表即時讀取`,
      `<span class="v2-badge">${D.reviews[0].position}</span><a class="v2-btn" href="${U.reviewUrl(D.reviews[0])}">最新復盤：${esc(D.reviews[0].title)} →</a>`)+`
    ${U.unfilledNote(ST.d)}
    <section class="v2-kpis">${kpis}</section>
    <section class="v2-cols">
      <div class="v2-card"><div class="v2-ch"><b>今日燈號</b><a href="#/signals">訊號 →</a></div><div class="v2-cb">${lights}<p class="v2-note">百分比＝今天達到亮燈門檻的幾 %</p></div></div>
      <div class="v2-card"><div class="v2-ch"><b>今天在歷史的位置</b><a href="#/chips">籌碼 →</a></div><div class="v2-cb">${posRows}<p class="v2-note">前 3%＝2012 年以來只有 3% 的日子比今天高；紅色＝前 10% 以內，越前面流得越快</p></div></div>
      <div class="v2-card"><div class="v2-ch"><b>最近事件</b><a href="#/log">看全部 →</a></div><div class="v2-cb v2-feed">${ev.map(e=>`<a class="ev-${e.type}" href="#/log/${e.t}"><span class="num">${md(e.t)}</span>${chip(e.type,e.type==='review'||e.type==='note'?e.label:null)}<b>${e.type==='on'||e.type==='off'?e.label:''}</b><em>${esc(e.txt)}</em></a>`).join('')}</div></div>
    </section>`;
  // 總覽上的項目（8 張卡片、今日燈號、今天在歷史的位置、最近事件）：點一下開懸浮視窗（只顯示該頁右邊的詳細）
  // 區塊標題旁的「訊號 →」「籌碼 →」「看全部 →」仍直接換頁；按住 Ctrl／⌘／Shift 或中鍵仍照連結開啟
  // 手機版不開懸浮視窗，直接進該項目的詳細頁（左上「‹」回到總覽原本的位置）
  $$('.v2-kpis .v2-kpi, .v2-cols .v2-li, .v2-cols .v2-pos, .v2-cols .v2-feed a').forEach(a=>a.addEventListener('click',e=>{
    if(isM()||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0) return;
    e.preventDefault(); openPop(a.getAttribute('href'),a);
  }));
}

/* =====================================================================
   懸浮視窗：在總覽直接看某個分類右邊的詳細（籌碼、訊號、事件紀錄的快照、復盤），上方提供「開啟頁面」
   詳細內容用各分類同一個 detail 函式畫（畫進 id="det" 的容器），不另外寫一套
   視窗裡的內部連結（前一天／後一天、當天亮著的燈號、復盤的籌碼快照…）直接在同一個視窗換內容
   ===================================================================== */
const POP={chips:detailChip, reviews:detailReview, signals:detailSignal, log:detailLog};
let popFrom=null;
const popLabel=(a,id)=>a==='chips'?(indOf(id)||{}).n:a==='reviews'?((D.reviews.find(r=>r.id===id)||D.reviews[0]).title):a==='signals'?sigName(id):`${ymd(id)} 的籌碼快照`;
function openPop(href,from){
  const [a,...rest]=href.replace(/^#\/?/,'').split('/'), fn=POP[a]; if(!fn){ location.hash=href; return; }
  const id=decodeURIComponent(rest.join('/'))||MD[a].first(), area=AREAS.find(x=>x[0]===a), label=popLabel(a,id)||'';
  let p=$('#pop');
  if(p) killCharts();   // 已經開著：只換內容，不重播開啟動畫
  else {
    popFrom=from||null;
    p=document.createElement('div'); p.className='v2-pop'; p.id='pop';
    p.innerHTML=`<div class="v2-pop-box" role="dialog" aria-modal="true">
        <div class="v2-pop-h"><span class="v2-crumb"></span><a class="v2-btn go"></a>
          <button type="button" class="v2-x" aria-label="關閉（Esc）" title="關閉（Esc）">×</button></div>
        <div class="v2-pop-b" id="det"></div></div>`;
    document.body.appendChild(p);
    p.addEventListener('click',e=>{
      if(e.target===p){ closePop(); return; }
      const l=e.target.closest('a[href^="#/"]');   // 視窗裡的內部連結：在同一個視窗換內容（「開啟頁面」按鈕照常換頁）
      if(!l||l.classList.contains('go')||e.ctrlKey||e.metaKey||e.shiftKey) return;
      const h=l.getAttribute('href'); if(POP[h.replace(/^#\/?/,'').split('/')[0]]){ e.preventDefault(); openPop(h); }
    });
    $('.v2-x',p).onclick=()=>closePop();
    setTimeout(()=>$('.v2-x',p).focus());
  }
  ST.pop={a,id};
  $('.v2-pop-box',p).setAttribute('aria-label',`${area[1]}：${label}`);
  $('.v2-crumb',p).innerHTML=`${area[1]}<i>›</i>${esc(label)}`;
  const go=$('.go',p); go.href='#/'+a+'/'+encodeURIComponent(id); go.textContent=`開啟「${area[1]}」頁 →`;
  $('.v2-pop-b',p).scrollTop=0;
  fn(id);
}
function closePop(){
  const p=$('#pop'); if(!p) return;
  killCharts(); p.remove(); ST.pop=null;
  if(popFrom&&document.contains(popFrom)) popFrom.focus(); popFrom=null;
}

/* =====================================================================
   籌碼（左：指標清單；右：數值、歷史位置、走勢圖）
   ===================================================================== */
function listChips(){
  const q=(ST.chipQ||'').trim().toLowerCase();
  const groups=[...new Set(IND.map(I=>I.g))];
  return `<div class="v2-lh"><input class="v2-filter" id="chipQ" placeholder="篩選指標…（例如 BP、微台）" value="${esc(ST.chipQ||'')}"><kbd>/</kbd></div><div class="v2-list" id="list">`+
    groups.map(g=>{ const items=IND.filter(I=>I.g===g&&(!q||(I.n+I.g+I.k).toLowerCase().includes(q))); if(!items.length) return '';
      return `<div class="v2-lg">${g}<span>${items.length}</span></div>`+items.map(I=>{ const s=series(I), L=s[s.length-1], P=s[s.length-2], dlt=L&&P?L.v-P.v:null;
        return `<a class="v2-item" href="#/chips/${I.k}" data-k="${I.k}"><span class="v2-in"><b>${I.n}</b><em class="num">${L?fv(I,L.v)+(I.u?' '+I.u:''):(I.from?'讀取中…':'—')}${dlt==null?'':` <span class="${cls(dlt)}">${sign(dlt)}${fmt(dlt,I.dp??0)}</span>`}${L&&L.t<ST.L.date?` <span class="v2-stale" title="${md(ST.L.date)} 尚未填入，顯示 ${md(L.t)}">${md(L.t)}</span>`:''}</em></span>${spark(s.slice(-60).map(x=>x.v),{w:70,h:24,zero:!!I.sg})}</a>`; }).join(''); }).join('')+`</div>`;
}
function detailChip(k){
  const I=indOf(k)||indOf('bp'), st=stats(I), el=$('#det');
  if(!st){ el.innerHTML=`<div class="v2-empty">${I.from?'讀不到信用交易試算表':'沒有資料'}</div>`; return; }
  const {L,P}=st, dlt=P?L.v-P.v:null;
  const chg=n=>{ const b=st.back[n]; if(!b) return '—'; const d=L.v-b.v; return `<span class="${cls(d)}">${sign(d)}${fmt(d,I.dp??0)}</span>`; };
  el.innerHTML=`<div class="v2-dh"><div><span class="v2-badge">${I.g}</span><h2>${I.n}</h2></div><div class="v2-head-r">${seg('range',RSEG,prefs.range)}</div></div>
    <div class="v2-dsum">
      <div class="v2-big"><span>${ymd(L.t)}${L.t<ST.L.date?`・${pendTxt(ST.L.date)}`:''}</span><b class="num ${I.sg?cls(L.v):''}">${fv(I,L.v)}${unit(I)}</b><em>較前日 ${dlt==null?'—':`<span class="${cls(dlt)}">${sign(dlt)}${fmt(dlt,I.dp??0)}</span>`}</em></div>
      <div class="v2-big"><span>歷史位置（${ymd(st.from).slice(0,4)} 起 ${fmt(st.n,0)} 筆）</span><b class="num">${topTxt(st.top)}</b>${posBar(st.top)}</div>
      <dl class="v2-stats">
        <dt>近 7 天</dt><dd class="num">${chg(7)}</dd><dt>近 30 天</dt><dd class="num">${chg(30)}</dd><dt>近 90 天</dt><dd class="num">${chg(90)}</dd>
        <dt>一年最高</dt><dd class="num">${fv(I,st.yhi.v)} <small>${ymd(st.yhi.t)}</small></dd><dt>一年最低</dt><dd class="num">${fv(I,st.ylo.v)} <small>${ymd(st.ylo.t)}</small></dd><dt>歷史最高</dt><dd class="num">${fv(I,st.max.v)} <small>${ymd(st.max.t)}</small></dd>
      </dl>
    </div>
    <p class="v2-desc">${I.desc||''}</p>
    <div class="v2-cs" id="cs"></div>`;
  const s=series(I), sc=I.sc||1, pos=I.sg||I.k==='fiSpot', K=COL();
  const data=s.map(x=>({time:x.t,value:x.v,...(I.type==='hist'?{color:pos?(x.v>=0?rgba(K.up,.75):rgba(K.down,.75)):rgba(K.acc,.55)}:{})}));
  let line=null;
  if(I.thr){ const T=S.bpRedLine(ST.d.bpSeries||[]), m=new Map(T.map(x=>[x.date,x.thr]));
    data.forEach(x=>{ const t=m.get(x.time); x.color=t&&x.value>=t*sc?K.purple:rgba(K.blue,.45); });
    line=s.filter(x=>m.has(x.t)).map(x=>({time:x.t,value:m.get(x.t)*sc})); }
  const specs=I.k==='idx'?[{label:'加權指數',type:'area',data,dp:0}]
    :[{label:`${I.n}${I.u?`（${I.u}）`:''}${I.thr?'・虛線＝BP紅燈門檻':''}`,type:I.type==='area'?'line':I.type,data,line,dp:I.dp??0,flex:1.3},{label:'加權指數',type:'area',data:idxData(),dp:0}];
  const apply=stackCharts($('#cs'),specs); bindRange(el,apply);
}

/* =====================================================================
   訊號（左：燈號清單；右：狀態、回測摘要、訊號日）
   ===================================================================== */
function listSignals(){
  return `<div class="v2-list" id="list">`+sigGroups().map(([g,ids])=>`<div class="v2-lg">${g}<span>${ids.length}</span></div>`+ids.map(id=>{
    const s=lightStatus(id), b=ST.bt&&ST.bt.signals.find(x=>x.id===id), e=b&&b.events&&b.events[0];
    const sub=s?s.txt:e?`最近 ${ymd(e['首日日期'])}`:(ST.bt?'尚無訊號':'');
    return `<a class="v2-item${s&&s.on?' lit':''}" href="#/signals/${id}" data-k="${id}" style="--sc:${sigColor(id)}"><i class="v2-dot"></i><span class="v2-in"><b>${esc(sigName(id))}</b><em>${sub}</em></span>${b?`<span class="v2-cnt num">${b.count}</span>`:''}</a>`; }).join('')).join('')+`</div>`;
}
function detailSignal(id){
  const el=$('#det'), def=BT.SIGNALS.find(s=>s.id===id); if(!def){ el.innerHTML='<div class="v2-empty">找不到這個燈號</div>'; return; }
  const s=lightStatus(id), o=ST.lights.out[id];
  const b=ST.bt&&ST.bt.signals.find(x=>x.id===id);
  const p=o&&o.val!=null&&o.thr&&!o.miss?o.val/o.thr*100:null;
  const ex=b&&b.excess||[];
  el.innerHTML=`<div class="v2-dh"><div><span class="v2-badge" style="--sc:${sigColor(id)}"><i class="v2-dot"></i>${esc(def.label)}</span><h2>${esc(sigName(id))}</h2></div><div class="v2-head-r">${seg('range',RSEG,prefs.range)}<a class="v2-btn" href="signals.html#${id}">完整回測 →</a></div></div>
    <p class="v2-desc">${esc(def.desc||'')}${def.why?`<br>${esc(def.why)}`:''}</p>
    <div class="v2-dsum">
      ${s?`<div class="v2-big${s.on?' lit':''}" style="--sc:${sigColor(id)}"><span>今天（${md(ST.L.date)}）</span><b>${s.on?'亮燈中':'未亮'}</b><em>${s.txt}${p==null?'':`・達門檻的 ${p<0?'負值':p.toFixed(0)+'%'}`}</em></div>`:''}
      <div class="v2-big"><span>訊號次數</span><b class="num">${b?b.count:'…'}</b><em>${b&&b.events[0]?`最近一次 ${ymd(b.events[0]['首日日期'])}`:''}</em></div>
      ${b?`<div class="v2-big"><span>30 天超額期望值</span>${(()=>{ const x=ex.find(r=>r['持有週期']==='30天'); return x?`<b class="num ${cls(x['超額期望值'])}">${sign(x['超額期望值'])}${x['超額期望值'].toFixed(2)}%</b><em>勝率 ${x['訊號勝率']}%（基準 ${x['基準勝率']}%）</em>`:'<b>—</b><em>樣本不足</em>'; })()}</div>`:''}
    </div>
    ${b?`<div class="v2-tw"><table class="v2-t v2-sigt"><thead><tr><th>持有天數</th><th>樣本</th><th>勝率</th><th>基準勝率</th><th>期望值</th><th>基準期望值</th><th>超額期望值</th></tr></thead><tbody>
      ${ex.map(x=>`<tr><td>${x['持有週期']}</td><td class="num">${x['訊號樣本數']}</td><td class="num">${x['訊號勝率']}%<small class="v2-m-base">基準 ${x['基準勝率']}%</small></td><td class="num dim">${x['基準勝率']}%</td><td class="num ${cls(x['訊號期望值'])}">${sign(x['訊號期望值'])}${x['訊號期望值']}%<small class="v2-m-base">基準 ${x['基準期望值']}%</small></td><td class="num dim">${x['基準期望值']}%</td><td class="num ${cls(x['超額期望值'])}"><b>${sign(x['超額期望值'])}${x['超額期望值']}%</b></td></tr>`).join('')}
      </tbody></table><p class="v2-note">天數是日曆天；${def.kind==='high'?'BC 燈號的勝率是之後上漲的比例，亮燈本身不是賣出訊號。':'勝率＝持有到期滿時上漲的比例；基準＝所有交易日。'}</p></div>`
      :'<p class="v2-empty">計算回測中…</p>'}
    <div class="v2-cs" id="cs"></div>
    ${b&&b.events.length?`<div class="v2-dates"><b>歷次訊號首日</b>${b.events.slice(0,24).map(e=>`<a href="#/log/${e['首日日期']}" class="num">${ymd(e['首日日期'])}</a>`).join('')}${b.events.length>24?`<span class="dim">…共 ${b.events.length} 次</span>`:''}</div>`:''}`;
  const R=ST.d.rows, mk=b?b.idxs.map(i=>R[i]&&R[i].date).filter(Boolean):[];
  const hiK=def.kind==='high';
  const apply=stackCharts($('#cs'),[{label:`加權指數・${hiK?'▼':'▲'}＝訊號首日`,type:'area',data:idxData(),dp:0,
    markers:mk.map(t=>({time:t,position:hiK?'aboveBar':'belowBar',color:sigColor(id),shape:hiK?'arrowDown':'arrowUp'}))}]);
  bindRange(el,apply);
  if(!ST.bt) setTimeout(()=>{ runBT(); if(ST.pop) { if(ST.pop.a==='signals'&&ST.pop.id===id) detailSignal(id); } else if(ST.area==='signals'){ $('#lp').innerHTML=listSignals(); markList(id); if(!isM()||$('#view').classList.contains('m-det')) detailSignal(id); } },30);   // 手機已回到清單層就不畫詳細
}
function runBT(){ if(!ST.bt){ try{ ST.bt=BT.run(ST.d,null,ST.M); }catch(e){ ST.bt={signals:[]}; } } return ST.bt; }

/* =====================================================================
   事件紀錄（左：可篩選的事件表；右：那一天的籌碼快照）
   ===================================================================== */
function logFiltered(){
  const F=ST.log, E=buildEvents(), last=ST.L.date, days={'3M':90,'1Y':365,'3Y':1095,'全部':0}[F.period];
  const q=F.q.trim().toLowerCase().replace(/\//g,'-');
  return E.filter(e=>(!days||dayNumOf(e.t)>dayNumOf(last)-days)&&F.types.has(e.type)&&(F.light==="all"||e.id===F.light)
    &&(!q||(e.t+e.label+e.txt).toLowerCase().includes(q)));
}
function listLog(){
  const F=ST.log; if(!F.types) F.types=new Set(Object.keys(TYPES));
  const E=buildEvents(), last=ST.L.date, days={'3M':90,'1Y':365,'3Y':1095,'全部':0}[F.period];
  const inP=E.filter(e=>!days||dayNumOf(e.t)>dayNumOf(last)-days), cnt=t=>inP.filter(e=>e.type===t).length;
  const rows=logFiltered(), R=new Map(ST.d.rows.map(r=>[r.date,r]));
  return `<div class="v2-lh v2-lh-log">
      <input class="v2-filter" id="logQ" placeholder="搜尋日期或文字（例如 11/24、紅燈）" value="${esc(F.q)}"><kbd>/</kbd>
      ${seg('period',[['3M','3 個月'],['1Y','1 年'],['3Y','3 年'],['全部']],F.period)}
    </div>
    <div class="v2-chips">${Object.entries(TYPES).map(([t,[l,c]])=>`<button type="button" class="v2-chip${F.types.has(t)?' on':''}" data-t="${t}" style="--ec:${c}">${l} <span class="num">${cnt(t)}</span></button>`).join('')}
      <select class="v2-sel" id="logLight"><option value="all">所有燈號</option>${Object.entries(LNAME).map(([id,n])=>`<option value="${id}"${F.light===id?' selected':''}>${n}</option>`).join('')}</select></div>
    <div class="v2-list v2-tw" id="list"><table class="v2-t v2-logt"><thead><tr><th>日期</th><th>類型</th><th>項目</th><th class="r">加權</th><th class="r">漲跌</th><th>內容</th></tr></thead><tbody>
    ${rows.slice(0,F.limit).map(e=>{ const r=R.get(e.t)||{};
      return `<tr class="v2-item ev-${e.type}" data-href="#/log/${e.t}" data-k="${e.t}"><td class="num">${ymd(e.t)}</td><td>${chip(e.type,e.type==='review'?(e.act||'復盤'):null)}</td><td>${e.type==='note'?(e.dir?`<span class="ntag ntag-${e.dir==='多'?'up':e.dir==='空'?'down':'flat'}">${esc(e.label)}</span>`:''):esc(e.type==='review'?'每週復盤':e.label)}</td>
        <td class="r num">${r.idx==null?'—':fmt(r.idx,0)}</td><td class="r num ${cls(r.pct)}">${r.pct==null?'—':sign(r.pct)+r.pct.toFixed(2)+'%'}</td><td class="v2-txt">${esc(e.txt)}</td></tr>`; }).join('')}
    </tbody></table>${rows.length>F.limit?`<button type="button" class="v2-more" id="logMore">再顯示 300 筆（共 ${rows.length} 筆）</button>`:''}${rows.length?'':'<p class="v2-empty">沒有符合條件的事件</p>'}</div>`;
}
function detailLog(date){
  const el=$('#det'), mk=ST.lights.mk;
  let i=mk.idxOf.get(date); if(i==null){ i=mk.lastOnOrBefore(dayNumOf(date)); }
  if(i<0){ el.innerHTML='<div class="v2-empty">這天以前沒有資料</div>'; return; }
  const r=mk.rows[i], p=mk.rows[i-1]||{}, d=r.date;
  const on=Object.entries(ST.lights.out).filter(([,s])=>s.lit.includes(i)).map(([id])=>id);
  const evs=buildEvents().filter(e=>e.t===d);
  const rv=D.reviews.find(x=>x.date===d);
  // 最新一天還沒填的欄位寫「尚未填入」（橘色）；更早的日子沒資料仍寫 —
  const row=(t,a,b,{dp=0,sc=1,u='',sg=false}={})=>`<tr><td>${t}</td><td class="r num ${sg?cls(a):''}">${a==null?(d===ST.L.date?'<span class="v2-stale">尚未填入</span>':'—'):(sg&&a>0?'+':'')+fmt(a*sc,dp)}${u&&a!=null?` <small>${u}</small>`:''}</td><td class="r num">${a==null||b==null?'':`<span class="${cls(a-b)}">${sign(a-b)}${fmt((a-b)*sc,dp)}</span>`}</td></tr>`;
  el.innerHTML=`<div class="v2-dh"><div><span class="v2-badge">籌碼快照${d!==date?`・${ymd(date)} 沒有開盤，顯示前一個交易日`:''}</span><h2>${ymd(d)}（${weekday(d)}）</h2></div>
      <div class="v2-head-r"><a class="v2-btn" href="#/log/${(mk.rows[i-1]||r).date}" title="前一個交易日">‹ 前一天</a><a class="v2-btn" href="#/log/${(mk.rows[i+1]||r).date}" title="下一個交易日">後一天 ›</a></div></div>
    <div class="v2-dsum">
      <div class="v2-big"><span>加權指數</span><b class="num ${cls(r.chg)}">${fmt(r.idx)}</b><em class="${cls(r.chg)}">${sign(r.chg)}${fmt(r.chg)}（${r.pct==null?'—':sign(r.pct)+r.pct.toFixed(2)+'%'}）</em></div>
      <div class="v2-big"><span>當天亮著的燈號</span><div class="v2-ons">${on.length?on.map(id=>`<a href="#/signals/${id}" class="v2-badge" style="--sc:${sigColor(id)}"><i class="v2-dot"></i>${LNAME[id]}</a>`).join(''):'<em>沒有</em>'}</div>${grpTxt(r)?`<em>落底訊號 ${grpTxt(r)}</em>`:''}</div>
    </div>
    ${evs.length?`<div class="v2-evs">${evs.map(e=>`<div class="ev-${e.type}">${chip(e.type,e.type==='review'?(e.act||'復盤'):null)}<b>${e.type==='on'||e.type==='off'||e.type==='strong'?esc(e.label):''}</b><span>${e.type==='note'&&e.dir?`<span class="ntag ntag-${e.dir==='多'?'up':e.dir==='空'?'down':'flat'}">${esc(e.label)}</span>`:''}${esc(e.txt)}</span></div>`).join('')}</div>`:''}
    ${rv?`<a class="v2-rv" href="#/reviews/${rv.id}"><span>每週復盤</span><b>${esc(rv.title)}</b><em>${esc(rv.position||'')}</em></a>`:''}
    <div class="v2-tw"><table class="v2-t"><thead><tr><th>項目</th><th class="r">當天</th><th class="r">較前日</th></tr></thead><tbody>
      ${row('成交金額',r.vol,p.vol,{u:'億'})}${row('外資現貨',r.fiSpot,p.fiSpot,{dp:2,u:'億',sg:true})}
      ${row('外資期貨（相對結算）',r.fiRel,p.fiRel,{u:'口',sg:true})}
      ${row('外資 BP 金額',r.bp,p.bp,{dp:1,sc:1e-5,u:'億'})}${row('外資 SP 金額',r.sp,p.sp,{dp:1,sc:1e-5,u:'億'})}${row('外資 BC 金額',r.bc,p.bc,{dp:1,sc:1e-5,u:'億'})}${row('外資 SC 金額',r.sc,p.sc,{dp:1,sc:1e-5,u:'億'})}
      ${row('微台多單',r.mxLong,p.mxLong,{u:'口'})}${row('微台空單',r.mxShort,p.mxShort,{u:'口'})}${row('微台多單持倉百分位',r.rtLongPct,p.rtLongPct,{u:'%'})}
    </tbody></table></div>`;
}

/* =====================================================================
   復盤（左：每週復盤清單；右：摘要、部位、重點）
   ===================================================================== */
function listReviews(){
  return `<div class="v2-list" id="list"><div class="v2-lg">每週復盤<span>${D.reviews.length}</span></div>`+D.reviews.map(r=>`<a class="v2-item" href="#/reviews/${r.id}" data-k="${r.id}"><span class="v2-in"><b>${esc(r.title)}</b><em><span class="num">${ymd(r.date)}</span>・${esc(r.position||'')}</em></span>${r.act?`<span class="v2-act ${r.act==='加碼'?'up':r.act==='減碼'?'down':''}">${r.act}</span>`:''}</a>`).join('')+`</div>`;
}
function keyPoints(parts){ const out=[]; const walk=a=>(a||[]).forEach(p=>{ (p.items||[]).forEach(x=>{ if(x&&typeof x==='object'&&x.k) out.push(x.t); }); walk(p.sub); }); walk(parts); return out; }
function detailReview(id){
  const el=$('#det'), i=D.reviews.findIndex(r=>r.id===id), r=D.reviews[i<0?0:i], prev=D.reviews[(i<0?0:i)+1];
  const kp=keyPoints(r.parts);
  el.innerHTML=`<div class="v2-dh"><div><span class="v2-badge">${ymd(r.week[0])} – ${ymd(r.week[1]).slice(5)}</span><h2>${esc(r.title)}</h2></div><div class="v2-head-r"><a class="v2-btn" href="${U.reviewUrl(r)}">閱讀全文 →</a></div></div>
    <div class="v2-dsum">
      <div class="v2-big"><span>週收盤</span><b class="num ${cls(r.chg)}">${fmt(r.close)}</b><em class="${cls(r.chg)}">${sign(r.chg)}${fmt(r.chg)}（${sign(r.pct)}${r.pct.toFixed(2)}%）</em></div>
      <div class="v2-big"><span>部位</span><b>${esc(r.position||'—')}</b><em>${esc(r.positionNote||'')}</em></div>
      <div class="v2-big"><span>動作（照持倉圖）</span><b class="${r.act==='加碼'?'up':r.act==='減碼'?'down':''}">${r.act||'—'}</b><em>${r.act?U.actTxt(r,prev&&prev.lev):''}</em></div>
    </div>
    <div class="pills v2-pills">${(r.pills||[]).map(([c,t])=>`<span class="pill ${c}">${t}</span>`).join('')}</div>
    <p class="v2-desc">${r.summary||''}</p>
    ${r.tldr?`<h3 class="v2-h3">三句話</h3><ul class="v2-ul">${r.tldr.map(t=>`<li>${t}</li>`).join('')}</ul>`:''}
    ${kp.length?`<h3 class="v2-h3">重點</h3><ul class="v2-ul key">${kp.map(t=>`<li>${t}</li>`).join('')}</ul>`:''}
    <p class="v2-note"><a href="#/log/${r.date}">看 ${ymd(r.date)} 的籌碼快照 →</a></p>`;
}

/* =====================================================================
   設定
   ===================================================================== */
function vSettings(){
  const d=ST.d, R=d.rows, M=ST.M;
  const opt=(name,v,t,sub,cur)=>`<label class="v2-opt${cur===v?' on':''}"><input type="radio" name="${name}" value="${v}"${cur===v?' checked':''}><span><b>${t}</b><em>${sub}</em></span></label>`;
  $('#view').innerHTML=head('設定','偏好存在這台電腦的瀏覽器裡')+`<div class="v2-set">
    <nav class="v2-subnav"><a href="#set-look">外觀</a><a href="#set-chart">圖表</a><a href="#set-data">資料</a><a href="#set-keys">快速鍵</a><a href="#set-reset" class="danger">重設</a></nav>
    <div class="v2-set-b">
      <section class="v2-card" id="set-look"><div class="v2-ch"><b>主題</b></div><div class="v2-cb v2-opts">
        ${THEMES.map(([v,t,s])=>opt('theme',v,t,s,prefs.theme)).join('')}</div></section>
      <section class="v2-card" id="set-chart"><div class="v2-ch"><b>圖表預設區間</b></div><div class="v2-cb"><p class="v2-note">打開籌碼、訊號的走勢圖時先顯示的期間（日曆天）。</p>${seg('pref-range',RSEG,prefs.range)}</div></section>
      <section class="v2-card" id="set-data"><div class="v2-ch"><b>資料</b></div><div class="v2-cb"><dl class="v2-stats wide">
        <dt>每日籌碼試算表</dt><dd><a href="${S.sheetUrl}" target="_blank" rel="noopener">開啟</a>・${ymd(R[0].date)} – ${ymd(R[R.length-1].date)}，${fmt(R.length,0)} 個交易日</dd>
        <dt>信用交易試算表</dt><dd><a href="${S.marginSheetUrl}" target="_blank" rel="noopener">開啟</a>・${M?`更新至 ${M.updated}`:'讀不到'}</dd>
        <dt>每週復盤</dt><dd>${D.reviews.length} 篇（${ymd(D.reviews[D.reviews.length-1].date)} – ${ymd(D.reviews[0].date)}）</dd>
        <dt>快取</dt><dd>每日籌碼讀取後在這個分頁保留 10 分鐘</dd></dl>
        <button type="button" class="v2-btn" id="reload">清除快取並重新讀取</button></div></section>
      <section class="v2-card" id="set-keys"><div class="v2-ch"><b>快速鍵</b></div><div class="v2-cb"><dl class="v2-stats wide keys">
        <dt><kbd>Ctrl</kbd> <kbd>K</kbd>　或　<kbd>/</kbd></dt><dd>搜尋面板：跳到分類、指標、燈號、復盤或日期（輸入 11/24）</dd>
        <dt><kbd>1</kbd> – <kbd>6</kbd></dt><dd>切換左側分類</dd>
        <dt><kbd>↑</kbd> <kbd>↓</kbd></dt><dd>在清單裡上下移動</dd>
        <dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>事件紀錄：前一個／後一個交易日</dd>
        <dt><kbd>Esc</kbd></dt><dd>關閉搜尋面板、離開輸入框</dd></dl></div></section>
      <section class="v2-card v2-m-only"><div class="v2-ch"><b>其他頁面</b></div><div class="v2-cb v2-links v2-links-m"><a href="home.html">原主頁</a><a href="chips.html">每日籌碼</a><a href="signals.html">訊號回測</a><a href="topics.html">搜尋與主題</a><a href="dashboard-v1.html">儀表板v1</a></div></section>
      <section class="v2-card danger" id="set-reset"><div class="v2-ch"><b>重設</b></div><div class="v2-cb"><p class="v2-note">把主題、預設區間恢復成預設值。</p><button type="button" class="v2-btn danger" id="resetPrefs">重設偏好</button></div></section>
    </div></div>`;
  $$('input[name="theme"]').forEach(x=>x.onchange=()=>{ prefs.theme=x.value; savePrefs(); applyTheme(); vSettings(); });
  $$('.v2-seg[data-seg="pref-range"] button').forEach(b=>b.onclick=()=>{ prefs.range=b.dataset.v; savePrefs(); vSettings(); });
  $('#reload').onclick=()=>{ try{ Object.keys(sessionStorage).filter(k=>k.startsWith('mtx-')).forEach(k=>sessionStorage.removeItem(k)); }catch(e){} location.reload(); };
  $('#resetPrefs').onclick=()=>{ try{ localStorage.removeItem(PREF_KEY); }catch(e){} location.reload(); };
}

/* =====================================================================
   路由：#/分類/項目
   ===================================================================== */
const MD={
  chips:{list:listChips, detail:detailChip, first:()=> 'bp', title:'籌碼', sub:()=>`${IND.length} 項指標・點一下看歷史位置與走勢`},
  signals:{list:listSignals, detail:detailSignal, first:()=>{ const on=['bp','bpv','bpx','bcy','bcg','bcx','strong'].find(id=>ST.lights.out[id].on); return on||'bp'; }, title:'訊號', sub:()=>'燈號全部逐日判斷（當天以前資料的前 p%，2012 起）'},
  log:{list:listLog, detail:detailLog, first:()=>ST.L.date, title:'事件紀錄', sub:()=>`亮燈、熄燈、強烈落底、復盤、短評，共 ${fmt(buildEvents().length,0)} 筆・點一下看那天的籌碼快照`},
  reviews:{list:listReviews, detail:detailReview, first:()=>D.reviews[0].id, title:'復盤', sub:()=>`共 ${D.reviews.length} 篇・部位一律寫倍數`}
};
// 手機版整頁一起捲動，不把選中的項目捲進畫面（捲動位置由 render 還原）
function markList(k){ const it=$$('#list .v2-item'); it.forEach(x=>x.classList.toggle('on',x.dataset.k===k)); const a=it.find(x=>x.dataset.k===k); if(a&&!isM()) a.scrollIntoView({block:'nearest'}); }
function bindList(area){
  if(area==='chips'){ const q=$('#chipQ'); q.oninput=()=>{ ST.chipQ=q.value; const pos=q.selectionStart; $('#lp').innerHTML=listChips(); bindList('chips'); const nq=$('#chipQ'); nq.focus(); nq.setSelectionRange(pos,pos); markList(ST.cur); }; }
  if(area==='log'){
    const F=ST.log, redo=(keepFocus)=>{ $('#lp').innerHTML=listLog(); bindList('log'); markList(ST.cur); if(keepFocus){ const q=$('#logQ'); q.focus(); q.setSelectionRange(q.value.length,q.value.length); } };
    $('#logQ').oninput=e=>{ F.q=e.target.value; F.limit=300; redo(true); };
    $$('.v2-seg[data-seg="period"] button').forEach(b=>b.onclick=()=>{ F.period=b.dataset.v; F.limit=300; redo(); });
    $$('.v2-chip').forEach(b=>b.onclick=()=>{ const t=b.dataset.t; F.types.has(t)?F.types.delete(t):F.types.add(t); if(!F.types.size) F.types=new Set(Object.keys(TYPES)); F.limit=300; redo(); });
    $('#logLight').onchange=e=>{ F.light=e.target.value; if(F.light!=='all'){ F.types=new Set(['on','off','strong']); } F.limit=300; redo(); };
    const more=$('#logMore'); if(more) more.onclick=()=>{ F.limit+=300; redo(); };
    $$('#list tr.v2-item').forEach(tr=>tr.onclick=()=>{ location.hash=tr.dataset.href; });
  }
}
/* 手機版（視窗寬 1099px 以下，dash2.css 同一個斷點）：清單與詳細拆成兩層——#/chips 只顯示清單，#/chips/bp 只顯示詳細；
   整頁一起捲動，離開清單或總覽時記住捲動位置，回來時還原 */
const MQ=matchMedia('(max-width:1099px)'), isM=()=>MQ.matches;
function render(){
  const h=location.hash.replace(/^#\/?/,''), [a0,...rest]=h.split('/');
  const area=AREAS.some(x=>x[0]===a0)?a0:'overview', id=decodeURIComponent(rest.join('/'))||null;
  const mob=isM(), V=MD[area], det=mob&&!!V&&!!id, key=area+'/'+(det?id:'');
  if(mob&&ST.lastKey) ST.scrollMem[ST.lastKey]=window.scrollY;
  closePop(); killCharts(); markNav(area);   // 換頁時先關掉懸浮視窗
  document.title=`${AREAS.find(x=>x[0]===area)[1]}｜MTX 復盤筆記`;
  topbar(area,det); $('#view').classList.toggle('m-det',det);
  const done=()=>{ ST.lastKey=key; if(mob) window.scrollTo({top:det?0:(ST.scrollMem[key]||0),behavior:'instant'}); };   // style.css 設了 scroll-behavior:smooth，還原位置要直接跳過去
  if(!V){ ST.area=area; if(area==='overview') vOverview(); else vSettings(); $('#view').scrollTop=0; done(); return; }
  if(ST.area!==area){   // 換分類才重畫清單（同一分類只換右邊，清單捲動位置不變）
    $('#view').innerHTML=head(V.title,V.sub())+`<div class="v2-md v2-md-${area}"><section class="v2-lp" id="lp">${V.list()}</section><section class="v2-det" id="det"></section></div>`;
    bindList(area); ST.area=area;
  }
  if(mob&&!id){ markList(ST.curA[area]); done(); return; }   // 手機清單層：標出上次看的項目，不畫詳細
  const k=id||V.first();
  ST.cur=ST.curA[area]=k; markList(k); V.detail(k); $('#det').scrollTop=0; done();
}

/* =====================================================================
   搜尋面板（Ctrl+K）
   ===================================================================== */
let palSel=0, palItems=[];
function palAll(){
  const it=[];
  AREAS.forEach(([k,t,s])=>it.push({g:'分類',label:t,hint:s,href:'#/'+k}));
  IND.forEach(I=>it.push({g:'籌碼指標',label:I.n,hint:I.g,href:'#/chips/'+I.k}));
  sigGroups().forEach(([g,ids])=>ids.forEach(id=>it.push({g:'燈號',label:sigName(id),hint:g,href:'#/signals/'+id})));
  D.reviews.forEach(r=>it.push({g:'復盤',label:r.title,hint:ymd(r.date),href:'#/reviews/'+r.id}));
  THEMES.filter(([v])=>v!==prefs.theme).forEach(([v,t,s])=>it.push({g:'動作',label:`切換主題：${t}`,hint:s,act:()=>{ prefs.theme=v; savePrefs(); applyTheme(); ST.area=null; render(); }}));
  [['原主頁','home.html'],['每日籌碼頁','chips.html'],['訊號回測頁','signals.html'],['搜尋與主題頁','topics.html'],['儀表板v1','dashboard-v1.html']].forEach(([l,u])=>it.push({g:'開啟頁面',label:l,hint:u,href:u}));
  return it;
}
function palDate(q){
  let m=q.match(/^(\d{4})[\/\-.]?(\d{1,2})[\/\-.]?(\d{1,2})$/), y, mo, d;
  if(m){ [y,mo,d]=[m[1],m[2],m[3]]; } else { m=q.match(/^(\d{1,2})[\/\-.](\d{1,2})$/); if(!m) return null; mo=m[1]; d=m[2];
    const L=ST.L.date; y=L.slice(0,4); if(`${y}-${mo.padStart(2,'0')}-${d.padStart(2,'0')}`>L) y=String(+y-1); }
  const s=`${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`; return /^\d{4}-\d\d-\d\d$/.test(s)?s:null;
}
function palRender(){
  const q=$('#palQ').value.trim().toLowerCase(), toks=q.split(/\s+/).filter(Boolean);
  palItems=palAll().filter(x=>toks.every(t=>(x.label+' '+x.hint+' '+x.g).toLowerCase().includes(t)));
  const dt=palDate(q); if(dt) palItems.unshift({g:'日期',label:`${ymd(dt)} 的籌碼快照`,hint:'事件紀錄',href:'#/log/'+dt});
  if(!q) palItems=palItems.filter(x=>x.g==='分類'||x.g==='動作'||x.g==='開啟頁面');
  palSel=Math.min(palSel,Math.max(0,palItems.length-1));
  let g='';
  $('#palL').innerHTML=palItems.slice(0,60).map((x,i)=>(x.g!==g?`<div class="v2-pal-g">${g=x.g}</div>`:'')+`<a class="v2-pal-i${i===palSel?' on':''}" data-i="${i}" href="${x.href||'#'}"><b>${esc(x.label)}</b><em>${esc(x.hint)}</em></a>`).join('')||'<p class="v2-empty">找不到。試試指標名稱、燈號、復盤標題或日期（11/24）。</p>';
  $$('#palL .v2-pal-i').forEach(a=>{ a.onclick=e=>{ e.preventDefault(); palGo(+a.dataset.i); }; a.onmousemove=()=>{ if(palSel!==+a.dataset.i){ palSel=+a.dataset.i; $$('#palL .v2-pal-i').forEach(x=>x.classList.toggle('on',+x.dataset.i===palSel)); } }; });
}
function palGo(i){ const x=palItems[i]; if(!x) return; closePal(); if(x.act) x.act(); else if(x.href.startsWith('#')) location.hash=x.href; else location.href=x.href; }
function openPal(){
  const p=$('#pal'); p.hidden=false;
  // 手機版：面板占滿整個畫面，輸入框右邊多一個「取消」（沒有 Esc 鍵）；placeholder 改短
  p.innerHTML=`<div class="v2-pal-box" role="dialog" aria-label="搜尋面板"><div class="v2-pal-in"><input id="palQ" type="search" enterkeyhint="go" placeholder="${isM()?'指標、燈號、復盤或日期（11/24）':'跳到分類、指標、燈號、復盤，或輸入日期（11/24）…'}" autocomplete="off"><button type="button" class="v2-pal-x" id="palX">取消</button></div><div class="v2-pal-l" id="palL"></div>
    <div class="v2-pal-f"><span><kbd>↑</kbd><kbd>↓</kbd> 選擇</span><span><kbd>Enter</kbd> 開啟</span><span><kbd>Esc</kbd> 關閉</span></div></div>`;
  $('#palX').onclick=closePal;
  palSel=0; palRender(); const q=$('#palQ'); q.focus();
  q.oninput=()=>{ palSel=0; palRender(); };
  q.onkeydown=e=>{
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); palSel=Math.max(0,Math.min(Math.min(palItems.length,60)-1,palSel+(e.key==='ArrowDown'?1:-1)));
      $$('#palL .v2-pal-i').forEach(x=>x.classList.toggle('on',+x.dataset.i===palSel)); const a=$(`#palL .v2-pal-i[data-i="${palSel}"]`); if(a) a.scrollIntoView({block:'nearest'}); }
    else if(e.key==='Enter'){ e.preventDefault(); palGo(palSel); }
    else if(e.key==='Escape'){ e.preventDefault(); closePal(); }
  };
  p.onclick=e=>{ if(e.target===p) closePal(); };
}
function closePal(){ const p=$('#pal'); p.hidden=true; p.innerHTML=''; }

/* ---------- 鍵盤 ---------- */
document.addEventListener('keydown',e=>{
  const typing=/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){ e.preventDefault(); $('#pal').hidden?openPal():closePal(); return; }
  // 懸浮視窗開著時：Esc 關閉；籌碼快照可用 ←／→ 換交易日；其他快速鍵不作用
  if($('#pop')){
    if(e.key==='Escape'){ e.preventDefault(); closePop(); }
    else if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&ST.pop&&ST.pop.a==='log'){
      const mk=ST.lights.mk; let i=mk.idxOf.get(ST.pop.id); if(i==null) i=mk.lastOnOrBefore(dayNumOf(ST.pop.id));
      const r=mk.rows[i+(e.key==='ArrowRight'?1:-1)]; if(r){ e.preventDefault(); openPop('#/log/'+r.date); }
    }
    return;
  }
  if(!$('#pal').hidden||!ST.d) return;
  if(typing){ if(e.key==='Escape') e.target.blur(); return; }
  if(e.ctrlKey||e.metaKey||e.altKey) return;
  if(e.key==='/'){ e.preventDefault(); const f=$('.v2-filter'); if(f) f.focus(); else openPal(); return; }
  if(/^[1-6]$/.test(e.key)){ location.hash='#/'+AREAS[+e.key-1][0]; return; }
  if((e.key==='ArrowDown'||e.key==='ArrowUp')&&MD[ST.area]){
    const it=$$('#list .v2-item'); if(!it.length) return; e.preventDefault();
    let i=it.findIndex(x=>x.classList.contains('on')); i=Math.max(0,Math.min(it.length-1,i+(e.key==='ArrowDown'?1:-1)));
    history.replaceState(null,'',it[i].getAttribute('href')||it[i].dataset.href); render(); return;
  }
  if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&ST.area==='log'){
    const mk=ST.lights.mk; let i=mk.idxOf.get(ST.cur); if(i==null) return; i+=e.key==='ArrowRight'?1:-1;
    if(mk.rows[i]){ e.preventDefault(); history.replaceState(null,'','#/log/'+mk.rows[i].date); render(); }
  }
});

/* ---------- 資料：第一次讀取，以及切回分頁時試算表有更新（S.watch） ---------- */
function setData(d,M){
  ST.d=d; ST.M=M; ST.L=d.rows[d.rows.length-1]; ST.lights=U.dashLights(d);
  ST.events=null; ST.bt=null; IND.forEach(I=>{ delete I._s; });   // 由舊資料算出來的快取
}
// 用新資料重畫目前的畫面：分類、項目、懸浮視窗、捲動位置都維持原樣。讀取失敗就留著原本的畫面
function refresh(){
  Promise.all([S.load(), U.loadMargin().catch(()=>ST.M)]).then(([d,M])=>{
    const SEL=['#view','#lp','#det'], top=SEL.map(s=>{ const e=$(s); return e?e.scrollTop:0; }), y=window.scrollY, pop=ST.pop;
    setData(d,M); ST.area=null; sidebar(); render();
    SEL.forEach((s,i)=>{ const e=$(s); if(e&&!pop) e.scrollTop=top[i]; });
    window.scrollTo({top:y,behavior:'instant'});
    if(pop){ openPop('#/'+pop.a+'/'+encodeURIComponent(pop.id)); const e=$('#pop .v2-pop-b'); if(e) e.scrollTop=top[2]; }
  }).catch(()=>{});
}

/* ---------- 啟動 ---------- */
applyTheme();
sidebar();
{ const a=(location.hash.match(/^#\/?([a-z]+)/)||[])[1]; topbar(AREAS.some(x=>x[0]===a)?a:'overview',false); }   // 讀資料前先放上手機版標題列
if('scrollRestoration' in history) history.scrollRestoration='manual';   // 捲動位置由 render 自己還原
U.onQuote(q=>{ ST.q=q; paintIdx(); });   // 左上角加權指數：即時報價（盤中每 15 秒）
Promise.all([S.load(), U.loadMargin().catch(()=>null)]).then(([d,M])=>{
  setData(d,M);
  sidebar(); render();
  window.addEventListener('hashchange',()=>{ ST.nav++; render(); });
  MQ.addEventListener('change',()=>{ ST.area=null; render(); });   // 電腦版與手機版互換（轉向、調整視窗）：重畫版面
  window.__v2=ST;   // 方便在主控台檢查
  S.watch(refresh);
}).catch(e=>{ $('#view').innerHTML=`<p class="v2-empty">暫時讀不到每日籌碼試算表（${esc(e.message)}），請稍後重新整理。</p>`; });
})();
