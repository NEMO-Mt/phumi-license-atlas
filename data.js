const MONTHS=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const LONG_MONTHS=['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const storageKey='license-atlas.v1';
const fmt=n=>Number(n).toLocaleString('th-TH');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function iso(y,m,d){return [y,String(m).padStart(2,'0'),String(d).padStart(2,'0')].join('-')}
function thaiDate(s){return s?Number(s.slice(8))+' '+MONTHS[Number(s.slice(5,7))-1]+' '+(Number(s.slice(0,4))+543):'—'}
function demoStore(){return workbookDemo}
function loadData(){try{const d=JSON.parse(localStorage.getItem(storageKey));if(d&&Array.isArray(d.licenses)&&Array.isArray(d.events)&&Array.isArray(d.history))return d}catch{}return demoStore()}
let db=loadData();
function years(){
  const dates=[...db.licenses.flatMap(l=>[l.issued,l.start,l.end]),...db.events.map(e=>e.date)].filter(Boolean).map(d=>Number(d.slice(0,4)));
  if(!dates.length)return [new Date().getFullYear()];
  const lo=dates.reduce((a,b)=>Math.min(a,b)),hi=dates.reduce((a,b)=>Math.max(a,b));
  return Array.from({length:hi-lo+1},(_,i)=>hi-i);
}
function latestYear(){const s=[...db.licenses.map(l=>l.issued),...db.events.map(e=>e.date)].sort().pop();return s?Number(s.slice(0,4)):new Date().getFullYear()}
const state={year:latestYear(),month:0,area:'',shopType:'',mode:'density',overlay:true,search:'',page:0,only:'active',regCoords:'all',selection:null};
const shopDensityScale=[
  {min:1,label:'1',color:'#a9dbb3'},
  {min:2,label:'2–3',color:'#69ba89'},
  {min:4,label:'4–7',color:'#27805d'},
  {min:8,label:'8 ขึ้นไป',color:'#10523d'}
];
function shopDensityColor(count){
  return shopDensityScale.filter(band=>count>=band.min).pop()?.color||'transparent';
}
const hasCoords=r=>Number.isFinite(r.lat)&&Number.isFinite(r.lon);
function period(){
  const m=state.month,y=state.year;
  return {start:iso(y,m||1,1),end:iso(y,m||12,new Date(y,m||12,0).getDate()),label:(m?LONG_MONTHS[m-1]+' ':'ปี ')+(y+543)};
}
function uniqueShops(rows){const shops=new Map();for(const r of rows){const old=shops.get(r.shop);if(!old||r.start>old.start)shops.set(r.shop,r)}return [...shops.values()]}
const shopTypeOf=record=>String(record.type??'').trim()||'ไม่ระบุประเภท';
const matchesShopType=record=>!state.shopType||shopTypeOf(record)===state.shopType;
function report(){
  const p=period(),scope=r=>!state.area||r.area===state.area;
  const inArea=db.licenses.filter(scope),all=inArea.filter(matchesShopType),inPeriod=d=>d>=p.start&&d<=p.end;
  const issued=all.filter(r=>inPeriod(r.issued));
  const active=uniqueShops(inArea.filter(r=>r.start<=p.end&&r.end>=p.end)).filter(matchesShopType);
  const events=db.events.filter(r=>scope(r)&&inPeriod(r.date));
  return {p,all,issued,active,mapped:active.filter(hasCoords),events};
}

const accidentLevels=[
  {label:'เสียชีวิต',color:'#c73532'},
  {label:'บาดเจ็บสาหัส',color:'#ef811b'},
  {label:'บาดเจ็บเล็กน้อย',color:'#f4d438'},
  {label:'ไม่ระบุหรืออื่น ๆ',color:'#7b8587'}
];
function accidentLevel(event){
  if(Number(event.deaths)>0)return accidentLevels[0];
  return accidentLevels.find(level=>level.label===String(event.severity||'').trim())||accidentLevels[3];
}
function groupedAccidentLevel(records){
  const levels=records.filter(r=>r.kind==='event').map(accidentLevel);
  return accidentLevels.find(level=>levels.includes(level));
}
function accidentLegend(){
  return accidentLevels.map(level=>'<span><i class="diamond" style="background:'+level.color+'"></i>'+level.label+'</span>').join('');
}
