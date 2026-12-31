/* =====================================================================
   每日籌碼資料：直接讀取 Google 試算表（需「知道連結的人可檢視」）
   - 工作表1：大盤、外資期貨、散戶、落底訊號
   - Sheet1 ：外資選擇權 BC / SC / BP / SP 金額
   欄位以「欄名」對應，新增欄位不影響；改名或刪除欄位會讀不到該項。
   ===================================================================== */
window.MTXSheet = (function(){
  'use strict';
  const ID = '1J-vhV9ahpiZejIJ0pz565KBiptDfxJX3';
  const url = sheet => `https://docs.google.com/spreadsheets/d/${ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheet)}`;
  const CACHE_KEY = 'mtx-sheet-v9', CACHE_MS = 10*60*1000;
  // 只抓最近 10 列（約 7 KB，完整資料約 1.2 MB）：切回分頁時用來判斷試算表有沒有更新
  const RECENT = '&tq='+encodeURIComponent('select * order by A desc limit 10');
  const recent = urls => Promise.all(urls.map(u=>fetch(u+RECENT,{cache:'no-store'}).then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.text(); }))).then(a=>a.join('\n'));

  // 欄名（去掉空白後比對：先完全相同，再比對結尾）
  const MAIN = {
    settle:'結算日', idx:'加權指數', chg:'加權指數漲跌', pct:'加權指數漲跌幅(%)', vol:'加權指數成交量(億)',
    fiSpot:'外資現貨買賣超', fiOI:'外資(大小台)期貨未平倉', fiRel:'外資期貨未平倉與結算比', fiDelta:'外資期貨未平倉與前日增減',
    rtLong:'散戶看多', rtShort:'散戶看空', rtLongPct:'多單持倉占比百分位', rtShortPct:'空單持倉占比百分位',
    mxLong:'微台看多', mxShort:'微台看空',
    mtLong:'小台看多', mtShort:'小台看空',   // 只有小台（AK／AL 欄「散戶 小台看多／看空」）；小+微＝小台＋微台÷5，訊號回測「條件拆解」用
    sigSPQty:'外資SP口數', sigSPAmt:'金額', sigMicro:'微台', sigBoth:'小+微', sig3:'連續三天期貨逆增',
    bcRel:'外資(BC)OP未平倉金額與結算比', bpRel:'外資(BP)OP未平倉金額與結算比',   // BC紫爆／BP紫爆用（結算日歸零，代表上次結算以來的累積）
    note:'每日短評'
  };
  const TEXT = ['note'];   // 文字欄，不轉數字
  // 單位備註：選擇權金額欄為千元（換億 ÷1e5）；「融資金額(仟元)」欄名有誤，數值其實是億
  const OPT = { bc:'外資BC金額', sc:'外資SC金額', bp:'外資BP金額', sp:'外資SP金額', bcsc:'外資BC/SC增幅比例', bpsp:'外資BP/SP增幅比例',
    bpQty:'外資BP口數', spQty:'外資SP口數' };
  const FLAGS = ['sigSPQty','sigSPAmt','sigMicro','sigBoth','sig3'];

  function parseCSV(t){
    const rows=[]; let row=[], f='', q=false;
    for(let i=0;i<t.length;i++){ const c=t[i];
      if(q){ if(c==='"'){ if(t[i+1]==='"'){ f+='"'; i++; } else q=false; } else f+=c; }
      else if(c==='"') q=true;
      else if(c===','){ row.push(f); f=''; }
      else if(c==='\n'){ row.push(f.replace(/\r$/,'')); rows.push(row); row=[]; f=''; }
      else f+=c;
    }
    if(f||row.length){ row.push(f); rows.push(row); }
    return rows;
  }
  const norm = s => String(s||'').replace(/\s+/g,'');
  function colMap(header, spec){
    const H=header.map(norm), out={};
    for(const [k,name] of Object.entries(spec)){
      const n=norm(name); let i=H.indexOf(n);
      if(i<0) i=H.findIndex(h=>h.endsWith(n));
      out[k]=i;
    }
    return out;
  }
  // 試算表的儲存格若是會計格式，負數會輸出成「(1079.63)」：括號一律當成負號（例如「加權指數漲跌」欄 2026/11 起改成會計格式）
  const num = v => { if(v==null) return null; let s=String(v).replace(/[\s,]/g,''); if(s===''||s==='-') return null;
    const neg=/^\(.*\)$/.test(s); if(neg) s=s.slice(1,-1);
    const p=s.endsWith('%'); const n=parseFloat(p?s.slice(0,-1):s); return isFinite(n)?(neg?-n:n):null; };
  const date = v => { const m=String(v||'').trim().match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/); return m?`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`:null; };
  const flag = v => { const s=String(v||'').trim(); return s==='' ? null : s; };

  /* 落底訊號（網站自行計算）：只在當日收跌時判斷，與前一個交易日比較
     共同兩項：1. 外資期貨未平倉較前日增加 → 期貨逆增
               2. SP 增幅（今日－前日）大於 BP 增幅，且 BP 也增加：口數、金額分別比較 → SP（口數／金額）、SP（口數）或 SP（金額）
     第一組（微台，AO／AP 欄）：微台多單減少、微台加空
     第二組（小+微，AS／AT 欄「散戶看多／看空」）：小+微多單減少、小+微加空
     每組回傳 {n: 滿足項數, items: [顯示文字]}；四項全滿足＝強烈落底 */
  function dropSignals(r,p){
    if(!p||r.chg==null||r.chg>=0) return null;
    const up=(a,b)=>a!=null&&b!=null&&a>b, inc=k=>r[k]!=null&&p[k]!=null?r[k]-p[k]:null;
    const common=[];
    if(up(r.fiOI,p.fiOI)) common.push('期貨逆增');
    // 「增幅」＝兩者都較前日增加：SP 增幅 > BP 增幅 > 0（與試算表 AZ／BA 欄 2019 年以來逐日一致）
    const spUp=(s,b)=>{ const ds=inc(s), db=inc(b); return ds!=null&&db!=null&&db>0&&ds>db; };
    const q=spUp('spQty','bpQty'), a=spUp('sp','bp');
    if(q||a) common.push(q&&a?'SP（口數／金額）':q?'SP（口數）':'SP（金額）');
    const grp=(lk,sk,name)=>{ const items=common.slice();
      if(up(p[lk],r[lk])) items.push(name+'多單減少');
      if(up(r[sk],p[sk])) items.push(name+'加空');
      return {n:items.length, items}; };
    // 第三組（只有小台）不顯示在每日籌碼、也不算強烈落底，只給訊號回測「條件拆解」比較用；小台欄空白時為 null
    const g3=r.mtLong!=null&&p.mtLong!=null?grp('mtLong','mtShort','小台'):null;
    return [grp('mxLong','mxShort','微台'), grp('rtLong','rtShort','小+微'), g3];
  }

  /* 最新一天還沒填的欄位：空白，或和前一個交易日完全相同（新增一列時往下複製、還沒改成當天的數字）。
     整組（含用公式算出來的欄位）清成空白，各頁就會顯示最近一個有資料的日子並標「尚未填入」，不會把前一天的數字當成今天的。
     只看最新一天：歷史上真的有相同的日子（例如 2018 年以前的週六補班日沒有法人資料） */
  const GROUPS = [
    {k:'opt', n:'外資選擇權', key:['bp','bc','sp'], all:['bc','sc','bp','sp','bcsc','bpsp','bpQty','spQty','bcRel','bpRel']},
    {k:'fut', n:'外資期貨', key:['fiOI'], all:['fiOI','fiRel','fiDelta']},
    {k:'retail', n:'散戶多空', key:['mxLong','mxShort'], all:['mxLong','mxShort','rtLong','rtShort','mtLong','mtShort','rtLongPct','rtShortPct']},
    {k:'spot', n:'外資現貨', key:['fiSpot'], all:['fiSpot']},
    {k:'vol', n:'成交金額', key:['vol'], all:['vol']}
  ];
  function blankUnfilled(rows){
    const r=rows[rows.length-1], p=rows[rows.length-2], out=[]; if(!r||!p) return out;
    GROUPS.forEach(g=>{
      const blank=g.key.every(k=>r[k]==null), same=!blank&&g.key.every(k=>r[k]!=null&&r[k]===p[k]);
      if(!blank&&!same) return;
      g.all.forEach(k=>{ r[k]=null; }); out.push({k:g.k,n:g.n,same});
    });
    return out;
  }

  function build(mainCSV, optCSV){
    const A=parseCSV(mainCSV), B=parseCSV(optCSV);
    const ca=colMap(A[0],MAIN), cb=colMap(B[0],OPT);
    const opt=new Map();
    for(const r of B.slice(1)){ const d=date(r[0]); if(!d) continue; const o={}; for(const k in cb) o[k]=cb[k]<0?null:num(r[cb[k]]); opt.set(d,o); }
    const rows=[];
    for(const r of A.slice(1)){ const d=date(r[0]); if(!d) continue;
      const o={date:d};
      for(const k in ca){ const i=ca[k]; o[k]= i<0?null : FLAGS.includes(k)||TEXT.includes(k)?flag(r[i]) : num(r[i]); }
      if(o.idx==null) continue;
      Object.assign(o, opt.get(d)||{});
      rows.push(o);
    }
    // 資料檢查：日期重複、沒有排序、2019 年後的週末日期（2012～2018 的週六是補班日，不算錯）
    const warnings=[];
    for(let i=1;i<rows.length;i++){
      if(rows[i].date===rows[i-1].date) warnings.push(`日期重複：${rows[i].date}`);
      else if(rows[i].date<rows[i-1].date) warnings.push(`日期沒有排序：${rows[i-1].date} 之後是 ${rows[i].date}`);
    }
    rows.sort((a,b)=>a.date<b.date?-1:1);
    rows.forEach(r=>{ const wd=new Date(r.date+'T00:00:00Z').getUTCDay(); if(r.date>='2019-01-01'&&(wd===0||wd===6)) warnings.push(`週末日期（可能打錯）：${r.date}`); });
    const unfilled=blankUnfilled(rows), noOpt=unfilled.some(u=>u.k==='opt')?rows[rows.length-1].date:null;
    // Sheet1 的外資 BP 金額序列（BP 紅燈逐日排名用，只取有數值的日子；最新一天還沒填就不算）
    const bpSeries=[...opt.entries()].filter(([t,o])=>o.bp!=null&&t!==noOpt).map(([date,o])=>({date,bp:o.bp})).sort((a,b)=>a.date<b.date?-1:1);
    const missing=[...Object.entries(ca),...Object.entries(cb)].filter(([,i])=>i<0).map(([k])=>MAIN[k]||OPT[k]);
    return {rows, bpSeries, warnings, missing, unfilled, fetchedAt:Date.now()};
  }

  // 落底訊號在讀取後才計算（不存進快取），改規則不會被舊快取卡住
  const withSignals = d => { d.rows.forEach((r,i)=>{ const g=dropSignals(r,d.rows[i-1]); r.g1=g&&g[0]; r.g2=g&&g[1]; r.g3=g&&g[2]; }); return d; };
  let pending=null, seen=null, seenM=null;   // seen／seenM：目前畫面上的資料對應的「最近 10 列」（每日籌碼／信用交易）
  const DAILY = [url('工作表1'), url('Sheet1')];
  // 手動重新整理就不用暫存（換頁才用），改完試算表按重新整理一定讀到最新的
  const reloaded = () => { try{ return performance.getEntriesByType('navigation')[0].type==='reload'; }catch(e){ return false; } };
  function load(){
    if(pending) return pending;
    try{ const c=JSON.parse(sessionStorage.getItem(CACHE_KEY)||'null'); if(c&&!reloaded()&&Date.now()-c.fetchedAt<CACHE_MS){ seen=c.seen||null; return pending=Promise.resolve(withSignals(c)); } }catch(e){}
    const rec=recent(DAILY).catch(()=>null);
    pending = Promise.all(DAILY.map(u=>fetch(u)))
      .then(rs=>{ rs.forEach(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); }); return Promise.all(rs.map(r=>r.text())); })
      .then(([a,b])=>{ if(/^\s*</.test(a)) throw new Error('試算表無法公開讀取'); const d=build(a,b); if(!d.rows.length) throw new Error('沒有讀到資料');
        const save=()=>{ try{ sessionStorage.setItem(CACHE_KEY, JSON.stringify(d)); }catch(e){} }; save();
        rec.then(t=>{ d.seen=seen=t; save(); });   // 不等它，先顯示畫面
        return withSignals(d); })
      .catch(e=>{ pending=null; throw e; });
    return pending;
  }

  /* 給籌碼小圖用：轉成和 data.js 的 chips 相同的格式 */
  function asChips(d){
    const R=d.rows, T=bpRedLine(d.bpSeries||[]); let j=-1;
    // 每列日期對應當天以前最近一筆的紅燈門檻
    const thr=R.map(r=>{ while(j+1<T.length&&T[j+1].date<=r.date) j++; return j<0?null:T[j].thr; });
    // 散戶多單＝微台（AO 欄）；持倉百分位（試算表「多單／空單持倉占比百分位」）也是微台
    return { dates:R.map(r=>r.date), fiOI:R.map(r=>r.fiRel), fiBP:R.map(r=>r.bp??null), fiBPThr:thr, rtLong:R.map(r=>r.mxLong), rtPct:R.map(r=>r.rtLongPct), micro:true };
  }
  /* BP紅燈（歷史前 2%）逐日門檻：當天以前（含當天）所有 BP 由大到小第 k 大，k＝max(1, floor(筆數×2%))；與 backtest.js 相同
     回傳 [{date, bp, thr}]，依日期排序 */
  function bpRedLine(S){
    const sorted=[];
    return S.map((s,t)=>{
      const v=s.bp; let a=0,b=sorted.length; while(a<b){ const m=(a+b)>>1; if(sorted[m]>v) a=m+1; else b=m; } sorted.splice(a,0,v);
      return {date:s.date, bp:v, thr:sorted[Math.max(1,Math.floor((t+1)*0.02))-1]};
    });
  }
  /* BP紅燈亮燈首日：BP ≥ 當天門檻（2012 起），距離上一個亮燈日滿 10 個交易日才算新的一次；與 backtest.js 相同 */
  function bpRedDays(S){
    const out=[]; let last=-1e9;
    bpRedLine(S).forEach((x,t)=>{ if(x.date<'2012-01-01'||x.bp<x.thr) return; if(t-last>=10) out.push(x.date); last=t; });
    return out;
  }
  /* ---------------------------------------------------------------
     信用交易試算表（另一份；Apps Script 每天自動更新，程式在 scripts/margin-sheet.gs）
     回傳與舊 data/margin.json 相同的結構：{updated, ratio:[[日期,維持率,融資餘額扣除ETF]], credit:[{d,twse,tpex,etf}], etfs}
     「維持率」玩股網擋國外連線，由人工每天填；「融資餘額扣除ETF」可能空白（null）。
     --------------------------------------------------------------- */
  const MARGIN_ID = '10ZWlFv1Yg5M1-1SWKuZ441YFYjxZ56K64x1XlUn7LCE';
  const ETF_NAMES = { '00685L':'群益臺灣加權正2', '00631L':'元大台灣50正2' };
  const MARGIN_URL=`https://docs.google.com/spreadsheets/d/${MARGIN_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('信用交易')}`;
  let marginPending=null;
  function loadMargin(){
    if(marginPending) return marginPending;
    const u=MARGIN_URL; recent([u]).then(t=>{ seenM=t; }).catch(()=>{});
    return marginPending=fetch(u,{cache:'no-cache'}).then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.text(); }).then(t=>{
      const [head,...rows]=parseCSV(t), H=head.map(norm), at=n=>H.indexOf(norm(n));
      const v=(r,n)=>{ const i=at(n); if(i<0) return null; const s=String(r[i]||'').replace(/,/g,'').trim(); return s===''?null:/^\(.*\)$/.test(s)?-s.slice(1,-1):+s; };   // 括號＝負數（會計格式）
      const grp=(r,p,u1,u2)=>{ const o={loan:v(r,p+'融資'+u1),loanChg:v(r,p+'資增減'+u1),short:v(r,p+'融券'+u2),shortChg:v(r,p+'券增減'+u2)}; return o.loan==null?null:o; };
      const codes=head.map(h=>(norm(h).match(/^(\w+)融資\(張\)$/)||[])[1]).filter(Boolean);
      const ratio=[], credit=[], seenR={}, seenC={};   // 同一天出現兩列（手動插列）只算一次，空白的部分用另一列補
      rows.forEach(r=>{ const d=String(r[0]||'').trim(); if(!/^\d{4}-\d\d-\d\d$/.test(d)) return;
        const rt=v(r,'維持率(%)'); if(rt!=null&&!seenR[d]){ seenR[d]=1; ratio.push([d,rt,v(r,'融資餘額扣除ETF(億)')]); }
        const etf={}; codes.forEach(c=>{ const e=grp(r,c,'(張)','(張)'); if(e) etf[c]=e; });
        const tw=grp(r,'上市','(億)','(張)'), tp=grp(r,'上櫃','(億)','(張)'); if(!tw) return;
        const o=seenC[d]; if(o){ if(!o.tpex) o.tpex=tp; codes.forEach(c=>{ if(!o.etf[c]&&etf[c]) o.etf[c]=etf[c]; }); return; }
        credit.push(seenC[d]={d,twse:tw,tpex:tp,etf});
      });
      ratio.sort((a,b)=>a[0]<b[0]?-1:1); credit.sort((a,b)=>a.d<b.d?-1:1);
      const etfs={}; codes.forEach(c=>etfs[c]=ETF_NAMES[c]||'');
      const last=credit.length?credit[credit.length-1].d:'';
      return {updated:last.replace(/-/g,'/'), ratio, credit, etfs};
    }).catch(e=>{ marginPending=null; throw e; });
  }
  /* 切回分頁（或從別的視窗切回瀏覽器）時檢查試算表有沒有更新；有更新就清掉暫存並呼叫 onChange，由各頁重新 load()。
     先比對最近 10 列，沒有變就不下載完整資料；30 秒內不重複檢查。離線或讀取失敗就維持原本的畫面，下次切回來再試 */
  let checking=false, lastCheck=0;
  async function changed(){
    if(checking||!pending||Date.now()-lastCheck<30*1000) return false;
    checking=true; lastCheck=Date.now();
    try{
      const [a,b]=await Promise.all([recent(DAILY), marginPending?recent([MARGIN_URL]):null]);
      const day=a!==seen, mar=b!=null&&b!==seenM;
      if(day){ pending=null; try{ sessionStorage.removeItem(CACHE_KEY); }catch(e){} }
      if(mar) marginPending=null;
      return day||mar;
    }catch(e){ return false; }
    finally{ checking=false; }
  }
  function watch(onChange){
    lastCheck=Date.now();
    const go=()=>{ if(document.visibilityState==='visible') changed().then(c=>{ if(c) onChange(); }); };
    document.addEventListener('visibilitychange',go);
    window.addEventListener('focus',go);
    window.addEventListener('pageshow',e=>{ if(e.persisted) go(); });   // 手機「上一頁」回到保留的畫面
  }
  return { load, watch, asChips, bpRedLine, bpRedDays, loadMargin, sheetUrl:`https://docs.google.com/spreadsheets/d/${ID}/edit`,
           marginSheetUrl:`https://docs.google.com/spreadsheets/d/${MARGIN_ID}/edit` };
})();
