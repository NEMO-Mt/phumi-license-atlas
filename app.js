const $=s=>document.querySelector(s);
const content=$('#content');
const pages={overview:['ภาพรวมทะเบียนใบอนุญาต','ติดตามใบอนุญาต ตำแหน่งร้าน และอุบัติเหตุในพื้นที่เดียวกัน'],map:['แผนที่วิเคราะห์พื้นที่','เปรียบเทียบตำแหน่งร้านและเหตุที่เกิดขึ้นภายในพื้นที่เดียวกัน'],registry:['ทะเบียนร้านและใบอนุญาต','ค้นหาร้าน ตรวจวันมีผล และดูประวัติใบอนุญาต'],import:['นำเข้าข้อมูล','ตรวจหัวตารางและตัวอย่างรายการก่อนนำไปคำนวณรายงาน']};
const paths={file:'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h5',shop:'M3 10l2-6h14l2 6 M4 10h16v3H4z M6 13v7h12v-7 M10 20v-5h4v5',pin:'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z M14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',event:'M12 3l10 17H2z M12 9v5 M12 17v.1',upload:'M12 16V3 M7 8l5-5 5 5 M4 15v5h16v-5',print:'M7 8V3h10v5 M6 17H3V9h18v8h-3 M7 14h10v7H7z'};
function icon(name){return '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>'}
const page=()=>location.hash==='#villages'?'map':Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):'overview';
function option(val,label,selected){return '<option value="'+esc(val)+'"'+(selected?' selected':'')+'>'+esc(label)+'</option>'}
function fillFilters(){
  $('#year').innerHTML=years().map(y=>option(y,y+543,y===state.year)).join('');
  $('#month').innerHTML=option(0,'ทั้งปี',!state.month)+LONG_MONTHS.map((m,i)=>option(i+1,m,state.month===i+1)).join('');
  const areas=[...new Set([...db.licenses,...db.events].map(r=>r.area))].sort((a,b)=>a.localeCompare(b,'th'));
  const types=[...new Set([...db.licenses,...(db.surveys||[])].map(shopTypeOf))].sort((a,b)=>a.localeCompare(b,'th'));
  $('#shopType').innerHTML=option('','ทุกประเภท',!state.shopType)+types.map(t=>option(t,t,t===state.shopType)).join('');
  $('#area').innerHTML=option('','ทุกตำบล',!state.area)+areas.map(a=>option(a,a,state.area===a)).join('');
}
function drawContours(){
  const canvas=$('#contours'),w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  const c=setupCanvas(canvas,w,h);c.lineWidth=1;
  for(let k=1;k<=46;k++){
    c.beginPath();for(let j=0;j<=180;j++){
      const a=j*Math.PI/90,r=k*5.9*(1+.13*Math.sin(a*3+.65)+.10*Math.cos(a*5+.3)+.04*Math.sin(a*8));
      const x=w*.76+Math.cos(a)*r*1.47,y=h*.49+Math.sin(a)*r*.68;
      if(j)c.lineTo(x,y);else c.moveTo(x,y);
    }
    c.strokeStyle=k%5===0?'rgba(192,225,154,.4)':'rgba(169,209,150,.22)';c.stroke();
  }
  const fade=c.createLinearGradient(0,0,w,0);fade.addColorStop(0,'#103f37');fade.addColorStop(.29,'#103f37');fade.addColorStop(.62,'rgba(16,63,55,.04)');c.fillStyle=fade;c.fillRect(0,0,w,h);
}
function setupCanvas(canvas,w,h){const d=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);const c=canvas.getContext('2d');c.scale(d,d);return c}
function metric(name,n,unit,caption,ic,action){
  return '<button data-action="'+action+'" class="card metric"><span class="name">'+name+'</span><span class="sig '+(ic==='event'?'warm':'')+'">'+icon(ic)+'</span><span class="n">'+(n===null?'—':fmt(n))+'<small>'+unit+'</small></span><span class="caption">'+esc(caption)+'</span></button>';
}
function mapFrame(){
  const shopLegend=state.mode==='density'
    ? '<b>จำนวนร้านต่อช่อง 500 × 500 ม.</b>'+shopDensityScale.map(band=>'<span><i style="border-radius:2px;background:'+band.color+'"></i>'+band.label+'</span>').join('')
    : '<span><i></i>'+(state.mode==='villages'?'สีพื้นที่ตามจำนวนร้าน':'ร้านที่มีผล')+'</span>';
  return '<div class="mapstage geographic"><div id="googleBase"></div><canvas id="mapCanvas" role="img" aria-label="ผังพิกัดร้านและอุบัติเหตุที่มีพิกัดตามตัวกรอง"></canvas><span class="maptag">กริดพิกัด 500 × 500 ม.</span><span class="north">↑ N</span></div><div class="mapfoot" '+(streetViewOnly?'hidden':'')+'><div class="legend">'+shopLegend+(state.overlay&&db.hasEvents?accidentLegend():'')+'</div><small class="muted">WGS 84</small></div>';
}
let gridDetails=new Map(), mapPick=null, markerPositions=[];
function gridCellAt(x,y){return Math.floor(x/500)+','+Math.floor(y/500)}
function projectedPoint(p){
  const rad=Math.PI/180,earth=6371008.8,parallel=Math.cos(16*rad);
  return {x:p.lon*earth*rad*parallel,y:earth*Math.sin(p.lat*rad)/parallel};
}
function paintMap(){
  const canvas=$('#mapCanvas');if(!canvas)return;
  const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  const c=setupCanvas(canvas,w,h),r=report(),points=[...r.mapped.map(l=>({...l,kind:'shop'})),...(state.overlay?r.events.filter(hasCoords).map(e=>({...e,kind:'event'})):[])];
  c.fillStyle='#eef3e9';c.fillRect(0,0,w,h);gridDetails=new Map();mapPick=null;markerPositions=[];
  if(!points.length){c.fillStyle='#486657';c.textAlign='center';c.fillText('ไม่มีพิกัดสำหรับตัวกรองนี้',w/2,h/2);return}
  const rad=Math.PI/180,earth=6371008.8,parallel=Math.cos(16*rad),mLon=earth*rad*parallel;
  let xMin=Infinity,xMax=-Infinity,yMin=Infinity,yMax=-Infinity;
  for(const p of points){Object.assign(p,projectedPoint(p));xMin=Math.min(xMin,p.x);xMax=Math.max(xMax,p.x);yMin=Math.min(yMin,p.y);yMax=Math.max(yMax,p.y);
    const id=gridCellAt(p.x,p.y);if(!gridDetails.has(id))gridDetails.set(id,{shops:[],events:[]});gridDetails.get(id)[p.kind==='shop'?'shops':'events'].push(p)}
  const scale=Math.min((w-40)/Math.max(1100,xMax-xMin),(h-70)/Math.max(1100,yMax-yMin)),cx=(xMin+xMax)/2,cy=(yMin+yMax)/2;
  const X=v=>(v-cx)*scale+w/2,Y=v=>(cy-v)*scale+h/2;
  const left=cx-w/(2*scale),bottom=cy-h/(2*scale),right=cx+w/(2*scale),top=cy+h/(2*scale);
  const jump=500*Math.max(1,Math.ceil(13/(500*scale)));
  c.strokeStyle='#d1ddce';c.lineWidth=.7;c.beginPath();
  for(let v=Math.ceil(left/jump)*jump;v<right;v+=jump){c.moveTo(X(v),0);c.lineTo(X(v),h)}
  for(let v=Math.ceil(bottom/jump)*jump;v<top;v+=jump){c.moveTo(0,Y(v));c.lineTo(w,Y(v))}c.stroke();
  for(const [key,g] of gridDetails){const [gx,gy]=key.split(',').map(Number),x=X(gx*500),y=Y((gy+1)*500),s=500*scale;
    if(state.mode==='density'&&g.shops.length){c.fillStyle=shopDensityColor(g.shops.length);c.fillRect(x,y,Math.max(1,s),Math.max(1,s))}
    if(key===state.selection){c.strokeStyle='#182e25';c.lineWidth=2;c.strokeRect(x,y,s,s)}
  }
  for(const p of points){const x=X(p.x),y=Y(p.y);if(p.kind==='shop'&&state.mode==='density')continue;
    markerPositions.push({x,y,record:p});
    c.beginPath();if(p.kind==='shop'){c.arc(x,y,3.1,0,Math.PI*2);c.fillStyle='rgba(14,115,84,.8)'}else{c.moveTo(x,y-5);c.lineTo(x+5,y);c.lineTo(x,y+5);c.lineTo(x-5,y);c.closePath();c.fillStyle=accidentLevel(p).color}c.fill();c.lineWidth=.7;c.strokeStyle='white';c.stroke()}
  c.font='12px Tahoma';c.fillStyle='#375747';c.fillText((left/mLon).toFixed(3)+'° E',9,h-9);c.textAlign='right';c.fillText((Math.asin(Math.max(-1,Math.min(1,top*parallel/earth)))/rad).toFixed(3)+'° N',w-9,h-9);
  mapPick=(x,y)=>Math.floor((cx+(x-w/2)/scale)/500)+','+Math.floor((cy-(y-h/2)/scale)/500);
}
function mapDetail(){
  const el=$('#mapDetail');if(!el)return;
  const exportsPanel=$('[data-export-scope="map"][open]');
  if(exportsPanel)updateExportOptions(exportsPanel);
  const g=gridDetails.get(state.selection),r=report();
  if(!state.selection){el.innerHTML='<p class="footnote">แสดงร้านที่มีพิกัด '+fmt(r.mapped.length)+' จาก '+fmt(r.active.length)+' แห่ง</p>';return}
  const shops=g?.shops||[],events=g?.events||[];
  const shopList=shops.map(s=>'<li><button class="link" data-shop="'+esc(s.shop)+'" data-license="'+esc(s.id)+'">'+esc(s.name)+'</button></li>').join('');
  el.innerHTML='<h3>รายละเอียดช่องพื้นที่</h3><div class="facts"><b>'+shops.length+' ร้าน</b> ในพื้นที่ 0.25 ตร.กม.<br>ความหนาแน่น '+shops.length*4+' ร้าน/ตร.กม.'+(state.overlay&&db.hasEvents?'<br>อุบัติเหตุ '+events.length+' เหตุ':'')+'</div>'+
    (shops.length?'<h4>ร้านในช่องนี้</h4><ul class="recordList">'+shopList+'</ul>':'')+
    (events.length?'<h4>อุบัติเหตุในช่องนี้</h4>'+eventList(events):'');
}
function eventList(events){
  return '<ul class="recordList">'+events.map(e=>'<li><button class="link" data-event="'+esc(e.id)+'">'+esc(e.id)+' · '+thaiDate(e.date)+' · '+esc(accidentLevel(e).label)+'</button></li>').join('')+'</ul>';
}
function showEvent(id){
  const event=db.events.find(e=>e.id===id);
  if(!event)return;
  const body=$('#detailBody');
  body.innerHTML='<h2>รายละเอียดอุบัติเหตุ</h2><p class="small">รหัสเหตุ '+esc(event.id)+'</p>'+
    '<div class="severity"><span>ความรุนแรง</span><strong>'+esc(accidentLevel(event).label)+'</strong></div>'+
    '<dl class="recordFields"><dt>วันที่เกิดเหตุ</dt><dd>'+thaiDate(event.date)+'</dd><dt>ตำบล</dt><dd>'+esc(event.area)+'</dd>'+
    '<dt>รายละเอียดเหตุ</dt><dd>'+esc(event.description||'ไม่ระบุ')+'</dd><dt>พิกัด</dt><dd>'+(hasCoords(event)?event.lat.toFixed(5)+', '+event.lon.toFixed(5):'ไม่ระบุ')+'</dd></dl>';
  if(event.time){
    const fields=[['เวลาเกิดเหตุ',event.time],['ช่วงเทศกาล',event.festival],['ยานพาหนะ',event.vehicles],['ผู้บาดเจ็บ (คน)',event.injured],['ผู้เสียชีวิต (คน)',event.deaths],['ดื่มแอลกอฮอล์',event.alcohol],['ถนน',event.road],['หมู่ที่',event.village],['จุดสังเกต',event.landmark],['แหล่งข้อมูล',event.source],['หน่วยปฏิบัติการ',event.unit],['เวลารับแจ้ง',event.received],['เวลาถึงที่เกิดเหตุ',event.arrival],['ระยะเวลาถึงที่เกิดเหตุ (นาที)',event.minutes]];
    body.insertAdjacentHTML('beforeend','<details><summary>ข้อมูลเหตุและการออกปฏิบัติการ</summary><dl class="recordFields">'+fields.map(([label,value])=>'<dt>'+label+'</dt><dd>'+esc(value??'ไม่ระบุ')+'</dd>').join('')+'</dl></details>');
  }
  locationPreview(event);
  const dialog=$('#detail');if(!dialog.open)dialog.showModal();else dialog.querySelector('.close').focus();
}
function pickMapPoint(x,y){
  const cell=mapPick(x,y), radius=matchMedia('(pointer:coarse)').matches?13:8;
  let nearest=null,best=radius;
  for(const mark of markerPositions){
    const d=Math.hypot(mark.x-x,mark.y-y);
    if(d<=best){nearest=mark;best=d}
  }
  if(!nearest){
    goMap(cell);
    if(matchMedia('(max-width:780px)').matches)requestAnimationFrame(()=>$('#mapDetail')?.scrollIntoView({block:'center'}));
    return;
  }
  const matches=markerPositions.filter(m=>Math.hypot(m.x-nearest.x,m.y-nearest.y)<1).map(m=>m.record);
  if(matches.length===1){
    const point=nearest.record;
    if(point.kind==='shop')shopDialog(point.shop,point.id);else showEvent(point.id);
    return;
  }
  const shops=matches.filter(r=>r.kind==='shop'),events=matches.filter(r=>r.kind==='event');
  $('#detailBody').innerHTML='<h2>เลือกรายการที่จุดนี้</h2>'+shopButtons(shops)+eventList(events);
  $('#detail').showModal();
}
function shopButtons(shops){
  return '<ul class="recordList">'+shops.map(s=>'<li><button class="link" data-shop="'+esc(s.shop)+'" data-license="'+esc(s.id)+'">'+esc(s.name)+'<small>'+esc(s.area)+'</small></button></li>').join('')+'</ul>';
}
function searchMapShops(query){
  const box=$('#mapResults');
  const term=query.trim().toLocaleLowerCase('th');
  if(!term){box.innerHTML='';return}
  const hits=report().mapped.filter(s=>(s.name+' '+s.area+' '+s.address).toLocaleLowerCase('th').includes(term));
  box.innerHTML='<p class="footnote">'+(hits.length?'พบ '+fmt(hits.length)+' ร้าน':'ไม่พบร้านในปี เดือน และตำบลที่เลือก')+'</p>'+shopButtons(hits);
}
function monthlyLicenseCounts(r){
  const counts=Array(12).fill(0);r.all.forEach(l=>{if(+l.issued.slice(0,4)===state.year)counts[Number(l.issued.slice(5,7))-1]++});
  return counts;
}
function chart(r){
  const counts=monthlyLicenseCounts(r);
  const max=Math.max(1,...counts);
  return '<section class="panel"><div class="panelhead"><div><h2>ใบอนุญาตที่ออกรายเดือน</h2><p class="small">จำนวนฉบับ · ปี '+(state.year+543)+'</p></div></div><div class="graphic"><div class="chart">'+counts.map((n,i)=>'<button class="barcol '+(n===max?'peak':'')+'" data-month="'+(i+1)+'" aria-pressed="'+(state.month===i+1)+'" aria-label="'+LONG_MONTHS[i]+' '+n+' ฉบับ"><span>'+n+'</span><i style="height:'+n/max*78+'%"></i></button>').join('')+'</div><div class="months">'+MONTHS.map(m=>'<span>'+m+'</span>').join('')+'</div></div><p class="chartnote">เลือกแท่งกราฟเพื่อดูรายงานของเดือนนั้น</p></section>';
}
function areaSummary(r){
  const list=new Map();
  for(const [rows,col] of [[r.issued,0],[r.active,1],[r.mapped,2],[r.events,3]])for(const row of rows){if(!list.has(row.area))list.set(row.area,[0,0,0,0]);list.get(row.area)[col]++}
  return [...list].sort((a,b)=>b[1][1]-a[1][1]);
}
function summary(r){
  return '<section class="panel section"><div class="panelhead"><div><h2>สรุปรายตำบล</h2><p class="small">'+esc(r.p.label)+'</p></div><button class="link" data-action="print">'+icon('print')+' พิมพ์รายงาน</button></div><div class="overflow"><table><thead><tr><th>ตำบล</th><th class="num">ออกใบอนุญาต (ฉบับ)</th><th class="num">ร้านที่มีผล (แห่ง)</th><th class="num">มีพิกัด (แห่ง)</th><th class="num">อุบัติเหตุ (เหตุ)</th></tr></thead><tbody>'+(areaSummary(r).map(([a,n])=>'<tr><td><button class="link" data-area="'+esc(a)+'">'+esc(a)+'</button></td>'+n.map((v,i)=>'<td class="num">'+(i===3&&!db.hasEvents?'—':fmt(v))+'</td>').join('')+'</tr>').join('')||'<tr><td colspan="5">ไม่มีรายการในช่วงที่เลือก</td></tr>')+'</tbody></table></div></section>';
}
function overview(r){return '<div class="metrics">'+metric('ออกใบอนุญาต',r.issued.length,'ฉบับ','ในรอบรายงานที่เลือก','file','issued')+metric('ร้านที่ใบอนุญาตมีผล',r.active.length,'แห่ง','ณ '+thaiDate(r.p.end),'shop','active')+metric('ร้านที่มีพิกัด',r.mapped.length,'แห่ง','จากร้านที่มีผล '+r.active.length+' แห่ง','pin','map')+metric('อุบัติเหตุในพื้นที่',db.hasEvents?r.events.length:null,'เหตุ',db.hasEvents?'ตามวันที่เกิดเหตุ':'ยังไม่มีชุดข้อมูลอุบัติเหตุ','event','events')+'</div><div class="overview"><section class="panel"><div class="panelhead"><div><h2>การกระจายตัวเชิงพื้นที่</h2><p class="small">'+esc(state.area||'ทุกตำบล')+' · '+esc(r.p.label)+'</p></div><button class="link" data-action="map">เปิดแผนที่</button></div>'+mapFrame()+'</section>'+chart(r)+'</div>'+summary(r)}
function fullMap(r){
  const modeButton=(mode,label)=>'<button class="btn '+(!streetViewOnly&&state.mode===mode?'active':'')+'" data-mode="'+mode+'" aria-pressed="'+(!streetViewOnly&&state.mode===mode)+'">'+label+'</button>';
  const layers='<div class="mapbar"><div class="switchModes" role="group" aria-label="รูปแบบแผนที่">'+modeButton('density','ความหนาแน่นร้าน')+'<button class="btn '+(streetViewOnly?'active':'')+'" data-mode="street" aria-pressed="'+streetViewOnly+'">Google Maps</button>'+modeButton('points','จุดร้านและอุบัติเหตุ')+modeButton('villages','รายหมู่บ้าน')+'</div><label class="overlayToggle" '+(streetViewOnly?'hidden':'')+'><input id="overlay" type="checkbox" '+(state.overlay?'checked ':'')+(db.hasEvents?'':'disabled')+'>'+(db.hasEvents?'แสดงอุบัติเหตุ':'ยังไม่มีข้อมูลอุบัติเหตุ')+'</label></div>';
  const guide=state.mode==='villages'?'แตะพื้นที่สีเพื่อดูยอดและรายชื่อในหมู่บ้าน':state.mode==='points'?'แตะจุดเขียวเพื่อดูร้าน':'แตะช่องสีเขียวเพื่อดูรายชื่อร้าน';
  const search='<aside class="lookup"><label for="mapSearch">ค้นหาร้านบนแผนที่</label><input type="search" id="mapSearch" placeholder="ชื่อร้าน ที่อยู่ หรือตำบล"><div id="mapResults" aria-live="polite"></div><div id="mapDetail"></div><details class="areaPicker" '+(state.selection?'open':'')+'><summary>เลือกพื้นที่จากรายชื่อ</summary><select id="cellPick" aria-label="พื้นที่บนแผนที่"></select></details></aside>';
  return '<section class="panel fullmap">'+layers+'<div class="twocol"><div>'+mapFrame()+'<p class="mapHint">'+(streetViewOnly?'เลื่อนแผนที่หรือซูมเพื่อดูถนนและสถานที่':guide+(state.overlay&&db.hasEvents?' · แตะข้าวหลามตัดเพื่อดูเหตุ':''))+'</p></div>'+search+'</div>'+(!streetViewOnly&&state.mode==='villages'?villageLegend():'')+'<p class="footnote">'+esc(r.p.label)+' · '+esc(state.area||'ทุกตำบล')+' · นับเหตุทุกประเภทร้านตามวันที่และตำบลที่เลือก · ร้านที่ใบอนุญาตมีผล ณ '+thaiDate(r.p.end)+' · ร้านขาดพิกัด '+(r.active.length-r.mapped.length)+' แห่ง · เหตุขาดพิกัด '+r.events.filter(e=>!hasCoords(e)).length+' เหตุ</p>'+mapSettings()+'</section>';
}
function matchesRegistryCoords(row){
  if(state.regCoords==='missing')return !hasCoords(row);
  if(state.regCoords==='present')return hasCoords(row);
  return true;
}
function registry(){
  const coordSelect='<label>พิกัดร้าน <select id="regCoords">'
    +option('all','ทั้งหมด',state.regCoords==='all')
    +option('present','มีพิกัด',state.regCoords==='present')
    +option('missing','ไม่มีพิกัด',state.regCoords==='missing')
    +'</select></label>';
  return '<section class="panel"><div class="panelhead"><h2>รายการทะเบียน</h2><span class="small" id="registryCount"></span></div><div class="tools"><input type="search" id="search" placeholder="ค้นหาชื่อร้านหรือที่อยู่" aria-label="ค้นหาร้าน" value="'+esc(state.search)+'"><select id="regKind" aria-label="ฐานการนับ">'+option('active',state.expiry==='expired'?'ทะเบียนถึงวันสิ้นงวด':'ร้านที่มีผล ณ สิ้นงวด',state.only==='active')+option('issued','ใบอนุญาตที่ออกในงวด',state.only==='issued')+'</select>'+coordSelect+'<label>อายุใบอนุญาต ณ '+thaiDate(period().end)+' <select id="expiry">'+['','30','60','90','expired'].map((key,i)=>option(key,['ทั้งหมด','ภายใน 30 วัน','ภายใน 60 วัน','ภายใน 90 วัน','หมดอายุแล้ว'][i],key===(state.expiry||''))).join('')+'</select></label></div><div id="registryResults"></div></section><div id="registrySurveys"></div>';
}
function daysRemaining(row,end){return (Date.parse(row.end)-Date.parse(end))/86400000}
function expiryRows(records,end,windowDays){
  const latest=new Map();
  for(const row of db.licenses){
    if(row.issued>end)continue;
    const key=JSON.stringify([row.shop,row.licenseName||'']);
    if(!latest.has(key)||latest.get(key)<row.end)latest.set(key,row.end);
  }
  return records.filter(row=>{
    const days=daysRemaining(row,end);
    return row.end===latest.get(JSON.stringify([row.shop,row.licenseName||'']))&&
      (windowDays==='expired'?days<0:days>=0&&days<=Number(windowDays));
  }).sort((a,b)=>a.end.localeCompare(b.end));
}
function visibleRegistryRows(r){
  let rows=state.only==='issued'?r.issued:r.active;
  if(state.expiry==='expired'&&state.only!=='issued')rows=r.all.filter(row=>row.start<=r.p.end);
  rows=registryRows(rows);
  return state.expiry?expiryRows(rows,r.p.end,state.expiry):rows;
}
function registryRows(records){
  const query=state.search.toLowerCase();
  return records
    .filter(matchesRegistryCoords)
    .filter(l=>(l.name+' '+l.address+' '+l.area+' '+l.id).toLowerCase().includes(query))
    .sort((a,b)=>b.issued.localeCompare(a.issued));
}
function updateRegistryResults(r){
  const rows=visibleRegistryRows(r);
  const limit=12;state.page=Math.min(state.page,Math.max(0,Math.ceil(rows.length/limit)-1));
  $('#registryCount').textContent=fmt(rows.length)+' รายการ';
  $('#registryResults').innerHTML='<div class="overflow"><table><thead><tr><th>สถานประกอบการ</th><th>ตำบล</th><th>ประเภทกิจการ</th><th>วันที่ออก</th><th>วันที่หมดอายุ</th><th>พิกัด</th></tr></thead><tbody>'+ (rows.slice(state.page*limit,(state.page+1)*limit).map(l=>'<tr><td><button class="link" data-shop="'+esc(l.shop)+'">'+esc(l.name)+'</button></td><td>'+esc(l.area)+'</td><td>'+esc(l.type||'—')+'</td><td>'+thaiDate(l.issued)+'</td><td>'+thaiDate(l.end)+(state.expiry?'<small> · '+(daysRemaining(l,r.p.end)<0?'หมดอายุแล้ว':'เหลือ '+daysRemaining(l,r.p.end)+' วัน')+'</small>':'')+'</td><td>'+(hasCoords(l)?'มีพิกัด':'ขาดพิกัด')+'</td></tr>').join('')||'<tr><td colspan="6">ไม่พบรายการที่ตรงกับตัวกรอง</td></tr>')+'</tbody></table></div><div class="pager"><span class="small">หน้า '+(state.page+1)+' / '+Math.max(1,Math.ceil(rows.length/limit))+'</span><div class="tools"><button class="btn" data-pager="-1" '+(state.page?'':'disabled')+'>ก่อนหน้า</button><button class="btn" data-pager="1" '+((state.page+1)*limit>=rows.length?'disabled':'')+'>ถัดไป</button></div></div>';
  $('#registrySurveys').innerHTML=surveyPanel(r);
}
function surveyRows(r){
  const query=state.search.trim().toLowerCase();
  return (db.surveys||[]).filter(matchesShopType).filter(matchesRegistryCoords).filter(s=>s.date>=r.p.start&&s.date<=r.p.end&&(!state.area||state.area===s.area)&&(s.name+' '+s.area+' หมู่ '+s.village).toLowerCase().includes(query));
}
function surveyPanel(r){
  if(!db.surveys?.length)return '';
  const rows=surveyRows(r);
  return '<section class="panel section"><details><summary>ผลสำรวจภาคสนาม · '+fmt(rows.length)+' รายการ</summary><p class="footnote">นับตามวันที่สำรวจ · '+esc(r.p.label)+'</p>'+exportControls('survey')+'<div class="overflow"><table><thead><tr><th>วันที่สำรวจ</th><th>ชื่อร้าน</th><th>ประเภทกิจการ</th><th>ที่ตั้ง</th><th>เวลาทำการ</th><th>ผลตรวจหน้าร้าน</th><th>พบในทะเบียน</th></tr></thead><tbody>'+
    (rows.map(s=>'<tr><td>'+thaiDate(s.date)+'</td><td>'+esc(s.name)+'</td><td>'+esc(s.type)+'</td><td>หมู่ '+esc(s.village)+' · '+esc(s.area)+'</td><td>'+esc(s.opens)+'–'+esc(s.closes)+'</td><td>'+esc(s.outcome)+'</td><td>'+esc(s.matched)+'</td></tr>').join('')||'<tr><td colspan="7">ไม่มีผลสำรวจในช่วงและพื้นที่ที่เลือก</td></tr>')+'</tbody></table></div></details></section>';
}
const upload={kind:'licenses',file:'',sheets:[],index:0,parsed:null,error:'',busy:false,seq:0};
function sampleFile(){
  const license=upload.kind==='licenses';
  const rows=license?[['ชื่อสถานประกอบการ','เลขที่ใบอนุญาต','รหัสร้าน','วันที่ออกใบอนุญาต','วันที่มีผลบังคับใช้','วันที่หมดอายุ','ประเภทกิจการ','เลขที่ตั้ง','ตำบล','ละติจูด','ลองจิจูด'],['ร้านตัวอย่าง','L001','S001','01/01/2568','01/01/2568','31/12/2568','ขายปลีก','12','ตำบลตัวอย่าง','16.246','103.25']]:[['รหัสเหตุ','วันที่เกิดเหตุ','ตำบล','ละติจูด','ลองจิจูด','ความรุนแรง','รายละเอียดเหตุ'],['A001','15/01/2568','ตำบลตัวอย่าง','16.246','103.251','บาดเจ็บเล็กน้อย','รถจักรยานยนต์ล้มบริเวณทางแยก']];
  const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=license?'ทะเบียนใบอนุญาต-ตัวอย่าง.csv':'อุบัติเหตุ-ตัวอย่าง.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function previewImport(){
  if(!upload.parsed)return '';
  const p=upload.parsed,f=fields(upload.kind),stage=stageImport(p,upload.kind);
  upload.reviewRows=stage.rows;
  const total=stage.valid.length+stage.updates.size;
  const preview=f.filter(([k])=>p.map[k]>=0).slice(0,7);
  return '<section class="panel section"><div class="panelhead"><div><h2>ตรวจหัวตารางและตัวอย่าง</h2><p class="small">'+esc(upload.file)+'</p></div><label>ชีต <select id="sheet">'+upload.sheets.map((s,i)=>option(i,s.name,i===upload.index)).join('')+'</select></label></div><details><summary>จับคู่คอลัมน์'+(stage.missing.length?' · ต้องเลือกเพิ่ม':'')+'</summary><div class="mapping">'+f.map(([k,label,,req])=>'<label>'+label+(req?' *':'')+'<select data-field="'+k+'">'+option(-1,'ไม่เลือก',p.map[k]<0)+p.headers.map((h,i)=>option(i,h,p.map[k]===i)).join('')+'</select></label>').join('')+'</div></details><div class="overflow section"><table><thead><tr><th>แถว</th>'+preview.map(x=>'<th>'+esc(x[1])+'</th>').join('')+'</tr></thead><tbody>'+p.rows.slice(0,5).map(({r,line})=>'<tr><td>'+line+'</td>'+preview.map(([k])=>'<td>'+esc(r[p.map[k]])+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+
  (stage.missing.length?'<p class="warn">เลือกคอลัมน์ '+esc(stage.missing.join(' · '))+'</p>':qualityPanel(stage))+
  '<p class="footnote">'+(db.demo?'เมื่อยืนยัน ระบบจะเริ่มชุดข้อมูลของคุณแทนข้อมูลสาธิต':'เมื่อยืนยัน ระบบจะบันทึกรายการตามผลตรวจด้านบน')+' · เก็บเฉพาะในเบราว์เซอร์นี้</p><button class="btn primary" data-action="confirm" '+(!total?'disabled':'')+'>ยืนยันนำเข้า '+total+' รายการ</button></section>';
}
function importView(){return '<section class="panel section"><div class="panelhead"><div><h2>เลือกไฟล์ข้อมูล</h2><p class="small">Excel (.xlsx) หรือ CSV (UTF-8) · ข้อมูลที่ยืนยันแล้วเก็บในเบราว์เซอร์นี้</p></div><button class="link" data-action="sample">ดาวน์โหลดไฟล์ตัวอย่าง</button></div><div class="tools"><label>ชุดข้อมูล <select id="kind">'+option('licenses','ทะเบียนใบอนุญาต',upload.kind==='licenses')+option('events','อุบัติเหตุ',upload.kind==='events')+'</select></label></div><div class="upload">'+icon('upload')+'<label>เลือกไฟล์จากเครื่อง <input id="file" type="file" accept=".xlsx,.csv"></label></div>'+(upload.busy?'<p role="status">กำลังอ่านไฟล์…</p>':'')+(upload.error?'<p class="warn" role="alert">'+esc(upload.error)+'</p>':'')+'</section>'+previewImport()+(db.history.length?'<section class="panel section history"><h2>ประวัติการนำเข้า</h2>'+db.history.slice().reverse().map(v=>'<p class="footnote">'+esc(v.name)+' · '+v.count+' รายการ · '+esc(v.time)+'</p>'+(v.review?'<details><summary>ผลตรวจ · '+esc(v.sheet)+' · '+v.checked+' แถว</summary><p>'+esc(v.boundary)+'</p>'+qualityTable(v.review)+'</details>':'')).join('')+'</section>':'')}
function resetFile(){upload.reviewRows=[];upload.qualityFilter='';upload.qualitySearch='';upload.seq++;Object.assign(upload,{file:'',sheets:[],index:0,parsed:null,error:'',busy:false})}
async function openFile(file){
  if(!file)return;resetFile();const seq=upload.seq;upload.file=file.name;upload.busy=true;render();
  try{const sheets=await readSheets(file);if(seq!==upload.seq)return;upload.sheets=sheets;upload.index=Math.max(0,sheets.findIndex(s=>s.rows.length));upload.parsed=getColumns(sheets[upload.index],upload.kind)}
  catch(e){if(seq===upload.seq)upload.error='อ่านไฟล์ไม่สำเร็จ · '+e.message}
  finally{if(seq===upload.seq){upload.busy=false;render()}}
}
function confirmImport(){
  if(!upload.parsed)return;const stage=stageImport(upload.parsed,upload.kind);
  const total=stage.valid.length+stage.updates.size;if(!total)return;
  const base=db.demo?{demo:false,licenses:[],events:[],hasEvents:false,history:[]}:db;
  const prior=base[upload.kind].map(row=>stage.updates.get(row.id)||row);
  const next={...base,[upload.kind]:[...prior,...stage.valid],hasEvents:base.hasEvents||upload.kind==='events',history:[...base.history,{name:upload.file,kind:upload.kind,sheet:upload.sheets[upload.index].name,boundary:stage.boundary,checked:stage.rows.length,review:stage.rows.filter(row=>row.problems.length),count:total,time:new Date().toLocaleString('th-TH')}]};
  try{localStorage.setItem(storageKey,JSON.stringify(next))}catch{upload.error='บันทึกข้อมูลไม่สำเร็จ พื้นที่เบราว์เซอร์อาจเต็ม';render();return}
  db=next;state.year=Number([...stage.valid,...stage.updates.values()].map(r=>r.issued||r.date).sort().pop().slice(0,4));Object.assign(state,{month:0,area:'',shopType:'',regCoords:'all',expiry:'',selection:null,page:0,search:''});
  resetFile();location.hash='overview';
}
function shopDialog(shop,licenseId){
  const rows=db.licenses.filter(l=>l.shop===shop).sort((a,b)=>b.start.localeCompare(a.start));
  const l=rows.find(row=>row.id===licenseId)||rows[0];if(!l)return;
  $('#detailBody').innerHTML='<h2>'+esc(l.name)+'</h2><dl class="recordFields"><dt>ประเภทกิจการ</dt><dd>'+esc(l.type||'ไม่ระบุ')+'</dd><dt>ที่ตั้งร้าน</dt><dd>'+esc([l.address,l.area].filter(Boolean).join(' · '))+'</dd><dt>พิกัด</dt><dd>'+(hasCoords(l)?l.lat.toFixed(5)+', '+l.lon.toFixed(5)+' · <a href="https://www.google.com/maps/search/?api=1&amp;query='+l.lat+','+l.lon+'" target="_blank" rel="noopener noreferrer">ดูแผนที่ถนน</a>':'ไม่ระบุ')+'</dd></dl><h3>ประวัติใบอนุญาต</h3>'+rows.map(v=>'<div class="facts">'+(v.licenseName?esc(v.licenseName)+' · เล่ม '+esc(v.volume)+'<br>':'')+'ออกเมื่อ '+thaiDate(v.issued)+'<br>มีผล '+thaiDate(v.start)+' ถึง '+thaiDate(v.end)+'</div>').join('');$('#detail').showModal();
  locationPreview(l);
}
pages.ems=['ประเมินจุดจอดรถฉุกเฉิน','เปรียบเทียบเหตุย้อนหลังในรัศมีของจุดจอดเดิมและจุดทดลอง'];
function render(){
  if(streetMap){streetMap.remove();streetMap=null}
  const current=page(),r=report();document.title=pages[current][0]+' · ภูมิทะเบียน';$('#pageTitle').textContent=pages[current][0];$('#subtitle').textContent=pages[current][1];$('#source').textContent=db.demo?'ข้อมูลสาธิต':'ข้อมูลจากไฟล์';$('#filters').hidden=current==='import';
  document.querySelectorAll('nav a').forEach(a=>{if(a.hash==='#'+current)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  const heroAction=$('#heroAction');
  heroAction.hidden=current!=='import';
  heroAction.innerHTML=icon('file')+' ดูรายงาน';
  heroAction.onclick=()=>{location.hash='overview'};
  fillFilters();$('#periodLabel').textContent='รอบรายงาน '+r.p.label;
  content.innerHTML=current==='overview'?overview(r):current==='registry'?registry():current==='map'?fullMap(r):current==='ems'?emsView(r):importView();
  if(['overview','registry','map'].includes(current))content.insertAdjacentHTML('afterbegin',exportControls(current));
  if(current!=='import'){
    if(current==='overview'&&!db.licenses.length&&!db.events.length){
      content.insertAdjacentHTML('afterbegin','<section class="panel section"><p>ยังไม่มีข้อมูลสำหรับรายงาน</p><a class="btn primary" href="#import">นำเข้าไฟล์แรก</a></section>');
    }
    const sources=['licenses','events'].map((kind,i)=>{
      const latest=db.history.slice().reverse().find(entry=>entry.kind===kind);
      const fallback=db.demo?'ข้อมูลสาธิต':kind==='events'&&!db.hasEvents?'ยังไม่มีชุดข้อมูลอุบัติเหตุ':'ไม่มีประวัติแหล่งข้อมูล';
      return (i?'อุบัติเหตุ':'ทะเบียนร้าน')+' · '+(latest?latest.name+' · '+latest.time:fallback);
    });
    content.insertAdjacentHTML('beforeend','<details class="panel section"><summary>ที่มาของข้อมูล · '+esc(r.p.label)+'</summary><p>'+sources.map(esc).join('<br>')+'</p><p>'+esc(villageSource()?.name||'ไม่มีขอบเขตหมู่บ้าน')+'</p></details>');
  }
  if(current==='registry')updateRegistryResults(r);
  if(current==='ems')mountEms(r);
  drawContours();paintMap();mapDetail();drawGoogleBase();
  if($('#cellPick'))$('#cellPick').innerHTML=option('','ทุกพื้นที่',!state.selection)+[...gridDetails].sort((a,b)=>b[1].shops.length-a[1].shops.length).map(([key,g])=>{
    const landmark=g.shops[0]||g.events[0];
    return option(key,landmark.area+' · '+(landmark.name||landmark.id)+' ('+g.shops.length+' ร้าน)',key===state.selection);
  }).join('');
}
function goMap(id){state.selection=id||null;if(page()!=='map')location.hash='map';else render()}
content.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b){if(e.target.id==='mapCanvas'&&mapPick){const rect=e.target.getBoundingClientRect();pickMapPoint(e.clientX-rect.left,e.clientY-rect.top)}return}
  if('quality'in b.dataset){upload.qualityFilter=b.dataset.quality;render();return}
  if('pager'in b.dataset){state.page+=Number(b.dataset.pager);render();return}
  if('month'in b.dataset){state.month=Number(b.dataset.month);state.selection=null;render();return}
  if('area'in b.dataset){state.area=b.dataset.area;goMap();return}
  if('mode'in b.dataset){streetViewOnly=b.dataset.mode==='street';if(!streetViewOnly)state.mode=b.dataset.mode;render();return}
  if('shop'in b.dataset){shopDialog(b.dataset.shop,b.dataset.license);return}
  if('event'in b.dataset){showEvent(b.dataset.event);return}
  const action=b.dataset.action;
  if(action==='map'||action==='events'){if(action==='events')state.overlay=true;goMap()}
  else if(action==='issued'||action==='active'){state.expiry='';state.only=action;state.regCoords='all';state.search='';state.page=0;location.hash='registry'}
  else if(action==='print')window.print();else if(action==='sample')sampleFile();else if(action==='confirm')confirmImport();
});
$('#detailBody').addEventListener('click',e=>{
  const shop=e.target.closest('button[data-shop]');if(shop){shopDialog(shop.dataset.shop,shop.dataset.license);return}
  const button=e.target.closest('button[data-event]');if(button)showEvent(button.dataset.event);
});
content.addEventListener('input',e=>{if(e.target.id==='mapSearch')searchMapShops(e.target.value)});
content.addEventListener('change',e=>{
  const t=e.target;
  if(t.id==='file'){openFile(t.files[0]);return}
  if(t.id==='kind'){resetFile();upload.kind=t.value}
  else if(t.id==='sheet'){upload.qualityFilter='';upload.qualitySearch='';upload.index=Number(t.value);try{upload.parsed=getColumns(upload.sheets[upload.index],upload.kind);upload.error=''}catch(err){upload.parsed={headers:[],map:Object.fromEntries(fields(upload.kind).map(f=>[f[0],-1])),rows:[]};upload.error=err.message}}
  else if(t.dataset.field){upload.parsed.map[t.dataset.field]=Number(t.value);render();content.querySelector('details').open=true;content.querySelector('[data-field="'+t.dataset.field+'"]').focus();return}
  else if(t.id==='overlay')state.overlay=t.checked;
  else if(t.id==='cellPick')state.selection=t.value||null;
  else if(t.id==='expiry'){state.expiry=t.value;state.page=0}
  else if(t.id==='regKind'){state.only=t.value;state.page=0}
  else if(t.id==='regCoords'){state.regCoords=t.value;state.page=0}
  else return;render();
});
content.addEventListener('input',e=>{
  if(e.target.id==='qualitySearch'){upload.qualitySearch=e.target.value;$('#qualityRows').innerHTML=qualityTable(upload.reviewRows.filter(qualityMatches));return}
  if(e.target.id!=='search')return;
  state.search=e.target.value;
  state.page=0;
  updateRegistryResults(report());
});
$('#filters').addEventListener('change',e=>{const id=e.target.id;state[id]=id==='year'||id==='month'?Number(e.target.value):e.target.value;state.page=0;state.selection=null;render()});
window.addEventListener('hashchange',()=>{if(location.hash==='#villages'){state.mode='villages';streetViewOnly=false}render();window.scrollTo(0,0)});
let resizeFrame;window.addEventListener('resize',()=>{cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(()=>{drawContours();paintMap()})});
if(location.hash==='#villages')state.mode='villages';
render();
