/* MTX 復盤筆記 — 頁面渲染（主頁與每週復盤共用） */
(function(){
'use strict';
const D = window.MTX;
const UP='#EF4444', DN='#10B981', PURPLE='#A855F7';
const $ = s => document.querySelector(s);
const fmt = (n,d=2) => Number(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const cls = v => v>0?'up':v<0?'down':'flat';
const sign = v => v>0?'+':'';
const md = s => s.slice(5).replace('-','/');
const WD = ['日','一','二','三','四','五','六'];
const weekday = s => '週'+WD[new Date(s+'T00:00:00Z').getUTCDay()];
const dayNumOf = s => Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10))/864e5;   // 日期 → 日曆天序號（天數一律用日曆天相減）

const page = document.body.dataset.page;
const base = page==='review' ? '../' : '';
const reviewUrl = r => `${base}reviews/${r.id}.html`;
const pdfUrl = r => base + 'notes-pdf/' + encodeURIComponent(r.pdf);

// daily with change
const DAILY = D.daily.map(([t,c],i,a)=>{ const p=i?a[i-1][1]:null; return {time:t,value:c,chg:p==null?null:c-p,pct:p==null?null:(c-p)/p*100}; });
const dayOf = t => DAILY.find(d=>d.time===t);

/* ---------- nav ---------- */
function nav(activeId){
  const onChips = activeId==='chips', onTopics = activeId==='topics', onSignals = activeId==='signals', onDash = activeId==='dash';
  $('#nav').innerHTML = `<div class="nav-in"><a class="brand" href="${base}index.html"><div class="brand-logo">MTX</div><span>復盤筆記</span></a>
    <nav class="nav-tabs">
      <a href="${base}dashboard-v1.html" class="tab-dash${onDash?' on':''}" aria-label="儀表板v1（電腦版）" title="儀表板v1（電腦版）"><i class="ico">▦</i><span class="lbl"><span class="lbl-long">儀表板</span>v1</span></a>
      <a href="${base}index.html" class="tab-dash" aria-label="儀表板v2（首頁）" title="儀表板v2（首頁）"><i class="ico">▦</i><span class="lbl"><span class="lbl-long">儀表板</span>v2</span></a>
      <a href="${base}home.html#list" class="tab-review${onChips||onTopics||onSignals||onDash?'':' on'}"><i class="ico">▤</i>每週復盤<span class="cnt">${D.reviews.length}</span></a>
      <a href="${base}chips.html" class="tab-chips${onChips?' on':''}"><i class="live"></i>每日籌碼</a>
      <a href="${base}signals.html" class="tab-signals${onSignals?' on':''}" aria-label="訊號回測"><i class="ico">◎</i><span class="lbl">訊號回測</span></a>
      <a href="${base}topics.html" class="tab-search${onTopics?' on':''}" aria-label="搜尋與主題"><i class="ico">⌕</i><span class="lbl">搜尋</span></a>
    </nav></div>`;
  liveTicker();
}

/* ---------- 即時大盤指數（導覽列）----------
   LIVE_URL：Cloudflare Worker 網址（worker/taiex.js），盤中約 5 秒級報價。
   留空或讀取失敗時，改用證交所盤後「價格指數」的最新收盤。 */
const LIVE_URL = 'https://mtx-notes-taiex.maoji-yw.workers.dev/';
const TWSE_CLOSE = 'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?response=json&type=IND';
function tpeNow(){ const d=new Date(Date.now()+8*3600e3); return {day:d.getUTCDay(), hm:d.getUTCHours()*100+d.getUTCMinutes(), ymd:d.toISOString().slice(0,10).replace(/-/g,'')}; }
const inSession = () => { const t=tpeNow(); return t.day>=1&&t.day<=5&&t.hm>=845&&t.hm<=1335; };
async function quoteLive(){
  const r=await fetch(LIVE_URL,{cache:'no-store'}); if(!r.ok) throw new Error(r.status);
  const j=await r.json(); if(j.price==null&&j.prev==null) throw new Error('empty');
  const px=j.price!=null?j.price:j.prev, closed=j.date!==tpeNow().ymd||j.time>='13:30';
  return {px, chg:px-j.prev, pct:(px-j.prev)/j.prev*100, date:j.date, time:j.time, live:!closed};
}
async function quoteClose(){
  const K='mtx-taiex-close';
  try{ const c=JSON.parse(sessionStorage.getItem(K)); if(c&&Date.now()-c.at<10*60e3) return c.q; }catch(e){}
  const j=await (await fetch(TWSE_CLOSE)).json();
  let row; (j.tables||[]).some(t=>(row=(t.data||[]).find(r=>r[0]==='發行量加權股價指數')));
  if(!row) throw new Error('no row');
  const num=s=>parseFloat(String(s).replace(/,/g,'')), down=/-/.test(row[2].replace(/<[^>]*>/g,''));
  const q={px:num(row[1]), chg:(down?-1:1)*num(row[3]), pct:num(row[4]), date:j.date, time:'13:30', live:false};
  try{ sessionStorage.setItem(K,JSON.stringify({at:Date.now(),q})); }catch(e){}
  return q;
}
/* 報價輪詢：盤中每 15 秒、其他時間每 5 分鐘；導覽列與儀表板v2 共用（onQuote 訂閱，q＝null 表示讀不到） */
let tickTimer=null, tickLast, tickSubs=[];
async function tick(){
  clearTimeout(tickTimer);
  let q=null;
  if(LIVE_URL){ try{ q=await quoteLive(); }catch(e){} }
  if(!q){ try{ q=await quoteClose(); }catch(e){} }
  tickLast=q; tickSubs.forEach(f=>f(q));
  tickTimer=setTimeout(tick, LIVE_URL&&inSession()?15e3:5*60e3);
}
function onQuote(fn){
  tickSubs.push(fn);
  if(tickLast!==undefined) fn(tickLast);
  if(tickSubs.length===1){
    document.addEventListener('visibilitychange',()=>{ if(document.hidden) clearTimeout(tickTimer); else tick(); });
    tick();
  }
}
function liveTicker(){
  // 導覽列重畫時直接畫上次的報價，不重複訂閱
  if(liveTicker.draw){ if(tickLast!==undefined) liveTicker.draw(tickLast); return; }
  onQuote(liveTicker.draw=q=>{
    const inner=$('#nav .nav-in'); if(!inner) return;
    let el=$('#tick');
    if(!q){ if(el&&!el.innerHTML) el.remove(); return; }
    if(!el){ el=document.createElement('div'); el.id='tick'; el.className='tick'; inner.insertBefore(el,inner.querySelector('.nav-tabs')); }
    const c=cls(q.chg), dt=`${q.date.slice(4,6)}/${q.date.slice(6,8)}`;
    el.innerHTML=`<span class="tk-l">加權</span><b class="num ${c}">${fmt(q.px,2)}</b><span class="num ${c}">${sign(q.chg)}${fmt(q.chg,2)}（${sign(q.pct)}${q.pct.toFixed(2)}%）</span>`+
      `<em class="${q.live?'on':''}">${q.live?`<i class="live"></i>盤中 ${q.time.slice(0,5)}`:`收盤 ${dt}`}</em>`;
    el.title=q.live?'證交所即時報價（約 5 秒延遲），盤中每 15 秒更新':`證交所 ${dt} 收盤`;
  });
}

/* ---------- charts ---------- */
// 圖表配色：儀表板是淺色「計分板」風格（2026-11-30 POC），其他頁維持深色
// 儀表板v2 可切換主題（<html data-theme>：dark／light＝Keyspace 的深色／淺色，paper＝計分板），圖表建立時讀目前主題
const CT_PAPER={bg:'#FFFDF7',text:'#55524A',grid:'rgba(17,17,17,.07)',border:'#111111',cross:'#111111',label:'#111111'};
const CT_DARK={bg:'#151A23',text:'#8A94A7',grid:'rgba(35,43,58,.6)',border:'#232B3A',cross:'#5D677B',label:'#2E3850'};
// Keyspace 的配色（tokens.css 的 oklch 換算成 sRGB）：surface-panel、ink-muted、line-hair、ink-faint
const CT_KS_DARK={bg:'#12171A',text:'#7A8187',grid:'rgba(32,37,40,.9)',border:'#202528',cross:'#4D5459',label:'#30363B',font:"'Geist Mono',monospace"};
const CT_KS_LIGHT={bg:'#FCFEFF',text:'#6C7378',grid:'rgba(219,223,226,.8)',border:'#DBDFE2',cross:'#999FA4',label:'#474E53',font:"'Geist Mono',monospace"};
const chartTheme = () => { const t=document.documentElement.dataset.theme;
  if(page==='dash'||t==='paper') return CT_PAPER;
  if(page==='dash2') return t==='light'?CT_KS_LIGHT:CT_KS_DARK;
  return CT_DARK; };
function baseChart(el,extra){
  const CT=chartTheme();
  const ch=LightweightCharts.createChart(el,{
    autoSize:true,
    layout:{background:{type:'solid',color:CT.bg},textColor:CT.text,fontSize:11,fontFamily:CT.font||"'JetBrains Mono',monospace"},
    grid:{vertLines:{visible:false},horzLines:{color:CT.grid}},
    rightPriceScale:{borderColor:CT.border},
    timeScale:{borderColor:CT.border,fixLeftEdge:true,fixRightEdge:true,minBarSpacing:0.05},
    crosshair:{mode:LightweightCharts.CrosshairMode.Magnet,vertLine:{color:CT.cross,labelBackgroundColor:CT.label},horzLine:{color:CT.cross,labelBackgroundColor:CT.label}},
    // 全站圖表：電腦點一下圖表後才用滾輪放大縮小（見 clickToZoom）、按住拖曳左右移動；手機兩指縮放、左右滑動（上下滑仍捲動頁面）
    handleScroll:{mouseWheel:false,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},
    handleScale:{mouseWheel:false,pinch:true,axisPressedMouseMove:{time:true,price:false},axisDoubleClickReset:false},
    localization:{locale:'zh-TW'}
  });
  if(extra) ch.applyOptions(extra);   // 逐層合併（只改傳入的項目，例如 timeScale.visible 不會蓋掉 fixLeftEdge）
  clickToZoom(ch,el);
  return ch;
}
/* 電腦版：滾輪平常用來捲動頁面；點一下圖表後，滾輪才變成放大縮小（圖表加外框）；滑鼠一離開圖表就恢復捲動頁面，要縮放得再點一次。
   滑鼠停在還沒啟用的圖表上時顯示一行提示，移開或點下去就消失。手機不受影響（兩指縮放）。 */
function clickToZoom(ch,el){
  if(getComputedStyle(el).position==='static') el.style.position='relative';
  let on=false;
  const tip=document.createElement('div'); tip.className='zoom-tip'; tip.textContent='點一下圖表，就能用滾輪放大縮小'; el.appendChild(tip);
  const set=v=>{ on=v; ch.applyOptions({handleScale:{mouseWheel:v}}); el.classList.toggle('zoom-on',v); tip.classList.toggle('on',false); };
  el.addEventListener('pointerenter',e=>{ if(e.pointerType==='mouse'&&!on) tip.classList.add('on'); });
  el.addEventListener('pointerdown',e=>{ if(e.pointerType==='mouse'&&!on) set(true); });
  el.addEventListener('pointerleave',e=>{ if(e.pointerType!=='mouse') return; tip.classList.remove('on'); if(on) set(false); });
}
/* 多張圖共用時間軸：任一張被縮放或拖曳，其他張跟著同步；onChange 收到目前顯示的起訖日期 */
const timeStr = t => typeof t==='string'?t:(t&&t.year?`${t.year}-${String(t.month).padStart(2,'0')}-${String(t.day).padStart(2,'0')}`:null);
function syncCharts(charts,onChange){
  let lastKey='', lastAt=0, active=null, t=0;
  const apply=(from,to,except)=>{ lastKey=from+'|'+to; lastAt=Date.now(); charts.forEach(c=>{ if(c!==except) try{ c.timeScale().setVisibleRange({from,to}); }catch(e){} }); };
  // 記住使用者正在操作哪一張圖，其他張被同步時發出的變動不再往回傳（避免來回震盪）
  charts.forEach(c=>{ const el=c.chartElement&&c.chartElement(); if(el) ['pointerdown','wheel','touchstart'].forEach(ev=>el.addEventListener(ev,()=>{ active=c; },{passive:true})); });
  charts.forEach(src=>src.timeScale().subscribeVisibleTimeRangeChange(r=>{
    if(!r) return; const from=timeStr(r.from), to=timeStr(r.to), key=from+'|'+to;
    if(key===lastKey) return;
    // 只有使用者正在操作的那張圖會帶動其他圖；程式設定或資料較短的圖回報的範圍不往回傳
    if(src!==active) return;
    apply(from,to,src);
    if(onChange){ clearTimeout(t); t=setTimeout(()=>onChange(from,to),250); }
  }));
  return { set:(from,to)=>{ active=null; apply(from,to,null); } };   // 按鈕或日期欄位設定的區間：不算使用者在圖上操作
}
function indexChart(el,legendEl,{markers=[],highlight=null,clickable=false}={}){
  if(!window.LightweightCharts){ el.innerHTML='<p style="padding:20px;color:#8A94A7">圖表載入失敗（需要網路連線）</p>'; return; }
  const ch=baseChart(el);
  const s=ch.addAreaSeries({lineColor:'#60A5FA',topColor:'rgba(96,165,250,.25)',bottomColor:'rgba(96,165,250,.02)',lineWidth:2,priceFormat:{type:'price',precision:0,minMove:1}});
  s.setData(DAILY.map(d=>({time:d.time,value:d.value})));
  if(highlight){
    const hs=ch.addLineSeries({color:'#F59E0B',lineWidth:3,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false});
    const i0=DAILY.findIndex(d=>d.time>=highlight[0]); const i1=DAILY.map(d=>d.time<=highlight[1]).lastIndexOf(true);
    hs.setData(DAILY.slice(Math.max(0,i0-1),i1+1).map(d=>({time:d.time,value:d.value})));
  }
  s.setMarkers(markers.slice().sort((a,b)=>a.time<b.time?-1:1));
  s.createPriceLine({price:D.campaign.high.value,color:'#5D677B',lineWidth:1,lineStyle:2,axisLabelVisible:true,title:'前高'});
  ch.timeScale().fitContent();
  const show = d => { if(!d){ d=DAILY[DAILY.length-1]; }
    legendEl.innerHTML = `<b>${d.time.replace(/-/g,'/')}</b> 加權指數 <b class="num">${fmt(d.value)}</b>` + (d.chg==null?'':` <span class="num ${cls(d.chg)}">${sign(d.chg)}${fmt(d.chg)} (${sign(d.pct)}${d.pct.toFixed(2)}%)</span>`); };
  show(); ch.subscribeCrosshairMove(p=>show(p&&p.time?dayOf(p.time):null));
  if(clickable) ch.subscribeClick(p=>{ if(!p||!p.time) return; const r=D.reviews.find(r=>r.date===p.time); if(r) location.href=reviewUrl(r); });
  return ch;
}
function chipCharts(ids,C,{end=null,days=90}={}){
  if(!window.LightweightCharts) return;
  let idx=C.dates.map((d,i)=>i).filter(i=>!end||C.dates[i]<=end);
  if(idx.length){ const t1=dayNumOf(C.dates[idx[idx.length-1]]); idx=idx.filter(i=>dayNumOf(C.dates[i])>t1-days); }   // 近 N 個日曆天
  const pick=(arr)=>idx.map(i=>({time:C.dates[i],v:arr[i]})).filter(x=>x.v!=null);
  const empty=(id,arr)=>{ if(pick(arr).length) return false; $(id).innerHTML='<p class="mini-empty">此期間沒有這項籌碼資料</p>'; return true; };
  ids.forEach(id=>$(id).innerHTML='');
  if(!empty(ids[0],C.fiOI)){
    const c1=baseChart($(ids[0])); const h1=c1.addHistogramSeries({priceFormat:{type:'volume'}});
    h1.setData(pick(C.fiOI).map(x=>({time:x.time,value:x.v,color:x.v>=0?UP:(x.v<=-10000?DN:'rgba(16,185,129,.5)')})));
    h1.createPriceLine({price:-20000,color:'#F59E0B',lineStyle:2,lineWidth:1,title:'−2萬'}); c1.timeScale().fitContent();
  }
  if(!empty(ids[1],C.fiBP)){
    const c2=baseChart($(ids[1])); const h2=c2.addHistogramSeries({priceFormat:{type:'volume'}});
    h2.setData(pick(C.fiBP).map(x=>({time:x.time,value:x.v,color:x.v>=2500000?'#A855F7':x.v>=2000000?'rgba(168,85,247,.6)':'rgba(96,165,250,.5)'})));
    // BP紅燈門檻：試算表資料用逐日滾動門檻（歷史前 2%）；退回筆記數字時用 36.4 億（3,640,000 千元）
    if(C.fiBPThr){ const l2=c2.addLineSeries({color:UP,lineStyle:2,lineWidth:1,title:'BP紅燈',priceLineVisible:false,crosshairMarkerVisible:false,priceFormat:{type:'volume'}});
      l2.setData(pick(C.fiBPThr).map(x=>({time:x.time,value:x.v}))); }
    else h2.createPriceLine({price:3640000,color:UP,lineStyle:2,lineWidth:1,title:'BP紅燈'});
    c2.timeScale().fitContent();
  }
  const sub3=$(ids[2]+'s'); if(sub3) sub3.textContent=C.micro?'柱＝微台多單（口）・線＝微台持倉百分位':'柱＝口數・線＝持倉比';
  if(!empty(ids[2],C.rtLong)){
    const c3=baseChart($(ids[2]),{leftPriceScale:{visible:true,borderColor:'#232B3A'}});
    const h3=c3.addHistogramSeries({priceScaleId:'left',priceFormat:{type:'volume'},color:'rgba(239,68,68,.35)'});
    h3.setData(pick(C.rtLong).map(x=>({time:x.time,value:x.v})));
    const l3=c3.addLineSeries({color:'#F59E0B',lineWidth:2,priceFormat:{type:'custom',formatter:v=>v.toFixed(0)+'%'}});
    l3.setData(pick(C.rtPct).map(x=>({time:x.time,value:x.v}))); c3.timeScale().fitContent();
  }
}
/* 籌碼小圖：優先讀 Google 試算表，失敗時退回 data.js 裡筆記截圖判讀的數字 */
function withChips(ids,opts,noteEl){
  ids.forEach(id=>$(id).innerHTML='<p class="mini-empty">讀取試算表中…</p>');
  const S=window.MTXSheet;
  const go=(C,live)=>{ chipCharts(ids,C,opts); if(noteEl) noteEl.textContent = live?'資料來源：每日籌碼試算表（即時讀取）':'試算表讀取失敗，改用筆記截圖判讀的數字'; };
  if(!S) return go(D.chips,false);
  S.load().then(d=>go(S.asChips(d),true)).catch(()=>go(D.chips,false));
}
const chipCardsHTML = (p) => `
  <div class="grid3">
    <div class="card"><div class="card-h"><span>外資期貨未平倉</span> <span class="sub">口・相對結算日</span></div><div class="mini" id="${p}1"></div></div>
    <div class="card"><div class="card-h"><span>外資 BP 金額</span> <span class="sub">千元・紫＝過熱</span></div><div class="mini" id="${p}2"></div></div>
    <div class="card"><div class="card-h"><span>散戶多單</span> <span class="sub" id="${p}3s">柱＝口數・線＝持倉比</span></div><div class="mini" id="${p}3"></div></div>
  </div>`;

/* ---------- tables ---------- */
function tableHTML(key){
  const t=D.tables[key]; if(!t) return '';
  const al=i=>t.align&&t.align[i]==='r'?' class="r"':'';
  return `<div class="tbl"><div class="tbl-h">${t.title}</div><div class="tscroll"><table class="t"><thead><tr>${t.cols.map((c,i)=>`<th${al(i)}>${c}</th>`).join('')}</tr></thead>
    <tbody>${t.rows.map((r,ri)=>`<tr${t.hl===ri?' class="hl"':''}>${r.map((c,i)=>`<td${al(i)}${i?' class="num"':''}>${c}</td>`).join('').replace(/class="r" class="num"/g,'class="r num"')}</tr>`).join('')}</tbody></table></div>${t.note?`<div class="tbl-n">${t.note}</div>`:''}</div>`;
}
const pointsHTML = items => `<ul class="points">${items.map(x=>typeof x==='string'?`<li>${x}</li>`:`<li class="key">${x.t}</li>`).join('')}</ul>`;

/* =====================================================================
   主頁
   ===================================================================== */
function dailyCard(el){
  const S=window.MTXSheet; if(!S) return;
  const head=el.querySelector('.feat-tag').outerHTML;
  S.load().then(d=>{
    const R=d.rows, L=R[R.length-1], P=R[R.length-2]||{};
    const lastStrong=[...R].reverse().find(isStrong);
    const F=latest(R,'fiRel').r, FT=latest(R,'fiRel').tag, X=latest(R,'fiSpot'), B=latest(R,'bp'), M=latest(R,'mxLong');
    const cell=(k,v,sub,c='')=>`<div><span>${k}</span><b class="num ${c}">${v}</b>${sub?`<em>${sub}</em>`:''}</div>`;
    el.innerHTML = head + `
      <div class="eyebrow">資料更新至 ${L.date.replace(/-/g,'/')}（${weekday(L.date)}）</div>
      <div class="hero-price"><span class="px num ${cls(L.chg)}">${n2(L.idx)}</span><span class="ch num ${cls(L.chg)}">${sign(L.chg)}${n2(L.chg)}（${sign(L.pct)}${L.pct==null?'—':L.pct.toFixed(2)}%）</span><span class="badge">加權指數收盤</span></div>
      <div class="dgrid">
        ${cell('外資期貨（相對結算）'+FT,n0(F.fiRel)+' 口','較前日 '+(F.fiDelta==null?'—':sign(F.fiDelta)+fmt(F.fiDelta,0)),cls(F.fiRel))}
        ${cell('外資現貨'+X.tag,sign(X.r.fiSpot)+n2(X.r.fiSpot)+' 億','',cls(X.r.fiSpot))}
        ${cell('外資 BP 金額'+B.tag,n0(B.r.bp),'BC '+n0(B.r.bc)+'・SC '+n0(B.r.sc))}
        ${cell('微台多單／空單'+M.tag,n0(M.r.mxLong)+'／'+n0(M.r.mxShort),'多單較前日 '+(M.p.mxLong==null||M.r.mxLong==null?'—':sign(M.r.mxLong-M.p.mxLong)+fmt(M.r.mxLong-M.p.mxLong,0)))}
      </div>
      <div class="sigs"><span class="sigs-h">今日訊號</span>${sigPills(L)}${lastStrong?`<span class="sigs-last">最近強烈落底 <b class="num">${lastStrong.date.replace(/-/g,'/')}</b></span>`:''}</div>
      ${unfilledNote(d)}
      <div class="ctas"><a class="cta amber" href="chips.html">看每日籌碼 →</a></div>`;
  }).catch(()=>{
    el.innerHTML = head + `<p style="color:var(--muted);margin-top:10px">暫時讀不到籌碼試算表，請稍後再試。</p><div class="ctas"><a class="cta amber" href="chips.html">前往每日籌碼 →</a></div>`;
  });
}
/* 主頁波段 KPI：最新收盤與外資 BP 峰值改用每日籌碼試算表（讀不到時保留 data.js 的數字）
   BP 峰值＝前高日以後的最大 BP；紅燈門檻＝BP紅燈（歷史前 2%）定義，與 backtest.js 相同 */
function campaignLive(lo,peakIntra){
  const S=window.MTXSheet; if(!S) return;
  S.load().then(d=>{
    const L=d.rows[d.rows.length-1], kl=$('#kpiLast');
    if(kl&&L&&L.idx!=null){
      const rec=(L.idx-lo)/(peakIntra-lo)*100;
      const sub=L.idx<lo?`已跌破波段低點 ${((L.idx/lo-1)*100).toFixed(2)}%`:`已收復約 ${rec.toFixed(0)}% 跌幅`;
      kl.innerHTML=`<span>最新收盤（${md(L.date)}）</span><b class="num ${cls(L.chg)}">${fmt(L.idx)}</b><em>${sub}</em>`;
    }
    /* 目前部位：從最近一次進場（posBase）依加權收盤推算槓桿 L′＝L×(1+r)÷(1+L×r) */
    const P=D.reviews[0].posBase, kp=$('#kpiPos');
    if(P&&kp&&L&&L.idx!=null&&L.date>=P.date){
      const r=L.idx/P.price-1, lev=P.lev*(1+r)/(1+P.lev*r);
      if(lev>0&&isFinite(lev)){
        kp.innerHTML=`<span>目前部位（推算）</span><b class="num">${lev.toFixed(2)}x</b><em>${md(P.date)} ${P.txt||`以 ${P.lev} 倍進場`}，依 ${md(L.date)} 收盤推算</em>`;
        const hp=$('#heroPos'); if(hp) hp.textContent=`${lev.toFixed(2)}x（推算）`;
      }
    }
    const B=d.bpSeries||[], kb=$('#kpiBP'); if(!kb||!B.length) return;
    const from=D.campaign.high.date, T=S.bpRedLine(B), thr=T[T.length-1].thr; let peak=null, lit=null;
    T.forEach(s=>{
      if(s.date<from) return;
      if(!peak||s.bp>peak.bp) peak=s;
      if(!lit&&s.bp>=s.thr) lit=s;
    });
    if(!peak) return;
    const yi=v=>(v/1e5).toFixed(1)+' 億';   // 試算表金額單位是千元：千元 ÷ 10 萬 ＝ 億
    kb.innerHTML=`<span>外資 BP 峰值（${md(peak.date)}）</span><b class="num" style="color:#C084FC">${yi(peak.bp)}</b><em>紅燈約 ${yi(thr)}，${lit?md(lit.date)+' 觸發':'未觸發'}</em>`;
  }).catch(()=>{});
}
/* 主頁每日短評：讀試算表工作表1「每日短評」欄。最近 5 則直接顯示，更早的照月份收合（最新的月份展開）。
   短評開頭寫「強度＋方向」（例如「強烈看多，」「中等看多，」「看空。」「中立：」）就列入主頁最下面的「判斷回測」；
   強度是方向前面最多 4 個字（強烈、中等、輕微…），方向後面要接標點或空白（避免「多單減少」被當成看多） */
const NOTE_TAG=/^\s*(?:[【\[「(（]\s*([^\s，,。：:、【】\[\]「」()（）]{0,4}?)(看多|看空|偏多|偏空|多|空|中立|中性|觀望)\s*[】\]」)）]|([^\s，,。：:、【】\[\]「」()（）]{0,4}?)(看多|看空|偏多|偏空|多|空|中立|中性|觀望)(?=[\s。：:，,、｜|．.!！]|$))[\s。：:，,、｜|．.!！]*/;
const noteTag=t=>{ const s=String(t), m=s.match(NOTE_TAG); if(!m) return {dir:null,text:s};
  const pre=m[1]??m[3]??'', w=m[2]||m[4], dir=/多/.test(w)?'多':/空/.test(w)?'空':'中立';
  return {dir, label:pre+w, strength:pre, text:s.slice(m[0].length)}; };
const escTxt=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pctJ=(v,d=2)=>v==null?'—':`${sign(v)}${v.toFixed(d)}%`;

// 判斷回測：某天收盤 → N 個日曆天後（當天或之前最後一個交易日）收盤的漲跌（%）；還沒滿 N 天回傳 null
const JUDGE_H=[7,30,90], JUDGE_T={7:1,30:2,90:3};   // 持平門檻（%）：漲跌在 ±門檻以內不算對錯
const closeOn=(rows,date)=>{ let c=null; for(const r of rows){ if(r.date>date) break; c=r; } return c; };
function fwdRet(rows,date,n){
  const a=closeOn(rows,date), t=dayNumOf(date)+n;
  if(!a||dayNumOf(rows[rows.length-1].date)<t) return null;
  let b=a; for(const r of rows){ if(dayNumOf(r.date)>t) break; b=r; }
  return b===a?null:(b.idx-a.idx)/a.idx*100;
}
// 對錯：多＝漲超過門檻、空＝跌超過門檻、中立＝漲跌都在門檻以內；多／空在門檻以內＝持平（不計）
function judge(dir,r,n){
  if(r==null) return null; const t=JUDGE_T[n];
  if(dir==='中立') return Math.abs(r)<=t?'ok':'ng';
  const s=dir==='空'?-r:r; return s>t?'ok':s<-t?'ng':'flat';
}
const JMARK={ok:'<b class="j-ok">✓</b>',ng:'<b class="j-ng">✗</b>',flat:'<span class="dim">持平</span>'};
const jCell=(dir,r,n)=>r==null?'<span class="pend">未到</span>':`<span class="${cls(r)}">${pctJ(r)}</span> ${JMARK[judge(dir,r,n)]}`;
const avgArr=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
// items：[{dir:'多'|'空'|'中立', r:{7,30,90}}]
function judgeStats(items,n){
  const done=items.filter(x=>x.r[n]!=null), cnt=(dir,v)=>done.filter(x=>judge(dir||x.dir,x.r[n],n)===v).length;
  const ok=cnt(null,'ok'), ng=cnt(null,'ng'), bok=cnt('多','ok'), bng=cnt('多','ng');
  const dirs=done.filter(x=>x.dir!=='中立');
  return {n:done.length, pending:items.length-done.length, ok, ng, flat:done.length-ok-ng,
    hit:ok+ng?ok/(ok+ng):null, bull:bok+bng?bok/(bok+bng):null,
    ev:avgArr(dirs.map(x=>x.dir==='空'?-x.r[n]:x.r[n])), evBull:avgArr(dirs.map(x=>x.r[n]))};
}
const hitTxt=v=>v==null?'—':`${(v*100).toFixed(0)}%`;
const JUDGE_MIN=30;   // 少於這個數字就標「樣本不足」
function judgeTable(items,labels){
  return `<div class="tscroll"><table class="t bt jt"><thead><tr><th>期間</th><th>已到期</th><th>對</th><th>錯</th><th>持平</th><th>命中率</th><th>永遠看多<br>命中率</th><th>照判斷<br>平均報酬</th><th>永遠看多<br>平均報酬</th></tr></thead><tbody>
    ${JUDGE_H.map(n=>{ const s=judgeStats(items,n);
      return `<tr><td>${labels[n]}<span class="dim">（${n} 天・±${JUDGE_T[n]}%）</span></td><td>${s.n}${s.pending?`<span class="dim">（未到 ${s.pending}）</span>`:''}</td><td>${s.ok}</td><td>${s.ng}</td><td>${s.flat}</td>
        <td><b>${hitTxt(s.hit)}</b>${s.n&&s.n<JUDGE_MIN?'<span class="pend">樣本不足</span>':''}</td><td>${hitTxt(s.bull)}</td>
        <td class="${s.ev==null?'':cls(s.ev)}">${pctJ(s.ev)}</td><td class="${s.evBull==null?'':cls(s.evBull)}">${pctJ(s.evBull)}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}

function dailyNotes(){
  const S=window.MTXSheet, box=$('#notes'), sec=$('#notesSec'); if(!S||!box||!sec) return;
  S.load().then(d=>{
    const rows=d.rows, N=rows.filter(r=>r.note).reverse(); if(!N.length) return;
    const SHOW=5; let open=false;
    // 精簡顯示（2026-12-03）：短評開頭「短期籌碼的多空判斷，整體盤勢。」平常只顯示這一句；按「全部展開」才顯示內文與 7／30／90 天結果
    const item=(r,i)=>{ const {dir,label,text}=noteTag(r.note);
      const cut=text.search(/[。！!\n]/), head=cut<0?text:text.slice(0,cut+1), body=cut<0?'':text.slice(cut+1).trim();
      const res=dir?`<div class="nj">${JUDGE_H.map(n=>`<span>${n} 天後 ${jCell(dir,fwdRet(rows,r.date,n),n)}</span>`).join('')}</div>`:'';
      return `<div class="card nitem${i===0?' latest':''}">
        <div class="d"><b>${r.date.replace(/-/g,'/')}</b><em>${weekday(r.date)}</em><span class="num ${cls(r.chg)}">${fmt(r.idx)}　${sign(r.pct)}${r.pct==null?'—':r.pct.toFixed(2)}%</span></div>
        <div>${dir?'<span class="nhd">短期籌碼／整體盤勢</span>':''}<p class="nhead">${dir?`<span class="ntag ntag-${dir==='多'?'up':dir==='空'?'down':'flat'}">${escTxt(label)}</span>`:''}${escTxt(head)}</p>
          ${body||res?`<div class="nbody">${body?`<p>${escTxt(body)}</p>`:''}${res}</div>`:''}</div></div>`; };
    // 更早的短評：依月份分組，最新的月份展開
    const months=[]; N.slice(SHOW).forEach((r,k)=>{ const m=r.date.slice(0,7); let g=months[months.length-1]; if(!g||g.m!==m) months.push(g={m,list:[]}); g.list.push([r,k+SHOW]); });
    const older=()=>months.map((g,k)=>`<details class="nmonth"${k?'':' open'}><summary>${g.m.replace('-','/')}<span class="dim">（${g.list.length} 則）</span></summary><div class="nlist">${g.list.map(([r,i])=>item(r,i)).join('')}</div></details>`).join('');
    const draw=()=>{
      box.innerHTML=`<button class="nmore nexp" type="button" aria-expanded="${box.classList.contains('nfull')}">${box.classList.contains('nfull')?'▴ 全部收起':'▾ 全部展開'}</button>`+N.slice(0,SHOW).map(item).join('')+(months.length?`<button class="nmore" type="button">${open?'收起更早的短評':`看更早的短評（共 ${N.length-SHOW} 則，依月份分類）`}</button>${open?older():''}`:'');
      const b=box.querySelector('.nmore:not(.nexp)'); if(b) b.onclick=()=>{ open=!open; draw(); };
      box.querySelector('.nexp').onclick=()=>{ box.classList.toggle('nfull'); draw(); };
    };
    $('#notesCount').textContent=`最新在最上面・最近更新 ${N[0].date.replace(/-/g,'/')}`;
    sec.hidden=false; draw();
  }).catch(()=>{});
}

/* 主頁最下面「判斷回測」：
   1. 每日短評：開頭標「多／空／中立」的短評，看之後 7／30／90 天（日曆天）的漲跌對不對。
   2. 每週復盤：動作照文章持倉圖（紅框＝加碼＝看多、綠框＝減碼＝看空、沒圖或沿用上週的圖＝維持，不計分），看復盤日之後的漲跌；並比較「照復盤部位」和「一直抱 1 倍」 */
// 部位一律顯示倍數（issue #24）：0.5x、1.0x、0.46x
const levTxt=L=>L==null?'—':(Math.abs(L*10-Math.round(L*10))<1e-9?L.toFixed(1):String(+L.toFixed(2)))+'x';
// 文章動作＋和上一篇比：「加碼到 0.7x（比上一篇 1.26x 為減碼）」；方向相同就不加註
function actTxt(r,prev){
  if(r.act==='維持'||r.actLev==null) return r.act||'—';
  const s=`${r.act}到 ${levTxt(r.actLev)}`; if(prev==null) return s;
  const d=r.actLev-prev, cmp=Math.abs(d)<0.005?'持平':d>0?'加碼':'減碼';
  return cmp===r.act?s:`${s}（比上一篇 ${levTxt(prev)} ${cmp==='持平'?'持平':'為'+cmp}）`;
}
function judgeSec(){
  const S=window.MTXSheet, el=$('#judge'), sec=$('#judgeSec'); if(!S||!el||!sec) return;
  S.load().then(d=>{
    const rows=d.rows, last=rows[rows.length-1];
    // 1. 每日短評
    const notes=rows.filter(r=>r.note).map(r=>({date:r.date,...noteTag(r.note)})).filter(x=>x.dir);
    notes.forEach(x=>{ x.r={}; JUDGE_H.forEach(n=>x.r[n]=fwdRet(rows,x.date,n)); });
    const groupBy=(list,key)=>{ const m=new Map(); list.forEach(x=>{ const k=key(x); if(!m.has(k)) m.set(k,[]); m.get(k).push(x); }); return [...m]; };
    const cnt={多:0,空:0,中立:0}; notes.forEach(x=>cnt[x.dir]++);
    // 分組命中率（每個月／每種強度）：看 7、30 天，和同一批日子「永遠看多」比
    const grpTable=(head,groups)=>`<div class="tscroll"><table class="t bt jt"><thead><tr><th>${head}</th><th>則數</th>${JUDGE_H.slice(0,2).map(n=>`<th>${n} 天命中率</th><th>${n} 天永遠看多</th>`).join('')}</tr></thead><tbody>
        ${groups.map(([k,list])=>`<tr><td>${k}</td><td>${list.length}</td>${JUDGE_H.slice(0,2).map(n=>{ const s=judgeStats(list,n); return `<td><b>${s.n?hitTxt(s.hit):'<span class="pend">未到</span>'}</b></td><td>${s.n?hitTxt(s.bull):'—'}</td>`; }).join('')}</tr>`).join('')}
      </tbody></table></div>`;
    const ORDER=['多','空','中立'];
    const STR=['強烈','中等','輕微',''], rk=s=>{ const i=STR.indexOf(s); return i<0?STR.length:i; };
    const byLabel=groupBy(notes,x=>x.label).sort((a,b)=>ORDER.indexOf(a[1][0].dir)-ORDER.indexOf(b[1][0].dir)||rk(a[1][0].strength)-rk(b[1][0].strength));
    const notesHtml=notes.length?`
      <p class="bt-note">已標方向的短評 ${notes.length} 則（看多 ${cnt.多}・看空 ${cnt.空}・中立 ${cnt.中立}）。</p>
      ${judgeTable(notes,{7:'一週',30:'一個月',90:'一季'})}
      <h3 class="bt-h3">依強度（「強烈」有沒有比「中等」準？）</h3>${grpTable('判斷',byLabel)}
      <h3 class="bt-h3">每個月的命中率（看有沒有進步）</h3>${grpTable('月份',groupBy(notes,x=>x.date.slice(0,7).replace('-','/')).reverse())}`
      :'<p class="bt-note">還沒有標方向的短評。短評開頭寫「強度＋方向」（例如「強烈看多，」「中等看空，」「中立：」），就會列入這裡。</p>';

    // 2. 每週復盤的部位
    const R=D.reviews.slice().reverse().filter(r=>r.lev!=null).map(r=>({r,L:r.lev}));
    R.forEach((x,i)=>{ x.act=x.r.act||'維持'; x.txt=actTxt(x.r,i?R[i-1].L:null);
      x.dir=x.act==='加碼'?'多':x.act==='減碼'?'空':null;
      x.close=closeOn(rows,x.r.date); x.ret={}; JUDGE_H.forEach(n=>x.ret[n]=fwdRet(rows,x.r.date,n)); });
    const acts=R.filter(x=>x.dir).map(x=>({dir:x.dir,r:x.ret}));
    // 照部位 vs 一直抱 1 倍：兩篇復盤之間用前一篇的部位（簡化：不含週中買賣與正 2 每日重設）
    let eq=1, bh=1;
    R.forEach((x,i)=>{ const a=x.close, b=i<R.length-1?R[i+1].close:last; if(!a||!b||b.date<=a.date) return; const r=b.idx/a.idx-1; eq*=1+x.L*r; bh*=1+r; });
    const avgL=avgArr(R.slice(0,-1).map(x=>x.L));
    const revHtml=`
      <p class="bt-note">復盤 ${R.length} 篇：加碼 ${R.filter(x=>x.act==='加碼').length} 次、減碼 ${R.filter(x=>x.act==='減碼').length} 次、維持 ${R.filter(x=>x.act==='維持').length} 次。動作照文章「回顧持倉狀況」的持倉圖：紅框＝加碼（看多）、綠框＝減碼（看空），沒有圖或沿用上一篇的圖＝維持；和上一篇部位方向不同時另外加註。從復盤日收盤開始算（實際買賣可能在週中）。<b>維持不計分</b>（灰字）。</p>
      ${judgeTable(acts,{7:'一週',30:'一個月',90:'一季'})}
      <div class="kpis k3 jk">
        <div class="kpi"><span>照復盤部位</span><b class="num ${cls(eq-1)}">${pctJ((eq-1)*100,1)}</b><em>${md(R[0].r.date)} 起，到 ${md(last.date)}</em></div>
        <div class="kpi"><span>一直抱 1 倍</span><b class="num ${cls(bh-1)}">${pctJ((bh-1)*100,1)}</b><em>同期間加權指數</em></div>
        <div class="kpi"><span>平均部位</span><b class="num">${avgL==null?'—':avgL.toFixed(2)+'x'}</b><em>各篇復盤部位的平均</em></div>
      </div>
      <div class="tscroll"><table class="t bt jt"><thead><tr><th>復盤日</th><th class="tx">部位</th><th class="tx">動作（照文章）</th>${JUDGE_H.map(n=>`<th>${n} 天後</th>`).join('')}</tr></thead><tbody>
        ${R.slice().reverse().map(x=>`<tr class="${x.dir?'':'jhold'}"><td><a href="${reviewUrl(x.r)}">${x.r.date.replace(/-/g,'/')}</a></td><td class="tx">${escTxt(x.r.position)}</td>
          <td class="tx ${x.act==='加碼'?'up':x.act==='減碼'?'down':''}">${x.txt}${x.dir?'':'・不計分'}</td>${JUDGE_H.map(n=>`<td>${x.dir?jCell(x.dir,x.ret[n],n):x.ret[n]==null?'<span class="pend">未到</span>':pctJ(x.ret[n])}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div>`;

    el.innerHTML=`
      <div class="card jcard"><h3>每日短評：看多看空準不準？</h3>${notesHtml}</div>
      <div class="card jcard"><h3>每週復盤：加減碼之後漲還是跌？</h3>${revHtml}</div>
      <p class="bt-note">怎麼算：日數一律用日曆天，第 N 天沒開盤就用之前最後一個交易日的收盤。漲跌在 ±門檻（一週 1%、一個月 2%、一季 3%）以內算「持平」，不算對錯；「中立」則是漲跌都在門檻以內才算對。
        <b>命中率要和「永遠看多」比</b>：台股長期偏多，每天都說看多也會有不低的命中率，贏過它才代表判斷有加分。平均報酬＝照判斷做多／做空的平均漲跌（中立不算）。
        樣本少於 ${JUDGE_MIN} 次時標「樣本不足」；一季的期間彼此重疊很多，實際上獨立的判斷很少，只當參考。照復盤部位＝兩篇復盤之間都用前一篇的部位倍數乘上指數漲跌（簡化，不含週中買賣與正 2 每日重設）。</p>`;
    sec.hidden=false;
  }).catch(()=>{});
}
function renderHome(){
  nav(null);
  const latest=D.reviews[0], last=DAILY[DAILY.length-1];
  const hi=D.campaign.high.value, lo=D.campaign.low.value, peakIntra=lo/(1+D.campaign.drawdown/100);
  const rec=(last.value-lo)/(peakIntra-lo)*100;

  $('#hero').innerHTML = `
    <div class="card hero-main feat feat-review">
      <div class="feat-tag"><i class="ico">▤</i>每週復盤筆記<span>共 ${D.reviews.length} 篇</span></div>
      <div class="eyebrow">最新復盤・${latest.date.replace(/-/g,'/')}</div>
      <h1>${latest.title}</h1>
      <p>${latest.summary}</p>
      <div class="dgrid keys">
        <div><span>復盤週次</span><b class="num">${md(latest.week[0])} – ${md(latest.week[1])}</b></div>
        <div><span>部位</span><b id="heroPos">${latest.position||'—'}</b></div>
      </div>
      <div class="pills hk-pills"><span class="sigs-h">本週重點</span>${latest.pills.map(([c,t])=>`<span class="pill ${c}">${t}</span>`).join('')}</div>
      <div class="ctas"><a class="cta" href="${reviewUrl(latest)}">閱讀本週復盤 →</a><a class="cta ghost" href="#list">所有復盤</a></div>
    </div>
    <div class="card hero-main feat feat-chips" id="daily"><div class="feat-tag"><i class="live"></i>每日籌碼<span>每日更新</span></div><p class="loading">讀取試算表中…</p></div>`;
  dailyCard($('#daily'));
  setTimeout(()=>campaignLive(lo,peakIntra));
  setTimeout(dailyNotes);
  setTimeout(judgeSec);
  $('#campaign').innerHTML = `<div class="card"><div class="kpis k6">
      <div class="kpi"><span>前高（${md(D.campaign.high.date)} 收盤）</span><b class="num">${fmt(hi)}</b><em>10 月初高檔，散戶 FOMO</em></div>
      <div class="kpi"><span>波段低點（${md(D.campaign.low.date)} 盤中）</span><b class="num down">${fmt(lo)}</b><em>自最高點 ${D.campaign.drawdown}%</em></div>
      <div class="kpi" id="kpiLast"><span>最新收盤（${md(last.time)}）</span><b class="num ${cls(last.chg)}">${fmt(last.value)}</b><em>已收復約 ${rec.toFixed(0)}% 跌幅</em></div>
      <div class="kpi" id="kpiPos"><span>目前部位</span><b class="num">${latest.position}</b>${latest.positionNote?`<em>${latest.positionNote}</em>`:''}</div>
      <div class="kpi" id="kpiBP"><span>外資 BP 峰值（11/6）</span><b class="num" style="color:#C084FC">32.5 億</b><em>紅燈約 36.4 億，未觸發</em></div>
      <div class="kpi"><span>復盤篇數</span><b class="num">${D.reviews.length} 篇</b><em>${md(D.reviews[D.reviews.length-1].date)} – ${md(latest.date)}</em></div>
    </div></div>`;

  $('#list').innerHTML = D.reviews.map((r,i)=>`
    <a class="card ritem${i===0?' latest':''}" href="${reviewUrl(r)}">
      <div class="d"><b>${r.date.replace(/-/g,'/')}</b><span class="${cls(r.chg)}">${fmt(r.close)}　${sign(r.pct)}${r.pct}%</span></div>
      <div><h3>${r.title}${i===0?'<span class="new">最新</span>':''}</h3><p>${r.summary}</p>
        <div class="pills">${r.pills.map(([c,t])=>`<span class="pill ${c}">${t}</span>`).join('')}</div></div>
      <div class="go">閱讀 →</div>
    </a>`).join('');
  $('#listCount').textContent = `共 ${D.reviews.length} 篇，最新在最上面`;

  const marks = D.campaign.events.concat(D.reviews.map(r=>({time:r.date,position:'aboveBar',color:'#60A5FA',shape:'square',text:md(r.date)+' 復盤'})));
  indexChart($('#chart'),$('#legend'),{markers:marks,clickable:true});

  $('#timeline').innerHTML = D.campaign.timeline.map(x=>`<div class="tl" style="--c:${x.c}"><b>${x.d}</b><em>${x.v}</em><span>${x.t}</span></div>`).join('');
  $('#chips').innerHTML = chipCardsHTML('hc');
  withChips(['#hc1','#hc2','#hc3'],{days:90},$('#chipsNote'));
}

/* =====================================================================
   信用交易（信用交易 Google 試算表，Apps Script 每個交易日晚上自動更新；sheet.js 的 MTXSheet.loadMargin）
   - 大盤融資維持率（上市扣除 ETF）：玩股網數字，人工每天填（玩股網擋國外連線）
   - 每日信用交易統計：證交所、櫃買中心；指定 ETF 的融資融券張數
   ===================================================================== */
const sgnN = (v,d=0) => v==null?'—':`${v>0?'+':''}${fmt(v,d)}`;
const chgWord = (v,unit,d=0,kind='資') => v==null?'—':`<span class="${cls(v)}">${kind}${v>0?'增':v<0?'減':'平'} <b class="num">${fmt(Math.abs(v),d)}</b> ${unit}</span>`;
// 連續增減：回傳每一天的連續天數（正＝連增、負＝連減、0＝持平）
function streaks(vals){
  const out=[]; vals.forEach((v,i)=>{ const s=v>0?1:v<0?-1:0, p=i?out[i-1]:0;
    out.push(s===0?0:(Math.sign(p)===s?p+s:s)); }); return out;
}
// 第一天叫「首增」「首減」（「連1增」容易誤會成已經連續），第二天起才是連2增、連2減
const streakTxt = s => !s?'':`<span class="streak ${s>0?'up':'down'}">${Math.abs(s)===1?'首':`連${Math.abs(s)}`}${s>0?'增':'減'}</span>`;
// 歷史統計：最長連增、最長連減（含起訖日期）
function streakStats(dates,vals){
  const st=streaks(vals); let up={n:0}, dn={n:0};
  st.forEach((s,i)=>{ if(s>up.n) up={n:s,end:dates[i],start:dates[i-s+1]}; if(-s>dn.n) dn={n:-s,end:dates[i],start:dates[i+s+1]}; });
  return {cur:st[st.length-1]||0, up, dn};
}

const loadMargin = () => window.MTXSheet ? MTXSheet.loadMargin() : Promise.reject(new Error('sheet.js 未載入'));
// 顯示在每日籌碼頁；回傳 setRange(from,to)，讓信用交易每日明細跟著頁面的日期區間
function renderCredit(M,body,noteEl,idxOf){   // idxOf：日期→加權收盤列（idx、chg），明細「加權」欄用
  {
    const R=M.ratio||[], C=M.credit||[], E=M.etfs||{};
    const codes=Object.keys(E);
    const brand=code=>({'00685L':'群益','00631L':'元大'}[code]||'')+code; // 明細表頭加發行商
    if(noteEl) noteEl.textContent=`資料至 ${M.updated||'—'}・每個交易日晚上 21:30 起自動更新（維持率人工填）`;

    /* ---- 維持率 ---- */
    const r1=R[R.length-1], r0=R[R.length-2];
    const ratioCard = r1 ? `
      <div class="card"><div class="card-h"><span>大盤融資維持率（上市扣除 ETF）</span><span class="sub">${r1[0].replace(/-/g,'/')}</span></div>
        <div class="dgrid keys cr-k">
          <div><span>融資維持率</span><b class="num ${r1[1]<140?'pend':''}">${r1[1].toFixed(2)}%</b><em>${r0?`前一日 ${r0[1].toFixed(2)}%（${sgnN(+(r1[1]-r0[1]).toFixed(2),2)}）`:''}${r1[1]<130?'・<span class="pend">低於 130% 追繳線</span>':''}</em></div>
          <div><span>融資餘額（扣除 ETF）</span><b class="num">${r1[2]==null?'—':fmt(r1[2])+' 億'}</b><em>${r0&&r1[2]!=null&&r0[2]!=null?`較前日 <span class="${cls(r1[2]-r0[2])}">${sgnN(+(r1[2]-r0[2]).toFixed(2),2)} 億</span>`:''}</em></div>
        </div>
        <div class="tabs cr-rng" id="crRange">${[['3M',91],['6M',182],['1Y',365],['全部',0]].map(([t,n])=>`<button data-n="${n}"${n===365?' class="on"':''}>${t}</button>`).join('')}</div>
        <div class="chart cr-chart"><div class="chart-legend num" id="crLg"></div><div id="crChart" style="position:absolute;inset:0"></div></div>
        <div class="chart-note">紅色虛線＝130%（一般追繳線）；橘色虛線＝120%（2026/11/24 起證交所新制追繳線）。資料來源：<a href="https://www.wantgoo.com/stock/margin-trading/exclude-etf/taiex" target="_blank" rel="noopener">玩股網・扣除 ETF 資券進出</a>，維持率由玩股網計算。</div>
      </div>` : `<div class="card"><p class="empty">暫時沒有維持率資料。</p></div>`;

    /* ---- 每日信用交易統計 ---- */
    const c1=C[C.length-1];
    const col=k=>C.map(c=>k(c));
    const etfSeries=code=>col(c=>c.etf&&c.etf[code]?c.etf[code].loanChg:null);
    const etfSt={}; codes.forEach(code=>{ etfSt[code]=streaks(etfSeries(code).map(v=>v||0)); });
    const twSt=streaks(col(c=>c.twse?c.twse.loanChg:0)), tpSt=streaks(col(c=>c.tpex?c.tpex.loanChg:0));
    const L=C.length-1;
    const block=(title,o,st,unitLoan,d)=>o?`<div class="cr-row"><b>${title}</b><span>${chgWord(o.loanChg,unitLoan,d)} ${streakTxt(st)}</span><span>${chgWord(o.shortChg,'張',0,'券')}</span></div>`:'';
    const dayCard = c1 ? `
      <div class="card"><div class="card-h"><span>每日信用交易統計</span><span class="sub">${c1.d.replace(/-/g,'/')}（${weekday(c1.d)}）</span></div>
        <div class="cr-day">
          ${block('上市',c1.twse,twSt[L],'億',2)}
          ${block('上櫃',c1.tpex,tpSt[L],'億',2)}
          ${codes.map(code=>block(`${code} <small>${E[code]}</small>`,c1.etf&&c1.etf[code],etfSt[code][L],'張',0)).join('')}
        </div>
        <div class="chart-note">上市＝證交所全部（含 ETF）融資金額、融券張數；上櫃＝櫃買中心。資增減＝今日餘額－前日餘額。</div>
      </div>` : `<div class="card"><p class="empty">暫時沒有信用交易資料。</p></div>`;

    /* ---- 歷史統計 ---- */
    const dates=col(c=>c.d);
    const statRows=[['上市融資（億）',col(c=>c.twse?c.twse.loanChg:null),2],['上櫃融資（億）',col(c=>c.tpex?c.tpex.loanChg:null),2],
      ...codes.map(code=>[`${brand(code)} 融資（張）`,etfSeries(code),0])];
    const sumN=(v,n)=>v.slice(-n).reduce((s,x)=>s+(x||0),0);
    const rng=s=>s.n?`<b class="num">${s.n}</b> 天<em>${s.start.replace(/-/g,"/")}–${s.start.slice(0,4)===s.end.slice(0,4)?md(s.end):s.end.replace(/-/g,"/")}</em>`:'—';
    const statTable = `
      <div class="tbl"><div class="tbl-h">歷史統計（${dates[0].replace(/-/g,'/')} 起，共 ${C.length} 個交易日）</div><div class="tscroll noterm"><table class="t cr-t">
        <thead><tr><th>項目</th><th class="r">目前</th><th class="r">近 5 日合計</th><th class="r">近 20 日合計</th><th class="r">最長連增</th><th class="r">最長連減</th></tr></thead>
        <tbody>${statRows.map(([t,v,d])=>{ const s=streakStats(dates,v.map(x=>x||0)); const a=sumN(v,5), b=sumN(v,20);
          return `<tr><td>${t}</td><td class="r">${streakTxt(s.cur)||'—'}</td><td class="r num ${cls(a)}">${sgnN(+a.toFixed(d),d)}</td><td class="r num ${cls(b)}">${sgnN(+b.toFixed(d),d)}</td><td class="r cr-rng2">${rng(s.up)}</td><td class="r cr-rng2">${rng(s.dn)}</td></tr>`; }).join('')}</tbody>
      </table></div><div class="tbl-n">最長連增／連減只計算網站已收錄的期間。</div></div>`;

    /* ---- 信用交易每日明細：跟著頁面的日期區間 ---- */
    const cell=(v,d)=>`<td class="r num ${cls(v)}">${sgnN(v==null?null:+v.toFixed(d),d)}</td>`;
    const detail = `
      <details class="tbl cr-detail" id="crDetail"><summary class="tbl-h" id="crDetailH">信用交易每日明細</summary><div class="tscroll tall noterm"><table class="t cr-t">
        <thead><tr><th>日期</th><th class="r">加權</th><th class="r">上市資(億)</th><th class="r">上市券(張)</th><th class="r">上櫃資(億)</th><th class="r">上櫃券(張)</th>${codes.map(code=>`<th class="r">${brand(code)} 資(張)</th><th class="r">融資連續</th>`).join('')}${codes.map(code=>`<th class="r">${brand(code)} 券(張)</th>`).join('')}</tr></thead>
        <tbody id="crRows"></tbody>
      </table></div><div class="tbl-n">加權＝加權指數收盤，紅字＝當天收漲、綠字＝收跌。</div></details>`;
    const MAXROWS=400;
    const setRange=(from,to)=>{
      const rows=C.map((c,i)=>({c,i})).filter(({c})=>c.d>=from&&c.d<=to).reverse();
      const yr=from.slice(0,4)!==to.slice(0,4), dd=d=>yr?d.replace(/-/g,'/'):md(d);
      const tb=$('#crRows'), hd=$('#crDetailH'); if(!tb) return;
      tb.innerHTML=rows.slice(0,MAXROWS).map(({c,i})=>`<tr><td class="num">${dd(c.d)}</td>${(x=>x&&x.idx!=null?`<td class="r num ${cls(x.chg)}">${n2(x.idx)}</td>`:'<td class="r">—</td>')(idxOf&&idxOf.get(c.d))}${cell(c.twse&&c.twse.loanChg,2)}${cell(c.twse&&c.twse.shortChg,0)}${cell(c.tpex&&c.tpex.loanChg,2)}${cell(c.tpex&&c.tpex.shortChg,0)}${codes.map(code=>{ const e=c.etf&&c.etf[code]; return `${cell(e&&e.loanChg,0)}<td class="r">${streakTxt(etfSt[code][i])}</td>`; }).join('')}${codes.map(code=>{ const e=c.etf&&c.etf[code]; return cell(e&&e.shortChg,0); }).join('')}</tr>`).join('');
      hd.textContent=`信用交易每日明細（${from.replace(/-/g,'/')} – ${to.replace(/-/g,'/')}・${rows.length} 個交易日${rows.length>MAXROWS?`，顯示最近 ${MAXROWS} 天`:''}）`;
    };

    body.innerHTML=`<div class="grid2 cr-grid">${ratioCard}${dayCard}</div>${C.length?statTable+detail:''}`;

    /* ---- 維持率走勢圖（只放在這裡；上方「籌碼走勢」不再重複放，issue #27） ---- */
    if(r1&&window.LightweightCharts){
      const ch=baseChart($('#crChart'));
      const s=ch.addLineSeries({color:'#60A5FA',lineWidth:2,priceFormat:{type:'custom',formatter:v=>v.toFixed(0)+'%'}});
      s.setData(R.map(x=>({time:x[0],value:x[1]})));
      // 線上不寫標題（會擋到走勢），只在右邊價格軸顯示數字
      s.createPriceLine({price:130,color:UP,lineStyle:2,lineWidth:1,axisLabelVisible:true});
      s.createPriceLine({price:120,color:'#F59E0B',lineStyle:2,lineWidth:1,axisLabelVisible:true});   // 2026/11/24 起證交所新制追繳線
      const byD=new Map(R.map(x=>[x[0],x]));
      const lg=$('#crLg'), show=t=>{ const x=byD.get(t)||r1; lg.innerHTML=`<b>${x[0].replace(/-/g,'/')}</b> 維持率 <b>${x[1].toFixed(2)}%</b>${x[2]==null?'':`・融資 ${fmt(x[2])} 億`}`; };
      show(); ch.subscribeCrosshairMove(p=>show(p&&p.time));
      const last=R[R.length-1][0];
      const setN=n=>{ const from=n?new Date((dayNumOf(last)-n)*864e5).toISOString().slice(0,10):R[0][0];
        ch.timeScale().setVisibleRange({from:from<R[0][0]?R[0][0]:from,to:last});
        $('#crRange').querySelectorAll('button').forEach(b=>b.classList.toggle('on',+b.dataset.n===n)); };
      let cur=365; $('#crRange').addEventListener('click',e=>{ const b=e.target.closest('button'); if(b){ cur=+b.dataset.n; setN(cur); } });
      // 圖表量到寬度後才能正確套用區間
      let sized=false;
      if(window.ResizeObserver) new ResizeObserver(()=>{ if(!sized&&$('#crChart').clientWidth){ sized=true; setTimeout(()=>setN(cur),0); } }).observe($('#crChart'));
      setTimeout(()=>setN(cur),50);
      $('#crChart').addEventListener('wheel',()=>$('#crRange').querySelectorAll('button').forEach(b=>b.classList.remove('on')),{passive:true});
      $('#crChart').addEventListener('pointerdown',()=>$('#crRange').querySelectorAll('button').forEach(b=>b.classList.remove('on')));
    }
    return { setRange };
  }
}

/* =====================================================================
   每週復盤頁
   ===================================================================== */
function renderReview(id){
  const i=D.reviews.findIndex(r=>r.id===id); const r=D.reviews[i];
  if(!r){ $('#main').innerHTML='<p>找不到這篇復盤。</p>'; return; }
  nav(id);
  const newer=D.reviews[i-1], older=D.reviews[i+1];
  const parts=r.parts.map((p,k)=>({...p,anchor:'p'+(k+1)}));
  const CN=['一','二','三','四','五','六','七'];

  const head = `
    <div class="crumb"><a href="../index.html">主頁</a><span>/</span><span>${r.date.replace(/-/g,'/')} 復盤</span></div>
    <div class="card r-head">
      <div class="eyebrow">每週復盤・${r.date.replace(/-/g,'/')}（${weekday(r.date)}）</div>
      <h1>${r.title}</h1>
      <div class="pills">${r.pills.map(([c,t])=>`<span class="pill ${c}">${t}</span>`).join('')}</div>
      <div class="r-ohlc num">
        <div><span>收盤</span><b class="${cls(r.chg)}">${fmt(r.close)}</b></div>
        <div><span>漲跌</span><b class="brk ${cls(r.chg)}"><span class="nw">${sign(r.chg)}${fmt(r.chg)}</span><span class="nw">（${sign(r.pct)}${r.pct}%）</span></b></div>
        <div><span>開盤</span><b>${fmt(r.o)}</b></div><div><span>最高</span><b>${fmt(r.h)}</b></div><div><span>最低</span><b>${fmt(r.l)}</b></div><div><span>成交金額</span><b>${r.vol}</b></div>
      </div>
      <div class="r-actions"><a class="btn" href="${pdfUrl(r)}" target="_blank" rel="noopener">📄 原始筆記 PDF</a><a class="btn" href="#market">📰 當週市場資訊</a><span class="badge" style="align-self:center">部位：${r.position}</span></div>
    </div>
    <div class="card tldr sec" style="margin-top:12px"><h2>本週重點</h2><ol>${r.tldr.map(x=>`<li>${x}</li>`).join('')}</ol></div>
    <div class="toc">${parts.map((p,k)=>`<a href="#${p.anchor}">${CN[k]}、${p.h}</a>`).join('')}<a href="#chips">籌碼圖</a><a href="#market">當週市場資訊</a></div>`;

  const body = parts.map((p,k)=>`
    <section class="card part sec" id="${p.anchor}">
      <h2><span class="no">${CN[k]}</span>${p.h}</h2>
      ${p.items?pointsHTML(p.items):''}
      ${(p.sub||[]).map(s=>`<h3>${s.h}</h3>${pointsHTML(s.items)}${(s.tables||[]).map(tableHTML).join('')}`).join('')}
      ${(p.tables||[]).map(tableHTML).join('')}
      ${p.quote?`<div class="quote">「${p.quote}」</div>`:''}
    </section>`).join('');

  // weekly market info
  const wd = DAILY.filter(d=>d.time>=r.week[0]&&d.time<=r.week[1]);
  const prevWeekClose = DAILY.filter(d=>d.time<r.week[0]).pop();
  const wkChg = wd.length&&prevWeekClose ? wd[wd.length-1].value-prevWeekClose.value : null;
  const days = wd.map(d=>{ const m=(r.market||{})[d.time]||{facts:[],notes:[]};
    return `<div class="card day"><div class="dt"><b>${md(d.time)}</b><span>${weekday(d.time)}</span></div>
      <div class="px num"><b class="${cls(d.chg)}">${fmt(d.value)}</b><span class="${cls(d.chg)}">${sign(d.chg)}${fmt(d.chg)}（${sign(d.pct)}${d.pct.toFixed(2)}%）</span></div>
      <div class="body">${m.facts.length?`<div class="facts">${m.facts.map(([k,v])=>`<span class="fact"><i>${k}</i>${v}</span>`).join('')}</div>`:''}<ul>${m.notes.map(n=>`<li>${n}</li>`).join('')}</ul></div></div>`; }).join('');

  const market = `
    <section class="sec" id="chips">
      <div class="sec-h"><h2>籌碼圖</h2><p>本週為止的近 3 個月（90 天）・<span id="chipsNote">讀取中</span>・<a href="../chips.html">看每日籌碼 →</a></p></div>
      ${chipCardsHTML('rc')}
    </section>
    <section class="sec" id="market">
      <div class="sec-h"><h2>當週市場資訊（參考）</h2><p>${md(r.week[0])} – ${md(r.week[1])}・週漲跌 <span class="num ${cls(wkChg)}">${wkChg==null?'—':sign(wkChg)+fmt(wkChg)+'（'+sign(wkChg)+(wkChg/prevWeekClose.value*100).toFixed(2)+'%）'}</span></p></div>
      <div class="card"><div class="chart"><div class="chart-legend num" id="legend"></div><div id="chart" style="position:absolute;inset:0"></div></div>
        <div class="chart-note">黃線＝本週走勢；加權指數收盤取自筆記籌碼表，有報導的交易日使用報導的精確收盤</div></div>
      <div class="days sec" style="margin-top:12px">${days}</div>
      <div class="card" style="margin-top:12px"><div class="card-h">新聞來源 <span class="sub">筆記內提及的事件以新聞報導補充</span></div>
        <div class="src" style="padding:12px 16px">${r.sources.map(([t,u])=>`<a href="${u}" target="_blank" rel="noopener">${t}</a>`).join('<br>')}</div></div>
    </section>
    <nav class="pager">
      ${older?`<a class="card" href="${older.id}.html"><span>← 上一週</span><b>${older.date.replace(/-/g,'/')} ${older.title}</b></a>`:'<span></span>'}
      ${newer?`<a class="card next" href="${newer.id}.html"><span>下一週 →</span><b>${newer.date.replace(/-/g,'/')} ${newer.title}</b></a>`:`<a class="card next" href="../index.html"><span>回主頁 →</span><b>所有復盤列表</b></a>`}
    </nav>`;

  $('#main').innerHTML = head + body + market;
  const marks = D.campaign.events.filter(e=>e.time<=r.week[1]);
  indexChart($('#chart'),$('#legend'),{markers:marks,highlight:r.week});
  withChips(['#rc1','#rc2','#rc3'],{end:r.week[1],days:90},$('#chipsNote'));
}

/* =====================================================================
   每日籌碼頁（讀 Google 試算表）
   ===================================================================== */
/* 落底訊號：收跌日由 sheet.js 的 dropSignals 計算兩組（微台／小+微），每組 4 項，前面的數字＝滿足幾項；
   任一組 4 項全滿足＝強烈落底。「連續三天期貨逆增」仍讀試算表欄位。
   試算表「幅度」欄（強烈落底後離真正低點多遠，過去人工填）不再顯示：訊號回測表一的「30 日內最低跌幅」「波段低點跌幅」已自動計算 */
const SIG = [['sig3','連續三天期貨逆增']];
const sigOn = v => v!=null && v!=='' && v!=='0';
const isStrong = r => !!((r.g1&&r.g1.n===4)||(r.g2&&r.g2.n===4));
const sigGroups = r => [r.g1,r.g2].filter(g=>g&&g.n).map(g=>`${g.n}｜${g.items.join('、')}`);
/* 每個訊號附上種類，用來上色：強烈落底（實心紅）、微台組 g1（黃）、小+微組 g2（紅）、其他（黃）（2026-12-14） */
const sigItems = r => [...(isStrong(r)?[{t:'強烈落底',k:'strong'}]:[]),
  ...[[r.g1,'g1'],[r.g2,'g2']].filter(([g])=>g&&g.n).map(([g,k])=>({t:`${g.n}｜${g.items.join('、')}`,k})),
  ...SIG.filter(([k])=>sigOn(r[k])).map(([k,t])=>({t:/^\d+$/.test(r[k])?`${t} ${r[k]}`:t,k:'other'}))];
const sigList = r => sigItems(r).map(x=>x.t);
const SIG_PILL = {strong:'r strong', g1:'a', g2:'r', other:'a'};
const sigPills = r => { const s=sigItems(r); return s.length?s.map(x=>`<span class="pill ${SIG_PILL[x.k]}"${x.k==='g1'?' title="微台組"':x.k==='g2'?' title="小+微組"':''}>${x.t}</span>`).join(''):'<span class="pill">無落底訊號</span>'; };
const sigSpans = (r,sep) => sigItems(r).map(x=>`<span class="sg-${x.k}">${x.t}</span>`).join(sep);
const n0 = v => v==null?'—':fmt(v,0);
/* 最新一天還沒填的欄位（sheet.js 的 blankUnfilled）：顯示最近一個有資料的日子，並用橘色標出日期 */
function latest(R,k){
  const L=R[R.length-1]; let i=R.length-1; while(i>=0&&R[i][k]==null) i--;
  const r=i<0?{}:R[i]; let j=i-1; while(j>=0&&R[j][k]==null) j--;
  return {r, p:j<0?{}:R[j], tag:i>=0&&r.date!==L.date?` <small class="pend">${md(r.date)}</small>`:''};
}
const unfilledNote = d => { const U=d.unfilled||[]; if(!U.length) return '';
  const R=d.rows, L=R[R.length-1], P=R[R.length-2], sig=U.some(u=>['opt','fut','retail'].includes(u.k));
  return `<p class="unfilled"><b>${md(L.date)} 尚未填入：${U.map(u=>u.n+(u.same?`（和 ${md(P.date)} 完全相同）`:'')).join('、')}</b>。先顯示最近一天的數字${sig?'；今日訊號與燈號要等填完才準':''}。</p>`; };
const n2 = v => v==null?'—':fmt(v,2);
const sgn0 = v => v==null?'—':`<span class="${cls(v)}">${sign(v)}${fmt(v,0)}</span>`;
const pctTxt = v => v==null?'—':v+'%';

/* 明細表可選欄位：[key, 欄名, 格式, 群組, 預設顯示] */
const COLS = [
  ['idx','加權','n2','大盤',1],['chg','漲跌','c2','大盤',0],['pct','漲跌%','pct','大盤',1],['vol','成交金額(億)','n0','大盤',0],
  ['fiSpot','外資現貨(億)','c2','外資期貨',1],['fiOI','外資期貨<br>總未平倉','c0','外資期貨',0],['fiRel','外資期貨<br>相對結算','c0','外資期貨',1],['fiDelta','較前日','c0','外資期貨',1],
  ['bp','BP 金額','n0','外資選擇權',1],['sp','SP 金額','n0','外資選擇權',0],['bc','BC 金額','n0','外資選擇權',0],['sc','SC 金額','n0','外資選擇權',0],['bpsp','BP/SP<br>增幅比','r1','外資選擇權',0],['bcsc','BC/SC<br>增幅比','r1','外資選擇權',0],
  ['mxLong','微台多','n0','散戶',1],['mxShort','微台空','n0','散戶',1],['rtLong','小+微多','n0','散戶',0],['rtShort','小+微空','n0','散戶',0],['rtLongPct','微台多單百分位','pp','散戶',1],['rtShortPct','微台空單百分位','pp','散戶',0],
  ['sig','訊號','sig','訊號',1]
];
const COLS_KEY='mtx-cols-v2';   // v2：散戶預設改為微台多／空（舊的欄位選擇會重設為預設）
const colsDefault = () => COLS.filter(c=>c[4]).map(c=>c[0]);
function colsLoad(){ try{ const v=JSON.parse(localStorage.getItem(COLS_KEY)); if(Array.isArray(v)&&v.length) return v.filter(k=>COLS.some(c=>c[0]===k)); }catch(e){} return colsDefault(); }
function colsSave(v){ try{ localStorage.setItem(COLS_KEY,JSON.stringify(v)); }catch(e){} }
function cellHTML(r,[k,,f]){
  const v=r[k];
  switch(f){
    case 'sig': return `<td class="sigcell">${sigSpans(r,'<br>')}</td>`;
    case 'pct': return `<td class="r num ${cls(v)}">${v==null?'—':sign(v)+v.toFixed(2)}</td>`;
    case 'c0': return `<td class="r num ${cls(v)}">${n0(v)}</td>`;
    case 'c2': return `<td class="r num ${cls(v)}">${n2(v)}</td>`;
    case 'n2': return `<td class="r num">${n2(v)}</td>`;
    case 'pp': return `<td class="r num">${pctTxt(v)}</td>`;
    case 'r1': return `<td class="r num">${v==null?'—':v.toFixed(1)+'%'}</td>`;
    default:   return `<td class="r num">${n0(v)}</td>`;
  }
}

/* 每日漲跌分類（2026-12 專案決定）：加權指數漲跌幅用固定 % 分七類，不跟波動度調整
   暴漲 ≥+3%・大漲 +1.5～+3%・小漲 +0.5～+1.5%・平盤 ±0.5% 以內・小跌 −0.5～−1.5%・大跌 −1.5～−3%・暴跌 ≤−3%
   剛好落在門檻上算比較大的那一類（+0.5% 算小漲、−0.5% 算小跌） */
const MOVE_CLS=[['暴漲',3,null,'u'],['大漲',1.5,3,'u'],['小漲',0.5,1.5,'u'],['平盤',null,null,'f'],['小跌',-1.5,-0.5,'d'],['大跌',-3,-1.5,'d'],['暴跌',null,-3,'d']];
const moveClass=p=>p==null?null:p>=3?0:p>=1.5?1:p>=0.5?2:p>-0.5?3:p>-1.5?4:p>-3?5:6;
// 漲跌幅＝漲跌 ÷ 前一日收盤（前一日收盤＝收盤−漲跌）。不用試算表「加權指數漲跌幅(%)」欄：該欄是除以當天收盤，
// 門檻附近會分錯類（例：−211.41 點算出 −3.01%，正確是 −2.93%）；也不用兩天收盤相減：2026/6/2、6/3 收盤欄填成和 6/1 相同
const movePct=r=>r.chg!=null&&r.idx!=null&&r.idx!==r.chg?r.chg/(r.idx-r.chg)*100:null;
function moveClassHTML(R){
  const rows=R.filter((r,i)=>i>0&&movePct(r)!=null); if(!rows.length) return '';
  const by=new Map(); rows.forEach(r=>{ const y=r.date.slice(0,4); if(!by.has(y)) by.set(y,[0,0,0,0,0,0,0]); by.get(y)[moveClass(movePct(r))]++; });
  const tot=[0,0,0,0,0,0,0]; by.forEach(a=>a.forEach((v,i)=>tot[i]+=v));
  const years=[...by.keys()].sort().reverse(), N=rows.length;
  const rng=([,lo,hi],i)=>i===0?'≥ +3%':i===6?'≤ −3%':i===3?'±0.5% 以內':lo>0?`+${lo}～+${hi}%`:`${String(hi).replace('-','−')}～${String(lo).replace('-','−')}%`;
  // 底色：佔當年交易日的比例，和全部年份平均比；高於平均越多，顏色越鮮明（漲紅、跌綠、平盤藍；暗色背景上透明度越高看起來越亮）
  const avg=tot.map(v=>v/N), col={u:'239,68,68',d:'16,185,129',f:'96,165,250'};
  const cell=(v,n,i)=>{ const s=n?v/n:0, x=avg[i]?Math.min(1,Math.max(0,(s/avg[i]-1)/2)):0;
    return `<td class="r num"${x>0?` style="background:rgba(${col[MOVE_CLS[i][3]]},${(x*.45).toFixed(2)})"`:''}>${v}<em class="mc-pct">${n?(s*100).toFixed(0):0}%</em></td>`; };
  const L=rows[rows.length-1], Lp=movePct(L), k=moveClass(Lp);
  return `
      <section class="sec" id="moves">
        <div class="sec-h"><h2>每日漲跌分類</h2><p>加權指數漲跌幅，固定 % 分七類・最新 ${L.date.replace(/-/g,'/')} ${Lp>0?'+':''}${Lp.toFixed(2)}% 屬於<b class="mc-${MOVE_CLS[k][3]}">${MOVE_CLS[k][0]}</b></p></div>
        <div class="card mc-def">${MOVE_CLS.map((c,i)=>`<span class="mc-chip mc-${c[3]}"><b>${c[0]}</b>${rng(c,i)}</span>`).join('')}</div>
        <p class="tbl-sub" style="margin-top:10px">漲跌幅＝漲跌點數 ÷ 前一日收盤・各年天數・小字＝佔當年交易日比例・有底色＝比例高於全部年份平均，顏色越鮮明＝高越多；沒有底色＝等於或低於平均・剛好落在門檻上的算較大的那一類（例：+0.5% 算小漲）</p>
        <div class="card"><div class="tscroll"><table class="t mc-t">
          <thead><tr><th>年份</th>${MOVE_CLS.map(c=>`<th class="r mc-${c[3]}">${c[0]}</th>`).join('')}<th class="r">交易日</th></tr></thead>
          <tbody>${years.map(y=>{ const a=by.get(y), n=a.reduce((s,v)=>s+v,0); return `<tr><td class="num">${y}</td>${a.map((v,i)=>cell(v,n,i)).join('')}<td class="r num">${n}</td></tr>`; }).join('')}</tbody>
          <tfoot><tr><td>合計</td>${tot.map((v,i)=>`<td class="r num">${v}<em class="mc-pct">${(v/N*100).toFixed(0)}%</em></td>`).join('')}<td class="r num">${N}</td></tr></tfoot>
        </table></div>
        <p class="chart-note">${rows[0].date.replace(/-/g,'/')} – ${L.date.replace(/-/g,'/')}・共 ${N} 個交易日・${years[0]} 年算到最新一天，每天自動更新</p></div>
      </section>`;
}

function renderChips(){
  nav('chips');
  const main=$('#main');
  Promise.all([window.MTXSheet.load(), loadMargin().catch(()=>null)]).then(([data,M])=>{
    const R=data.rows, L=R[R.length-1], P=R[R.length-2]||{};
    const MC=(M&&M.credit)||[], ME=(M&&M.etfs)||{};
    const lastStrong=[...R].reverse().find(isStrong);
    const at=k=>latest(R,k), F=at('fiRel'), X=at('fiSpot'), V=at('vol'), B=at('bp'), Mx=at('mxLong');   // 最新一天還沒填的欄位改看最近有資料的日子
    const delta=(o,k)=>o.r[k]!=null&&o.p[k]!=null?o.r[k]-o.p[k]:null;
    const kpi=(label,val,sub)=>`<div class="kpi"><span>${label}</span><b class="num">${val}</b><em>${sub}</em></div>`;
    const ranges=[['1M',30],['3M',91],['6M',182],['1Y',365],['3Y',1095],['全部',0]];   // 日曆天
    const back=n=>new Date((dayNumOf(L.date)-n)*864e5).toISOString().slice(0,10);
    const first=R[0].date, last=L.date;
    const ecodes=Object.keys(ME);
    const mLast=get=>{ for(let k=MC.length-1;k>=0;k--){ const v=get(MC[k]); if(v!=null) return v; } return null; };   // 最新一筆有數字的（櫃買可能晚一天）
    const panes=[['加權指數','紅箭頭＝強烈落底・紫箭頭＝BP紅燈'],['外資期貨未平倉','口・相對結算日・藍虛線＝加權'],['外資選擇權金額','BP 紫・SP 紅・BC 黃・SC 綠・藍虛線＝加權'],['散戶多空（微台）','多單紅・空單綠（口）・藍虛線＝加權'],
      // 第三項＝收起時標題列顯示的最新數字（有這項就預設收起，點標題才展開）；收起的這幾張放在「信用交易」區最下面（信用交易每日明細之後）
      ...(MC.length?[['融資餘額','上市紅・上櫃黃（億）',`上市 ${n0(mLast(x=>x.twse&&x.twse.loan))} 億・上櫃 ${n0(mLast(x=>x.tpex&&x.tpex.loan))} 億`],
        ['融券餘額','上市紅・上櫃黃（張）',`上市 ${n0(mLast(x=>x.twse&&x.twse.short))} 張・上櫃 ${n0(mLast(x=>x.tpex&&x.tpex.short))} 張`],
        ['正二 ETF 融資餘額',`${ecodes.map((c,i)=>`${c} ${['紅','黃'][i]||''}`).join('・')}（張）`,ecodes.map(c=>`${c} ${n0(mLast(x=>x.etf&&x.etf[c]&&x.etf[c].loan))} 張`).join('・')]]:[])];
    const paneHtml=([h,sub,fold],i)=>{
      const head=`<span>${h}</span> <span class="sub">${sub}</span>${fold?`<span class="fold-last num">${fold}</span>`:''}`, body=`<div class="chart tall"><div class="chart-legend num" id="lg${i}"></div><div id="ch${i}" style="position:absolute;inset:0"></div></div>`;
      return fold?`<details class="card fold"><summary class="card-h">${head}</summary>${body}</details>`:`<div class="card"><div class="card-h">${head}</div>${body}</div>`; };
    main.innerHTML = `
      <div class="crumb"><a href="index.html">主頁</a><span>/</span><span>每日籌碼</span></div>
      <div class="card r-head">
        <div class="eyebrow">資料更新至 ${L.date.replace(/-/g,'/')}（${weekday(L.date)}）${L.settle===999?'・結算日':''}</div>
        <h1>每日籌碼</h1>
        <div class="r-ohlc two num">
          <div><span>加權收盤</span><b class="${cls(L.chg)}">${n2(L.idx)}</b></div>
          <div><span>漲跌</span><b class="brk ${cls(L.chg)}"><span class="nw">${sign(L.chg)}${n2(L.chg)}</span><span class="nw">（${sign(L.pct)}${L.pct==null?'—':L.pct.toFixed(2)}%）</span></b></div>
          <div><span>成交金額${V.tag}</span><b>${n0(V.r.vol)} 億</b></div>
          <div><span>外資現貨${X.tag}</span><b class="${cls(X.r.fiSpot)}">${sign(X.r.fiSpot)}${n2(X.r.fiSpot)} 億</b></div>
        </div>
        <div class="sigs"><span class="sigs-h">今日訊號</span>${sigPills(L)}
          ${lastStrong?`<span class="sigs-last">最近一次強烈落底：<b class="num">${lastStrong.date.replace(/-/g,'/')}</b>・<a href="signals.html#strong" style="color:#93C5FD">看訊號回測 →</a></span>`:''}</div>
        ${unfilledNote(data)}
      </div>
      <div class="card" style="margin-top:12px"><div class="kpis k4">
        ${kpi('外資期貨未平倉（相對結算日）'+F.tag,sgn0(F.r.fiRel)+' 口',`較前日 ${sgn0(F.r.fiDelta)}・總未平倉 ${n0(F.r.fiOI)}`)}
        ${kpi('外資 BP 金額'+B.tag,n0(B.r.bp),`較前日 ${sgn0(delta(B,'bp'))}・BP/SP 增幅比 ${B.r.bpsp==null?'—':B.r.bpsp.toFixed(1)+'%'}`)}
        ${kpi('外資 BC／SC 金額'+B.tag,`${n0(B.r.bc)}／${n0(B.r.sc)}`,`BC/SC 增幅比 ${B.r.bcsc==null?'—':B.r.bcsc.toFixed(1)+'%'}`)}
        ${kpi('微台多單／空單'+Mx.tag,`${n0(Mx.r.mxLong)}／${n0(Mx.r.mxShort)}`,`多單較前日 ${sgn0(delta(Mx,'mxLong'))}・空單較前日 ${sgn0(delta(Mx,'mxShort'))}`)}
      </div></div>

      <section class="sec">
        <div class="sec-h"><h2>籌碼走勢</h2><p>日期區間同時套用到走勢圖與下方明細</p></div>
        <div class="card rangebar">
          <div class="tabs" id="range">${ranges.map(([t,n])=>`<button data-n="${n}">${t}</button>`).join('')}</div>
          <div class="dates"><label><span>起</span><input type="date" id="dFrom" min="${first}" max="${last}"></label><i>–</i><label><span>迄</span><input type="date" id="dTo" min="${first}" max="${last}"></label></div>
          <span class="rb-note num">可選 ${first.replace(/-/g,'/')} – ${last.replace(/-/g,'/')}</span>
        </div>
        <div class="stack">${panes.map((p,i)=>p[2]?'':paneHtml(p,i)).join('')}
        </div>
      </section>

      <section class="sec" id="credit">
        <div class="sec-h"><h2>信用交易</h2><p id="creditNote">每個交易日晚上 21:30 起自動更新</p></div>
        <div id="creditBody">${M?'':'<div class="card"><p class="empty">讀不到信用交易資料。</p></div>'}</div>
        ${panes.some(p=>p[2])?`<div class="stack cr-charts">${panes.map((p,i)=>p[2]?paneHtml(p,i):'').join('')}</div>`:''}
      </section>

      <section class="sec" id="tbl">
        <div class="sec-h"><h2>籌碼每日明細</h2>
          <details class="colpick" id="colpick"><summary>顯示欄位</summary><div class="cp-body">
            ${[...new Set(COLS.map(c=>c[3]))].map(g=>`<div class="cp-g"><b>${g}</b>${COLS.filter(c=>c[3]===g).map(c=>`<label><input type="checkbox" value="${c[0]}">${c[1].replace('<br>','')}</label>`).join('')}</div>`).join('')}
            <div class="cp-act"><button type="button" data-act="all">全選</button><button type="button" data-act="def">恢復預設</button></div>
          </div></details>
        </div>
        <p class="tbl-sub" id="tblSub"></p>
        <div class="card"><div class="tscroll tall"><table class="t daily" id="dtable"></table></div></div>
        ${data.missing.length?`<p class="chart-note">試算表中找不到這些欄位：${data.missing.join('、')}</p>`:''}
      </section>
      ${moveClassHTML(R)}`;

    /* ---- 明細表 + 日期區間 ---- */
    let cols=colsLoad(), range=[back(182),last];
    const dFrom=$('#dFrom'), dTo=$('#dTo');
    const drawTable=()=>{
      const C=COLS.filter(c=>cols.includes(c[0])), rows=R.filter(r=>r.date>=range[0]&&r.date<=range[1]).reverse();
      const yr=range[0].slice(0,4)!==range[1].slice(0,4);
      const dt=d=>yr?d.replace(/-/g,'/'):md(d);
      $('#dtable').innerHTML=`<thead><tr><th>日期</th>${C.map(c=>`<th class="${c[2]==='sig'?'':'r'}">${c[1]}</th>`).join('')}</tr></thead>
        <tbody>${rows.map(r=>`<tr${isStrong(r)?' class="sig"':''}><td class="num">${dt(r.date)}</td>${C.map(c=>cellHTML(r,c)).join('')}</tr>`).join('')}</tbody>`;
      const ns=rows.filter(isStrong).length;
      $('#tblSub').innerHTML=`${range[0].replace(/-/g,'/')} – ${range[1].replace(/-/g,'/')}・<b class="num">${rows.length}</b> 個交易日・強烈落底 <b class="num">${ns}</b> 天・最新在最上面・紅底＝強烈落底・訊號前的數字＝四項中滿足幾項`;
    };
    const syncChecks=()=>$('#colpick').querySelectorAll('input').forEach(x=>{ x.checked=cols.includes(x.value); });
    $('#colpick').addEventListener('change',e=>{ if(e.target.type!=='checkbox') return;
      cols=[...$('#colpick').querySelectorAll('input:checked')].map(x=>x.value); colsSave(cols); drawTable(); });
    $('#colpick').addEventListener('click',e=>{ const a=e.target.dataset&&e.target.dataset.act; if(!a) return;
      cols=a==='all'?COLS.map(c=>c[0]):colsDefault(); colsSave(cols); syncChecks(); drawTable(); });
    syncChecks();

    const credit = M ? renderCredit(M,$('#creditBody'),$('#creditNote'),new Map(R.map(r=>[r.date,r]))) : null;
    const charts=[], legends=[]; let sync=null;
    const clamp=d=>d<first?first:d>last?last:d;
    // 日期區間：按鈕、起訖日期，或直接在任一張圖上（點一下後）滾輪縮放、拖曳，都會同步到所有圖、明細表、信用交易明細
    const showRange=(from,to,preset)=>{
      range=[from,to]; dFrom.value=from; dTo.value=to;
      [...$('#range').children].forEach(b=>b.classList.toggle('on',b.dataset.n===String(preset)));
      legends.forEach(f=>f()); drawTable(); if(credit) credit.setRange(from,to);
    };
    const applyRange=(from,to,preset)=>{
      from=clamp(from||first); to=clamp(to||last); if(from>to) [from,to]=[to,from];
      if(sync) sync.set(from,to);
      showRange(from,to,preset);
    };
    const byN=n=>applyRange(n?back(n):first,last,n);
    $('#range').addEventListener('click',e=>{ const b=e.target.closest('button'); if(b) byN(+b.dataset.n); });
    [dFrom,dTo].forEach(x=>x.addEventListener('change',()=>{ if(x.value) applyRange(dFrom.value,dTo.value,null); }));

    glossary(main);
    if(!window.LightweightCharts){ byN(182); return; }
    const T=r=>r.date, byDate=new Map(R.map(r=>[r.date,r]));
    const endRow=()=>{ for(let i=R.length-1;i>=0;i--) if(R[i].date<=range[1]) return R[i]; return L; };
    const legend=(i,fn,c)=>{ const el=$('#lg'+i); const show=t=>{ const r=byDate.get(t)||endRow(); el.innerHTML=`<b>${r.date.replace(/-/g,'/')}</b> `+fn(r); }; show(); c.subscribeCrosshairMove(p=>show(p&&p.time)); legends.push(show); };
    const mk=i=>{ const c=baseChart($('#ch'+i)); charts.push(c); return c; };
    const lines=(c,defs)=>defs.forEach(([k,col])=>{ const x=c.addLineSeries({color:col,lineWidth:2,priceFormat:{type:'volume'},lastValueVisible:false,priceLineVisible:false}); x.setData(R.filter(r=>r[k]!=null).map(r=>({time:T(r),value:r[k]}))); });
    /* 籌碼圖疊加加權指數對照（2026-12-16）：藍色虛線（和加權指數圖同色），用自己隱藏的刻度，不影響原本的數字刻度 */
    const IDX_OVERLAY='rgba(96,165,250,.75)';
    const idxOverlay=c=>{ const x=c.addLineSeries({priceScaleId:'idx',color:IDX_OVERLAY,lineWidth:1,lineStyle:2,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false,priceFormat:{type:'price',precision:0,minMove:1}});
      c.priceScale('idx').applyOptions({visible:false,scaleMargins:{top:.08,bottom:.08}});
      x.setData(R.filter(r=>r.idx!=null).map(r=>({time:T(r),value:r.idx}))); };
    const idxLg=r=>` <span style="color:${IDX_OVERLAY}">加權 ${n0(r.idx)}</span>`;

    let c=mk(0);
    const s0=c.addAreaSeries({lineColor:'#60A5FA',topColor:'rgba(96,165,250,.25)',bottomColor:'rgba(96,165,250,.02)',lineWidth:2,priceFormat:{type:'price',precision:0,minMove:1}});
    s0.setData(R.map(r=>({time:T(r),value:r.idx})));
    // 紅箭頭＝強烈落底、紫箭頭＝BP紅燈亮燈首日（與訊號回測頁相同算法）
    const bpDays=new Set(window.MTXSheet.bpRedDays(data.bpSeries||[]));
    s0.setMarkers([...R.filter(isStrong).map(r=>({time:T(r),position:'belowBar',color:UP,shape:'arrowUp'})),
      ...R.filter(r=>bpDays.has(r.date)).map(r=>({time:T(r),position:'belowBar',color:PURPLE,shape:'arrowUp'}))].sort((a,b)=>a.time<b.time?-1:1));
    legend(0,r=>`加權 <b>${n2(r.idx)}</b> <span class="${cls(r.chg)}">${sign(r.chg)}${n2(r.chg)}</span>${sigList(r).length?' ・'+sigSpans(r,' ／ '):''}${bpDays.has(r.date)?` ・<span style="color:${PURPLE}">BP紅燈</span>`:''}`,c);

    c=mk(1);
    const s1=c.addHistogramSeries({priceFormat:{type:'volume'}});
    s1.setData(R.filter(r=>r.fiRel!=null).map(r=>({time:T(r),value:r.fiRel,color:r.fiRel>=0?UP:(r.fiRel<=-10000?DN:'rgba(16,185,129,.5)')})));
    s1.createPriceLine({price:-20000,color:'#F59E0B',lineStyle:2,lineWidth:1,title:'−2萬'});
    s1.createPriceLine({price:10000,color:'#F59E0B',lineStyle:2,lineWidth:1,title:'+1萬'});
    idxOverlay(c);
    legend(1,r=>`相對結算 <b class="${cls(r.fiRel)}">${n0(r.fiRel)}</b> 較前日 <span class="${cls(r.fiDelta)}">${n0(r.fiDelta)}</span> 總未平倉 ${n0(r.fiOI)}`+idxLg(r),c);

    c=mk(2); idxOverlay(c); lines(c,[['sc','#10B981'],['bc','#F59E0B'],['sp','#EF4444'],['bp','#A855F7']]);
    legend(2,r=>`<span style="color:#C084FC">BP ${n0(r.bp)}</span> <span class="up">SP ${n0(r.sp)}</span> <span style="color:#F59E0B">BC ${n0(r.bc)}</span> <span class="down">SC ${n0(r.sc)}</span>`+idxLg(r),c);

    c=mk(3); idxOverlay(c); lines(c,[['mxShort','#10B981'],['mxLong','#EF4444']]);
    legend(3,r=>`微台多 <b class="up">${n0(r.mxLong)}</b> 空 <b class="down">${n0(r.mxShort)}</b>`+idxLg(r),c);

    /* ---- 信用交易歷史（信用交易試算表）：和上面的圖共用日期區間 ---- */
    let pi=4;
    const mLegend=(i,c,rows,fn)=>{ const el=$('#lg'+i), by=new Map(rows.map(x=>[x.d,x]));
      const at=t=>{ if(t&&by.has(t)) return by.get(t); for(let k=rows.length-1;k>=0;k--) if(rows[k].d<=range[1]) return rows[k]; return rows[rows.length-1]; };
      const show=t=>{ const x=at(t); if(x) el.innerHTML=`<b>${x.d.replace(/-/g,'/')}</b> `+fn(x); }; show(); c.subscribeCrosshairMove(p=>show(p&&timeStr(p.time))); legends.push(show); };
    const mLine=(c,rows,get,color,fmtFn)=>{ const s=c.addLineSeries({color,lineWidth:2,lastValueVisible:false,priceLineVisible:false,priceFormat:fmtFn?{type:'custom',formatter:fmtFn}:{type:'volume'}});
      s.setData(rows.map(x=>({time:x.d,value:get(x)})).filter(p=>p.value!=null)); return s; };
    if(MC.length){
      const g=(x,a,b)=>x[a]?x[a][b]:null;
      c=mk(pi); const yi=v=>fmt(v,0);   // 單位是億，刻度直接寫數字（不要 4K 這種寫法）
      mLine(c,MC,x=>g(x,'twse','loan'),'#EF4444',yi); mLine(c,MC,x=>g(x,'tpex','loan'),'#F59E0B',yi);
      mLegend(pi,c,MC,x=>`上市 <b>${fmt(g(x,'twse','loan'))}</b> 億 <span class="${cls(g(x,'twse','loanChg'))}">${sgnN(g(x,'twse','loanChg'),2)}</span>・上櫃 <b>${fmt(g(x,'tpex','loan'))}</b> 億 <span class="${cls(g(x,'tpex','loanChg'))}">${sgnN(g(x,'tpex','loanChg'),2)}</span>`); pi++;
      c=mk(pi); mLine(c,MC,x=>g(x,'twse','short'),'#EF4444'); mLine(c,MC,x=>g(x,'tpex','short'),'#F59E0B');
      mLegend(pi,c,MC,x=>`上市 <b>${n0(g(x,'twse','short'))}</b> 張 <span class="${cls(g(x,'twse','shortChg'))}">${sgnN(g(x,'twse','shortChg'))}</span>・上櫃 <b>${n0(g(x,'tpex','short'))}</b> 張 <span class="${cls(g(x,'tpex','shortChg'))}">${sgnN(g(x,'tpex','shortChg'))}</span>`); pi++;
      c=mk(pi); ecodes.forEach((code,k)=>mLine(c,MC,x=>x.etf&&x.etf[code]?x.etf[code].loan:null,['#EF4444','#F59E0B','#A855F7'][k]||'#60A5FA'));
      mLegend(pi,c,MC,x=>ecodes.map(code=>{ const e=x.etf&&x.etf[code]; return e?`${code} <b>${n0(e.loan)}</b> 張 <span class="${cls(e.loanChg)}">${sgnN(e.loanChg)}</span>`:`${code} —`; }).join('・')); pi++;
    }

    sync=syncCharts(charts,(from,to)=>showRange(from<first?first:from,to>last?last:to,null));
    byN(182);
    // 圖表剛建立時還量不到寬度，第一次設定的區間可能失效；量到寬度後再套用一次
    const ro=window.ResizeObserver&&new ResizeObserver(()=>{ if($('#ch0').clientWidth){ ro.disconnect(); setTimeout(()=>sync.set(range[0],range[1]),0); } });
    if(ro) ro.observe($('#ch0')); setTimeout(()=>sync.set(range[0],range[1]),120);
    // 收起的圖打開時才量得到寬度：等量到寬度，再重設上下刻度、套用目前的日期區間（收起時被同步過的範圍可能是錯的）
    main.querySelectorAll('details.fold').forEach(d=>d.addEventListener('toggle',()=>{
      if(!d.open) return;
      const el=d.querySelector('[id^="ch"]'), c=charts[+el.id.slice(2)]; let tries=0;
      const go=()=>{ if(!el.clientWidth&&++tries<60) return requestAnimationFrame(go);
        if(c) c.priceScale('right').applyOptions({autoScale:true});
        sync.set(range[0],range[1]); };
      requestAnimationFrame(go);
    }));
  }).catch(err=>{
    main.innerHTML=`<div class="card r-head"><h1>每日籌碼</h1><p style="margin-top:8px;color:var(--muted)">讀不到籌碼試算表（${String(err&&err.message||err)}）。請確認試算表的共用設定仍是「知道連結的任何人都能檢視」，再重新整理頁面。</p></div>`;
  });
}

/* =====================================================================
   訊號回測頁（讀每日籌碼試算表，在瀏覽器裡計算；引擎在 backtest.js）
   ===================================================================== */
const PEND = /^(未達成|未突破|未站回|未確認|未再跌破)/;
function btFmt(v,f){
  if(v===null||v===undefined||v==='') return '—';
  if(typeof v!=='number') return String(v).replace(/(\d{4})-(\d{2})-(\d{2})/g,'$1/$2/$3');   // 日期一律顯示 2026/11/02
  if(f==='pct') return (v>0?'+':'')+v.toFixed(2)+'%';
  if(f==='pct0') return v.toFixed(2)+'%';
  if(f==='num') return fmt(v,2);
  return String(v);
}
const btTone = (v,color) => typeof v==='number' ? (color?cls(v):'') : (typeof v==='string'&&PEND.test(v)?'pend':'');
// 欄位：[資料欄, 表頭, 格式, 選項]；選項 c＝正負上色、t＝文字靠左
const BT_COLS = {
  excess:[['持有週期','持有週期'],['訊號樣本數','訊號樣本數'],['訊號勝率','訊號勝率','pct0'],['基準勝率','基準勝率','pct0'],['超額勝率','超額勝率','pct','c'],['訊號期望值','訊號期望值','pct'],['基準期望值','基準期望值','pct'],['超額期望值','超額期望值','pct','c']],
  events:[['首日日期','首日日期'],['首日收盤','首日收盤','num'],['30日最低跌幅','30日內最低跌幅','pct'],['到達30日最低(天)','到達30日最低(天)'],['30日最低日期','30日最低日期'],['30日最低收盤','30日最低收盤','num'],
    ['站回首日費時','自最低站回首日(天)'],['站回首日日期','站回首日日期'],['再跌破首日日期','再跌破首日日期'],['再跌破首日費時','站回後再跌破(天)'],
    ['波段低點跌幅','波段低點跌幅','pct'],['到達波段低點(天)','到達波段低點(天)'],['波段低點日期','波段低點日期'],['波段低點收盤','波段低點收盤','num'],['波段低點確認日','波段低點確認日'],
    ['前高日期','前高日期'],['前高收盤','前高收盤','num'],['突破日期','突破前高日期'],['突破前高費時','突破前高費時(天)'],['盤勢','盤勢','','t']],
  summary:[['評估基準','評估基準','','t'],['持有週期','持有週期'],['樣本數','樣本數'],['未完成','未完成'],['勝率','勝率','pct0'],['期望值','期望值','pct'],['平均獲利W','平均獲利W','pct'],['平均虧損L','平均虧損L','pct'],['盈虧比','盈虧比','num'],
    ['報酬標準差','報酬標準差','pct0'],['最差10%報酬','最差10%報酬','pct'],['最大單次漲幅','最大單次漲幅','pct'],['最大單次跌幅','最大單次跌幅','pct'],['平均最大漲幅','平均最大漲幅','pct'],['中位數最大漲幅','中位數最大漲幅','pct'],['平均最大跌幅','平均最大跌幅','pct'],['中位數最大跌幅','中位數最大跌幅','pct']],
  pullbacks:[['突破日期','突破日期'],['對應訊號','對應訊號','','t'],['突破收盤','突破收盤','num'],
    ...[5,10,15,20].flatMap(p=>[[`回檔>${p}%日期`,`回檔&gt;${p}%日期`],[`回檔>${p}%費時`,`${p}%費時(天)`],[`回檔>${p}%基準高點`,`${p}%基準高點`]])],
  byYear:[['年度','年度'],['年度漲跌','全年漲跌','pct','c'],['訊號數','訊號數'],['30天勝率','30天勝率','pct0'],['30天期望值','30天期望值','pct','c'],['30天基準期望值','30天基準','pct'],['30天超額','30天超額','pct','c'],
    ['60天勝率','60天勝率','pct0'],['60天期望值','60天期望值','pct','c'],['60天基準期望值','60天基準','pct'],['60天超額','60天超額','pct','c']],
  byRegime:[['組別','組別','','t'],['分類方式','分類方式','','t'],['訊號數','訊號數'],['30天勝率','30天勝率','pct0'],['30天期望值','30天期望值','pct','c'],['30天基準期望值','30天基準','pct'],['30天超額','30天超額','pct','c'],
    ['60天勝率','60天勝率','pct0'],['60天期望值','60天期望值','pct','c'],['60天基準期望值','60天基準','pct'],['60天超額','60天超額','pct','c']]
};
// 穩健性檢查的欄位依持有天數產生（BP紅燈會多「第一次穩定 100%」那天與 120 天）
const btRegCols=(head,holds)=>head.concat(holds.flatMap(H=>[[`${H}天勝率`,`${H}天勝率`,'pct0'],[`${H}天期望值`,`${H}天期望值`,'pct','c'],[`${H}天基準期望值`,`${H}天基準`,'pct'],[`${H}天超額`,`${H}天超額`,'pct','c']]));
/* 表一（訊號日期追蹤表）的欄位：預設只顯示主要欄位；按「展開全部欄位」後，欄位標題旁的 ◂ 可逐一隱藏。
   所有訊號的表一共用同一個設定，記在瀏覽器裡（evState.custom＝已展開自訂，hide＝自訂時隱藏的欄位） */
const EV_DEF=['首日日期','首日收盤','30日最低跌幅','波段低點跌幅','到達波段低點(天)','突破前高費時','盤勢'];
const EV_KEY='mtx-bt-evcols';
let evState=(()=>{ try{ const v=JSON.parse(localStorage.getItem(EV_KEY)); if(v&&Array.isArray(v.hide)) return {custom:!!v.custom,hide:v.hide}; }catch(e){} return {custom:false,hide:[]}; })();
const evHidden=()=>evState.custom?evState.hide:BT_COLS.events.map(c=>c[0]).filter(f=>!EV_DEF.includes(f));
function evCtl(){
  const h=evHidden().length, n=BT_COLS.events.length-h;
  return (h?`<button type="button" class="nmore" data-ev="all">▾ 展開全部欄位</button>`:'')+(evState.custom?`<button type="button" class="nmore" data-ev="def">▴ 回到預設 ${EV_DEF.length} 欄</button>`:'')
    +`<span class="bt-note">${evState.custom?`目前顯示 ${n} 欄；點欄位標題旁的 ◂ 可隱藏那一欄${h?'，按「展開全部欄位」會全部再顯示':''}。`:`目前只顯示 ${n} 個主要欄位，可以全部展開；展開後點欄位標題旁的 ◂ 可逐一隱藏，自訂要看哪些欄位（記在這個瀏覽器裡）。`}</span>`;
}
function evApply(){
  const hid=evHidden();
  let st=document.getElementById('evColCss'); if(!st){ st=document.createElement('style'); st.id='evColCss'; document.head.appendChild(st); }
  st.textContent=BT_COLS.events.map((c,j)=>j&&hid.includes(c[0])?`table.ev-t .ec-${j}{display:none}`:'').join('')+(evState.custom?'':'table.ev-t .ev-x{display:none}');
  document.querySelectorAll('.ev-ctl').forEach(el=>el.innerHTML=evCtl());
  try{ localStorage.setItem(EV_KEY,JSON.stringify(evState)); }catch(e){}
}
document.addEventListener('click',e=>{
  const x=e.target.closest('.ev-x'), b=e.target.closest('[data-ev]'); if(!x&&!b) return;
  if(x){ const f=BT_COLS.events[+x.dataset.ec][0]; if(!evState.hide.includes(f)) evState.hide.push(f); }
  else evState={custom:b.dataset.ev==='all',hide:[]};
  evApply();
});
function btTable(key,rows,{rowId,group,cols,sid}={}){
  // 表三：「對應訊號」欄預設隱藏（.pb-wrap 加上 pb-show 才顯示），日期做成按鈕，點了到歷史走勢圖以那天為中心、前後各一年
  // 表三：回檔 5%／10%／15%／20% 每 3 欄一組，隔組加底色（pg0），每組第一欄加左框線（pgs），比較好對欄
  const pbCls=j=>{ if(C[j][0]==='對應訊號') return ' pbsig'; const m=C[j][0].match(/^回檔>(\d+)%/); if(!m) return ''; const g=[5,10,15,20].indexOf(+m[1]);
    return ` pg${g%2}${C[j][0].endsWith('日期')?' pgs':''}`; };
  const C=cols||BT_COLS[key]; let prev=null; const ev=key==='events', pb=key==='pullbacks', cc=j=>ev?` ec-${j}`:pb?pbCls(j):'';
  const sigBtns=v=>String(v).split('、').map(d=>`<button type="button" class="bt-dchip" data-center="${sid}|${d}">${d.replace(/-/g,'/')}</button>`).join('');
  const body=rows.map(r=>{
    const k=[];
    if(key==='summary'){ const b=r['評估基準']; if(b.startsWith('無條件')) k.push('base'); if(b.includes('參考用')) k.push('ref'); }
    if(group){ const g=r[group]; if(prev!==null&&g!==prev) k.push('grp'); prev=g; }
    const id=rowId?` id="${rowId(r)}"`:'';
    return `<tr${id}${k.length?` class="${k.join(' ')}"`:''}>${C.map(([f,,fm,o],j)=>{ const v=r[f], t=btTone(v,o==='c');
      return `<td class="${o==='t'?'tx':'r'}${t?' '+t:''}${cc(j)}">${pb&&f==='對應訊號'&&sid?sigBtns(v):btFmt(v,fm)}</td>`; }).join('')}</tr>`;
  }).join('');
  const th=C.map(([,h,,o],j)=>`<th class="${o==='t'?'tx':'r'}${cc(j)}">${h}${ev&&j?`<button type="button" class="ev-x" data-ec="${j}" title="隱藏這一欄" aria-label="隱藏「${h}」">◂</button>`:''}</th>`).join('');
  const tbl=`<div class="bt-scroll noterm"><table class="t bt${ev?' ev-t':''}${pb?' pb-t':''}"><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
  if(pb) return `<div class="pb-wrap"><div class="pb-ctl"><button type="button" class="nmore" data-pbt>▾ 顯示對應訊號</button><span class="bt-note">「對應訊號」預設隱藏；打開後點日期，會跳到上方歷史走勢圖，以那天為中心、前後各顯示一年。</span></div>${tbl}</div>`;
  return `${ev?`<div class="ev-ctl">${evCtl()}</div>`:''}${tbl}`;
}
const btPick = (rows,cond) => rows.find(r=>Object.entries(cond).every(([k,v])=>r[k]===v))||{};
const bv = (v,f,color) => { const t=btTone(v,color); return `<b class="num${t?' '+t:''}">${btFmt(v,f)}</b>`; };

// 期望值長條圖（訊號 vs 無條件基準）
function evChart(el,rows,color){
  const draw=()=>{
    const W=Math.max(260,el.clientWidth), H=230, m={t:22,r:8,b:28,l:44};
    const S=[['訊號期望值','訊號',color],['基準期望值','無條件基準','#5D677B']];
    const vals=rows.flatMap(r=>S.map(s=>r[s[0]]));
    const lo=Math.min(0,...vals), hi=Math.max(0,...vals)*1.15||1;
    const y=v=>m.t+(hi-v)/(hi-lo)*(H-m.t-m.b);
    const gw=(W-m.l-m.r)/rows.length, bw=Math.min(34,gw*.32);
    const ticks=[]; const step=Math.pow(10,Math.floor(Math.log10((hi-lo)/4||1))); const st=[1,2,5,10].map(x=>x*step).find(x=>(hi-lo)/x<=5)||step*10;
    for(let v=Math.ceil(lo/st)*st;v<=hi+1e-9;v+=st) ticks.push(+v.toFixed(6));
    let svg=`<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="各持有週期訊號與無條件基準的期望值">`;
    ticks.forEach(v=>{ svg+=`<line x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${v===0?'#3A4560':'rgba(35,43,58,.7)'}"/><text x="${m.l-6}" y="${y(v)+4}" text-anchor="end" class="bt-ax">${v}%</text>`; });
    rows.forEach((r,i)=>{ const cx=m.l+gw*i+gw/2;
      S.forEach(([k,lab,col],j)=>{ const v=r[k]; if(v==null) return; const x=cx+(j?2:-bw-2), y0=y(Math.max(0,v)), h=Math.max(1,Math.abs(y(v)-y(0)));
        svg+=`<rect x="${x}" y="${y0}" width="${bw}" height="${h}" rx="2" fill="${col}" data-tip="${r['持有週期']}｜${lab}期望值 ${btFmt(v,'pct')}${j?'':'（樣本 '+r['訊號樣本數']+'）'}"/>`;
        svg+=`<text x="${x+bw/2}" y="${v>=0?y0-5:y0+h+12}" text-anchor="middle" class="bt-val">${btFmt(v,'pct')}</text>`; });
      svg+=`<text x="${cx}" y="${H-8}" text-anchor="middle" class="bt-ax">${r['持有週期']}</text>`; });
    el.innerHTML=svg+'</svg><div class="bt-tip"></div>';
  };
  draw();
  const tip=()=>el.querySelector('.bt-tip');
  const show=e=>{ const t=e.target.closest('rect[data-tip]'); const tp=tip(); if(!t){ tp.classList.remove('on'); return; }
    tp.textContent=t.dataset.tip; tp.classList.add('on'); const b=el.getBoundingClientRect();
    let x=e.clientX-b.left+10; if(x+tp.offsetWidth>b.width) x=b.width-tp.offsetWidth; tp.style.left=Math.max(0,x)+'px'; tp.style.top=Math.max(0,e.clientY-b.top-36)+'px'; };
  el.addEventListener('pointermove',show); el.addEventListener('pointerdown',show); el.addEventListener('pointerleave',()=>tip().classList.remove('on'));
  if(window.ResizeObserver){ let w=el.clientWidth; new ResizeObserver(()=>{ if(el.clientWidth!==w){ w=el.clientWidth; draw(); } }).observe(el); }
}

/* ===== 訊號回測改版（2026-12-23 專案決定）：總結論、表二精簡、風險指標、參數敏感度、分時期、條件拆解、樣本外 =====
   統計都在瀏覽器裡用 holdOutcome 算（持有 N 個日曆天、首日收盤進場），基準＝同一群交易日、持有相同天數 */
const MX_START='2024-07-29';   // 微台上市：之後「散戶看多（小+微）」才包含微台
function btStats(mk,B){
  const cache={}, out=N=>cache[N]||(cache[N]=mk.c.map((_,i)=>B.holdOutcome(mk,i,N)));
  const avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
  const rets=(ids,N)=>ids.map(i=>out(N)[i]).filter(Boolean).map(o=>o[0]);
  const all=mk.c.map((_,i)=>i);
  // p 值：從同一群交易日隨機抽同樣多天，平均報酬不低於訊號的比例（固定亂數種子，每次打開結果都一樣）
  const pval=(v,P)=>{ if(v.length<3||P.length<10) return null; const m=avg(v); let sd=20261223, ge=0; const K=10000;
    for(let k=0;k<K;k++){ let s=0; for(let q=0;q<v.length;q++){ sd=(Math.imul(sd,1664525)+1013904223)>>>0; s+=P[Math.floor(sd/4294967296*P.length)]; } if(s/v.length>=m) ge++; }
    return ge/K; };
  // 一群訊號 vs 一群交易日：n、平均、基準、超額、勝率（％），withP 時另算 p 值
  const grp=(ids,N,pool,withP)=>{ const v=rets(ids,N), P=rets(pool||all,N); if(!v.length||!P.length) return {n:0};
    const m=avg(v), b=avg(P); return {n:v.length, m:m*100, b:b*100, x:(m-b)*100, w:v.filter(x=>x>0).length/v.length*100, p:withP?pval(v,P):undefined}; };
  const cool=(lit,c)=>{ const k=[]; let last=-1e9; lit.forEach(i=>{ if(i-last>=c) k.push(i); last=i; }); return k; };
  const dd=i=>mk.c[i]/mk.ath[i]-1;   // 距歷史新高（訊號當天可判斷）
  // 風險指標：持有 N 天的每筆夏普值、獲利因子、最差一筆、持有中最深浮虧；只做訊號（不重疊）與一直持有大盤的最大回落、年化
  const risk=(ids,N)=>{
    const tr=ids.map(i=>{ const o=out(N)[i]; return o?{i,r:o[0],mae:o[2]}:null; }).filter(Boolean); if(tr.length<3) return null;
    const v=tr.map(t=>t.r), m=avg(v), sd=Math.sqrt(v.reduce((a,x)=>a+(x-m)**2,0)/(v.length-1));
    const P=out(N).filter(Boolean).map(o=>o[0]), bm=avg(P), bsd=Math.sqrt(P.reduce((a,x)=>a+(x-bm)**2,0)/P.length);
    const gain=v.filter(x=>x>0).reduce((a,b)=>a+b,0), loss=-v.filter(x=>x<=0).reduce((a,b)=>a+b,0);
    let eq=1,pk=1,mdd=0,busy=-1,days=0;
    ids.forEach(i=>{ if(i<=busy||mk.end<mk.t[i]+N) return; const j=mk.lastOnOrBefore(mk.t[i]+N); if(j<=i) return;
      for(let t=i+1;t<=j;t++){ const e=eq*mk.c[t]/mk.c[i]; pk=Math.max(pk,e); mdd=Math.min(mdd,e/pk-1); } eq*=mk.c[j]/mk.c[i]; busy=j; days+=j-i; });
    let bpk=mk.c[0], bmdd=0; mk.c.forEach(c=>{ bpk=Math.max(bpk,c); bmdd=Math.min(bmdd,c/bpk-1); });
    const yrs=(mk.t[mk.n-1]-mk.t[0])/365.25, wt=tr.reduce((a,t)=>t.r<a.r?t:a), wm=tr.reduce((a,t)=>t.mae<a.mae?t:a);
    return {N, n:tr.length, sh:m/sd, bsh:bm/bsd, pf:loss?gain/loss:null, worst:wt.r*100, worstD:mk.d[wt.i], mae:wm.mae*100, maeD:mk.d[wm.i],
      mdd:mdd*100, bmdd:bmdd*100, cagr:(eq**(1/yrs)-1)*100, bcagr:((mk.c[mk.n-1]/mk.c[0])**(1/yrs)-1)*100, inMkt:days/mk.n*100};
  };
  return {out,avg,rets,all,grp,cool,dd,risk};
}
const pc1 = v => { if(v==null||isNaN(v)) return '—'; if(Math.abs(v)<0.05) v=0; return `<span class="${cls(v)}">${sign(v)}${v.toFixed(1)}%</span>`; };
const pFmt = p => p==null?'—':p<0.01?'&lt;0.01':p.toFixed(2);
// 熱度底色：正值紅、負值綠（本站紅漲綠跌），越大顏色越鮮明（暗色背景上透明度越高看起來越亮）；scale＝最鮮明時的數值
const heat = (v,scale) => v==null||isNaN(v)?'':` style="background:${v>0?'rgba(239,68,68,':'rgba(16,185,129,'}${Math.min(.42,Math.abs(v)/scale*.42).toFixed(2)})"`;
// 穩健性檢查分頁、表三「對應訊號」顯示切換（所有訊號共用）
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-rt] button'); if(b){ const box=b.closest('.bt-rt');
    box.querySelectorAll('[data-rt] button').forEach(x=>x.classList.toggle('on',x===b));
    box.querySelectorAll('.bt-rpane').forEach(p=>p.hidden=p.dataset.rp!==b.dataset.k); requestAnimationFrame(()=>window.dispatchEvent(new Event('scroll'))); return; }
  const t=e.target.closest('[data-pbt]'); if(t){ const w=t.closest('.pb-wrap'), on=!w.classList.contains('pb-show'); w.classList.toggle('pb-show',on);
    t.textContent=on?'▴ 隱藏對應訊號':'▾ 顯示對應訊號'; }
  if(b||t) requestAnimationFrame(()=>window.dispatchEvent(new Event('scroll')));   // 版面變了，重新對齊凍結的標題列
});
const SIG_COLOR = {strong:'#EF4444', bp:'#A855F7', bpv:'#C084FC', bpx:'#E879F9', bcy:'#F59E0B', bcg:'#10B981', bcx:'#D946EF', bpv3:'#99F6E4', bpv5:'#2DD4BF', bpv10:'#0D9488', bpfear:'#F472B6', sp2:'#818CF8', nc2:'#A3E635', bpout:'#38BDF8'};
const TOP_MARK = '#FB923C';   // 研發處「BP紅燈之後的起跌點」：歷史走勢圖上的起跌點箭頭
function renderSignals(){
  nav('signals');
  const main=$('#main'), B=window.MTXBacktest;
  const end=(new URLSearchParams(location.search).get('end')||'').match(/^\d{4}-\d{2}-\d{2}$/)?new URLSearchParams(location.search).get('end'):null;
  // 信用交易試算表只有研發處「噴出型」用到（上市融資金額）；讀不到也照常顯示，那個條件不列入
  Promise.all([window.MTXSheet.load(), loadMargin().catch(()=>null)]).then(([data,M])=>{
    const res=B.run(data,end,M), mk=res.mk, LAST=mk.n-1;
    window.__bt=res;   // 方便在主控台驗算
    const dt=s=>s.replace(/-/g,'/');
    const X=btStats(mk,B);
    const warn=(data.warnings||[]).slice(0,8);
    // 分頁：第一層「強烈落底／BP過熱／BC過熱」，第二層由左至右 10%、最高一級、紫爆
    const GROUPS=[['強烈落底',['strong']],
      ['BP過熱',['bpv','bp','bpx'],'外資 BP 進入高水位，大跌時的極端行情：BP過熱紫燈（前 10%）、BP極端過熱紅燈（前 2%）、BP紫爆（與結算比前 1%）'],
      ['BC過熱',['bcy','bcg','bcx'],'外資 BC 進入高水位，大盤在高檔或暴漲時：BC過熱黃燈（前 10%）、BC極端過熱綠燈（前 1%）、BC紫爆（與結算比前 1%）'],
      // 研發處（名稱暫定）：研究中、結論還沒定案的題目
      ['研發處',['bpv3','bpv5','bpv10','bpfear','sp2','nc2','bpout'],'研究中的題目，結論還沒定案、樣本少，只當觀察：BP過熱紫燈連續 3／5／10 天（把連續紫燈當成 BP紅燈的概念）、BP恐慌溫度計與 SP 前 2%（和 BP紅燈同一種情況）、買權淨額前 2%（BP紅燈的反向）、BP紅燈之後的起跌點']]
      .map(([n,ids,d])=>[n,ids.filter(id=>res.signals.some(s=>s.id===id)),d]).filter(g=>g[1].length);

    const lead=s=>{
      const ex=r=>btPick(s.excess,{'持有週期':r});
      if(s.id==='strong') return `計入 ${bv(s.count)} 筆訊號（原始 ${bv(s.raw)} 筆，冷卻期移除：${s.removed.length?s.removed.map(dt).join('、'):'無'}）。
        首日收盤進場持有 30 天，勝率 ${bv(ex('30天')['訊號勝率'],'pct0')}（所有交易日基準 ${bv(ex('30天')['基準勝率'],'pct0')}），
        期望值 ${bv(ex('30天')['訊號期望值'],'pct')}（基準 ${bv(ex('30天')['基準期望值'],'pct')}），超額 ${bv(ex('30天')['超額期望值'],'pct',1)}。`;
      // BP 系列：亮燈前 30 天（日曆天）內自高點的跌幅；BC 系列：自低點的漲幅
      const hiK=s.kind==='high';
      const moves=s.idxs.map(i=>{ let x=mk.c[i]; for(let t=i;t>=0&&mk.days(t,i)<=30;t--) x=hiK?Math.min(x,mk.c[t]):Math.max(x,mk.c[t]); return Math.abs(mk.c[i]/x-1)*100; });
      const latest=s.events[0], newest=latest&&mk.days(latest._i,LAST);
      const h120=s.holds.includes(120)&&ex('120天')['訊號樣本數']?`；持有 120 天，勝率 ${bv(ex('120天')['訊號勝率'],'pct0')}，期望值 ${bv(ex('120天')['訊號期望值'],'pct')}（基準 ${bv(ex('120天')['基準期望值'],'pct')}）`:'';
      // 研發處「BP過熱紫燈連續 5 天」：訊號日是第 5 個亮燈日，不是亮燈首日
      const K=s.streak&&s.streak.K, gp=K?s.streak.gap:0;
      const def=K?`<b>研發處的題目，結論還沒定案。</b>BP過熱紫燈（外資 BP 金額達到當天以前所有資料的前 10%，逐日判斷）<b>連續亮到第 ${K} 個亮燈日</b>的那天收盤進場：那天就知道已經亮滿 ${K} 天，可以實際照做。${gp?`中間沒亮 ${gp} 個交易日以內（例如結算或大盤上漲中斷一兩天）仍算同一段，超過才重新算`:'中間只要有一天沒亮就重新算'}，一段只算一次，從 2012 年起判斷；下面各表的「首日」都是第 ${K} 個亮燈日。`
        :`${s.lab?`<b>研發處的題目，結論還沒定案。</b>${s.why||''}`:''}逐日動態判斷：當天的${s.col||'外資 BP 金額'}達到「當天以前所有資料」的前 ${Math.round((s.pct||0.02)*100)}% 才算亮燈，連續亮燈只取第一天，熄燈滿 10 個交易日才算新的一次，從 2012 年起判斷。`;
      const hiName=s.id.startsWith('bc')?'BC 燈號':s.name+' ';   // 研發處的買權淨額也用 BC 系列的高檔觀測（名稱以 % 結尾，後面空一格）
      return `${def}
        共 ${bv(s.count)} 次${s.count<12?'，樣本少，屬於個案觀察':''}。${s.id==='bp'?'每次都在急跌中亮燈：':''}${K?'進場':'亮燈'}前 30 天內，從${hiK?'低點漲了':'高點跌了'} ${bv(Math.min(...moves),'pct0')}～${bv(Math.max(...moves),'pct0')}。
        ${latest?`最新一次是 <b class="num">${dt(latest['首日日期'])}</b>${newest<30?`，距資料最後一天只有 ${newest} 天，多數欄位還是「未達成」`:''}。`:''}
        首日收盤進場持有 30 天，勝率 ${bv(ex('30天')['訊號勝率'],'pct0')}（基準 ${bv(ex('30天')['基準勝率'],'pct0')}），期望值 ${bv(ex('30天')['訊號期望值'],'pct')}（基準 ${bv(ex('30天')['基準期望值'],'pct')}）；
        持有 60 天，勝率 ${bv(ex('60天')['訊號勝率'],'pct0')}，期望值 ${bv(ex('60天')['訊號期望值'],'pct')}（基準 ${bv(ex('60天')['基準期望值'],'pct')}）${h120}。
        ${hiK?`<br>${hiName}是<b>高檔</b>的標記：下面各表的「勝率」是之後<b>上漲</b>的比例，下跌機率＝100%−勝率；要看亮燈之後會不會跌，請看「高檔觀測」。`:''}`;
    };
    const robust=s=>{
      if(s.id!=='strong') return '';
      const g=(d,grp)=>btPick(s.byRegime,{'分類方式':d,'組別':grp});
      const bear=g('全年漲跌（事後才知道）','空頭年（全年下跌）'), bull=g('全年漲跌（事後才知道）','強多頭（20%以上）');
      // 明顯失靈的年份：列出那一年的 30 天超額與全年漲跌（不寫死「多頭年」之類的描述，2011 其實是下跌年）
      const bad=s.byYear.filter(r=>r['30天超額']!=null&&r['30天超額']<=-0.5).sort((a,b)=>a['年度']<b['年度']?-1:1)
        .map(r=>`${r['年度']}（超額 ${btFmt(r['30天超額'],'pct')}，全年 ${btFmt(r['年度漲跌'],'pct')}）`);
      const dd=['距高點 5% 以內','距高點 5～15%','距高點 15% 以上'].map(x=>bv(g('距歷史新高（訊號當天可判斷）',x)['30天超額'],'pct',1)).join('／');
      return `<p class="bt-lead">空頭年（全年下跌）持有 30 天，訊號期望值 ${bv(bear['30天期望值'],'pct')}，同組基準 ${bv(bear['30天基準期望值'],'pct')}；強多頭年訊號 ${bv(bull['30天期望值'],'pct')}，基準 ${bv(bull['30天基準期望值'],'pct')}。
        ${bear['30天超額']>0?'訊號<b>不是只有多頭年有用</b>：空頭年也贏過基準，只是絕對報酬接近零；':''}${bad.length?`訊號輸給隨便買超過 0.5%（30 天超額 −0.5% 以下）的年份：${bad.join('、')}；多頭、空頭年都有，詳見「分年度」。`:''}
        季線下、年線下的訊號 60 天勝率分別是 ${bv(g('季線（訊號當天可判斷）','季線下')['60天勝率'],'pct0')}、${bv(g('年線（訊號當天可判斷）','年線下')['60天勝率'],'pct0')}；
        距歷史新高 5% 以內／5～15%／15% 以上的 30 天超額分別是 ${dd}。各組樣本只有個位數到二十幾筆，差距要保守看待。</p>`;
    };
    const status=s=>{
      const e=s.events[0]; if(!e) return '';
      const i=mk.idxOf.get(e['首日日期']), c0=mk.c[i], now=mk.c[LAST], age=mk.days(i,LAST);
      let lo=i; for(let t=i;t<=LAST;t++) if(mk.c[t]<mk.c[lo]) lo=t;
      const chg=(now/c0-1)*100, low=(mk.c[lo]/c0-1)*100;
      const win=age<30?`還剩 ${30-age} 天`:'已滿';
      return `<div class="card bt-status noterm"><div class="dgrid keys">
        <div><span>最近一次訊號</span><b class="num">${dt(e['首日日期'])}</b><em>首日收盤 ${fmt(c0)}・距今 ${age} 天</em></div>
        <div><span>首日收盤進場至今</span><b class="num ${cls(chg)}">${sign(chg)}${chg.toFixed(2)}%</b><em>${dt(mk.d[LAST])} 收 ${fmt(now)}</em></div>
        <div><span>首日以來最低收盤</span><b class="num ${cls(low)}">${low<0?low.toFixed(2)+'%':'—'}</b><em>${lo===i?'最低就是首日':`${dt(mk.d[lo])}・${fmt(mk.c[lo])}`}</em></div>
        <div><span>30 日觀察窗口</span><b class="num">${win}</b><em>${e['突破日期']==='未突破'?`未突破前高 ${fmt(e['前高收盤'])}`:`${dt(e['突破日期'])} 已突破`}</em></div>
      </div></div>`;
    };
    // BP紅燈：60 天以前，最早第幾天起勝率穩定 100%（引擎在 backtest.js 的 turnPositive）
    // 每次訊號：120 天報酬（取 120 天觀察期的資料）
    const lateCells=(s,r,L)=>{ const P=s.paths&&s.paths[120]; if(!P) return ''; const q=P.rows.find(x=>x.date===r.date), v=q&&q.retH!=null?q.retH*100:null;
      return v==null?'<td class="r"><span class="pend">未完成</span></td><td class="r">—</td>':`<td class="r ${cls(v)}">${btFmt(v,'pct')}</td><td class="r ${cls(v)}">${btFmt(v*L,'pct')}</td>`; };
    const turnRows=(s,L)=>s.turn.rows.slice().reverse().map(r=>{
      const st=r.stable!=null?(r.done?`第 ${r.stable} 天`:`第 ${r.stable} 天起（未滿 ${s.turn.H} 天）`):(r.done?`<span class="down">${s.turn.H} 天內未翻正</span>`:`<span class="pend">尚未翻正（已 ${r.avail} 天）</span>`);
      const lw=r.lowI===r.i?'—':dt(mk.d[r.lowI]), lp=r.low*100;
      return `<tr><td class="r">${dt(r.date)}</td><td class="r">${fmt(r.close)}</td><td class="r">${r.first!=null?`第 ${r.first} 天`:'<span class="pend">未翻正</span>'}</td><td class="r"><b>${st}</b></td>
        <td class="r">${lw}</td><td class="r">${r.lowI===r.i?'—':r.lowDays}</td><td class="r ${cls(lp)}">${lp<0?lp.toFixed(2)+'%':'—'}</td><td class="r ${cls(lp)}"><b>${lp<0?(lp*L).toFixed(2)+'%':'—'}</b></td>
        ${stCell(s,r,L)}
        <td class="r ${r.retH!=null?cls(r.retH):''}">${r.retH!=null?btFmt(r.retH*100,'pct'):'<span class="pend">未完成</span>'}</td><td class="r ${r.retH!=null?cls(r.retH):''}">${r.retH!=null?btFmt(r.retH*100*L,'pct'):'—'}</td>${lateCells(s,r,L)}</tr>`;
    }).join('');
    // 第一次穩定達到 100% 那天（第 S 天）的報酬；還沒走到第 S 天的顯示未完成
    const stCell=(s,r,L)=>{ const S=s.turn.stable; if(S==null) return ''; const v=r.avail>=S?r.ret[S-1]*100:null;
      return v==null?'<td class="r"><span class="pend">未完成</span></td><td class="r">—</td>':`<td class="r ${cls(v)}">${btFmt(v,'pct')}</td><td class="r ${cls(v)}"><b>${btFmt(v*L,'pct')}</b></td>`; };
    const evLev=(s,L)=>btFmt(s.turn.ev[s.turn.stable-1]*100*L,'pct');
    const PATH_COLORS=['#60A5FA','#F59E0B','#34D399','#F472B6','#A78BFA','#FB923C','#22D3EE'];
    const pathLead=(T,S0)=>{
      const S=S0??T.stable; const D=T.rows.filter(r=>r.done); if(!D.length||S==null) return '';
      const H=T.H, e=n=>T.ev[n-1]*100, pulls=D.filter(r=>r.pull!=null).map(r=>r.pull*100);
      const before=D.filter(r=>r.peakDay<H).length;
      const share=e(H)>0?e(S)/e(H):1;
      return `平均報酬：第 10 天 ${bv(e(10),'pct',1)}、第 30 天 ${bv(e(30),'pct',1)}、第 ${S} 天 ${bv(e(S),'pct',1)}${H>60?`、第 60 天 ${bv(e(60),'pct',1)}`:''}、第 ${H} 天 ${bv(e(H),'pct',1)}。
        第 ${S}～${H} 天平均${share>=0.75?'只':''}多 ${bv(e(H)-e(S),'pct',1)}，${share>=0.75?`<b>大部分漲幅在前 ${S} 天就走完了</b>`:`第 ${S} 天時只走完 ${H} 天漲幅的 ${Math.round(share*100)}%，<b>之後還有一段</b>`}。
        中途也確實都有拉回：穩定翻正以後，${D.length} 次每一次都從高點拉回過，幅度 ${bv(Math.max(...pulls),'pct')}～${bv(Math.min(...pulls),'pct')}；
        ${before} 次的最高點出現在第 ${H} 天以前，到第 ${H} 天時已經從最高點回落。`;
    };
    // 每次訊號 H 天的報酬路徑（SVG 折線）＋平均
    function pathChart(el,T,S){
      const H=T.H, rows=T.rows; S=S??T.stable;
      const draw=()=>{
        const W=Math.max(260,el.clientWidth), Hh=260, m={t:14,r:10,b:26,l:46};
        const all=rows.flatMap(r=>r.ret).concat(T.ev.filter(v=>v!=null)).map(v=>v*100);
        const lo=Math.min(0,...all), hi=Math.max(0,...all);
        const x=n=>m.l+n/H*(W-m.l-m.r), y=v=>m.t+(hi-v)/(hi-lo||1)*(Hh-m.t-m.b);
        const st=[1,2,5,10].find(s=>(hi-lo)/s<=6)||20, ticks=[]; for(let v=Math.ceil(lo/st)*st;v<=hi+1e-9;v+=st) ticks.push(v);
        let svg=`<svg viewBox="0 0 ${W} ${Hh}" width="100%" height="${Hh}" role="img" aria-label="每次訊號 ${H} 天內的報酬走勢">`;
        ticks.forEach(v=>{ svg+=`<line x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${v===0?'#3A4560':'rgba(35,43,58,.7)'}"/><text x="${m.l-6}" y="${y(v)+4}" text-anchor="end" class="bt-ax">${v}%</text>`; });
        [1,...Array.from({length:Math.floor(H/(H>60?20:10))},(_,k)=>(k+1)*(H>60?20:10))].filter(n=>n<=H).forEach(n=>{ svg+=`<text x="${x(n)}" y="${Hh-8}" text-anchor="middle" class="bt-ax">${n}</text>`; });
        if(S!=null) svg+=`<line x1="${x(S)}" x2="${x(S)}" y1="${m.t}" y2="${Hh-m.b}" stroke="#A855F7" stroke-dasharray="4 4"/><text x="${x(S)-4}" y="${m.t+10}" text-anchor="end" class="bt-ax" style="fill:#C4B5FD">第 ${S} 天</text>`;
        const line=(arr,col,w,extra)=>`<polyline fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" ${extra||''} points="${x(0)},${y(0)} ${arr.map((v,k)=>`${x(k+1).toFixed(1)},${y(v*100).toFixed(1)}`).join(' ')}"/>`;
        rows.forEach((r,k)=>{ svg+=line(r.ret,PATH_COLORS[k%PATH_COLORS.length],1.6,r.done?'':'stroke-dasharray="3 3" opacity=".75"'); });
        // 各次 H 天內的最高點（圓點；進行中的不標）
        rows.forEach((r,k)=>{ if(!r.done||r.peakDay==null) return; const cx=x(r.peakDay), cy=y(r.peak*100);
          svg+=`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.5" fill="${PATH_COLORS[k%PATH_COLORS.length]}" stroke="#0B0F17" stroke-width="1.5"/>`; });
        svg+=line(T.ev,'#E5E7EB',3);
        svg+=`<line class="pc-cur" x1="0" x2="0" y1="${m.t}" y2="${Hh-m.b}" stroke="#5D677B" visibility="hidden"/>`;
        el.innerHTML=svg+'</svg><div class="bt-tip"></div>';
        el._geo={W,m};
      };
      draw();
      const hide=()=>{ const tp=el.querySelector('.bt-tip'), c=el.querySelector('.pc-cur'); if(tp) tp.classList.remove('on'); if(c) c.setAttribute('visibility','hidden'); };
      const show=e=>{ const g=el._geo, b=el.getBoundingClientRect(), px=(e.clientX-b.left)*g.W/b.width;
        const n=Math.round((px-g.m.l)/(g.W-g.m.l-g.m.r)*H), tp=el.querySelector('.bt-tip'), cur=el.querySelector('.pc-cur');
        if(n<1||n>H) return hide();
        const cx=g.m.l+n/H*(g.W-g.m.l-g.m.r); cur.setAttribute('x1',cx); cur.setAttribute('x2',cx); cur.setAttribute('visibility','visible');
        tp.innerHTML=`<b>第 ${n} 天</b>　平均 ${btFmt(T.ev[n-1]*100,'pct')}<br>`+rows.map((r,k)=>[r,k]).reverse().map(([r,k])=>`<span style="color:${PATH_COLORS[k%PATH_COLORS.length]}">●</span> ${dt(r.date)}　${r.avail>=n?btFmt(r.ret[n-1]*100,'pct'):'—'}`).join('<br>');
        tp.classList.add('on'); let lx=e.clientX-b.left+12; if(lx+tp.offsetWidth>b.width) lx=e.clientX-b.left-tp.offsetWidth-12; tp.style.left=Math.max(0,lx)+'px'; tp.style.top='4px'; };
      el.addEventListener('pointermove',show); el.addEventListener('pointerdown',show); el.addEventListener('pointerleave',hide);
      if(window.ResizeObserver){ let w=el.clientWidth; new ResizeObserver(()=>{ if(el.clientWidth!==w){ w=el.clientWidth; draw(); } }).observe(el); }
    }
    // BP紅燈：出場方式比較（引擎在 backtest.js 的 exitRules；觀察期 120／180／250／365 天可切換）
    const exitPc=v=>v==null?'—':`<span class="${cls(v)}">${btFmt(v*100,'pct')}</span>`;
    const exitCell=x=>x?`第 ${x[0]} 天 ${exitPc(x[1])}`:'—';
    const avgOf=a=>a.reduce((x,y)=>x+y,0)/a.length;
    const exitBody=(s,C,L)=>{
      const X=s.exits[C], R=X.rules, by=n=>R.find(r=>r.name===n);
      const keep=by(`持有 ${C} 天`), h46=R.find(r=>r.kind==='hold'&&r.name.includes('穩定')), fl=R.find(r=>r.kind==='flat'), best=R.find(r=>r.kind==='best');
      const real=R.filter(r=>r.kind!=='best');
      // 每一次訊號（每一欄）實際做得到的出場方式中，報酬最高的
      const top=X.events.map((_,k)=>real.reduce((a,r)=>r.each[k][1]>a.each[k][1]?r:a));
      let prev=null;
      const rows=R.map(r=>{ const g=r.group!==prev; prev=r.group;
        return `<tr class="${g?'grp':''}${r.kind==='best'?' ref':''}"><td class="tx">${g?r.group:''}</td><td class="tx"><b>${r.name}</b></td><td class="r"><b>${exitPc(r.avg)}</b></td><td class="r"><b>${exitPc(r.avg==null?null:r.avg*L)}</b></td><td class="r">${exitPc(r.min)}</td>
          <td class="r">${r.win==null?'—':btFmt(r.win*100,'pct0')}</td><td class="r">${r.avgDays==null?'—':Math.round(r.avgDays)}</td><td class="r">${exitPc(r.perDay==null?null:r.perDay*10)}</td>
          ${r.each.map((x,k)=>`<td class="r${top[k]===r?' bt-top':''}">${exitCell(x)}</td>`).join('')}</tr>`; }).join('');
      // 兩者比較：連續 30 天沒創新高 vs 固定天數（46 天、觀察期最後一天）
      const vs=[h46,keep].filter((r,k,a)=>r&&a.indexOf(r)===k);
      const wins=r=>fl.each.filter((x,k)=>x[1]>r.each[k][1]).length;
      const cmpRow=(lab,f,fm)=>`<tr><td class="tx">${lab}</td>${[fl,...vs].map(r=>`<td class="r">${f(r)}</td>`).join('')}</tr>`;
      const cmp=`<div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="tx"></th><th class="r">連續 30 天沒創新高就賣</th>${vs.map(r=>`<th class="r">${r.name}</th>`).join('')}</tr></thead><tbody>
          ${cmpRow('平均報酬',r=>`<b>${exitPc(r.avg)}</b>`)}${cmpRow(`平均×槓桿（${L} 倍）`,r=>exitPc(r.avg*L))}${cmpRow('最差一次',r=>exitPc(r.min))}
          ${cmpRow('平均抱幾天',r=>Math.round(r.avgDays))}${cmpRow('每 10 天報酬',r=>exitPc(r.perDay*10))}
          ${cmpRow('離事後最高點（平均）',r=>exitPc(avgOf(r.each.map((x,k)=>(1+x[1])/(1+best.each[k][1])-1))))}
          <tr><td class="tx">${X.events.length} 次裡「30 天沒創新高」比較好</td><td class="r">—</td>${vs.map(r=>`<td class="r">${wins(r)} / ${X.events.length} 次</td>`).join('')}</tr></tbody></table></div>`;
      const pickN=n=>fl.avg>n.avg;
      const evRows=X.events.map((d,k)=>{ const b=best.each[k], t=top[k];
        return `<tr><td class="r"><b>${dt(d)}</b></td><td class="r ref">${exitCell(b)}</td><td class="tx"><b>${t.name}</b><br>${exitCell(t.each[k])}</td>
          ${[fl,...vs].map(r=>`<td class="r${r===t?' bt-top':''}">${exitCell(r.each[k])}<br><span class="bt-gap">離最高 ${btFmt(((1+r.each[k][1])/(1+b[1])-1)*100,'pct')}</span></td>`).join('')}</tr>`; }).join('');
      return `
        <p class="bt-lead">首日收盤進場，最多觀察 ${C} 天，只算已滿 ${C} 天的 ${bv(X.events.length)} 次訊號。事後看 ${C} 天內的最高點平均 ${bv(best.avg*100,'pct',1)}（平均出現在第 ${Math.round(best.avgDays)} 天）。</p>
        <h3 class="bt-h3">連續 30 天沒創新高就賣 vs 靠天數出場</h3>
        ${cmp}
        <div class="card bt-pc bt-after"><ul>
          <li><b>每一筆賺多少</b>：「連續 30 天沒創新高就賣」平均 ${bv(fl.avg*100,'pct',1)}，${vs.map(r=>`${pickN(r)?'高於':'低於'}${r.name.replace(/（.*）/,'')}（${bv(r.avg*100,'pct',1)}）`).join('，')}；最差一次 ${bv(fl.min*100,'pct',1)}。</li>
          <li><b>錢用得有沒有效率</b>：它平均抱 ${Math.round(fl.avgDays)} 天，每 10 天報酬 ${bv(fl.perDay*1000,'pct',1)}；${h46?`抱 ${h46.name.match(/\d+/)[0]} 天每 10 天 ${bv(h46.perDay*1000,'pct',1)}`:''}。</li>
          <li><b>怎麼選</b>：賣掉後錢能馬上拿去做別的，選每 10 天報酬高的；賣掉後錢只是放著等下一次${s.id==='bp'?' BP紅燈（好幾年才亮一次）':'訊號'}，選平均報酬高的。</li>
          ${s.id==='bp'?'<li><b>拉長觀察期</b>：「連續 30 天沒創新高」在漲勢停下來時就賣，觀察期拉長，最差一次也不會跟著變差；一直抱著則可能碰到之後的大跌（切到 250／365 天看「最差一次」會變成負的）。</li>':''}</ul></div>
        <h3 class="bt-h3">各種出場方式（平均）</h3>
        <p class="bt-note">勝率＝出場時報酬 > 0 的比例。每 10 天報酬＝平均報酬 ÷ 平均持有天數 × 10。右邊各欄是每一次的出場日與報酬，<span class="bt-top-lg">底色</span>＝那一次實際做得到的出場方式中最好的。</p>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="tx">類型</th><th class="tx">出場方式</th><th class="r">平均報酬</th><th class="r">平均×槓桿</th><th class="r">最差一次</th><th class="r">勝率</th><th class="r">平均持有(天)</th><th class="r">每 10 天報酬</th>
          ${X.events.map(d=>`<th class="r">${dt(d)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
        <h3 class="bt-h3">各次比較</h3>
        <p class="bt-note">一列一次訊號。「離最高」＝出場價比 ${C} 天內最高收盤低多少。</p>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="r">首日日期</th><th class="r">${C} 天內最高點（事後）</th><th class="tx">這次最好的出場方式</th>${[fl,...vs].map(r=>`<th class="r">${r.name}</th>`).join('')}</tr></thead><tbody>${evRows}</tbody></table></div>`;
    };
    // 出場方式比較的優缺點＋「連續 30 天沒創新高」在 46／60／120 天內會不會觸發
    const exitPros=s=>{
      const X=s.exits[120]||s.exits[Object.keys(s.exits)[0]]; if(!X||!X.events.length) return '';
      const R=X.rules, keep=R.find(r=>r.name===`持有 ${X.CAP} 天`), real=R.filter(r=>r.kind!=='best');
      const eff=real.reduce((a,r)=>r.perDay>a.perDay?r:a);
      return `
        <div class="bt-grid2">
          <div class="card bt-pc"><h3>先收獲利的優點</h3><ul>
            <li><b>資金效率</b>：換算每 10 天的平均報酬，「${eff.name}」最高（${bv(eff.perDay*1000,'pct',1)}），一直抱到第 ${X.CAP} 天只有 ${bv(keep.perDay*1000,'pct',1)}。早點出場，錢可以等下一次機會。</li>
            <li><b>保護「反彈失敗」</b>：出場規則真正的用處，是萬一 BP紅燈之後沒有漲上去、反而續跌時，不會把獲利吐光。但這 ${X.events.length} 次在第 ${X.CAP} 天全部是賺的，樣本裡看不到這個好處（只能當保險）。</li>
            <li><b>槓桿部位壓力小</b>：持有時間短，經歷的拉回次數少，槓桿放大後的心理壓力和追繳風險也小。</li></ul></div>
          <div class="card bt-pc"><h3>先收獲利的缺點</h3><ul>
            <li><b>容易賣在起漲段</b>：BP紅燈之後常常是一大段漲勢的起點。例如 2025/04/08，「漲超過 5% 以後、從最高點跌 5% 就賣」在第 14 天以 ${bv(1.81,'pct')} 出場，之後 120 天內最高到 ${bv(28.17,'pct')}（第 119 天）。</li>
            <li><b>正常震盪就會被洗掉</b>：上面的走勢表顯示，穩定翻正後每一次都有 2～6% 的拉回，「從最高點跌 3～5% 就賣」很容易被洗出場。</li>
            <li><b>出場後要不要再買回</b>：規則只管出場，沒有回補的規則就會錯過後段；加了回補又會增加來回成本。</li></ul></div>
        </div>
        <div class="card bt-pc bt-after"><h3>補充：浮動出場（跟著價格調整賣點）意義不大</h3><ul>
          <li><b>漲超過 X% 以後、從最高點跌 X% 就賣</b>：門檻 3～5% 會被正常拉回洗出場（2018/02、2025/04 賣出時只剩 0.8%、1.8%；120 天平均只有 +6～7%，比抱 46 天的 +9.7% 還低）；放寬到 8～10% 則 120 天內幾乎不觸發，等於一直抱著。</li>
          <li><b>漲超過 X% 以後、獲利剩 Y% 就賣</b>：120 天內幾乎不觸發；拉長觀察期時，漲不到門檻的那次完全沒保護（2018/02 最高只漲到 8%），碰到跳空大跌也會直接跌過頭。</li>
          <li>所以這兩類不列在下面的表裡；實際上就是在「固定天數賣」和「整理太久就賣」之間選。</li></ul></div>`;
    };
    const flatSec=s=>{
      const F=s.flatCmp; if(!F||!F.length) return '';
      const dates=F[0].ev.map(e=>e.date);
      const cell=(e,C)=>e.flat.hit?`第 ${e.flat.d} 天賣 ${exitPc(e.flat.r)}`:`<span class="pend">沒觸發</span>・第 ${C} 天 ${exitPc(e.flat.r)}`;
      const row=(lab,f,k)=>`<tr${k?` class="${k}"`:''}><td class="tx">${lab}</td>${F.map(x=>`<td class="r">${f(x)}</td>`).join('')}</tr>`;
      const af=f=>avgOf(f.ev.map(e=>e.flat.r)), ah=f=>avgOf(f.ev.map(e=>e.hold));
      const f46=F.find(f=>f.C===46), f120=F.find(f=>f.C===120), hit=f=>f.ev.filter(e=>e.flat.hit).length;
      const nm=s.id==='bp'?'BP紅燈':s.name;   // 研發處的訊號也用同一段，下方的文字結論只對 BP紅燈驗證過
      return `
        <h3 class="bt-h3">「連續 30 天沒創新高就賣」在 ${F.map(f=>f.C).join('／')} 天內會觸發嗎？</h3>
        <p class="bt-note">觀察期＝最多抱幾天；期間內觸發就賣，沒觸發就在最後一天賣（等於持有同樣天數）。基準＝2011 年以來每一個交易日都當成進場日、套同一個規則的平均，用來看${s.id==='bp'?' BP紅燈':nm}比隨便哪天買進好多少。</p>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="tx">觀察期</th>${F.map(f=>`<th class="r">${f.C} 天</th>`).join('')}</tr></thead><tbody>
          ${dates.map(d=>row(dt(d),f=>{ const e=f.ev.find(x=>x.date===d); return e?cell(e,f.C):'—'; })).join('')}
          ${row('<b>觸發次數</b>',f=>`<b>${hit(f)} / ${f.ev.length}</b>`,'grp')}
          ${row(`<b>${nm}：30 天沒創新高就賣</b>`,f=>`<b>${exitPc(af(f))}</b>`)}
          ${row(`<b>${nm}：持有同樣天數</b>`,f=>`<b>${exitPc(ah(f))}</b>`)}
          ${row('基準：30 天沒創新高就賣',f=>f.base?exitPc(f.base.flat):'—','grp')}
          ${row('基準：持有同樣天數',f=>f.base?exitPc(f.base.hold):'—')}
          ${row('基準：觸發比例',f=>f.base?btFmt(f.base.hitRate*100,'pct0'):'—')}
        </tbody></table></div>
        <p class="bt-note bt-after">${s.id==='bp'&&f46&&f120?`46 天內只有 ${hit(f46)} 次觸發，結果和「抱 46 天」幾乎一樣；到 120 天才有 ${hit(f120)} 次觸發。這條規則要等「漲過一段、又整理滿 30 天」才會賣，多半在第 45 天以後才有作用。
          和基準比：BP紅燈之後不論用哪種方式賣，報酬都是隨便哪天買進的好幾倍（46 天 ${btFmt(ah(f46)*100,'pct')} vs ${btFmt(f46.base.hold*100,'pct')}；120 天 ${btFmt(ah(f120)*100,'pct')} vs ${btFmt(f120.base.hold*100,'pct')}）。平常日子用這條規則反而比抱著差（120 天 ${btFmt(f120.base.flat*100,'pct')} vs ${btFmt(f120.base.hold*100,'pct')}），因為平常很容易整理 30 天就被賣掉。`:''}</p>`;
    };
    const exitSec=s=>{
      const E=s.exits; if(!E) return '';
      const caps=Object.keys(E).map(Number).filter(C=>E[C].events.length);
      if(!caps.length) return '';
      const bestLine=caps.map(C=>{ const b=E[C].rules.find(r=>r.kind==='best'); return `${C} 天內 ${bv(b.avg*100,'pct',1)}（平均第 ${Math.round(b.avgDays)} 天）`; }).join('、');
      return `
        <h2 class="bt-h2" id="${s.id}-exit">出場方式比較：什麼時候賣？</h2>
        <p class="bt-lead"><b>「最佳出場點」</b>＝觀察期內收盤最高的那天（事後才知道，實際上做不到）。觀察期是自己設的：拉長觀察期，最高點就跟著往後、而且更高——${bestLine}。
          這段期間台股大多在多頭，<b>沒有一個固定的「最佳天數」</b>，只能比較在同一個觀察期內，哪種出場方式離最高點比較近。</p>
        ${s.id==='bp'?exitPros(s):''}${flatSec(s)}
        <div class="bt-chartbar bt-lev"><span class="bt-note">觀察期</span><div class="tabs" id="${s.id}-cap">${caps.map((C,k)=>`<button data-c="${C}"${k?'':' class="on"'}>${C} 天</button>`).join('')}</div></div>
        <div id="${s.id}-exitc">${exitBody(s,caps[0],2)}</div>
        <p class="bt-note bt-after">「連續 30 天沒創新高就賣」：已經獲利，而且連續 30 個日曆天收盤沒有超過買進以來的最高收盤就賣（只看收盤）；沒觸發就在觀察期最後一天賣。槓桿用上面輸入的倍數直接相乘。</p>`;
    };
    // 走勢（中途有沒有拉回）：觀察期 60／90／120 天可切換；紫色虛線固定用 60 天算出的「第一次穩定 100%」那天
    const pathBody=(s,H)=>{
      const T=s.paths[H], S=s.turn.stable;
      return `
        <p class="bt-lead">${pathLead(T,S)}</p>
        <div class="card bt-card"><div class="bt-legend bt-legend-wrap">${T.rows.map((r,k)=>[r,k]).reverse().map(([r,k])=>`<span><i class="bt-sw" style="background:${PATH_COLORS[k%PATH_COLORS.length]}${r.done?'':';opacity:.6'}"></i>${dt(r.date)}${r.done?'':'（進行中）'}</span>`).join('')}<span><i class="bt-sw" style="background:#E5E7EB"></i>平均（期望值）</span></div><div class="bt-ev" id="${s.id}-pc"></div></div>
        <p class="bt-note bt-after">橫軸＝首日後第幾天（日曆天），縱軸＝相對首日收盤的報酬（只看收盤）。白色粗線＝已滿 ${H} 天訊號的平均；紫色虛線＝第一次穩定達到 100% 的第 ${S??'—'} 天；圓點＝各次 ${H} 天內的最高點（同表中「最高報酬」「最高在第幾天」）。滑鼠移到圖上（手機點一下）看當天數字。</p>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="r">首日日期</th><th class="r">最高報酬</th><th class="r">最高在第幾天</th><th class="r">第30天</th><th class="r">第${S??'—'}天</th>${H>60?'<th class="r">第60天</th>':''}<th class="r">第${H}天</th><th class="r">穩定翻正後最大拉回</th><th class="r">拉回（第幾天到第幾天）</th><th class="r">第${H}天距最高</th></tr></thead>
          <tbody>${T.rows.slice().reverse().map(r=>{ const at=n=>r.avail>=n?r.ret[n-1]*100:null, c=v=>v==null?'<td class="r"><span class="pend">未完成</span></td>':`<td class="r ${cls(v)}">${btFmt(v,'pct')}</td>`;
            const gap=r.done?((1+r.ret[H-1])/(1+r.peak)-1)*100:null;
            return `<tr><td class="r">${dt(r.date)}${r.done?'':'（進行中）'}</td>${c(r.peak*100)}<td class="r">第 ${r.peakDay} 天</td>${c(at(30))}${S!=null?c(at(S)):'<td class="r">—</td>'}${H>60?c(at(60)):''}${c(r.done?r.retH*100:null)}
              <td class="r ${r.pull?cls(r.pull):''}"><b>${r.pull==null?'—':r.pull<0?btFmt(r.pull*100,'pct'):'沒有拉回'}</b></td><td class="r">${r.pull<0?`第 ${r.pullFrom} → ${r.pullDay} 天`:'—'}</td>
              <td class="r ${gap?cls(gap):''}">${gap==null?'—':gap<0?btFmt(gap,'pct'):'就是最高'}</td></tr>`; }).join('')}</tbody></table></div>
        <ul class="bt-note bt-after bt-defs">
          <li><b>翻正</b>：當天收盤比訊號首日收盤高，也就是報酬 &gt; 0。</li>
          <li><b>穩定翻正（單次訊號）</b>：從第 N 天起，一路到第 ${H} 天每天都是正報酬，N 取最早的那一天；還沒滿 ${H} 天的訊號是暫定，之後只要收盤跌回首日收盤（含）以下，穩定翻正日就往後移。</li>
          <li><b>第一次穩定 100%</b>（所有已滿 60 天的訊號一起看）：${S!=null?`目前 S＝${S} 天，從第 ${S} 天起到第 60 天每一次都是正報酬`:`目前 60 天內沒有達到`}；隨新資料浮動。</li>
          <li><b>穩定翻正後最大拉回</b>：${H} 天內，從穩定翻正那天起記錄最高收盤，收盤從這個最高收盤往下跌的最大幅度（穩定翻正以前的高點不算；價格跌幅，不是報酬相減；只看收盤，不含盤中）。<b>第 ${H} 天距最高</b>：第 ${H} 天收盤比 ${H} 天內最高收盤低多少。</li></ul>`;
    };
    const pathSec=s=>{
      if(!s.paths) return '';
      const Hs=Object.keys(s.paths).map(Number);
      return `
        <h2 class="bt-h2" id="${s.id}-path">走勢：中途有沒有拉回？</h2>
        <div class="bt-chartbar bt-lev"><span class="bt-note">觀察期</span><div class="tabs" id="${s.id}-ph">${Hs.map((H,k)=>`<button data-h="${H}"${k?'':' class="on"'}>${H} 天</button>`).join('')}</div></div>
        <div id="${s.id}-pathc">${pathBody(s,Hs[0])}</div>`;
    };
    const turnSec=s=>{
      const T=s.turn; if(!T||!T.rows.length) return '';
      const D=T.rows.filter(r=>r.done), late=D.filter(r=>r.stable===T.stable).map(r=>dt(r.date));
      const steps=[]; T.win.forEach((w,k)=>{ if(w!==(k?T.win[k-1]:undefined)) steps.push([k+1,w]); });
      const worst=D.reduce((a,r)=>r.low<a.low?r:a,D[0]||{low:0});
      return `
        <h2 class="bt-h2" id="${s.id}-turn">${T.H} 天以前，最早從第幾天起勝率就達到 100%？</h2>
        <p class="bt-lead">已滿 ${T.H} 天的 ${bv(T.done)} 次訊號：${T.stable!=null?`<b>從第 <span class="num">${T.stable}</span> 天起</b>一路到第 ${T.H} 天，勝率都維持 100%（最晚穩定翻正的是 ${late.join('、')}）。${T.firstAll&&T.firstAll<T.stable?`第一次碰到 100% 是第 ${T.firstAll} 天，但之後又有訊號跌回首日以下，不算穩定。`:''}${`第一次穩定達到 100% 的第 ${T.stable} 天出場，期望值（平均報酬）${bv(T.ev[T.stable-1]*100,'pct',1)}，乘上槓桿 <b class="num" id="${s.id}-evlev">${evLev(s,2)}</b>。`}`:`到第 ${T.H} 天勝率仍未達 100%。`}
          穩定翻正前最大的浮虧是${worst.date?`${dt(worst.date)} 的 ${bv(worst.low*100,'pct')}`:'—'}。樣本只有 ${T.done} 次，只能當個案參考。</p>
        <p class="bt-note">第 N 天＝首日後第 N 個日曆天（含）以前最後一個交易日的收盤；那天以前還沒有交易日就算 0（不算贏）。首次翻正＝第一次收盤高於首日；穩定翻正＝從這天起到第 ${T.H} 天都高於首日（還沒滿 ${T.H} 天的訊號是暫定，之後跌回首日收盤（含）以下就往後移）。最大浮虧＝穩定翻正以前的最低收盤相對首日收盤（只看收盤、不含盤中）；還沒穩定翻正的看到資料最後一天。</p>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="r">第 N 天起</th>${steps.map(([n])=>`<th class="r">${n}</th>`).join('')}</tr></thead>
          <tbody><tr><td class="r">勝率</td>${steps.map(([,w])=>`<td class="r${w===1?' up':''}">${w==null?'—':Math.round(w*T.done)+'/'+T.done}</td>`).join('')}</tr>
          <tr><td class="r">期望值</td>${steps.map(([n])=>{ const v=T.ev[n-1]; return `<td class="r ${v==null?'':cls(v)}">${v==null?'—':btFmt(v*100,'pct')}</td>`; }).join('')}</tr></tbody></table></div>
        <p class="bt-note bt-after">上表只列勝率有變化的天數；期望值＝那一天所有訊號報酬的平均（所有已滿 ${T.H} 天的訊號合起來）。</p>
        ${pathSec(s)}
        <div class="bt-chartbar bt-lev"><label>槓桿倍數 <input type="number" id="${s.id}-lev" value="2" min="0.1" max="10" step="0.1" inputmode="decimal"></label><span class="bt-note">浮虧與報酬直接乘上倍數（簡化計算，不含正 2 每日重設、利息與追繳）</span></div>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="r">首日日期</th><th class="r">首日收盤</th><th class="r">首次翻正</th><th class="r">穩定翻正</th>
          <th class="r">穩定翻正前最低日</th><th class="r">到達最低(天)</th><th class="r">最大浮虧</th><th class="r">浮虧×槓桿</th>${T.stable!=null?`<th class="r">第${T.stable}天報酬</th><th class="r">第${T.stable}天×槓桿</th>`:''}<th class="r">${T.H}天報酬</th><th class="r">${T.H}天報酬×槓桿</th>${s.paths&&s.paths[120]?'<th class="r">120天報酬</th><th class="r">120天報酬×槓桿</th>':''}</tr></thead>
          <tbody id="${s.id}-turnb">${turnRows(s,2)}</tbody></table></div>`;
    };
    // BC 系列：高檔觀測（引擎在 backtest.js 的 highWatch）
    const hwSec=s=>{
      const H=s.hw; if(!H) return '';
      const HS=[7,14,30,60,120], B=H.base;
      // 下跌機率比基準高 15 個百分點以上的格子標出來
      const cell=(o,N)=>{ const h=o.h[N]; if(!h.n) return '<td class="r">—</td>';
        const hot=o!==B&&h.down-B.h[N].down>=15;
        return `<td class="r${hot?' bt-top':''}"><span class="${cls(h.avg)}">${btFmt(h.avg,'pct')}</span><br><span class="bt-gap">下跌機率 ${h.down.toFixed(0)}%</span></td>`; };
      const row=(o,k)=>`<tr${k?` class="${k}"`:''}><td class="tx">${o.name}</td><td class="r">${o===B?'每天':o.n}</td>${HS.map(N=>cell(o,N)).join('')}
        <td class="r${o!==B&&o.crash!=null&&o.crash-B.crash>=10?' bt-top':''}">${o.crash==null?'—':`${o.crash.toFixed(0)}%${o===B?'':`<br><span class="bt-gap">${o.crashN} / ${o.doneN}</span>`}`}</td></tr>`;
      const main=H.rows.filter(r=>!['fiturn','ratio'].includes(r.key)), ext=H.rows.filter(r=>['fiturn','ratio'].includes(r.key));
      // 結論只說站得住的：平均報酬差距不到 1 個百分點算「差不多」；
      // 「明顯比較容易跌」要已完成 14 天的樣本至少 8 次、下跌機率比基準高 15 個百分點以上（與紫底同一標準）
      const first=H.rows[0], lit=H.tops.filter(t=>t.lit).length;
      const few=n=>n<12?`；只有 ${n} 次，僅供參考`:'';
      const pc0=v=>`<b class="num">${v.toFixed(0)}%</b>`;
      const f30=first.h[30], gap30=f30.avg-B.h[30].avg;
      const cand=H.rows.filter(r=>r.key!=='every'&&r.h[14].n>=8&&r.h[14].down-B.h[14].down>=15).sort((a,b)=>b.h[14].down-a.h[14].down)[0];
      // 研發處的訊號另外看 120 天：首日之後 120 天的下跌機率比基準高 15 個百分點以上時，加一句長天期的結論
      const f120=first.h[120], longWeak=s.lab&&f120&&f120.n>0&&f120.down-B.h[120].down>=15;
      // 首日本身的下跌機率明顯偏高時，不下「不是賣出訊號」的結論，避免前後兩句矛盾
      const notSell=(cand&&cand===first)||longWeak?'':'，亮燈本身不是賣出訊號';
      const avgTxt=!f30.n?'':`首日之後 30 天平均 ${bv(f30.avg,'pct')}（基準 ${bv(B.h[30].avg,'pct')}），`+
        (gap30>=1?`<b>比基準好${notSell}</b>`:gap30>-1?`<b>和基準差不多（差距不到 1 個百分點）${notSell}</b>`:`比基準低 ${Math.abs(gap30).toFixed(2)} 個百分點`)+few(f30.n)+'。';
      const candTxt=cand?`14 天後下跌機率明顯比基準高的是「${cand.name}」：${pc0(cand.h[14].down)}，基準 ${pc0(B.h[14].down)}（${cand.h[14].n} 次${cand.h[14].n<12?'，次數少，僅供參考':''}）。`
        :`各起點 14 天後的下跌機率都沒有比基準（${pc0(B.h[14].down)}）高 15 個百分點以上，<b>沒有哪個起點明顯比較容易跌</b>。`;
      const N=H.now, last=mk.d[LAST];
      return `
        <h2 class="bt-h2" id="${s.id}-hw">高檔觀測：亮燈之後大盤怎麼走？</h2>
        <div class="card bt-status noterm"><div class="dgrid keys">
          <div><span>${dt(last)}</span><b class="num ${N.on?'up':''}">${N.on?`亮燈中・連續 ${N.streak} 天`:'沒亮'}</b><em>${N.lastLit?`最近一次亮燈 ${dt(N.lastLit)}`:'2012 年以來沒亮過'}</em></div>
          <div><span>最近 60 個交易日</span><b class="num">亮 ${N.recent} 天</b><em>亮燈＝當天以前資料的前 ${Math.round(s.pct*100)}%</em></div>
          <div><span>最後一天的值</span><b class="num">${H.lastVal==null?"—":fmt(H.lastVal/1e5,1)+" 億"}</b><em>${s.col}</em></div>
          <div><span>亮燈門檻（當天）</span><b class="num">${H.lastThr==null?"—":fmt(H.lastThr/1e5,1)+" 億"}</b><em>門檻逐日變動，不寫死</em></div>
        </div></div>
        <p class="bt-lead">${s.id.startsWith('bc')?'BC 燈號':s.name+' '}亮的時候，大盤常常還在漲（緩漲急跌、長期多頭），所以除了「首日」，也比較了幾種不同的起點。
          ${avgTxt}${candTxt}${longWeak?`但拉長到 120 天，首日之後的下跌機率是 ${pc0(f120.down)}（基準 ${pc0(B.h[120].down)}），平均 ${bv(f120.avg,'pct')}（基準 ${bv(B.h[120].avg,'pct')}），<b>長天期明顯偏弱</b>${few(f120.n)}。`:''}</p>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="tx">從哪一天開始算</th><th class="r">次數</th>${HS.map(N=>`<th class="r">${N} 天後</th>`).join('')}<th class="r">120 天內曾跌<br>10% 以上</th></tr></thead><tbody>
          ${main.map(o=>row(o)).join('')}${row(B,'base grp')}${ext.map((o,k)=>row(o,k?'':'grp')).join('')}
        </tbody></table></div>
        <p class="bt-note bt-after">每格上面是平均報酬（第 N 天收盤比起算日收盤的漲跌幅，所有次數平均），下面是下跌機率（歷史上第 N 天收盤比起算日低的次數占幾成；次數少時只代表過去的結果，不代表下次的機率）；紫底＝下跌機率比基準高 15 個百分點以上（最後一欄是高 10 個百分點以上）。
          全部只用當天就知道的資訊：「熄燈」＝前一個交易日亮、當天沒亮；「連續亮 K 天以上後熄燈」看的是熄燈前連續亮了幾個交易日。
          「一段亮燈的最後一天」要等之後沒再亮才知道，等於偷看未來，所以不用。外資期貨淨單＝外資(大小台)期貨總未平倉，由 ≥0 變成 &lt;0。${ext.some(r=>r.key==='ratio')?'BC÷SC 是同一天外資 BC 金額除以 SC 金額，用來排除「大盤上漲讓 BC 金額跟著變大」的影響，只當參考。':''}</p>
        <h3 class="bt-h3">2012 年以來跌 10% 以上的高點：高點前 90 天內有沒有亮燈？</h3>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="r">高點（收盤）</th><th class="r">高點收盤</th><th class="r">之後最低</th><th class="r">最大跌幅</th><th class="r">高點前 90 天內亮燈</th><th class="r">最近一次亮燈</th></tr></thead><tbody>
          ${H.tops.map(t=>`<tr><td class="r">${dt(t.date)}</td><td class="r">${fmt(t.close)}</td><td class="r">${dt(t.low)}</td><td class="r down">${btFmt(t.drop,'pct')}</td>
            <td class="r">${t.lit?'<b class="up">有</b>':'<span class="dim">沒有</span>'}</td><td class="r">${t.lit?(t.before===0?'高點當天':`高點前 ${t.before} 天（${dt(t.litDate)}）`):'—'}</td></tr>`).join('')}
        </tbody></table></div>
        <p class="bt-note bt-after">高點＝之後收盤跌 10% 以上、又回到原高點以前的最高收盤（最新一段還沒回到高點也列入）。${H.tops.length} 個高點裡有 ${lit} 個在高點前 90 天內亮過燈；
          反過來看，亮燈首日之後 120 天內真的跌 10% 以上的是 ${first.crashN} / ${first.doneN} 次。所以這個燈號比較像「現在在高檔」的提醒，要搭配其他條件，不能單獨當賣出訊號。</p>`;
    };
    // 研發處「BP過熱紫燈連續 5 天」：連續怎麼算（中斷容許 0／3／5 天）、從哪一天進場（第 5 個亮燈日／首日）
    const pcG=v=>v==null?'—':`<span class="${cls(v)}">${btFmt(v*100,'pct')}</span>`;
    const segTxt=W=>W.seg.length?W.seg.slice(0,3).map(([a,b])=>a===b?`第 ${a} 天`:`第 ${a}～${b} 天`).join('、')+(W.seg.length>3?' 等':''):`<span class="dim">${W.H} 天內沒有</span>`;
    const streakSec=s=>{
      const Z=s.streak; if(!Z) return '';
      const K=Z.K, G=Z.rows, gName=g=>g?`容許中斷 ${g} 天`:'嚴格連續', gHead=g=>gName(g)+(g===Z.gap?'<br><span class="bt-gap">本頁採用</span>':'');
      const M=G.find(r=>r.gap===Z.gap)||G[0];   // 本頁採用的算法
      const same=(a,b)=>a&&b&&a.start===b.start&&a.conf===b.conf;
      const ym=i=>dt(mk.d[i]).slice(0,7);
      // 一段一列：各算法時間重疊的段落放同一列
      const all=G.flatMap((r,v)=>r.waves.map(w=>({...w,v}))).sort((a,b)=>a.start-b.start), rows=[];
      all.forEach(w=>{ const c=rows[rows.length-1]; if(c&&w.start<=c.end){ c.end=Math.max(c.end,w.end); c.ws.push(w); } else rows.push({start:w.start,end:w.end,ws:[w]}); });
      const ref=c=>c.ws.find(w=>w.v===0);
      const desc=w=>`首日 ${dt(mk.d[w.start])}<br>第 ${K} 天 ${dt(mk.d[w.conf])}・亮 ${w.n} 天${w.live?'（進行中）':''}`;
      const cell=(c,v)=>{ const ws=c.ws.filter(w=>w.v===v), r0=ref(c); if(!ws.length) return `<td class="r"><span class="dim">不到 ${K} 天</span></td>`;
        return `<td class="r">${ws.map(w=>v&&same(w,r0)?`<span class="dim">同嚴格連續</span>${w.n!==r0.n?`<br>亮 ${w.n} 天（到 ${dt(mk.d[w.end])}）`:''}`:desc(w)).join('<br>')}</td>`; };
      // 文字：3 天和 5 天一樣嗎、和嚴格連續差在哪
      const key=r=>r.waves.map(w=>w.start+'/'+w.conf).join(',');
      const g35=G.length>2?(key(G[1])===key(G[2])?`<b>${gName(G[1].gap)}和${gName(G[2].gap)}：每一段的首日和第 ${K} 個亮燈日都一樣</b>，下面的結果完全相同。`:`${gName(G[1].gap)}和${gName(G[2].gap)}有些段落不同（見下表）。`):'';
      const diffs=rows.map(c=>{ const r0=ref(c), w1=c.ws.find(w=>w.v===1); if(!w1) return null; if(!r0) return `${ym(c.start)} 多出一段`; if(same(w1,r0)) return null;
        return `${ym(r0.start)}（${w1.start!==r0.start?`首日提早到 ${dt(mk.d[w1.start]).slice(5)}`:''}${w1.start!==r0.start&&w1.conf!==r0.conf?'、':''}${w1.conf!==r0.conf?`第 ${K} 個亮燈日變成 ${dt(mk.d[w1.conf]).slice(5)}`:''}）`; }).filter(Boolean);
      const diffTxt=G.length>1?(diffs.length?`${gName(G[1].gap)}和嚴格連續比，差在 ${diffs.join('、')}。`:`${gName(G[1].gap)}和嚴格連續也完全一樣。`):'';
      // 後續漲幅：第 K 個亮燈日進場（各算法）、首日進場（各算法）、不到 K 天就熄燈的短段落、基準
      const cols=[...G.map(r=>[`第 ${K} 天進場<br>${gHead(r.gap)}`,r.conf]),...G.map(r=>[`首日進場<br>${gName(r.gap)}`,r.first]),[`短段落首日<br>${gName(M.gap)}`,M.short],['無條件基準<br>所有交易日',Z.base]];
      const sc=(o,N)=>{ const h=o[N]; if(!h||!h.n) return '<td class="r">—</td>';
        return `<td class="r${o!==Z.base&&h.win===1?' bt-top':''}">${pcG(h.avg)}<br><span class="bt-gap">勝率 ${Math.round(h.win*100)}%${o===Z.base?'':`（${h.n} 次）`}・最差 ${btFmt(h.min*100,'pct')}</span></td>`; };
      return `
        <h2 class="bt-h2" id="${s.id}-streak">研究：連續怎麼算、從哪一天進場？</h2>
        <p class="bt-lead">連續亮燈常常因為結算或大盤上漲中斷一兩天，所以比較 ${G.length} 種算法：${G.map(r=>r.gap?`中間沒亮 ${r.gap} 個交易日以內仍算同一段`:"嚴格連續（中間沒亮的交易日 0 天）").join("、")}；<b>本頁其他各表用「${gName(Z.gap)}」</b>。${g35}${diffTxt}</p>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="r">段落</th>${G.map(r=>`<th class="r">${gHead(r.gap)}</th>`).join('')}</tr></thead><tbody>
          ${rows.slice().reverse().map(c=>`<tr><td class="r">${ym((ref(c)||c).start)}</td>${G.map((r,v)=>cell(c,v)).join('')}</tr>`).join('')}
        </tbody></table></div>
        <p class="bt-note bt-after">只列亮滿 ${K} 天的段落。首日＝這一段第一天亮燈；第 ${K} 天＝第 ${K} 個亮燈日（中斷的日子不算）；亮 N 天＝這一段一共亮燈幾個交易日。</p>
        <h3 class="bt-h3">後續漲幅：第 ${K} 個亮燈日進場 vs 首日進場</h3>
        <p class="bt-note">第 ${K} 個亮燈日進場：當天就知道已經亮滿 ${K} 天，可以照做。首日進場：要事後才知道這一段會亮滿 ${K} 天（等於偷看未來），只能參考。短段落＝不到 ${K} 天就熄燈的段落，從首日算。每格上面是平均報酬，下面是勝率（次數）與最差一次；<span class="bt-top-lg">底色</span>＝勝率 100%。</p>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="r">持有</th>${cols.map(([h])=>`<th class="r">${h}</th>`).join('')}</tr></thead><tbody>
          ${Z.holds.map(N=>`<tr><td class="r">${N} 天</td>${cols.map(([,o])=>sc(o,N)).join('')}</tr>`).join('')}
        </tbody></table></div>
        <h3 class="bt-h3">從第幾天起，每一次都比進場日高？（勝率 100%）</h3>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="tx">進場日</th>${G.map(r=>`<th class="r">${gHead(r.gap)}</th>`).join('')}</tr></thead><tbody>
          <tr><td class="tx">第 ${K} 個亮燈日</td>${G.map(r=>`<td class="r">${segTxt(r.w100conf)}</td>`).join('')}</tr>
          <tr><td class="tx">首日（事後才知道）</td>${G.map(r=>`<td class="r">${segTxt(r.w100first)}</td>`).join('')}</tr>
        </tbody></table></div>
        <p class="bt-note bt-after">只算已滿 ${M.w100conf.H} 天的 ${M.w100conf.done} 次（進行中的不算）；第 N 天＝進場後第 N 個日曆天（含）以前最後一個交易日的收盤，那一天每一次都高於進場日收盤才算 100%。只列前三段。</p>
        ${crossSec(s)}`;
    };
    // 研發處：連續 3／5／10 天與 BP紅燈對照，以及和 BP紅燈重疊多少（各連續紫燈分頁共用）
    const crossSec=s=>{
      const SS=res.signals.filter(x=>x.streak), red=res.signals.find(x=>x.id==='bp'); if(!red||!s.overlap) return '';
      const HS=[14,30,red.turn&&red.turn.stable,60,90,120,250].filter((v,k,a)=>v&&a.indexOf(v)===k).sort((a,b)=>a-b);
      const st=idxs=>Object.fromEntries(HS.map(N=>{ const v=idxs.map(i=>B.holdOutcome(mk,i,N)).filter(Boolean).map(x=>x[0]);
        return [N,v.length?{n:v.length,win:v.filter(x=>x>0).length/v.length,avg:v.reduce((a,b)=>a+b,0)/v.length,min:Math.min(...v)}:{n:0}]; }));
      const cols=[...SS.map(x=>[`${x.name}<br><span class="bt-gap">第 ${x.streak.K} 個亮燈日・中斷 ${x.streak.gap} 天內</span>`,st(x.idxs),x===s]),['BP極端過熱紅燈<br><span class="bt-gap">首日</span>',st(red.idxs),false]];
      const sc=(o,N)=>{ const h=o[N]; if(!h||!h.n) return '<td class="r">—</td>';
        return `<td class="r${h.win===1?' bt-top':''}">${pcG(h.avg)}<br><span class="bt-gap">勝率 ${Math.round(h.win*100)}%（${h.n} 次）・最差 ${btFmt(h.min*100,'pct')}</span></td>`; };
      // 重疊：每一段裡 BP紅燈亮了幾天、BP紅燈首日在第 K 個亮燈日之前或之後
      const O=s.overlap, K=s.streak.K, withRed=O.filter(o=>o.redDays>0).length;
      const redIn=red.idxs.filter(i=>O.some(o=>i>=o.start-10&&i<=o.end)).length;
      const rel=o=>{ if(o.redFirst==null) return '<span class="dim">沒有 BP紅燈</span>'; const d=o.redFirst-o.conf;
        return `${dt(mk.d[o.redFirst])}<br><span class="bt-gap">${d===0?'同一天':d<0?`早 ${-d} 個交易日`:`晚 ${d} 個交易日`}</span>`; };
      const sum=SS.map(x=>{ const o=x.overlap||[], w=o.filter(z=>z.redDays>0).length, ri=red.idxs.filter(i=>o.some(z=>i>=z.start-10&&i<=z.end)).length;
        return `${x.name} ${o.length} 段，有 ${w} 段同時亮過 BP紅燈；BP紅燈 ${red.idxs.length} 次裡有 ${ri} 次落在這些段落裡`; });
      return `
        <h2 class="bt-h2" id="${s.id}-cross">研究：連續 3／5／10 天、BP紅燈對照</h2>
        <p class="bt-lead">${sum.join('。')}。${(()=>{ const inAll=SS.filter(x=>red.idxs.every(i=>(x.overlap||[]).some(z=>i>=z.start-10&&i<=z.end))); const top=inAll[inAll.length-1];
          return top?`換句話說，<b>BP紅燈全部都落在「${top.name}」的段落裡</b>，連續紫燈和 BP紅燈大多是同一段行情；天數要求越短，多出來沒有 BP紅燈的段落越多。`:''; })()}</p>
        <p class="bt-note">每格上面是平均報酬，下面是勝率（次數）與最差一次；<span class="bt-top-lg">底色</span>＝勝率 100%。<b>本頁</b>是 ${s.name}。</p>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="r">持有</th>${cols.map(([h,,me])=>`<th class="r">${me?'<b>':''}${h}${me?'</b>':''}</th>`).join('')}</tr></thead><tbody>
          ${HS.map(N=>`<tr><td class="r">${N} 天</td>${cols.map(([,o])=>sc(o,N)).join('')}</tr>`).join('')}
        </tbody></table></div>
        <h3 class="bt-h3">${s.name}：每一段和 BP紅燈重疊多少</h3>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="r">第 ${K} 個亮燈日</th><th class="r">這一段</th><th class="r">BP紅燈亮了幾天</th><th class="r">BP紅燈首日</th></tr></thead><tbody>
          ${O.slice().reverse().map(o=>`<tr><td class="r"><b>${dt(mk.d[o.conf])}</b></td><td class="r">${dt(mk.d[o.start])} ～ ${dt(mk.d[o.end]).slice(5)}<br><span class="bt-gap">亮 ${o.n} 天${o.live?'（進行中）':''}</span></td>
            <td class="r">${o.redDays?`<b>${o.redDays} 天</b>`:'<span class="dim">0</span>'}</td><td class="r">${rel(o)}</td></tr>`).join('')}
        </tbody></table></div>
        <p class="bt-note bt-after">${O.length} 段裡有 ${withRed} 段同時亮過 BP紅燈；BP紅燈首日（冷卻 10 個交易日）${red.idxs.length} 次裡有 ${redIn} 次落在這些段落（含段落開始前 10 個交易日）。「早／晚」＝BP紅燈首日比第 ${K} 個亮燈日早或晚幾個交易日。</p>`;
    };
    // 歷史走勢圖（各分頁共用）
    const histHtml=(s,note)=>`
        <h2 class="bt-h2" id="${s.id}-history">訊號在歷史走勢上的位置</h2>
        <p class="bt-note">${note||'箭頭＝計入的訊號首日。'}點一下圖表後可用滑鼠滾輪放大縮小，按住拖曳左右移動（手機：兩指縮放、左右滑動），雙擊回到全部；點一下箭頭附近可跳到表一那一列。</p>
        <div class="card"><div class="bt-chartbar">
          <div class="tabs" data-preset="${s.id}">${[['1Y',365],['3Y',1095],['5Y',1826],['10Y',3652],['全部',0]].map(([t,n])=>`<button data-n="${n}"${n?'':' class="on"'}>${t}</button>`).join('')}</div>
          <div class="bt-dates"><input type="date" data-from="${s.id}" aria-label="起始日期"><i>–</i><input type="date" data-to="${s.id}" aria-label="結束日期"></div>
          <div class="tabs" data-scale="${s.id}"><button data-m="1" class="on">對數</button><button data-m="0">線性</button></div></div>
          <p class="bt-range" id="${s.id}-rg"></p>
          <div class="chart"><div class="chart-legend num" id="${s.id}-lg"></div><div class="bt-hist" id="${s.id}-hc" style="position:absolute;inset:0"></div></div></div>`;
    // 研發處「BP紅燈之後的起跌點」（引擎在 backtest.js 的 topStudy）
    const studyBody=(s,st,nm)=>{   // 起跌點研究的內容（一個起算訊號）
      const S=st.S, D=st.sig.filter(x=>x.done), last=st.sig[st.sig.length-1];
      const med=a=>{ const b=a.slice().sort((x,y)=>x-y), m=b.length>>1; return b.length?Math.round(b.length%2?b[m]:(b[m-1]+b[m])/2):null; };
      const rng=(a,f)=>a.length?`${f?f(Math.min(...a)):Math.min(...a)}～${f?f(Math.max(...a)):Math.max(...a)}`:'—';
      const dayOfHit=(x,j)=>x.drops[j].hit==null?null:mk.days(x.i,x.drops[j].hit);
      const d5=D.map(x=>dayOfHit(x,0)).filter(v=>v!=null), d10=D.map(x=>dayOfHit(x,1)).filter(v=>v!=null);
      const g5=D.map(x=>x.drops[0].peak==null?null:(mk.c[x.drops[0].peak]/x.close-1)*100).filter(v=>v!=null);
      const pre5=D.filter(x=>x.dd.v<=-0.05);
      const pp=v=>bv(v,'pct0');
      // 目前這一次
      const now=last?(()=>{ const age=mk.days(last.i,LAST), hiR=mk.c[last.hi]/last.close-1, ddN=mk.c[LAST]/mk.c[last.hi]-1;
        return `<div class="card bt-status noterm"><div class="dgrid keys">
          <div><span>最近一次 ${nm}</span><b class="num">${dt(last.date)}</b><em>收盤 ${fmt(last.close)}・距今 ${age} 天</em></div>
          <div><span>第 ${S} 天（BP紅燈勝率穩定 100%）</span><b class="num">${dt(last.dS)}</b><em>${last.done?'已經過了':`還有 ${S-age} 天`}</em></div>
          <div><span>訊號後最高收盤</span><b class="num ${cls(hiR)}">${last.hi===last.i?'就是首日':btFmt(hiR*100,'pct')}</b><em>${dt(mk.d[last.hi])}・${fmt(mk.c[last.hi])}</em></div>
          <div><span>目前距最高</span><b class="num ${cls(ddN)}">${ddN<0?btFmt(ddN*100,'pct'):'就是最高'}</b><em>${dt(mk.d[LAST])} 收 ${fmt(mk.c[LAST])}${last.drops[0].hit!=null?`・${dt(mk.d[last.drops[0].hit])} 已跌滿 5%`:''}</em></div>
        </div></div>`; })():'';
      // 表一：每次 BP紅燈
      const dropCells=(x,j)=>{ const d=x.drops[j]; if(!x.done) return `<td class="r" colspan="2"><span class="pend">還沒到第 ${S} 天</span></td>`;
        if(d.hit==null) return `<td class="r" colspan="2"><span class="pend">還沒發生（已 ${mk.days(x.i,LAST)} 天）</span></td>`;
        return `<td class="r">${dt(mk.d[d.peak])}<br><span class="bt-gap">第 ${mk.days(x.i,d.peak)} 天・${btFmt((mk.c[d.peak]/x.close-1)*100,'pct')}</span></td>
          <td class="r">${dt(mk.d[d.hit])}<br><span class="bt-gap">第 ${mk.days(x.i,d.hit)} 天・起跌後 ${mk.days(d.peak,d.hit)} 天</span></td>`; };
      const t1=st.sig.slice().reverse().map(x=>`<tr id="ev-${s.id}-${x.date}"><td class="r"><b>${dt(x.date)}</b></td><td class="r">${fmt(x.close)}</td>
        <td class="r">${x.retS==null?'<span class="pend">未滿</span>':pcG(x.retS)}</td>
        <td class="r">${x.dd.v<0?`${pcG(x.dd.v)}<br><span class="bt-gap">${dt(mk.d[x.dd.peak]).slice(5)} → ${dt(mk.d[x.dd.low]).slice(5)}${x.done?'':'（到目前）'}</span>`:'沒有回檔'}</td>
        ${dropCells(x,0)}${dropCells(x,1)}</tr>`).join('');
      // 表二：起跌點前 1～10 個交易日
      const num0=v=>v==null?'—':`<span class="${cls(v)}">${sign(v)}${Math.round(v).toLocaleString()}</span>`;
      const days=v=>v?`<b>${v} 天</b>`:'<span class="dim">0</span>';
      const yn=v=>v==null?'—':v?'<b>是</b>':'<span class="dim">否</span>';
      const t2=st.tops.map(t=>{ const w=t.w; if(!w) return '';
        return `<tr><td class="r"><b>${dt(mk.d[t.P])}</b><br><span class="bt-gap">${t.X.map(x=>x*100+'%').join('／')}・${nm} ${t.from.map(d=>dt(d).slice(0,7)).join('、')}</span></td>
          <td class="r">${yn(w.insure)}</td><td class="r">${yn(w.blowoff)}</td><td class="r">${pcG(w.idx10)}</td><td class="r">${w.dayUpFiDown?`<b>是</b>（${num0(w.dayFi)}）`:`<span class="dim">否</span>（${num0(w.dayFi)}）`}</td>
          <td class="r">${num0(w.fiChg)}</td><td class="r">${w.upFiDown} 天</td><td class="r">${num0(w.spot)}</td>
          <td class="r">${days(w.bcy)}</td><td class="r">${days(w.sc10)}</td><td class="r">${pcG(w.bcChg)}</td><td class="r">${pcG(w.scChg)}</td>
          <td class="r">${pcG(w.bpChg)}</td><td class="r">${w.upBP} 天</td><td class="r">${pcG(w.rtChg)}</td><td class="r">${pcG(w.mxChg)}</td>
          <td class="r">${w.mxPct==null?'—':w.mxPct.toFixed(1)}</td><td class="r">${pcG(w.ma60)}</td></tr>`; }).join('');
      // 表三：出現比例（BP紅燈後的起跌點 vs 2012 年以來跌 10% 以上的波段高點 vs 一般 20 日新高日）
      const G3=[['post',`${nm}之後的起跌點`],['z10','2012 年以來跌 10% 以上的波段高點'],['ctrl','一般的 20 日新高日']];
      const rt=(g,k)=>{ const o=st.rates[g][k]; return o&&o.n?o.yes/o.n:null; };
      const c3=(g,k)=>{ const o=st.rates[g][k]; if(!o||!o.n) return '<td class="r">—</td>'; const v=o.yes/o.n, b=rt('ctrl',k);
        return `<td class="r${g!=='ctrl'&&b!=null&&v-b>=0.15?' bt-top':''}"><b class="num">${Math.round(v*100)}%</b><br><span class="bt-gap">${o.yes} / ${o.n}</span></td>`; };
      const t3=st.conds.map(c=>`<tr><td class="tx">${c.name}</td>${G3.map(([g])=>c3(g,c.k)).join('')}</tr>`).join('');
      const q=c=>`「${c.name.replace(/「/g,'『').replace(/」/g,'』')}」`;   // 名稱裡的引號改成『』
      const hiList=g=>st.conds.filter(c=>{ const v=rt(g,c.k), b=rt('ctrl',c.k); return v!=null&&b!=null&&v-b>=0.15; }).map(q);
      const loList=g=>st.conds.filter(c=>{ const v=rt(g,c.k), b=rt('ctrl',c.k); return v!=null&&b!=null&&b-v>=0.15; }).map(q);
      const hp=hiList('post'), lp=loList('post'), hz=hiList('z10');
      // 表四：20 日新高日出現這些條件時，之後 40 個交易日內跌 5%／10% 的比例
      const pc0=v=>v==null?'—':`${Math.round(v*100)}%`;
      const c4=(o,a,b,gap)=>`<td class="r${o[a]!=null&&o[b]!=null&&o[a]-o[b]>=gap&&o[a]>=o[b]*1.5?' bt-top':''}"><b class="num">${pc0(o[a])}</b> <span class="bt-gap">／ ${pc0(o[b])}</span></td>`;
      const t4=st.conds.map(c=>{ const A=st.pred.all[c.k], O=st.pred.old[c.k];
        return `<tr><td class="tx">${c.name}</td><td class="r">${A.yes} / ${A.no}</td>${c4(A,'y5','n5',0.10)}${c4(A,'y10','n10',0.05)}${c4(O,'y10','n10',0.05)}</tr>`; }).join('');
      // 表五：拿來當出場訊號
      const rel=r=>!r?'—':`${r.td===0?'同一天':r.td<0?`早 ${-r.td} 個交易日`:`晚 ${r.td} 個交易日`}<br><span class="bt-gap">價位${r.px===0?'相同':r.px<0?`低 ${btFmt(-r.px*100,'pct0')}`:`高 ${btFmt(r.px*100,'pct0')}`}</span>`;
      const t5=st.rules.map(R=>`<tr class="grp"><td class="tx" colspan="5"><b>${R.name}</b></td></tr>`+R.rows.slice().reverse().map(r=>`<tr><td class="r">${dt(r.date)}</td>
        <td class="r">${r.hit==null?'<span class="pend">還沒出現</span>':`${dt(mk.d[r.hit])}<br><span class="bt-gap">第 ${r.day} 天・${btFmt(r.ret*100,'pct')}</span>`}</td>
        <td class="r">${rel(r.vs5)}</td><td class="r">${rel(r.vs10)}</td><td class="r">${r.dd40==null?'—':`${pcG(r.dd40)}${r.dd40done?'':'<br><span class="pend">未滿 40 天</span>'}`}</td></tr>`).join('')).join('');
      return `
        ${now}
        <p class="bt-lead"><b>${nm}</b>：已滿 ${S} 天的 ${bv(D.length)} 次：第一次跌 5% 在訊號後第 ${rng(d5)} 天（中位數第 ${med(d5)??'—'} 天），起跌點比訊號日收盤高 ${rng(g5,pp)}；第一次跌 10% 在第 ${rng(d10)} 天（中位數第 ${med(d10)??'—'} 天）。
          ${pre5.length?`「勝率穩定 100%」不代表中間沒有回檔：第 ${S} 天以前，有 ${pre5.length} 次曾從高點回落 5% 以上（${pre5.map(x=>dt(x.date)).join('、')}）。`:''}樣本只有 ${D.length} 次，只能當個案觀察。</p>
        <h2 class="bt-h2" id="${s.id}-events">表一　第 ${S} 天以後，第一次跌 5%／10%</h2>
        <p class="bt-note">從${nm}首日起追蹤最高收盤；第 ${S} 天以後第一次「收盤比最高收盤低 5%（10%）」那天＝跌滿 5%（10%），那個最高收盤的日子＝起跌點（可能在第 ${S} 天以前）。天數都是首日後第幾個日曆天，漲幅相對首日收盤，只看收盤。</p>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="r">${nm}</th><th class="r">首日收盤</th><th class="r">第 ${S} 天報酬</th><th class="r">第 ${S} 天以前<br>最大回檔</th>
          <th class="r">5%：起跌點</th><th class="r">跌滿 5%</th><th class="r">10%：起跌點</th><th class="r">跌滿 10%</th></tr></thead><tbody>${t1}</tbody></table></div>
        <h2 class="bt-h2" id="${s.id}-pre">表二　起跌點前 1～10 個交易日</h2>
        <p class="bt-note">10 日變化＝起跌點前一天收盤比前 11 天收盤。外資期貨＝外資(大小台)期貨總未平倉（淨單，口），減少＝加空或減多；外資現貨單位億元。「漲、BP 增加」＝指數上漲、BP 金額也比前一天多的天數（BP 逆勢增加）。散戶看多（小+微）2024 年 7 月以前只有小台；微台 2024/07/29 才有資料。保險退場型、噴出型看起跌點當天，定義見表三下方。</p>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="r">起跌點</th><th class="r">保險退場型<br>（當天）</th><th class="r">噴出型<br>（當天）</th><th class="r">10 日漲幅</th><th class="r">當天：漲、外資<br>期貨淨單減少</th><th class="r">外資期貨<br>10 日(口)</th><th class="r">漲、外資期貨<br>減少(天)</th><th class="r">外資現貨<br>10 日(億)</th>
          <th class="r">BC過熱黃燈</th><th class="r">SC 前 10%</th><th class="r">BC 10 日</th><th class="r">SC 10 日</th><th class="r">BP 10 日</th><th class="r">漲、BP 增加</th><th class="r">散戶看多<br>小+微 10 日</th><th class="r">微台看多<br>10 日</th><th class="r">微台持倉<br>百分位(最高)</th><th class="r">季線乖離</th></tr></thead><tbody>${t2}</tbody></table></div>
        <h2 class="bt-h2" id="${s.id}-cmp">表三　這些徵兆常見嗎？和其他高點、一般新高日比</h2>
        <p class="bt-note">每格是符合的比例（符合 / 有資料的次數）。波段高點＝之後收盤跌 10% 以上、再反彈 10% 才找下一個高點（2012 年起，共 ${st.n.z10} 個）；一般的 20 日新高日＝收盤是近 20 個交易日最高、之後 20 個交易日內沒有跌 5% 的日子（共 ${st.n.ctrl} 天）。前兩列和最後兩列看當天，其他看前 1～10 個交易日。<span class="bt-top-lg">底色</span>＝比一般新高日高 15 個百分點以上。</p>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="tx">徵兆</th>${G3.map(([g,n])=>`<th class="r">${n}<br><span class="bt-gap">${st.n[g]} ${g==='ctrl'?'天':'個'}</span></th>`).join('')}</tr></thead><tbody>${t3}</tbody></table></div>
        <p class="bt-note">最後兩列是 2026/11 籌碼指紋研究找到的兩種起跌型態（用「一年排名」：和前 250 個交易日比，0＝一年最低、100＝一年最高）。<b>保險退場型</b>：外資 SP÷BP ≥ 90、賣權淨額（BP−SP）≤ 25，而且 BP 每口權利金（÷指數）的排名在下降（前 1～3 天平均低於前 8～10 天）——外資不再買保險、反而在賣。<b>噴出型</b>：20 日漲幅 ≥ 80、成交金額（÷60 日均量）≥ 85、上市融資 5 日增減 ≥ 70、外資現貨 5 日合計 ≥ 70。融資讀信用交易試算表（2014 年起），之前的日子不列入噴出型。</p>
        <div class="card bt-pc bt-after"><ul>
          <li><b>${nm}之後的起跌點</b>：比一般新高日明顯常見的是${hp.length?hp.join('、'):'（沒有）'}；明顯比較少的是${lp.length?lp.join('、'):'（沒有）'}。</li>
          <li><b>2012 年以來跌 10% 以上的波段高點</b>：比一般新高日明顯常見的是${hz.length?hz.join('、'):'（沒有）'}。</li>
          <li>一般新高日也常出現這些情況，比例高不代表出現就會跌，要看下面的表四。</li></ul></div>
        <h2 class="bt-h2" id="${s.id}-pred">表四　出現這些情況後，真的比較容易跌嗎？</h2>
        <p class="bt-note">2012 年以來所有 20 日新高日（共 ${st.pred.n} 天），有沒有出現該情況，之後 40 個交易日內收盤曾比當天低 5%／10% 的比例。每格是「有出現 ／ 沒出現」。${st.thisYear} 年的大起大落影響很大，最後一欄是不含 ${st.thisYear} 年的結果。<span class="bt-top-lg">底色</span>＝有出現的比例是沒出現的 1.5 倍以上（而且差 10 個百分點以上；跌 10% 的欄位差 5 個百分點以上）。相鄰的新高日會共用同一段跌勢，實際的可信度比天數看起來低。</p>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="tx">情況</th><th class="r">天數<br>有／沒有</th><th class="r">40 日內跌 5%</th><th class="r">40 日內跌 10%</th><th class="r">跌 10%<br>不含 ${st.thisYear} 年</th></tr></thead><tbody>${t4}</tbody></table></div>
        <h2 class="bt-h2" id="${s.id}-rule">表五　拿來當出場訊號：第 ${S} 天以後第一次出現就賣</h2>
        <p class="bt-note">從第 ${S} 天起，第一次在 20 日新高日出現該情況的日子；和起跌點比早或晚幾個交易日、價位高或低多少（早太多會錯過後面的漲幅）。之後 40 日最深＝之後 40 個交易日內最低收盤比那天低多少。</p>
        <div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="r">${nm}</th><th class="r">第一次出現</th><th class="r">比 5% 起跌點</th><th class="r">比 10% 起跌點</th><th class="r">之後 40 日最深</th></tr></thead><tbody>${t5}</tbody></table></div>
        <p class="bt-note bt-after">樣本很少（${nm} ${D.length} 次），各表只能當觀察，不能當作買賣規則。</p>`;
    };
    // 起跌點研究頁：上方切換「起算訊號」（BP紅燈／BP過熱紫燈連續 3／5／10 天），下方內容與走勢圖箭頭跟著換
    const studySection=(s,k)=>{
      const open=`<section id="${s.id}" data-sig="${s.id}"${k?' hidden':''}>`, X=s.studies||[];
      if(!X.length) return `${open}<p class="bt-lead">資料太少，還算不出 BP極端過熱紅燈「勝率穩定 100%」的天數，這一頁先不顯示。</p></section>`;
      const S=X[0].study.S;
      return `${open}
        <p class="bt-lead"><b>研發處的題目，結論還沒定案。</b>BP極端過熱紅燈（簡稱 BP紅燈）之後，從第 ${S} 天起勝率穩定 100%（見 BP紅燈分頁；天數隨資料浮動）。這一頁看<b>第 ${S} 天以後，第一次從高點跌 5%／10% 在什麼時候</b>，以及起跌點前 10 個交易日的籌碼有沒有徵兆。
          BP過熱紫燈連續 3／5／10 天也當成 BP紅燈的概念，用同樣的第 ${S} 天、同樣的表一～表五來看，可以在下面切換。</p>
        ${histHtml(s,'紫色箭頭＝起算訊號（下面選的那一個），橘色箭頭＝起跌點（標 5%／10%）。')}
        <div class="bt-chartbar bt-lev"><span class="bt-note">起算訊號</span><div class="tabs" id="${s.id}-pick">${X.map((x,j)=>`<button data-k="${j}"${j?'':' class="on"'}>${x.name}</button>`).join('')}</div></div>
        <div id="${s.id}-body">${studyBody(s,X[0].study,X[0].name)}</div>
      </section>`;
    };
    /* ---- 改版（2026-12-23）：總結論、表二精簡、穩健性檢查分頁、樣本外 ---- */
    const HS=[7,14,21,30,45,60,90];
    // 落底訊號滿足 0～4 項：每個收跌日都算（不冷卻），持有 30 天，基準＝同期間所有交易日
    const stair=(fn,from,to)=>{ const pool=X.all.filter(i=>mk.d[i]>=from&&mk.d[i]<to);
      return [0,1,2,3,4].map(n=>X.grp(pool.filter(i=>{ const r=mk.rows[i]; return r.chg<0&&fn(r)===n; }),30,pool)); };
    const concl=s=>{
      const ids=s.idxs; if(ids.length<3) return '';
      const hi=s.kind==='high', yr=mk.year[LAST], g30=X.grp(ids,30,null,true);
      const exY=ids.filter(i=>mk.year[i]<yr), gx=X.grp(exY,30,X.all.filter(i=>mk.year[i]<yr),true);
      const pp=p=>p==null?null:hi?1-p:p;   // 高檔訊號（BC 系列）看「之後漲得比基準少」，p 值取另一邊
      const li=ids[ids.length-1], age=mk.days(li,LAST), r=mk.rows[li];
      const grpTx=s.id==='strong'?[['小+微',r.g2],['微台',r.g1],['小台',r.g3]].map(([n,g])=>g?`${n} ${g.n}/4`:`${n} 未填`).join('・'):'';
      const C=[];
      C.push({t:'info',h:li===LAST?'今天亮燈':'最近一次訊號',big:dt(mk.d[li]),sub:`${li===LAST?'':`距今 ${age} 天・`}當天距歷史高點 ${pc1(X.dd(li)*100)}${grpTx?'<br>'+grpTx:''}`});
      const dir=hi?g30.x<0:g30.x>0, ok=dir&&pp(g30.p)!=null&&pp(g30.p)<0.05, mid=dir&&pp(g30.p)!=null&&pp(g30.p)<0.15;
      C.push({t:ok?'good':mid?'warn':'risk',h:ok?'整體有效':mid?'效果偏弱':'不顯著',big:`${pc1(g30.m)} <small>vs 基準 ${pc1(g30.b)}</small>`,
        sub:`持有 30 天，共 ${g30.n} 次・勝率 ${g30.w.toFixed(0)}%・p ${pFmt(pp(g30.p))}${gx.n>=3?`；不含 ${yr} 年 p ${pFmt(pp(gx.p))}`:''}${hi?'<br>高檔訊號：之後漲得比基準少才算有效':''}`});
      const hx=HS.map(N=>X.grp(ids,N)).filter(g=>g.n), neg=hx.filter(g=>hi?g.x>=0:g.x<=0).length;
      let sub3=`持有 7～90 天，超額 ${pc1(Math.min(...hx.map(g=>g.x)))}～${pc1(Math.max(...hx.map(g=>g.x)))}`;
      // 小+微組在收跌日滿足 0／1／2／3／4 項時，之後 30 天比基準多賺多少（項數越多越好＝四項各有作用，不是湊出來的組合）
      if(s.id==='strong') sub3+=`<br>小+微組滿足幾項，之後 30 天比基準多賺：${stair(r=>r.g2?r.g2.n:null,'0000','9999').map((x,n)=>`${n} 項 ${pc1(x.x)}`).join('・')}<br>項數越多越好，代表四項各有作用`;
      C.push({t:neg?'warn':'good',h:neg?'對參數敏感':'參數不敏感',big:neg?`${neg} 個持有週期不如預期`:'每個持有週期都有效',sub:sub3});
      if(s.fixedAt){ const o=ids.filter(i=>mk.d[i]>s.fixedAt);
        C.push({t:'warn',h:`樣本外（${dt(s.fixedAt)} 定案後）`,big:`${o.length} 次`,sub:o.length?o.map(i=>{ const x=X.out(30)[i]; return `${dt(mk.d[i]).slice(5)} ${x?pc1(x[0]*100):'進行中 '+pc1((mk.c[LAST]/mk.c[i]-1)*100)}`; }).join('・')+(o.length<5?'<br>次數太少，還不能驗證規則':''):'定案後還沒有訊號'}); }
      else { const h=Math.floor(ids.length/2), a=X.grp(ids.slice(0,h),30), b=X.grp(ids.slice(h),30), bad=hi?a.x>=0||b.x>=0:a.x<=0||b.x<=0;
        C.push({t:bad?'warn':'good',h:'時間趨勢',big:`${pc1(a.x)} → ${pc1(b.x)}`,sub:`30 天超額：前 ${a.n} 次（${mk.year[ids[0]]} 起）→ 後 ${b.n} 次（${mk.year[ids[h]]} 起）${bad?'；有一段不如預期':''}`}); }
      const rk=X.risk(ids,30);
      if(rk) C.push(hi?{t:'info',h:'亮燈後 30 天內最深跌幅',big:pc1(rk.mae),sub:`${dt(rk.maeD)} 那次；最差的 30 天報酬 ${pc1(rk.worst)}（${dt(rk.worstD)}）`}
        :{t:'risk',h:'持有中最深浮虧',big:pc1(rk.mae),sub:`${dt(rk.maeD)} 那次，持有 30 天途中；2 倍槓桿約 ${pc1(rk.mae*2)}<br>只做訊號年化 ${pc1(rk.cagr)}（一直持有大盤 ${pc1(rk.bcagr)}）${rk.cagr<rk.bcagr?'，適合當加碼時機，不適合單獨使用':''}`});
      return `<h2 class="bt-h2" id="${s.id}-concl">總結論</h2>
        <p class="bt-note">網站即時計算，有新訊號會自動更新。綠＝有利、黃＝要注意、紅＝風險。p 值＝隨機抽同樣多個交易日，平均報酬也有這麼好的機率，小於 0.05 才算顯著。細節見下方「穩健性檢查」。</p>
        <div class="bt-concl">${C.map((c,k)=>`<div class="bt-cc ${c.t}"><span class="bt-cc-h">${k+1}. ${c.h}</span><b class="num">${c.big}</b><em>${c.sub}</em></div>`).join('')}</div>`;
    };
    // 表二精簡版：只列首日收盤（可實際交易），8 個主要欄位；完整 17 欄收在下面
    const sumCompact=s=>{
      const S=s.summary.filter(r=>r['評估基準'].startsWith('首日')), Bs=s.summary.filter(r=>r['評估基準'].startsWith('無條件'));
      const rows=S.map(r=>{ const b=Bs.find(x=>x['持有週期']===r['持有週期'])||{}, n=r['樣本數'];
        if(!n) return `<tr><td class="r"><b>${r['持有週期']}</b></td><td class="r" colspan="8"><span class="pend">還沒有完成的樣本（${r['未完成']} 次未完成）</span></td></tr>`;
        const x=r['期望值']-b['期望值'], dw=r['勝率']-b['勝率'];
        return `<tr><td class="r"><b>${r['持有週期']}</b></td><td class="r">${n}${r['未完成']?`<span class="bt-gap"> +${r['未完成']} 未完成</span>`:''}</td>
          <td class="r"${heat(dw,25)}>${btFmt(r['勝率'],'pct0')}<span class="bt-gap"> / ${btFmt(b['勝率'],'pct0')}</span></td>
          <td class="r ${cls(r['期望值'])}">${btFmt(r['期望值'],'pct')}</td><td class="r dim">${btFmt(b['期望值'],'pct')}</td>
          <td class="r"${heat(x,5)}><b class="${cls(x)}">${btFmt(r2x(x),'pct')}</b></td>
          <td class="r">${btFmt(r['盈虧比'],'num')}</td><td class="r ${cls(r['最差10%報酬'])}">${btFmt(r['最差10%報酬'],'pct')}</td><td class="r ${cls(r['平均最大跌幅'])}">${btFmt(r['平均最大跌幅'],'pct')}</td></tr>`; }).join('');
      return `<div class="bt-scroll noterm"><table class="t bt bt-sum"><thead><tr><th class="r">持有週期</th><th class="r">樣本數</th><th class="r">勝率 / 基準</th><th class="r">期望值</th><th class="r">基準</th><th class="r">超額</th><th class="r">盈虧比</th><th class="r">最差 10%</th><th class="r">平均最大跌幅</th></tr></thead><tbody>${rows}</tbody></table></div>
        <details class="bt-more"><summary>完整表格（17 欄，含兩種事後低點與無條件基準）</summary>${btTable('summary',s.summary,{group:'評估基準'})}</details>`;
    };
    const r2x=v=>Math.round(v*100)/100;
    // 穩健性檢查：分頁（分年度、分盤勢、分時期、參數敏感度、風險指標；強烈落底另有條件拆解）
    const robustTabs=s=>{
      const rh=s.regimeHolds||[30,60], panes=[], ids=s.idxs;
      const th=a=>a.map(([h,c])=>`<th class="${c||'r'}">${h}</th>`).join('');
      const tbl=(head,body,extra)=>`<div class="bt-scroll noterm"><table class="t bt${extra?' '+extra:''}"><thead><tr>${th(head)}</tr></thead><tbody>${body}</tbody></table></div>`;
      const gcells=(g,sc)=>g.n?`<td class="r">${g.n}</td><td class="r">${g.w.toFixed(0)}%</td><td class="r">${pc1(g.m)}</td><td class="r dim">${pc1(g.b)}</td><td class="r"${heat(g.x,sc||5)}><b>${pc1(g.x)}</b></td>`:'<td class="r">0</td><td class="r">—</td><td class="r">—</td><td class="r">—</td><td class="r">—</td>';
      panes.push(['year','分年度',`<p class="bt-note">基準＝同一年所有交易日。超額為負代表那一年訊號輸給隨便買。${mk.d[0].slice(5)!=='01-01'?`${mk.year[0]} 年資料從 ${+mk.d[0].slice(5,7)} 月開始，全年漲跌只算到該年第一天以後。`:''}</p>
        ${btTable('byYear',s.byYear,{cols:btRegCols(BT_COLS.byYear.slice(0,3),rh)})}`]);
      panes.push(['regime','分盤勢',`<p class="bt-note">前三種分類在訊號當天就能判斷；「全年漲跌」要到年底才知道，只能用來理解訊號，不能拿來交易。基準＝同一組別的所有交易日。每組只有個位數到二十幾筆，差距要保守看待。</p>
        ${btTable('byRegime',s.byRegime,{group:'分類方式',cols:btRegCols(BT_COLS.byRegime.slice(0,3),rh)})}`]);
      // 分時期：每 5 年一段；強烈落底另外分小台時代、微台時代
      const y0=mk.year[0], yN=mk.year[LAST], P=[];
      for(let y=y0;y<=yN;y+=5) P.push([y+4<yN?`${y}～${y+4}`:`${y}～`,`${y}-01-01`,`${y+5}-01-01`]);
      if(s.id==='strong') P.push(['小台時代（～2024/07/28）','0000',MX_START],['微台時代（2024/07/29～）',MX_START,'9999']);
      const prow=([l,a,b])=>{ const ii=ids.filter(i=>mk.d[i]>=a&&mk.d[i]<b), pool=X.all.filter(i=>mk.d[i]>=a&&mk.d[i]<b), g=X.grp(ii,30,pool,true), g6=X.grp(ii,60,pool);
        return `<tr><td class="tx"><b>${l}</b></td>${gcells(g)}<td class="r">${g.n?pFmt(g.p):'—'}</td><td class="r"${g6.n?heat(g6.x,7):''}>${g6.n?pc1(g6.x):'—'}</td></tr>`; };
      panes.push(['period','分時期',`<p class="bt-note">每 5 年一段${s.id==='strong'?'，另外分成小台時代、微台時代（2024/07/29 微台上市）':''}。基準＝同一段期間的所有交易日；p 值小於 0.05 才算顯著，次數少時參考就好。</p>
        ${tbl([['期間','tx'],['30天次數'],['勝率'],['平均'],['基準'],['超額'],['p 值'],['60天超額']],P.map(prow).join(''))}`]);
      // 參數敏感度：換掉參數看超額會不會突然變差
      const mini=(title,heads,gs)=>`<h3 class="bt-h3">${title}</h3>${tbl(heads.map(h=>[h]),`<tr>${gs.map(g=>`<td class="r"${g&&g.n?heat(g.x,5):''}>${g&&g.n?`<b>${pc1(g.x)}</b><span class="bt-gap"><br>${g.n} 次</span>`:'—'}</td>`).join('')}</tr>`,'bt-sens')}`;
      let sv=mini('持有天數',HS.map(N=>`${N} 天`),HS.map(N=>X.grp(ids,N)));
      if(s.lit&&s.lit.length) sv+=mini('冷卻天數（幾個交易日內再亮不重算；持有 30 天）',[1,5,10,20,40].map(c=>c===10?'10 天（採用）':`${c} 天`),[1,5,10,20,40].map(c=>X.grp(X.cool(s.lit,c),30)));
      const TH=[0,3,5,8,10,15];
      sv+=mini('訊號當天離歷史高點至少（持有 30 天）',TH.map(t=>`${t}%`),TH.map(t=>X.grp(ids.filter(i=>X.dd(i)<=-t/100),30)));
      panes.push(['sens','參數敏感度',`<p class="bt-note">格子裡是超額報酬（訊號平均減基準）。把參數換掉，一排數字平順、沒有忽高忽低，代表結果不是剛好挑到某個參數才好看（沒有過度最佳化）；如果只有某一格特別好，那一格很可能是巧合，不要拿來當規則。</p>${sv}`]);
      // 風險指標
      const rk=[30,60].map(N=>X.risk(ids,N)).filter(Boolean);
      const rrow=r=>`<tr><td class="r"><b>${r.N} 天</b></td><td class="r">${r.sh.toFixed(2)}<span class="bt-gap"> / ${r.bsh.toFixed(2)}</span></td><td class="r">${r.pf!=null?r.pf.toFixed(2):'—'}</td>
        <td class="r">${pc1(r.worst)}<span class="bt-gap"><br>${dt(r.worstD)}</span></td><td class="r">${pc1(r.mae)}<span class="bt-gap"><br>${dt(r.maeD)}</span></td>
        <td class="r">${pc1(r.mdd)}<span class="bt-gap"> / ${pc1(r.bmdd)}</span></td><td class="r">${pc1(r.cagr)}<span class="bt-gap"> / ${pc1(r.bcagr)}</span></td><td class="r">${r.inMkt.toFixed(0)}%</td></tr>`;
      panes.push(['risk','風險指標',rk.length?`<p class="bt-note">斜線後面是對照：每筆夏普值對照「隨便哪一天進場」，最大回落、年化對照「一直持有大盤」。<b>每筆夏普值</b>＝平均報酬 ÷ 報酬標準差，越高代表報酬越穩；<b>獲利因子</b>＝所有賺的加總 ÷ 所有賠的加總，大於 2 算好；<b>持有中最深浮虧</b>＝持有期間收盤最低曾經虧多少，決定能開多少槓桿看這個；<b>只做訊號</b>＝只在訊號後持有、其他時間空手（持有中再亮的訊號不重複進場）。</p>
        ${tbl([['持有'],['每筆夏普'],['獲利因子'],['最差一筆'],['持有中最深浮虧'],['只做訊號最大回落'],['只做訊號年化'],['在場時間']],rk.map(rrow).join(''))}`:'<p class="bt-note">次數太少，不計算。</p>']);
      // 強烈落底：條件拆解（三組比較、滿足幾項、各項單獨）
      if(s.id==='strong'){
        const after=X.all.filter(i=>mk.d[i]>=MX_START);
        const cmp=[['小台組',r=>r.g3&&r.g3.n===4],['小+微組',r=>r.g2&&r.g2.n===4],['微台組',r=>r.g1&&r.g1.n===4]].map(([l,fn])=>{
          const ii=X.cool(after.filter(i=>fn(mk.rows[i])),10), g=X.grp(ii,30,after,true);
          return `<tr><td class="tx"><b>${l} 4 項</b></td>${gcells(g,6)}<td class="r">${g.n?pFmt(g.p):'—'}</td></tr>`; }).join('');
        const SR=[['小台（2011 起全部）',r=>r.g3?r.g3.n:null,'0000'],['小+微（2011 起全部）',r=>r.g2?r.g2.n:null,'0000'],['小+微（微台上市後）',r=>r.g2?r.g2.n:null,MX_START],['微台（微台上市後）',r=>r.g1?r.g1.n:null,MX_START]];
        const srow=([l,fn,from])=>`<tr><td class="tx"><b>${l}</b></td>${stair(fn,from,'9999').map(g=>`<td class="r"${g.n?heat(g.x,4):''}>${g.n?`<b>${pc1(g.x)}</b><span class="bt-gap"><br>${g.n} 天</span>`:'—'}</td>`).join('')}</tr>`;
        const IT=[['期貨逆增','g2','期貨逆增','0000'],['SP 增幅大於 BP','g2','SP','0000'],['小+微多單減少','g2','小+微多單減少','0000'],['小+微加空','g2','小+微加空','0000'],
          ['小台多單減少','g3','小台多單減少','0000'],['小台加空','g3','小台加空','0000'],
          ['小台多單減少','g3','小台多單減少',MX_START],['小台加空','g3','小台加空',MX_START],['微台多單減少','g1','微台多單減少',MX_START],['微台加空','g1','微台加空',MX_START]];
        const irow=([l,k,key,from])=>{ const pool=X.all.filter(i=>mk.d[i]>=from), ii=pool.filter(i=>{ const g=mk.rows[i][k]; return g&&g.items.some(x=>x.startsWith(key)); }), g=X.grp(ii,30,pool);
          // 期間用底色區分：2011 起（p11）、微台上市後（pmx）
          return `<tr class="${from==='0000'?'p11':'pmx'}"><td class="tx"><b>${l}</b></td><td class="tx">${from==='0000'?'2011 起':'微台上市後'}</td>${gcells(g,3)}</tr>`; };
        panes.push(['cond','條件拆解',`<p class="bt-note">四項條件：外資兩項（期貨逆增、SP 增幅大於 BP）＋散戶兩項（多單減少、加空），都只在收跌日判斷。散戶分三組：小台、微台、小+微（小台＋微台÷5，微台口數換算成小台）；強烈落底看微台組和小+微組，小台組只拿來比較。持有 30 天，基準＝同期間所有交易日。</p>
          <h3 class="bt-h3">三組比較（微台上市後，冷卻 10 個交易日）</h3>${tbl([['組別','tx'],['次數'],['勝率'],['平均'],['基準'],['超額'],['p 值']],cmp)}
          <p class="bt-note bt-after">試算表小台欄還沒填的日子，小台組不會亮，所以最新一次可能比小+微少。</p>
          <h3 class="bt-h3">滿足幾項（每個收跌日都算、不冷卻；格子是 30 天超額）</h3>${tbl([['組別','tx'],['0 項'],['1 項'],['2 項'],['3 項'],['4 項']],SR.map(srow).join(''),'bt-sens')}
          <p class="bt-note bt-after">微台上市以前沒有微台，小台和小+微幾乎是同一組數字（只有每月結算日兩欄的口數不同），前兩列的差別主要在 2024/07 以後。2011 年起全部來看，項數越多、超額越高（一階一階往上），代表四項各有一點作用、疊在一起變強，不是剛好湊出某個組合；微台上市後天數少，中間幾格比較亂，主要看 4 項那一格。四項同時成立的規則是 2026/09/24 看著歷史資料定的，成績可能偏好看，所以另外記錄樣本外（本頁最下方）。</p>
          <h3 class="bt-h3">各項單獨成立（收跌日）</h3>${tbl([['條件','tx'],['期間','tx'],['天數'],['勝率'],['平均'],['基準'],['超額']],IT.map(irow).join(''))}
          <p class="bt-note bt-after">外資兩項單獨就有一點效果；散戶的「加空」單獨幾乎沒用，要搭配其他條件才有加分。</p>`]);
      }
      const tabs=panes.map(([k,l],j)=>`<button data-k="${k}"${j?'':' class="on"'}>${l}</button>`).join('');
      return `<div class="bt-rt"><div class="tabs bt-rtabs" data-rt>${tabs}</div>${panes.map(([k,,h],j)=>`<div class="bt-rpane" data-rp="${k}"${j?' hidden':''}>${h}</div>`).join('')}</div>`;
    };
    // 樣本外：規則定案日以後的訊號另外記錄
    const oosSec=s=>{ if(!s.fixedAt) return '';
      const ids=s.idxs, o=ids.filter(i=>mk.d[i]>s.fixedAt), inS=ids.filter(i=>mk.d[i]<=s.fixedAt);
      const cell=(i,N)=>{ const x=X.out(N)[i]; return x?`<td class="r"${heat(x[0]*100,10)}><b>${pc1(x[0]*100)}</b></td>`:`<td class="r"><span class="pend">未滿（已 ${mk.days(i,LAST)} 天）</span></td>`; };
      const low60=i=>{ const j=Math.min(LAST,mk.lastOnOrBefore(mk.t[i]+60)); let m=0; for(let t=i+1;t<=j;t++) m=Math.min(m,mk.c[t]/mk.c[i]-1); return m*100; };
      const rows=o.slice().reverse().map(i=>`<tr><td class="r"><b>${dt(mk.d[i])}</b></td><td class="r">${fmt(mk.c[i])}</td>${[14,30,60].map(N=>cell(i,N)).join('')}<td class="r">${pc1((mk.c[LAST]/mk.c[i]-1)*100)}</td><td class="r">${i===LAST?'—':pc1(low60(i))}</td></tr>`).join('');
      const a=X.grp(inS,30), b=X.grp(o,30);
      return `<h2 class="bt-h2" id="${s.id}-oos">樣本外：規則定案後的實戰紀錄</h2>
        <p class="bt-note">規則在 <b>${dt(s.fixedAt)}</b> 定案。${s.id==='strong'?'四項原本各自當輔助判斷，當時看著歷史資料才發現四項同時成立時勝率比較高；':''}定案以前的訊號都是「定規則時看得到的」，成績可能偏好看。定案以後的訊號才是真正的檢驗，所以另外記錄、不和歷史混在一起算。</p>
        ${o.length?`<div class="bt-scroll noterm"><table class="t bt"><thead><tr><th class="r">首日日期</th><th class="r">首日收盤</th><th class="r">14 天</th><th class="r">30 天</th><th class="r">60 天</th><th class="r">至今</th><th class="r">60 天內最深浮虧</th></tr></thead><tbody>${rows}</tbody></table></div>`:'<p class="bt-note">定案後還沒有訊號。</p>'}
        <p class="bt-note bt-after">持有 30 天：定案前（樣本內）${a.n} 次，平均 ${pc1(a.m)}、勝率 ${a.n?a.w.toFixed(0):'—'}%；定案後（樣本外）已滿 30 天 ${b.n} 次${b.n?`，平均 ${pc1(b.m)}、勝率 ${b.w.toFixed(0)}%`:''}。樣本外累積到 5～10 次以上，才比較能判斷規則是不是真的有效。</p>`;
    };
    const section=(s,k)=>s.kind==='study'?studySection(s,k):`
      <section id="${s.id}" data-sig="${s.id}"${k?' hidden':''}>
        ${status(s)}
        ${concl(s)}
        <p class="bt-lead">${lead(s)}</p>
        ${streakSec(s)}
        ${hwSec(s)}
        ${histHtml(s,s.streak?`箭頭＝計入的訊號（第 ${s.streak.K} 個亮燈日）。`:'')}
        <h2 class="bt-h2" id="${s.id}-chart">訊號 vs 無條件基準：各持有週期期望值</h2>
        <p class="bt-note">首日收盤進場；基準＝所有交易日進場、持有相同天數的平均報酬。</p>
        <div class="card bt-card"><div class="bt-legend"><span><i class="bt-sw" style="background:${SIG_COLOR[s.id]||'#3B82F6'}"></i>訊號</span><span><i class="bt-sw" style="background:#5D677B"></i>無條件基準</span></div><div class="bt-ev" id="${s.id}-ev"></div></div>
        <h2 class="bt-h2" id="${s.id}-excess">超額表現</h2>
        ${btTable('excess',s.excess)}
        <p class="bt-note bt-after">相近的訊號會共用同一段漲勢（例如 2026 年的多筆強烈落底），樣本並非完全獨立，實際的可信度比樣本數看起來低。</p>
        ${turnSec(s)}
        <h2 class="bt-h2" id="${s.id}-events">表一　訊號日期追蹤表</h2>
        <p class="bt-note">「—」＝低點就是首日，不適用；「未達成(N天)」＝截至資料最後一天已經過 N 天仍未發生。站回／再跌破費時自前一事件起算。</p>
        ${btTable('events',s.events,{rowId:r=>`ev-${s.id}-${r['首日日期']}`})}
        <h2 class="bt-h2" id="${s.id}-summary">表二　多週期表現與極值統計摘要</h2>
        <p class="bt-note">首日收盤進場（可以實際交易）的主要數字；斜線後面、灰字是無條件基準。底色越鮮明代表比基準好（紅）或差（綠）越多，沒有底色＝和基準差不多。持有週期未滿的事件不計入，列在「未完成」。兩種事後低點（僅供參考）和其他統計在「完整表格」裡。</p>
        ${sumCompact(s)}
        <h2 class="bt-h2" id="${s.id}-pullbacks">表三　突破前高後回檔 5%／10%／15%／20%</h2>
        <p class="bt-note">回檔＝收盤價相對「突破日起的滾動最高收盤」的跌幅，費時自突破日起算。多個訊號共用同一個突破日時合併成一列。共 ${s.pullbacks.length} 個突破日。</p>
        ${s.pullbacks.length?btTable('pullbacks',s.pullbacks,{sid:s.id}):'<p class="bt-note">目前沒有已突破前高的事件。</p>'}
        <h2 class="bt-h2" id="${s.id}-robust">穩健性檢查</h2>
        ${robust(s)}
        <p class="bt-note">分年度、分盤勢持有 ${(s.regimeHolds||[30,60]).join("／")} 天；分時期、參數敏感度、風險指標${s.id==='strong'?'、條件拆解':''}用來檢查訊號是不是過度最佳化、風險有多大。點下方按鈕切換。</p>
        ${robustTabs(s)}
        ${oosSec(s)}
        ${exitSec(s)}
      </section>`;
    // 訊號選擇卡：一張卡一類（強烈落底／BP過熱／BC過熱），點了切換下方內容；同一類有多個燈號時，卡片下方是第二層
    const pickCard=([gname,ids,gdesc],k)=>{
      const one=ids.length===1, s0=res.signals.find(y=>y.id===ids[0]);
      const head=`<button class="bt-card-pick bt-tab" role="tab" data-grp="${k}" aria-selected="${k?'false':'true'}" style="--sc:${SIG_COLOR[ids[0]]||'#3B82F6'}">
        <span class="bt-pk-top"><i class="bt-dot"></i><b>${one?s0.label:gname}</b><em class="bt-pk-on">目前查看</em></span>
        <span class="bt-pk-desc">${one?s0.desc:gdesc}</span>`;
      if(one){ const x=btPick(s0.excess,{'持有週期':'30天'}), e=s0.events[0];
        return head+`<span class="bt-pk-stats">
          <span><small>計入次數</small><b class="num">${s0.count}</b></span>
          <span><small>最近一次</small><b class="num">${e?dt(e['首日日期']):'—'}</b></span>
          <span><small>30 天勝率</small>${bv(x['訊號勝率'],'pct0')}<small class="bt-pk-base">基準 ${btFmt(x['基準勝率'],'pct0')}</small></span>
          <span><small>30 天超額</small>${bv(x['超額期望值'],'pct',1)}</span>
        </span></button>`; }
      return head+`<span class="bt-pk-rows">${ids.map(id=>{ const s=res.signals.find(y=>y.id===id), e=s.events[0], x=btPick(s.excess,{'持有週期':'30天'});
          // 研究頁：列已滿 S 天的次數與第一次跌 5% 的中位數天數
          if(s.kind==='study'){ const st=s.study, D=st?st.sig.filter(z=>z.done):[], d5=D.filter(z=>z.drops[0].hit!=null).map(z=>mk.days(z.i,z.drops[0].hit)).sort((a,b)=>a-b);
            const m=d5.length?(d5.length%2?d5[d5.length>>1]:(d5[d5.length/2-1]+d5[d5.length/2])/2):null;
            return `<span class="bt-pk-row" style="--sc:${SIG_COLOR[id]||'#3B82F6'}"><i class="bt-dot"></i><b>${s.name}</b>${st?`<span class="num">已滿 ${st.S} 天 ${D.length} 次</span><span>第一次跌 5%：中位數第 <b class="num">${m??'—'}</b> 天</span>`:'<span>資料不足</span>'}</span>`; }
          return `<span class="bt-pk-row" style="--sc:${SIG_COLOR[id]||'#3B82F6'}"><i class="bt-dot"></i><b>${s.name}</b><span class="num">${s.count} 次</span><span class="num">最近 ${e?dt(e['首日日期']):'—'}</span><span>30 天超額 ${bv(x['超額期望值'],'pct',1)}</span></span>`; }).join('')}</span></button>`;
    };

    main.innerHTML=`
      <div class="crumb"><a href="index.html">主頁</a><span>/</span><span>訊號回測</span></div>
      <div class="card r-head">
        <div class="eyebrow">資料更新至 ${dt(res.last)}（${weekday(res.last)}）・${dt(res.first)} 起共 ${res.days.toLocaleString()} 個交易日</div>
        <h1>台股籌碼訊號回測</h1>
        <p class="bt-sub">加權指數收盤價，所有天數皆為日曆天，日期由新到舊。訊號觸發後 10 個交易日內不重複計算。資料直接讀取每日籌碼試算表，試算表更新後重新整理即會重算。</p>
        ${end?`<p class="bt-warn">驗算模式：只使用 ${dt(end)} 以前的資料。<a href="signals.html">回到最新資料 →</a></p>`:''}
        ${end?'':unfilledNote(data)}
        ${warn.length?`<details class="bt-warn"><summary>資料檢查有 ${data.warnings.length} 項提醒</summary><ul>${warn.map(w=>`<li>${w}</li>`).join('')}</ul></details>`:''}
      </div>
      <h2 class="bt-pick-h noterm">選擇要看的訊號 <span>點卡片切換；BP過熱、BC過熱、研發處在卡片下方再選；往下捲時，上方會固定一條切換列</span></h2>
      <div class="bt-pick noterm" role="tablist" id="btPick">${GROUPS.map(pickCard).join('')}</div>
      <div class="bt-subtabs" id="bt-sub" role="tablist"></div>
      <div class="bt-switch noterm" id="btSwitch" aria-hidden="true"><div class="bt-switch-in">
        <span class="bt-switch-l">訊號</span>
        ${GROUPS.map((g,k)=>`<button class="bt-tab" data-grp="${k}" style="--sc:${SIG_COLOR[g[1][0]]||'#3B82F6'}" aria-selected="false" tabindex="-1"><i class="bt-dot"></i>${g[0]}</button>`).join('')}
        <span class="bt-switch-sub" id="btSwSub"></span></div></div>
      ${res.signals.map(section).join('')}
      <details class="card bt-details" id="definitions"><summary>定義與計算方式</summary><ul>
        <li><b>資料來源</b>：每日籌碼試算表「工作表1」的加權指數收盤、落底訊號用到的欄位（強烈落底由網站自算，規則同每日籌碼頁）、外資(BC)／(BP)OP未平倉金額與結算比（T、W 欄）、外資(大小台)期貨未平倉；「Sheet1」的外資 BC（H 欄）、SC、BP、SP 金額與 BP 口數；研發處「噴出型」另外讀信用交易試算表的上市融資金額。網頁開啟時即時讀取並計算。</li>
        <li><b>持有週期</b>：7／14／30／60／90 個日曆天（BP極端過熱紅燈另外加上「第一次穩定達到 100%」那天與 120 天，這個天數會隨新資料浮動；BP過熱紫燈、BP紫爆與 BC 系列加上 120 天），出場價取到期日當天或之前最後一個交易日的收盤。資料不足一個完整週期的事件列為「未完成」，不計入統計。</li>
        <li><b>燈號（逐日判斷）</b>：當天的值 ≥ 當天以前（含當天）所有資料由大到小第 k 大的值，k＝資料天數×門檻百分比，無條件捨去、至少 1。只用當天以前的資料，所以不會因為後來的資料而改變（試算表的條件格式是拿整欄比較、包含之後的資料，舊日期的顏色會和這裡不同）。2012 年起判斷；連續亮燈只取第一天，距離上一個亮燈日滿 10 個交易日才算新的一次。
          <ul>
            <li>BP 系列（大跌時的極端行情）：<b>BP極端過熱紅燈</b>＝外資 BP 金額前 2%（簡稱 BP紅燈）；<b>BP過熱紫燈</b>＝外資 BP 金額前 10%；<b>BP紫爆</b>＝外資(BP)OP未平倉金額與結算比（W 欄）前 1%。</li>
            <li>BC 系列（高檔或暴漲時）：<b>BC極端過熱綠燈</b>＝外資 BC 金額（Sheet1 H 欄）前 1%；<b>BC過熱黃燈</b>＝外資 BC 金額前 10%；<b>BC紫爆</b>＝外資(BC)OP未平倉金額與結算比（T 欄）前 1%。</li>
            <li>「與結算比」在結算日歸零，代表上次結算以來增加了多少，可能是負數。</li>
          </ul></li>
        <li><b>研發處</b>（研究中、結論還沒定案）：
          <ul>
            <li><b>BP過熱紫燈連續 3／5／10 天</b>（把連續紫燈當成 BP紅燈的概念）：BP過熱紫燈連續亮燈（3 天：中間沒亮 1 個交易日以內仍算同一段；5、10 天：3 個交易日以內）亮到第 N 個亮燈日那天＝訊號日，一段只算一次；持有週期、「第一次穩定達到 100%」、走勢與出場方式比較的算法同 BP極端過熱紅燈。「研究」一段另外比較嚴格連續（中間沒亮 0 天）與中間沒亮 5 個交易日以內的算法，以及從一段的首日進場（要事後才知道會亮滿 N 天，只能參考），並列出每一段和 BP紅燈重疊多少。</li>
            <li><b>BP恐慌溫度計</b>：外資 BP 金額 ÷ BP 口數（Sheet1 外資BP口數）＝每口平均權利金，再除以加權指數；<b>SP 前 2%</b>：外資 SP 金額；兩者都是當天以前所有資料的前 2%，判斷方式、持有週期、「第一次穩定達到 100%」、走勢與出場方式比較同 BP極端過熱紅燈。</li>
            <li><b>買權淨額前 2%</b>：外資 BC 金額 − SC 金額（Sheet1），當天以前所有資料的前 2%；判斷方式與「高檔觀測」同 BC 系列。</li>
            <li><b>BP紅燈之後的起跌點</b>（起算訊號可切換：BP紅燈或 BP過熱紫燈連續 3／5／10 天，一律用 BP紅燈的第 S 天）：從起算訊號首日起追蹤最高收盤，「第一次穩定達到 100%」那天（第 S 天）以後，第一次收盤比最高收盤低 5%／10%，那個最高收盤的日子＝起跌點。前 1～10 個交易日＝起跌點前 10 個交易日；10 日變化＝前一天收盤比前 11 天收盤。外資期貨淨單＝工作表1 外資(大小台)期貨未平倉；外資現貨＝外資現貨買賣超（億元）；SC 前 10%＝Sheet1 外資 SC 金額逐日前 10%；微台看多＝AO 欄、微台持倉百分位＝「多單持倉占比百分位」（2024/07/29 起）；散戶看多（小+微）＝AS 欄。波段高點：收盤從高點回落 10% 才確認，之後從低點反彈 10% 才開始找下一個高點。兩種起跌型態（保險退場型、噴出型）的定義見該頁表三下方；一年排名＝和前 250 個交易日（不含當天）比，前面有效資料不到 120 天時不算；成交金額＝工作表1「加權指數成交量(億)」欄，上市融資＝信用交易試算表。</li>
          </ul></li>
        <li><b>價格</b>：加權指數收盤價；沒有盤中高低。</li>
        <li><b>天數</b>：所有「費時」「到達天數」「持有週期」都是日曆天（兩個日期相減）。</li>
        <li><b>冷卻期</b>：訊號出現後 10 個交易日內的訊號不另計，以最後一個「計入」的訊號為起點。</li>
        <li><b>30日內最低點</b>：首日起 30 個日曆天內（含首日）的最低收盤價。</li>
        <li><b>波段低點</b>：從首日開始追蹤最低收盤價，直到價格自這個低點反彈 10% 以上才確認（確認日）。只看首日之後的第一段跌勢：小於 10% 的反彈不算，跌勢延續時低點會一直往後更新，所以有時離首日很遠；反彈 10% 確認後就固定下來，之後再創的新低不再更新，所以可能比「30日內最低點」早。</li>
        <li><b>盤勢（季線上／季線下）</b>：訊號首日的收盤和當天的季線（60 個交易日收盤平均）比較，大於等於季線＝季線上，否則＝季線下。</li>
        <li><b>自最低站回首日</b>：從 30 日最低點的下一天起，第一次收盤高於首日收盤；天數從最低點起算。<b>站回後再跌破</b>：從站回日的下一天起，第一次收盤低於首日收盤。</li>
        <li><b>前高</b>：首日之前（不含首日）的歷史最高收盤價。<b>突破</b>：首日之後第一次收盤高於前高。</li>
        <li><b>回檔</b>：突破日起，每天的收盤價和「突破日以來的最高收盤（滾動最高）」比較；跌幅第一次超過門檻的日期，以及當時的基準高點。</li>
        <li><b>勝率</b>：期末報酬大於 0 的比例。<b>期望值</b>＝勝率×平均獲利W＋敗率×平均虧損L（等於平均報酬）。<b>盈虧比</b>＝W÷|L|。<b>報酬標準差</b>為樣本標準差。</li>
        <li><b>最大漲幅／最大跌幅</b>：持有期間收盤價相對進場價的最高／最低點；從沒高於（低於）進場價時記為 0%。</li>
        <li><b>無條件基準</b>：每一個交易日都當成進場日、持有相同天數的結果。2011 年以來台股大致向上，訊號要贏過這條基準才算有用。</li>
        <li><b>全年漲跌</b>：該年最後收盤 ÷ 前一年最後收盤 − 1；資料第一年用該年第一天的收盤。</li>
        <li><b>顏色</b>：沿用本站紅漲綠跌，正值紅、負值綠；橘色＝尚未發生（未達成、未突破、未站回、未確認）。</li>
        <li><b>資料檢查</b>：日期重複、沒有排序，或 2019 年以後出現週末日期時，頁首會列出提醒（2012～2018 年的週六是補班日，不算錯）。</li>
      </ul></details>`;

    res.signals.filter(s=>s.turn).forEach(s=>{
      const inp=$('#'+s.id+'-lev'), capEl=$('#'+s.id+'-cap'), box=$('#'+s.id+'-exitc');
      const lev=()=>{ const L=parseFloat(inp&&inp.value); return L>0?L:2; };
      let cap=capEl?+capEl.querySelector('button').dataset.c:null;
      const redrawExit=()=>{ if(box&&cap) box.innerHTML=exitBody(s,cap,lev()); };
      if(inp) inp.addEventListener('input',()=>{ const L=parseFloat(inp.value); if(!(L>0)) return; $('#'+s.id+'-turnb').innerHTML=turnRows(s,L); const e=$('#'+s.id+'-evlev'); if(e) e.textContent=evLev(s,L); redrawExit(); });
      if(capEl) capEl.addEventListener('click',e=>{ const b=e.target.closest('button'); if(!b) return; cap=+b.dataset.c; capEl.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); redrawExit(); });
      const ph=$('#'+s.id+'-ph'), pbox=$('#'+s.id+'-pathc');
      if(ph&&pbox) ph.addEventListener('click',e=>{ const b=e.target.closest('button'); if(!b) return; ph.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
        pbox.innerHTML=pathBody(s,+b.dataset.h); pathChart($('#'+s.id+'-pc'),s.paths[b.dataset.h],s.turn.stable); });
    });

    // 起跌點研究頁：切換起算訊號（內容與走勢圖箭頭一起換）
    res.signals.filter(s=>s.kind==='study'&&s.studies&&s.studies.length).forEach(s=>{
      const pk=$('#'+s.id+'-pick'), box=$('#'+s.id+'-body'); if(!pk||!box) return;
      pk.addEventListener('click',e=>{ const b=e.target.closest('button'); if(!b) return; const j=+b.dataset.k, X=s.studies[j];
        pk.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); box.innerHTML=studyBody(s,X.study,X.name); glossary(box); if(s._mark) s._mark(j); });
    });
    /* 歷史走勢圖：分頁第一次顯示時才建立（隱藏時量不到寬度） */
    const made={};
    const histChart=s=>{
      if(made[s.id]||!window.LightweightCharts) return; made[s.id]=1;
      const el=$('#'+s.id+'-hc'), lg=$('#'+s.id+'-lg');
      const ch=baseChart(el,{rightPriceScale:{borderColor:'#232B3A',mode:1},timeScale:{borderColor:'#232B3A',fixLeftEdge:true,fixRightEdge:true,minBarSpacing:0.05},
        // 點一下圖表後滾輪＝放大縮小（以滑鼠位置為中心，見 clickToZoom）；按住拖曳＝左右移動；手機兩指縮放、左右滑動，上下滑仍捲動頁面
        handleScroll:{mouseWheel:false,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},
        handleScale:{mouseWheel:false,pinch:true,axisPressedMouseMove:{time:true,price:false},axisDoubleClickReset:false}});
      (window.__btCharts||(window.__btCharts={}))[s.id]=ch;   // 方便在主控台檢查
      const ser=ch.addAreaSeries({lineColor:'#60A5FA',topColor:'rgba(96,165,250,.2)',bottomColor:'rgba(96,165,250,.02)',lineWidth:1.5,priceFormat:{type:'price',precision:0,minMove:1}});
      ser.setData(mk.d.map((d,i)=>({time:d,value:mk.c[i]})));
      // 研發處「起跌點」：箭頭跟著選的起算訊號換，另外標起跌點（橘色、上方朝下）；s._mark(j) 切換
      const study=s.kind==='study'; let nm=s.name, tops=[], evd=s.idxs.map(i=>mk.d[i]);
      const mcol=s.id==='bp'||study?PURPLE:SIG_COLOR[s.id]||UP;   // BP紅燈用紫色箭頭，與每日籌碼走勢圖一致；BC 系列（高檔）箭頭在上方朝下
      // hl：表三點日期跳過來時，那一天的箭頭放大並標「這次」
      let curJ=0;
      const mark=(j,hl)=>{ curJ=j; const X=study&&s.studies&&s.studies[j], ix=X?X.study.sig.map(x=>x.i):s.idxs;
        nm=X?X.name:s.name; evd=ix.map(i=>mk.d[i]); tops=X?X.study.tops.map(t=>({d:mk.d[t.P],X:t.X.map(x=>x*100+'%').join('／')})):[];
        const em=i=>mk.d[i]===hl?{size:2,text:'這次',color:'#FBBF24'}:{};
        ser.setMarkers(ix.map(i=>Object.assign(s.kind==='high'?{time:mk.d[i],position:'aboveBar',color:mcol,shape:'arrowDown'}:{time:mk.d[i],position:'belowBar',color:mcol,shape:'arrowUp'},em(i)))
          .concat(tops.map(t=>({time:t.d,position:'aboveBar',color:TOP_MARK,shape:'arrowDown',text:t.X}))).sort((a,b)=>a.time<b.time?-1:a.time>b.time?1:0)); };
      mark(0); s._mark=j=>{ mark(j); if(typeof summary==='function') summary(iFrom.value||mk.d[0],iTo.value||mk.d[LAST]); };
      ch.timeScale().fitContent();
      const show=t=>{ const i=t?mk.idxOf.get(t):LAST, tp=tops.find(x=>x.d===mk.d[i]); lg.innerHTML=`<b>${dt(mk.d[i])}</b> 加權 <b>${fmt(mk.c[i])}</b>${evd.includes(mk.d[i])?` ・<span style="color:${mcol}">${nm}</span>`:''}${tp?` ・<span style="color:${TOP_MARK}">起跌點（${tp.X}）</span>`:''}`; };
      show(); ch.subscribeCrosshairMove(p=>show(p&&tStr(p.time)));
      /* ---- 日期區間：點一下圖表後滾輪放大縮小、按住拖曳左右移動；快速按鈕與起訖日期；雙擊回到全部 ---- */
      const first=mk.d[0], lastD=mk.d[LAST];
      const tStr=t=>typeof t==='string'?t:(t&&t.year?`${t.year}-${String(t.month).padStart(2,'0')}-${String(t.day).padStart(2,'0')}`:null);
      const back=n=>new Date((dayNumOf(lastD)-n)*864e5).toISOString().slice(0,10);
      const iFrom=document.querySelector(`[data-from="${s.id}"]`), iTo=document.querySelector(`[data-to="${s.id}"]`), rgEl=$('#'+s.id+'-rg');
      [iFrom,iTo].forEach(x=>{ x.min=first; x.max=lastD; });
      const presets=document.querySelector(`[data-preset="${s.id}"]`);
      const ts=ch.timeScale();
      // want：用按鈕／日期指定的區間。圖表量到寬度前設定會失效，所以量到寬度時重新套用；使用者自己滾輪或拖曳後就清掉
      let want=[first,lastD], preset=0;
      const reapply=()=>{ if(el.clientWidth&&want) ts.setVisibleRange({from:want[0],to:want[1]}); };
      if(window.ResizeObserver) new ResizeObserver(()=>setTimeout(reapply,0)).observe(el);
      setTimeout(reapply,50);
      const summary=(a,b)=>{
        let i0=mk.lastOnOrBefore(dayNumOf(a)); if(i0<0||mk.d[i0]<a) i0++; const i1=mk.lastOnOrBefore(dayNumOf(b));
        if(i0<0||i1<=i0) return;
        a=mk.d[i0]; b=mk.d[i1]; iFrom.value=a; iTo.value=b;
        presets.querySelectorAll('button').forEach(x=>x.classList.toggle('on',preset!=null&&x.dataset.n===String(preset)));
        const chg=(mk.c[i1]/mk.c[i0]-1)*100, inR=evd.filter(d=>d>=a&&d<=b);
        rgEl.innerHTML=`<b class="num">${dt(a)} – ${dt(b)}</b>・${mk.days(i0,i1).toLocaleString()} 天・加權 <span class="num">${fmt(mk.c[i0])} → ${fmt(mk.c[i1])}</span>（<span class="num ${cls(chg)}">${sign(chg)}${chg.toFixed(2)}%</span>）・期間${nm} <b class="num">${inR.length}</b> 次${inR.length&&inR.length<=12?`：${inR.slice().reverse().map(d=>`<a href="#ev-${s.id}-${d}" data-jump="${d}">${dt(d)}</a>`).join('、')}`:inR.length?'（日期見表一）':''}`;
      };
      const setRange=(a,b,p)=>{
        a=a<first?first:a>lastD?lastD:a; b=b<first?first:b>lastD?lastD:b; if(a>b) [a,b]=[b,a];
        if(a===b) return;
        want=[a,b]; preset=p; reapply(); summary(a,b);
      };
      // 圖表顯示範圍改變（滾輪、拖曳、按鈕）時，同步起訖日期與摘要
      let pend=0;
      ts.subscribeVisibleTimeRangeChange(()=>{ cancelAnimationFrame(pend); pend=requestAnimationFrame(()=>{ if(want) return; const r=ts.getVisibleRange(); if(r) summary(tStr(r.from),tStr(r.to)); }); });
      const byUser=()=>{ want=null; preset=null; };
      el.addEventListener('wheel',byUser,{passive:true});
      el.addEventListener('pointerdown',e=>{ if(e.button===0) byUser(); });
      presets.addEventListener('click',e=>{ const b=e.target.closest('button'); if(!b) return; const n=+b.dataset.n; setRange(n?back(n):first,lastD,n); });
      [iFrom,iTo].forEach(x=>x.addEventListener('change',()=>{ if(iFrom.value&&iTo.value) setRange(iFrom.value,iTo.value,null); }));
      rgEl.addEventListener('click',e=>{ const a=e.target.closest('[data-jump]'); if(!a) return; e.preventDefault(); jump(a.dataset.jump); });
      el.addEventListener('dblclick',()=>setRange(first,lastD,0));
      // 表三「對應訊號」點日期：以那天為中心、前後各一年，箭頭放大標「這次」
      const shift=(d,n)=>new Date((dayNumOf(d)+n)*864e5).toISOString().slice(0,10);
      s._center=d=>{ let a=shift(d,-365), b=shift(d,365);   // 靠近資料頭尾時，仍維持兩年寬
        if(b>lastD){ b=lastD; a=shift(lastD,-730); } if(a<first){ a=first; b=shift(first,730); }
        mark(curJ,d); setRange(a,b,null); };
      const jump=d=>{ const row=$('#ev-'+s.id+'-'+d); if(row){ row.scrollIntoView({behavior:'smooth',block:'center'}); row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash'); } };
      summary(first,lastD);

      // 點一下（沒有拖曳）箭頭附近：跳到表一那一列
      let downX=null;
      el.addEventListener('pointerdown',e=>{ downX=e.clientX; });
      ch.subscribeClick(p=>{ if(!p||!p.time) return; if(downX!=null&&p.point&&Math.abs(p.point.x+el.getBoundingClientRect().left-downX)>5) return;
        const t=dayNumOf(tStr(p.time)); let best=null;
        evd.forEach(d=>{ const g=Math.abs(dayNumOf(d)-t); if(g<=45&&(!best||g<best.g)) best={d,g}; });
        if(best) jump(best.d); });
      document.querySelector(`[data-scale="${s.id}"]`).addEventListener('click',e=>{ const b=e.target.closest('button'); if(!b) return;
        ch.priceScale('right').applyOptions({mode:+b.dataset.m}); b.parentNode.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); });
    };
    // 表三「對應訊號」的日期按鈕：捲到歷史走勢圖，以那天為中心
    main.addEventListener('click',e=>{ const b=e.target.closest('[data-center]'); if(!b) return;
      const [id,d]=b.dataset.center.split('|'), s=res.signals.find(x=>x.id===id); if(!s) return;
      histChart(s); const h=$('#'+id+'-history'); if(h) h.scrollIntoView({behavior:'smooth',block:'start'});
      if(s._center) s._center(d); });
    const evMade={}, lastSel={};
    const groupOf=id=>GROUPS.findIndex(g=>g[1].includes(id));
    // 第二層按鈕：同一類的燈號（BP過熱：BP過熱紫燈、BP極端過熱紅燈、BP紫爆；BC過熱：BC過熱黃燈、BC極端過熱綠燈、BC紫爆）
    const subBtns=(G,id,short)=>G[1].length<2?'':G[1].map(x=>{ const s=res.signals.find(y=>y.id===x);
      return `<button class="bt-subtab" role="tab" data-tab="${x}" aria-selected="${x===id}" title="${s.label}" style="--sc:${SIG_COLOR[x]||'#3B82F6'}"><i class="bt-dot"></i>${short?s.name:s.label}</button>`; }).join('');
    const show=id=>{
      if(!res.signals.some(s=>s.id===id)) id=res.signals[0].id;
      const gi=groupOf(id), G=GROUPS[gi]; lastSel[gi]=id;
      document.querySelectorAll('.bt-tab[data-grp]').forEach(b=>b.setAttribute('aria-selected',+b.dataset.grp===gi?'true':'false'));
      const sub=$('#bt-sub'); sub.hidden=G[1].length<2; sub.innerHTML=subBtns(G,id);
      const ss=$('#btSwSub'); ss.innerHTML=subBtns(G,id,true); ss.hidden=G[1].length<2;
      document.querySelectorAll('section[data-sig]').forEach(x=>{ x.hidden=x.id!==id; });
      const s=res.signals.find(x=>x.id===id);
      histChart(s);
      if(!evMade[id]&&$('#'+id+'-ev')){ evMade[id]=1; evChart($('#'+id+'-ev'),s.excess,SIG_COLOR[id]||'#3B82F6'); }   // 研究頁沒有期望值圖
      if(s.turn&&!evMade[id+'-pc']){ const el=$('#'+id+'-pc'); if(el){ evMade[id+'-pc']=1; pathChart(el,s.paths[Object.keys(s.paths)[0]],s.turn.stable); } }
    };
    /* 固定切換列：選擇卡捲出畫面後出現在導覽列下方 */
    const sw=$('#btSwitch'), pick=$('#btPick'), navEl=$('#nav');
    const navH=()=>navEl?navEl.offsetHeight:56;
    const setTop=()=>main.style.setProperty('--navh',navH()+'px');
    // 導覽列高度會變（手機換行、即時指數晚一點才出現），跟著更新
    setTop(); window.addEventListener('resize',setTop); if(window.ResizeObserver&&navEl) new ResizeObserver(setTop).observe(navEl);
    const onScroll=()=>{ const on=$('#bt-sub').getBoundingClientRect().bottom<navH()+4&&pick.getBoundingClientRect().bottom<navH()+4; sw.classList.toggle('on',on); sw.setAttribute('aria-hidden',on?'false':'true');
      sw.querySelectorAll('button').forEach(b=>b.tabIndex=on?0:-1); freezeSoon(); };
    /* 長表格的標題列：表格還沒捲完時，卡在導覽列＋訊號切換列下方（像 Excel 凍結窗格）。
       表格放在可左右捲動的框裡，CSS sticky 會失效，所以用 translateY 推標題列；推到只剩最後一列時停住 */
    let frzRaf=0;
    const freeze=()=>{ frzRaf=0;
      const top=navH()+(sw.classList.contains('on')?sw.firstElementChild.offsetHeight:0);
      document.querySelectorAll('section[data-sig]:not([hidden]) table.t.bt').forEach(t=>{ const h=t.tHead; if(!h) return;
        const r=t.getBoundingClientRect(), b=t.tBodies[0], last=b&&b.rows.length?b.rows[b.rows.length-1].offsetHeight:0;
        const y=r.height?Math.min(top-r.top, r.height-h.offsetHeight-last):0;
        // 位移加在每個 th 上（不加在 thead）：手機 Safari 不認 thead 的 z-index，會被左側固定的日期欄蓋住
        const tf=y>0?`translateY(${y}px)`:''; if(h.dataset.y!==tf){ h.dataset.y=tf; h.querySelectorAll('th').forEach(c=>c.style.transform=tf); h.classList.toggle('frz',y>0); } }); };
    const freezeSoon=()=>{ if(!frzRaf) frzRaf=requestAnimationFrame(freeze); };
    window.addEventListener('resize',freezeSoon);
    window.addEventListener('scroll',onScroll,{passive:true}); onScroll();
    // 切換時停在同一個段落（例如表一 → 另一個訊號的表一）；還在頁首就不捲動
    const switchTo=(id,fromBar)=>{
      const cur=document.querySelector('section[data-sig]:not([hidden])');
      const off=navH()+(sw.classList.contains('on')?sw.firstElementChild.offsetHeight:0)+12;
      let part=null;
      if(cur) cur.querySelectorAll('.bt-h2').forEach(h=>{ if(h.getBoundingClientRect().top<=off+40) part=h.id.slice(cur.id.length); });
      show(id); history.replaceState(null,'',location.pathname+location.search+'#'+id);
      // 另一個訊號沒有同名段落（例如 BP紅燈獨有的分析）時，回到該訊號開頭
      const target=(part&&$('#'+id+part))||(part||fromBar?$('#'+id):null);
      // 圖表在 show() 裡才建立，等版面穩定再捲；不要平滑捲動（html 設了 smooth）
      const go=()=>{ if(target) window.scrollTo({top:target.getBoundingClientRect().top+scrollY-off,behavior:'instant'}); onScroll(); };
      go(); setTimeout(go,0);
    };
    // 第一層（選擇卡、切換列的類別）：回到這一類上次看的燈號；第二層：直接切到該燈號
    const onPick=fromBar=>e=>{ const t=e.target.closest('.bt-subtab'); if(t) return switchTo(t.dataset.tab,fromBar);
      const b=e.target.closest('.bt-tab[data-grp]'); if(b){ const gi=+b.dataset.grp; switchTo(lastSel[gi]||GROUPS[gi][1][0],fromBar); } };
    pick.addEventListener('click',onPick(false)); $('#bt-sub').addEventListener('click',onPick(false)); sw.addEventListener('click',onPick(true));
    const h=(location.hash||'').slice(1).split('-')[0];
    show(h||res.signals[0].id);
    window.addEventListener('hashchange',()=>{ const id=location.hash.slice(1).split('-')[0]; if(id) show(id); });
    if(location.hash.length>1){ const t=document.getElementById(location.hash.slice(1)); if(t&&t.tagName!=='SECTION') setTimeout(()=>t.scrollIntoView(),50); }
    evApply();
    glossary(main);
  }).catch(err=>{
    console.error(err);
    main.innerHTML=`<div class="card r-head"><h1>台股籌碼訊號回測</h1><p style="margin-top:8px;color:var(--muted)">讀不到籌碼試算表或計算失敗（${String(err&&err.message||err)}）。請確認試算表的共用設定仍是「知道連結的任何人都能檢視」，再重新整理頁面。</p></div>`;
  });
}
/* =====================================================================
   全文搜尋與主題索引
   ===================================================================== */
const strip = s => String(s==null?'':s).replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ');
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const escHTML = s => s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const squash = s => s.replace(/\s/g,'').toLowerCase();
// 忽略空白；英數開頭／結尾要是完整單字（BP 不會命中 BPS）
// 燈號與名詞都是外資；「自營 BP 過熱」這類自營商數字不連結、不算搜尋命中
const NOT_DEALER='(?<!自營\\s?)';
function termPat(n){
  const t=n.trim(); if(!t) return null;
  const core=[...t.replace(/\s/g,'')].map(escRe).join('\\s*');
  return NOT_DEALER+(/^[A-Za-z0-9]/.test(t)?'(?<![A-Za-z0-9])':'')+core+(/[A-Za-z0-9]$/.test(t)?'(?![A-Za-z0-9])':'');
}
const glossOf = q => (D.glossary||[]).find(([names])=>names.split('|').some(n=>squash(n)===squash(q)));
// 查詢字串 → {re, g}；與名詞表相符時一併搜尋同義詞（紫爆／紫燈）
function queryRe(q){
  const g=glossOf(q); const names=g?g[0].split('|'):[q];
  const pats=names.map(termPat).filter(Boolean); if(!pats.length) return null;
  return {re:new RegExp(pats.join('|'),'gi'), g};
}
// 每篇復盤拆成一條條可搜尋的句子
const DOCS = new Map();
function reviewDocs(r){
  if(DOCS.has(r.id)) return DOCS.get(r.id);
  const out=[]; const add=(a,l,t)=>{ t=strip(t).trim(); if(t) out.push({a,l,t}); };
  add('','標題',r.title); add('','摘要',r.summary);
  r.tldr.forEach(t=>add('','本週重點',t));
  const tbl=(a,l,keys)=>(keys||[]).forEach(k=>{ const t=D.tables[k]; if(!t) return;
    add(a,l+'・表格',t.title); t.rows.forEach(row=>add(a,l+'・'+strip(t.title),row.join('　'))); if(t.note) add(a,l+'・'+strip(t.title),t.note); });
  const items=(a,l,xs)=>(xs||[]).forEach(x=>add(a,l,typeof x==='string'?x:x.t));
  r.parts.forEach((p,k)=>{ const a='p'+(k+1);
    items(a,p.h,p.items); tbl(a,p.h,p.tables); if(p.quote) add(a,p.h,p.quote);
    (p.sub||[]).forEach(s=>{ items(a,p.h+'・'+s.h,s.items); tbl(a,p.h+'・'+s.h,s.tables); });
  });
  Object.entries(r.market||{}).forEach(([d,m])=>{ const l='市場資訊 '+md(d);
    if(m.facts.length) add('market',l,m.facts.map(f=>f.join(' ')).join('、')); m.notes.forEach(n=>add('market',l,n)); });
  DOCS.set(r.id,out); return out;
}
// 片段：命中處前後各取一些字，命中的字加 <mark>
function snippet(t,re){
  re.lastIndex=0; const m=re.exec(t); if(!m) return escHTML(t);
  const s=Math.max(0,m.index-28), e=Math.min(t.length,m.index+m[0].length+60);
  const w=t.slice(s,e); let h='', last=0; re.lastIndex=0; let x;
  while((x=re.exec(w))){ if(!x[0]){ re.lastIndex++; continue; } h+=escHTML(w.slice(last,x.index))+'<mark>'+escHTML(x[0])+'</mark>'; last=x.index+x[0].length; }
  return (s?'…':'')+h+escHTML(w.slice(last))+(e<t.length?'…':'');
}
function searchReviews(re){
  return D.reviews.map(r=>{ const hits=reviewDocs(r).filter(d=>{ re.lastIndex=0; return re.test(d.t); });
    const n=hits.reduce((c,d)=>c+(d.t.match(re)||[]).length,0); return {r,hits,n}; }).filter(x=>x.hits.length);
}
// 復盤日收盤到 n 個日曆天後（當天或之前最後一個交易日）的指數變化
function after(date,n){
  const target=dayNumOf(date)+n; let i=-1, j=-1;
  DAILY.forEach((d,k)=>{ if(d.time<=date) i=k; if(dayNumOf(d.time)<=target) j=k; });
  if(i<0||dayNumOf(DAILY[DAILY.length-1].time)<target||j<=i) return null;
  return (DAILY[j].value-DAILY[i].value)/DAILY[i].value*100;
}
const aftTxt = v => v==null?'<span class="dim">尚無</span>':`<span class="${cls(v)}">${sign(v)}${v.toFixed(2)}%</span>`;

function renderTopics(){
  nav('topics');
  const params=new URLSearchParams(location.search); const q0=params.get('q')||'';
  const chrono=D.reviews.slice().reverse();
  const T=(D.topics||[]).map(([grp,names])=>[grp,names.map(n=>{ const qr=queryRe(n); const res=searchReviews(qr.re);
    return {n,g:qr.g,res,ids:new Set(res.map(x=>x.r.id)),total:res.reduce((c,x)=>c+x.n,0)}; })]);

  $('#main').innerHTML = `
    <div class="card r-head">
      <div class="eyebrow">全文搜尋・主題索引</div>
      <h1>搜尋筆記</h1>
      <form class="search" id="sform" role="search" action="topics.html">
        <span class="search-ico" aria-hidden="true">⌕</span>
        <input id="q" name="q" type="search" value="${escHTML(q0)}" placeholder="例如：強烈落底、國安基金、外資空單" autocomplete="off" aria-label="搜尋所有復盤">
        <button type="button" class="search-x" id="qx" aria-label="清除">✕</button>
      </form>
      <p class="hint">搜尋全部 ${D.reviews.length} 篇復盤的內文、統計表與當週市場資訊。不分大小寫、忽略空白；同義詞會一起找（例如紫爆＝紫燈）。</p>
    </div>
    <div id="res"></div>
    <section class="sec" id="topics">
      <div class="sec-h"><h2>主題索引</h2><p>點主題看每次提到的週次與之後走勢・橫條＝${md(chrono[0].date)} 到 ${md(chrono[chrono.length-1].date)} 每篇一格</p></div>
      ${T.map(([grp,ts])=>`<h3 class="tgrp">${grp}</h3><div class="tgrid">${ts.map(t=>`
        <a class="card topic${t.res.length?'':' none'}" href="?q=${encodeURIComponent(t.n)}" data-q="${escHTML(t.n)}">
          <div class="topic-h"><b>${t.n}</b><span class="num">${t.res.length} 篇</span></div>
          <p>${t.g?t.g[1]:''}</p>
          <div class="strip" aria-hidden="true">${chrono.map(r=>`<i class="${t.ids.has(r.id)?'on':''}"></i>`).join('')}</div>
        </a>`).join('')}</div>`).join('')}
    </section>`;

  const inp=$('#q'), res=$('#res');
  const run=(q,push)=>{
    q=q.trim();
    const url=q?'?q='+encodeURIComponent(q):location.pathname;
    if(push) history.pushState(null,'',url); else history.replaceState(null,'',url);
    $('#qx').hidden=!q; document.title=(q?`「${q}」搜尋｜`:'搜尋與主題｜')+'MTX 復盤筆記';
    if(!q){ res.innerHTML=''; return; }
    const qr=queryRe(q); if(!qr){ res.innerHTML=''; return; }
    const R=searchReviews(qr.re), total=R.reduce((c,x)=>c+x.n,0);
    const href=r=>`reviews/${r.id}.html?q=${encodeURIComponent(q)}`;
    res.innerHTML = `<section class="sec">
      ${qr.g?`<div class="card gdef"><b>${qr.g[0].split('|').join('／')}</b>${qr.g[1]}</div>`:''}
      <div class="sec-h"><h2>「${escHTML(q)}」</h2><p>${R.length?`${R.length} 篇・共 ${total} 處・最新在最上面`:'沒有找到符合的內容'}</p></div>
      ${R.length?`<div class="card tscroll"><table class="t ftbl"><thead><tr><th>復盤日</th><th class="r">當日收盤</th><th class="r">之後 7 天</th><th class="r">之後 30 天</th><th class="r">提到</th></tr></thead><tbody>
        ${R.map(({r,n})=>`<tr><td><a href="${href(r)}">${r.date.replace(/-/g,'/')}</a></td><td class="r num">${fmt(r.close)}</td><td class="r num">${aftTxt(after(r.date,7))}</td><td class="r num">${aftTxt(after(r.date,30))}</td><td class="r num">${n} 處</td></tr>`).join('')}
        </tbody></table><div class="tbl-n">「之後 N 天」＝復盤日收盤到 N 個日曆天後（當天或之前最後一個交易日）收盤的加權指數變化，只是當週提到此主題後的大盤走勢，不代表訊號本身的績效。</div></div>
      <div class="hits">${R.map(({r,hits,n})=>{ const show=hits.slice(0,4), more=hits.slice(4);
        const li=d=>`<li><a href="${href(r)}${d.a?'#'+d.a:''}"><span class="hl-l">${escHTML(d.l)}</span>${snippet(d.t,qr.re)}</a></li>`;
        return `<div class="card hit">
          <a class="hit-h" href="${href(r)}"><span class="num">${r.date.replace(/-/g,'/')}</span><b>${r.title}</b><em class="num">${n} 處</em></a>
          <ul>${show.map(li).join('')}</ul>
          ${more.length?`<details><summary>再顯示 ${more.length} 處</summary><ul>${more.map(li).join('')}</ul></details>`:''}
        </div>`; }).join('')}</div>`:`<div class="card empty">試試較短的關鍵字，或從下方主題索引挑一個。</div>`}
    </section>`;
  };
  let tm; inp.addEventListener('input',()=>{ clearTimeout(tm); tm=setTimeout(()=>run(inp.value,false),180); });
  $('#sform').addEventListener('submit',e=>{ e.preventDefault(); run(inp.value,false); inp.blur(); });
  $('#qx').addEventListener('click',()=>{ inp.value=''; run('',false); inp.focus(); });
  $('#topics').addEventListener('click',e=>{ const a=e.target.closest('.topic'); if(!a) return; e.preventDefault();
    inp.value=a.dataset.q; run(a.dataset.q,true); res.scrollIntoView({behavior:'smooth',block:'start'}); });
  window.addEventListener('popstate',()=>{ const q=new URLSearchParams(location.search).get('q')||''; inp.value=q; run(q,false); });
  run(q0,false);
  if(!q0) inp.focus();
}

// 從搜尋結果點進復盤頁：標出命中處，可逐一跳轉
function highlightHits(root){
  const q=(new URLSearchParams(location.search).get('q')||'').trim(); if(!q||!root) return;
  const qr=queryRe(q); if(!qr) return; const re=qr.re;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>
    n.nodeValue.trim()&&!n.parentElement.closest('script,style,.chart,.toc,.crumb,.pager')?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT});
  const nodes=[]; while(walker.nextNode()) nodes.push(walker.currentNode);
  // 跨標籤的字（例如 <b>V</b> 轉）不處理，只標單一文字節點內的命中
  nodes.forEach(node=>{ const t=node.nodeValue; re.lastIndex=0; if(!re.test(t)) return;
    const f=document.createDocumentFragment(); let last=0, m; re.lastIndex=0;
    while((m=re.exec(t))){ if(!m[0]){ re.lastIndex++; continue; } f.append(t.slice(last,m.index)); const k=document.createElement('mark'); k.className='hit-m'; k.textContent=m[0]; f.append(k); last=m.index+m[0].length; }
    f.append(t.slice(last)); node.replaceWith(f); });
  const marks=[...root.querySelectorAll('mark.hit-m')];
  const bar=document.createElement('div'); bar.className='findbar';
  bar.innerHTML=`<span>搜尋「<b>${escHTML(q)}</b>」${marks.length?`<span class="num" id="fpos"></span>`:'：本篇沒有直接命中（可能在跨格式的文字中）'}</span>
    ${marks.length?'<button type="button" id="fprev" aria-label="上一處">↑</button><button type="button" id="fnext" aria-label="下一處">↓</button>':''}
    <a href="../topics.html?q=${encodeURIComponent(q)}">回搜尋結果</a><button type="button" id="fclose" aria-label="關閉">✕</button>`;
  document.body.append(bar);
  let cur=-1;
  const go=(i,instant)=>{ if(!marks.length) return; marks.forEach(m=>m.classList.remove('cur')); cur=(i+marks.length)%marks.length;
    marks[cur].classList.add('cur'); marks[cur].scrollIntoView({behavior:instant?'auto':'smooth',block:'center'}); $('#fpos').textContent=`　${cur+1} / ${marks.length}`; };
  if(marks.length){ $('#fprev').onclick=()=>go(cur-1); $('#fnext').onclick=()=>go(cur+1);
    // 有指定段落就從該段的第一處開始
    const sec=location.hash&&document.getElementById(location.hash.slice(1));
    const first=sec?marks.findIndex(m=>sec.contains(m)):0; setTimeout(()=>go(Math.max(0,first),true),60); }
  $('#fclose').onclick=()=>{ bar.remove(); marks.forEach(m=>m.replaceWith(...m.childNodes)); root.normalize();
    history.replaceState(null,'',location.pathname+location.hash); };
}

/* =====================================================================
   專有名詞懸浮說明
   ===================================================================== */
function glossary(root){
  const G=D.glossary||[]; if(!root||!G.length) return;
  const def=new Map(); const pats=[];
  G.forEach(([names,d],gi)=>names.split('|').forEach(n=>{
    def.set(n.replace(/\s/g,''),gi);
    const esc=n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/ /g,'\\s?');
    pats.push({n,p:/^[\w]/.test(n)?`(?<![A-Za-z0-9])${esc}(?![A-Za-z0-9])`:esc});
  }));
  pats.sort((a,b)=>b.n.length-a.n.length);
  const re=new RegExp(NOT_DEALER+'(?:'+pats.map(x=>x.p).join('|')+')','g');
  const SKIP='a,script,style,.noterm,.term,.chart,.chart-legend,.toc,.nav,.num,button,.colpick,#dtable';
  const seen=new WeakMap();
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>
    n.nodeValue.trim()&&!n.parentElement.closest(SKIP)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT});
  const nodes=[]; while(walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(node=>{
    const scope=node.parentElement.closest('.part,.tldr,.r-head,.day,.tbl,.card,section')||root;
    if(!seen.has(scope)) seen.set(scope,new Set());
    const used=seen.get(scope); const txt=node.nodeValue;
    let last=0, frag=null; re.lastIndex=0; let m;
    while((m=re.exec(txt))){
      const gi=def.get(m[0].replace(/\s/g,'')); if(gi==null||used.has(gi)) continue;
      used.add(gi); frag=frag||document.createDocumentFragment();
      frag.append(txt.slice(last,m.index));
      const s=document.createElement('span'); s.className='term'; s.tabIndex=0; s.dataset.g=gi; s.textContent=m[0];
      frag.append(s); last=m.index+m[0].length;
    }
    if(frag){ frag.append(txt.slice(last)); node.replaceWith(frag); }
  });

  const tip=document.createElement('div'); tip.className='tip'; tip.setAttribute('role','tooltip'); document.body.append(tip);
  let cur=null;
  const show=el=>{ cur=el; const [names,d]=G[+el.dataset.g];
    tip.innerHTML=`<b>${names.split('|')[0]}</b>${d}`; tip.classList.add('on');
    const r=el.getBoundingClientRect(), w=tip.offsetWidth, h=tip.offsetHeight, vw=document.documentElement.clientWidth;
    const left=Math.max(8,Math.min(vw-w-8,r.left+r.width/2-w/2));
    const top=r.top-h-8<64?r.bottom+8:r.top-h-8;
    tip.style.left=left+'px'; tip.style.top=top+'px'; };
  const hide=()=>{ cur=null; tip.classList.remove('on'); };
  root.addEventListener('mouseover',e=>{ const t=e.target.closest('.term'); if(t&&t!==cur) show(t); });
  root.addEventListener('mouseout',e=>{ const t=e.target.closest('.term'); if(t&&!t.contains(e.relatedTarget)) hide(); });
  root.addEventListener('focusin',e=>{ if(e.target.classList.contains('term')) show(e.target); });
  root.addEventListener('focusout',hide);
  document.addEventListener('click',e=>{ const t=e.target.closest('.term'); if(t){ t===cur&&e.pointerType!=='mouse'?hide():show(t); } else hide(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape') hide(); });
  window.addEventListener('scroll',hide,{passive:true});
}

/* =====================================================================
   儀表板（dashboard.html；2026-11-30 起，電腦版分割畫面）
   - 一個畫面看完今天：上方 KPI 列；左上加權指數＋外資 BP＋微台多單（共用時間軸）；右上燈號、每日短評；下方近 10 日籌碼、信用交易
   - 燈號狀態沿用訊號回測的算法（backtest.js 的 SIGNALS.detect、MTXSheet.bpRedLine），不另外寫一套
   - 只做電腦版（視窗寬 1100px 以上）；較窄時改成上下排列並顯示提示，手機版之後另外做
   ===================================================================== */
const DASH_LIGHTS=[
  ['落底',[['strong','強烈落底']]],
  ['BP過熱',[['bpv','BP過熱紫燈'],['bp','BP極端過熱紅燈'],['bpx','BP紫爆']]],
  ['BC過熱',[['bcy','BC過熱黃燈'],['bcg','BC極端過熱綠燈'],['bcx','BC紫爆']]]
];
const DASH_FIELD={bp:'bp',bpv:'bp',bpx:'bpRel',bcy:'bc',bcg:'bc',bcx:'bcRel'};   // 判斷用的欄位（當天空白＝今日無資料）
const DASH_RANGES=[['3M',90],['6M',182],['1Y',365],['3Y',1095],['全部',0]];
const yi = v => v==null?'—':(v/1e5).toFixed(1)+' 億';   // 選擇權金額：千元 ÷ 10 萬 ＝ 億
const ymd = s => s.replace(/-/g,'/');
// 目前部位：從最近一次進場（posBase）依加權收盤推算槓桿 L′＝L×(1+r)÷(1+L×r)
function posLev(L){
  const P=D.reviews[0].posBase; if(!P||!L||L.idx==null||L.date<P.date) return null;
  const r=L.idx/P.price-1, lev=P.lev*(1+r)/(1+P.lev*r);
  return lev>0&&isFinite(lev)?{lev,P}:null;
}
// 各燈號今天的狀態：亮燈中連續幾個交易日、上次亮燈日、當天數值與門檻
function dashLights(d){
  const BT=window.MTXBacktest, mk=BT.Market(d.rows), n=mk.n, L=mk.rows[n-1], out={};
  const state=(lit,val,thr)=>{ const set=new Set(lit); let s=0; for(let i=n-1;i>=0&&set.has(i);i--) s++;
    const last=lit.length?lit[lit.length-1]:null;
    return {on:s>0, streak:s, last:last==null?null:mk.d[last], ago:last==null?null:mk.t[n-1]-mk.t[last], val, thr, lit}; };   // lit：每個亮燈日在 mk 裡的索引（儀表板v2 的事件紀錄用）
  // BP極端過熱紅燈：Sheet1 的 BP 序列逐日門檻（與主頁 KPI、籌碼小圖相同）
  const T=MTXSheet.bpRedLine(d.bpSeries||[]), tl=T[T.length-1];
  out.bp=state(T.filter(x=>x.date>='2012-01-01'&&x.bp>=x.thr).map(x=>mk.idxOf.get(x.date)).filter(i=>i!=null),
    tl&&tl.date===L.date?tl.bp:null, tl&&tl.thr);
  ['bpv','bpx','bcy','bcg','bcx'].forEach(id=>{ const det=BT.SIGNALS.find(s=>s.id===id).detect({mk,bpSeries:d.bpSeries}); out[id]=state(det.lit,det.lastVal,det.lastThr); });
  const sl=[]; mk.rows.forEach((r,i)=>{ if(isStrong(r)) sl.push(i); });
  out.strong=state(sl,null,null);
  Object.keys(DASH_FIELD).forEach(id=>{ out[id].miss=L[DASH_FIELD[id]]==null; });
  return {out, last:L, redThr:tl&&tl.thr, mk};
}
function dashLightTile(id,name,s,L){
  let sub, extra='';
  if(s.miss) sub='今日無資料';
  else if(s.on) sub=`亮燈中・連 ${s.streak} 天`;
  else sub=s.last?`上次 ${ymd(s.last)}（${s.ago} 天前）`:'2012 年以來未亮';
  if(id==='strong'){
    const g=[L.g1,L.g2].filter(Boolean).sort((a,b)=>b.n-a.n)[0];
    extra=`<em>${L.chg==null||L.chg>=0?'今日收漲，不判斷':g&&g.n?`今日 ${g.n}｜${g.items.join('、')}`:'今日 0 項'}</em>`;
  } else if(!s.miss&&s.val!=null&&s.thr){
    const p=s.val/s.thr*100;
    extra=`<div class="dl-bar"><i style="width:${Math.min(100,Math.max(0,p)).toFixed(0)}%"></i></div><em>${p<0?'今日為負值（遠低於門檻）':`今日達門檻的 ${p.toFixed(0)}%`}</em>`;
  }
  return `<a class="dl${s.on?' on':''}${id==='strong'?' wide':''}" href="signals.html#${id}" style="--sc:${SIG_COLOR[id]||'#3B82F6'}" title="看「${name}」的歷史回測"><b><i class="bt-dot"></i>${name}</b><span>${sub}</span>${extra}</a>`;
}
function dashKpis(d,lights){
  const L=d.rows[d.rows.length-1], hi=D.campaign.high, lo=D.campaign.low, pos=posLev(L), rv=D.reviews[0], B=latest(d.rows,'bp'), F=latest(d.rows,'fiRel');
  const k=(t,v,sub,c='')=>`<div class="kpi"><span>${t}</span><b class="num ${c}">${v}</b><em>${sub}</em></div>`;
  return k(`最新收盤（${md(L.date)} ${weekday(L.date)}）`,fmt(L.idx),`${sign(L.chg)}${n2(L.chg)}（${L.pct==null?'—':sign(L.pct)+L.pct.toFixed(2)+'%'}）`,cls(L.chg))
    + k('目前部位（推算）',pos?pos.lev.toFixed(2)+'x':(rv.position||'—'),pos?`${md(pos.P.date)} ${pos.P.txt||`以 ${pos.P.lev} 倍進場`}`:'依最新一篇復盤')
    + k('外資 BP 金額'+B.tag,yi(B.r.bp),`BP紅燈門檻 ${yi(lights.redThr)}`,B.r.bp!=null&&lights.redThr&&B.r.bp>=lights.redThr?'purple':'')
    + k('外資期貨（相對結算）'+F.tag,n0(F.r.fiRel)+' 口',`較前日 ${F.r.fiDelta==null?'—':sign(F.r.fiDelta)+fmt(F.r.fiDelta,0)}`,cls(F.r.fiRel))
    + k('距前高',`${((L.idx/hi.value-1)*100).toFixed(1)}%`,`前高 ${fmt(hi.value,0)}（${md(hi.date)}）・波段低點 ${fmt(lo.value,0)}`,cls(L.idx-hi.value))
    + `<a class="kpi kpi-link" href="${reviewUrl(rv)}"><span>最新復盤（${md(rv.date)}）</span><b>${escTxt(rv.title)}</b><em>閱讀本週復盤 →</em></a>`;
}
function dashCharts(d,host){
  const R=d.rows, T=MTXSheet.bpRedLine(d.bpSeries||[]), thr=new Map(T.map(x=>[x.date,x.thr])), byDate=new Map(R.map(r=>[r.date,r]));
  let cur='1Y';
  host.innerHTML=`<div class="dp-h"><span>加權指數・外資 BP・微台多單 <em>共用時間軸；藍方塊＝復盤日（點一下開啟）、紫箭頭＝BP紅燈首日、紅箭頭＝強烈落底</em></span>
      <span class="dc-rng">${DASH_RANGES.map(([k])=>`<button type="button" data-r="${k}"${k===cur?' class="on"':''}>${k}</button>`).join('')}</span></div>
    <div class="dc-leg" id="dcLeg"></div>
    <div class="dc-stack"><div class="dc" id="dc1"></div><div class="dc" id="dc2"><span class="dc-lab">外資 BP（億）・虛線＝BP紅燈門檻</span></div><div class="dc" id="dc3"><span class="dc-lab">微台多單（柱）・持倉百分位（線）</span></div></div>`;
  if(!window.LightweightCharts){ $('#dc1').innerHTML='<p class="mini-empty">圖表載入失敗（需要網路連線）</p>'; return; }
  const ps={rightPriceScale:{minimumWidth:76}}, hideT=Object.assign({timeScale:{visible:false}},ps);
  const c1=baseChart($('#dc1'),hideT), c2=baseChart($('#dc2'),hideT), c3=baseChart($('#dc3'),ps);
  const s1=c1.addAreaSeries({lineColor:'#111111',topColor:'rgba(17,17,17,.10)',bottomColor:'rgba(17,17,17,.01)',lineWidth:2,priceFormat:{type:'price',precision:0,minMove:1}});
  s1.setData(R.map(r=>({time:r.date,value:r.idx})));
  const strong=[]; let last=-1e9; R.forEach((r,i)=>{ if(isStrong(r)){ if(i-last>=10) strong.push(r.date); last=i; } });   // 同訊號回測：冷卻 10 個交易日
  s1.setMarkers([
    ...D.reviews.filter(r=>byDate.has(r.date)).map(r=>({time:r.date,position:'belowBar',color:'#3B82F6',shape:'square',size:0.7})),
    ...MTXSheet.bpRedDays(d.bpSeries||[]).filter(t=>byDate.has(t)).map(t=>({time:t,position:'aboveBar',color:PURPLE,shape:'arrowDown'})),
    ...strong.map(t=>({time:t,position:'belowBar',color:UP,shape:'arrowUp'}))
  ].sort((a,b)=>a.time<b.time?-1:1));
  s1.createPriceLine({price:D.campaign.high.value,color:'#5D677B',lineWidth:1,lineStyle:2,axisLabelVisible:true,title:'前高'});
  c1.subscribeClick(p=>{ if(!p||!p.time) return; const r=D.reviews.find(r=>r.date===timeStr(p.time)); if(r) location.href=reviewUrl(r); });
  const yiF={type:'custom',formatter:v=>(v/1e5).toFixed(0)+' 億'};
  const h2=c2.addHistogramSeries({priceFormat:yiF});
  h2.setData(R.filter(r=>r.bp!=null).map(r=>{ const t=thr.get(r.date); return {time:r.date,value:r.bp,color:t&&r.bp>=t?PURPLE:'rgba(17,17,17,.28)'}; }));
  const l2=c2.addLineSeries({color:UP,lineStyle:2,lineWidth:1,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false,priceFormat:yiF});
  l2.setData(R.filter(r=>thr.has(r.date)).map(r=>({time:r.date,value:thr.get(r.date)})));
  const h3=c3.addHistogramSeries({priceScaleId:'mx',priceFormat:{type:'volume'},color:'rgba(214,40,40,.30)',lastValueVisible:false,priceLineVisible:false});
  c3.priceScale('mx').applyOptions({scaleMargins:{top:0.15,bottom:0}});
  h3.setData(R.filter(r=>r.mxLong!=null).map(r=>({time:r.date,value:r.mxLong})));
  const l3=c3.addLineSeries({color:'#F59E0B',lineWidth:2,priceFormat:{type:'custom',formatter:v=>v.toFixed(0)+'%'}});
  l3.setData(R.filter(r=>r.rtLongPct!=null).map(r=>({time:r.date,value:r.rtLongPct})));

  const leg=$('#dcLeg');
  const show=t=>{ const r=(t&&byDate.get(t))||R[R.length-1], th=thr.get(r.date), red=r.bp!=null&&th&&r.bp>=th;
    leg.innerHTML=`<b>${ymd(r.date)}</b> 加權 <b class="num ${cls(r.chg)}">${fmt(r.idx)}</b> <span class="num ${cls(r.chg)}">${r.pct==null?'':sign(r.pct)+r.pct.toFixed(2)+'%'}</span>`+
      `<span class="sep">｜</span>BP <b class="num"${red?' style="color:#C084FC"':''}>${yi(r.bp)}</b> <span class="dim">紅燈 ${yi(th)}</span>`+
      `<span class="sep">｜</span>微台多單 <b class="num">${n0(r.mxLong)}</b> <span class="dim">百分位 ${r.rtLongPct==null?'—':r.rtLongPct.toFixed(0)+'%'}</span>`+
      (isStrong(r)?'<span class="sep">｜</span><span class="up">強烈落底</span>':''); };
  show(null);
  [c1,c2,c3].forEach(c=>c.subscribeCrosshairMove(p=>show(p&&p.time?timeStr(p.time):null)));

  const sync=syncCharts([c1,c2,c3]), lastD=R[R.length-1].date;
  const apply=()=>{ const days=DASH_RANGES.find(x=>x[0]===cur)[1];
    const from=days?new Date((dayNumOf(lastD)-days)*864e5).toISOString().slice(0,10):R[0].date; sync.set(from,lastD); };
  host.querySelectorAll('.dc-rng button').forEach(b=>b.onclick=()=>{ cur=b.dataset.r; host.querySelectorAll('.dc-rng button').forEach(x=>x.classList.toggle('on',x===b)); apply(); });
  apply();
  // 圖表建立當下常量不到寬度，setVisibleRange 會失效：量到寬度後再套用一次
  const ro=new ResizeObserver(es=>{ if(es[0].contentRect.width>0){ ro.disconnect(); requestAnimationFrame(apply); } }); ro.observe($('#dc1'));
}
function dashNotes(d,el){
  const N=d.rows.filter(r=>r.note).reverse().slice(0,15);
  el.innerHTML=`<div class="dp-h"><span>每日短評</span><a href="home.html#notesSec">看全部與判斷回測 →</a></div><div class="dp-b">${N.length?N.map(r=>{ const {dir,label,text}=noteTag(r.note);
    return `<div class="dn-item"><div class="dn-d"><b>${md(r.date)}</b><span>${weekday(r.date)}</span><span class="num ${cls(r.chg)}">${fmt(r.idx,0)}　${r.pct==null?'—':sign(r.pct)+r.pct.toFixed(2)+'%'}</span></div>
      <p>${dir?`<span class="ntag ntag-${dir==='多'?'up':dir==='空'?'down':'flat'}">${escTxt(label)}</span>`:''}${escTxt(text)}</p></div>`; }).join(''):'<p class="dim">還沒有短評</p>'}</div>`;
}
function dashTable(d,el){
  const R=d.rows.slice(-10).reverse();
  const sigTxt=r=>{ if(isStrong(r)) return '<span class="pill r">強烈落底</span>'; const g=[r.g1,r.g2].filter(Boolean).sort((a,b)=>b.n-a.n)[0];
    return g&&g.n?`<span title="${g.items.join('、')}">${g.n}｜${g.items.join('、')}</span>`:'<span class="dim">—</span>'; };
  el.innerHTML=`<div class="dp-h"><span>每日籌碼 <em>近 10 個交易日</em></span><a href="chips.html">完整明細與走勢 →</a></div><div class="dp-b dp-flush"><table class="t dash-t"><thead><tr>
      <th>日期</th><th class="r">加權</th><th class="r">漲跌%</th><th class="r">外資現貨(億)</th><th class="r">期貨相對結算</th><th class="r">較前日</th><th class="r">BP(億)</th><th class="r">微台多</th><th class="r">微台空</th><th>落底訊號</th></tr></thead><tbody>
    ${R.map(r=>`<tr${isStrong(r)?' class="sig"':''}><td class="num">${md(r.date)}</td><td class="r num">${n2(r.idx)}</td><td class="r num ${cls(r.pct)}">${r.pct==null?'—':sign(r.pct)+r.pct.toFixed(2)+'%'}</td>
      <td class="r num">${r.fiSpot==null?'—':`<span class="${cls(r.fiSpot)}">${sign(r.fiSpot)}${n2(r.fiSpot)}</span>`}</td><td class="r num">${sgn0(r.fiRel)}</td><td class="r num">${sgn0(r.fiDelta)}</td>
      <td class="r num">${r.bp==null?'—':(r.bp/1e5).toFixed(1)}</td><td class="r num">${n0(r.mxLong)}</td><td class="r num">${n0(r.mxShort)}</td><td class="dash-sig">${sigTxt(r)}</td></tr>`).join('')}
    </tbody></table></div>`;
}
function dashMargin(el){
  const head=`<div class="dp-h"><span>信用交易</span><a href="chips.html#credit">看信用交易 →</a></div>`;
  el.innerHTML=head+'<div class="dp-b"><p class="dim">讀取信用交易試算表中…</p></div>';
  loadMargin().then(M=>{
    const R=M.ratio, r=R[R.length-1], rp=R[R.length-2], C=M.credit, c=C[C.length-1];
    const v=(x,u,d=0)=>x==null?'—':`<span class="${cls(x)}">${sign(x)}${fmt(x,d)}</span> ${u}`;
    const row=(k,val,sub='')=>`<span>${k}</span><b class="num">${val}</b><em>${sub}</em>`;
    const etf=Object.keys(M.etfs).map(code=>{ const e=c.etf[code]; if(!e) return '';
      const st=streaks(C.map(x=>x.etf[code]?x.etf[code].loanChg:0)); return row(`${code} 融資`,v(e.loanChg,'張'),streakTxt(st[st.length-1])); }).join('');
    el.innerHTML=head+`<div class="dp-b"><div class="dm">
      ${r?row(`維持率（${md(r[0])}）`,r[1].toFixed(2)+'%',rp?`較前日 ${sign(r[1]-rp[1])}${(r[1]-rp[1]).toFixed(2)}`:''):''}
      ${row(`上市資增減（${md(c.d)}）`,v(c.twse.loanChg,'億',2))}
      ${row('上市券增減',v(c.twse.shortChg,'張'))}
      ${c.tpex?row('上櫃資增減',v(c.tpex.loanChg,'億',2))+row('上櫃券增減',v(c.tpex.shortChg,'張')):row('上櫃','<span class="dim">尚未公布</span>')}
      ${etf}</div></div>`;
  }).catch(()=>{ el.innerHTML=head+'<div class="dp-b"><p class="dim">暫時讀不到信用交易試算表，請稍後再試。</p></div>'; });
}
function renderDash(){
  nav('dash');
  const S=window.MTXSheet, main=$('#main');
  S.load().then(d=>{
    const lights=dashLights(d), L=lights.last;
    main.innerHTML=`<p class="dash-warn">儀表板是電腦版設計（視窗寬 1100px 以上）；手機請看<a href="index.html">主頁</a>與<a href="chips.html">每日籌碼</a>。</p>
      ${unfilledNote(d)}
      <section class="dash-kpis">${dashKpis(d,lights)}</section>
      <section class="dp dp-main" id="dpChart"></section>
      <div class="dp-side">
        <section class="dp" id="dpLights"><div class="dp-h"><span>今日燈號 <em>${ymd(L.date)}・點一下看歷史回測</em></span><a href="signals.html">訊號回測 →</a></div>
          <div class="dp-b">${DASH_LIGHTS.map(([g,list])=>`<div class="dl-grp"><span>${g}</span>${list.map(([id,name])=>dashLightTile(id,name,lights.out[id],L)).join('')}</div>`).join('')}</div></section>
        <section class="dp" id="dpNotes"></section>
      </div>
      <section class="dp" id="dpTable"></section>
      <section class="dp" id="dpMargin"></section>`;
    dashCharts(d,$('#dpChart'));
    dashNotes(d,$('#dpNotes'));
    dashTable(d,$('#dpTable'));
    dashMargin($('#dpMargin'));
  }).catch(e=>{ main.innerHTML=`<p class="loading">暫時讀不到每日籌碼試算表（${escTxt(e.message)}），請稍後重新整理。</p>`; });
}

if(page==='dash') renderDash();
// 儀表板v2（assets/dash2.js）共用的工具：同一套格式、圖表、燈號判斷，不另外寫一套
window.MTXUI = { D, fmt, cls, sign, md, ymd, weekday, dayNumOf, timeStr, escTxt, n0, n2, yi, UP, DN, PURPLE, SIG_COLOR,
  baseChart, syncCharts, chartTheme, noteTag, isStrong, posLev, unfilledNote, dashLights, loadMargin, streaks, streakTxt, reviewUrl, actTxt, levTxt, onQuote };
if(page==='home'){ renderHome(); glossary(document.querySelector('main')); }
if(page==='review'){ renderReview(document.body.dataset.id); highlightHits($('#main')); glossary($('#main')); }
if(page==='chips') renderChips();
if(page==='topics'){ renderTopics(); }
if(page==='signals') renderSignals();
/* 切回分頁時試算表有更新：這幾頁直接重新載入，並回到原本的捲動位置；儀表板v2 在 dash2.js 自己重畫。
   復盤頁內容是當週的紀錄，不重新載入，避免看到一半跳動 */
if(window.MTXSheet&&['home','chips','signals','dash'].includes(page)){
  const KEY='mtx-scroll';
  MTXSheet.watch(()=>{ try{ sessionStorage.setItem(KEY,JSON.stringify({p:location.pathname,y:window.scrollY})); }catch(e){} location.reload(); });
  let back=null; try{ back=JSON.parse(sessionStorage.getItem(KEY)||'null'); sessionStorage.removeItem(KEY); }catch(e){}
  if(back&&back.p===location.pathname&&back.y>0) MTXSheet.load().catch(()=>{}).then(()=>setTimeout(()=>window.scrollTo({top:back.y,behavior:'instant'}),400));
}
})();
