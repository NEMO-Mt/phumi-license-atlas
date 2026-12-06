const villageStorage='license-atlas.village-polygons.v1';
const villageScale=[
  [0,'0','#e3e6e2'],[1,'1–5','#efe678'],[6,'6–15','#9bd37d'],
  [16,'16–30','#4ab5a5'],[31,'31 ขึ้นไป','#69649a']
];
function villageColor(count){return villageScale.filter(([minimum])=>count>=minimum).pop()[2]}
function demoVillages(){
  const nodes=Array.from({length:5},(_,y)=>Array.from({length:4},(_,x)=>[
    103.207+x*.028+.005*Math.sin(x*2+y),16.201+y*.023+.004*Math.cos(x+y*2)
  ]));
  const features=[];
  for(let y=0;y<4;y++)for(let x=0;x<3;x++){
    const ring=[nodes[y][x],nodes[y][x+1],nodes[y+1][x+1],nodes[y+1][x],nodes[y][x]];
    features.push({type:'Feature',properties:{name:'หมู่บ้านจำลอง '+(features.length+1)},geometry:{type:'Polygon',coordinates:[ring]}});
  }
  return {name:'ขอบเขตจำลองสำหรับข้อมูลสาธิต',features};
}
let uploadedVillages=null;
try{uploadedVillages=JSON.parse(localStorage.getItem(villageStorage))}catch{}
function villageSource(){return uploadedVillages||(db.demo?demoVillages():null)}
function villageName(f,i){
  const p=f.properties||{};
  return String(p.name||p['ชื่อหมู่บ้าน']||p.VILL_NAM_T||p.VILL_NAME||p.MB_T||p.village||('พื้นที่ '+(i+1)));
}
function polygonsOf(f){return f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates}
function inRing(x,y,ring){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [a,b]=ring[i],[c,d]=ring[j];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
  }
  return inside;
}
function villageReport(){
  const source=villageSource();if(!source)return [];
  const rows=source.features.map((feature,index)=>{
    const polygons=polygonsOf(feature);
    const bounds=L.latLngBounds([]);
    for(const rings of polygons)for(const [lng,lat] of rings[0])bounds.extend([lat,lng]);
    return {feature,index,polygons,bounds,name:villageName(feature,index),shops:[],events:[]};
  });
  const r=report();
  for(const [key,points] of [['shops',r.mapped],['events',r.events.filter(hasCoords)]]){
    for(const p of points){
      const row=rows.find(v=>v.bounds.contains([p.lat,p.lon])&&v.polygons.some(([outer,...holes])=>inRing(p.lon,p.lat,outer)&&!holes.some(h=>inRing(p.lon,p.lat,h))));
      if(row)row[key].push(p);
    }
  }
  return rows;
}
function villageDialog(row){
  $('#detailBody').innerHTML='<h2>'+esc(row.name)+'</h2><p class="small">'+esc(period().label)+'</p><div class="facts">ร้านที่ใบอนุญาตมีผล '+fmt(row.shops.length)+' แห่ง'+(db.hasEvents?' · อุบัติเหตุ '+fmt(row.events.length)+' เหตุ':' · ยังไม่มีข้อมูลอุบัติเหตุ')+'</div>'+shopButtons(row.shops)+eventList(row.events);
  $('#detail').showModal();
}
function villageLegend(){
  const source=villageSource();
  return '<div class="villageLegend"><b>จำนวนร้านต่อหมู่บ้าน (แห่ง)</b><div>'+villageScale.map(([,label,color])=>'<span><i style="background:'+color+'"></i>'+label+'</span>').join('')+'</div></div><p class="footnote">'+(source?'ขอบเขต: '+esc(source.name):'เลือกไฟล์ขอบเขตเพื่อแสดงสีรายหมู่บ้าน')+' · นับเฉพาะพิกัดภายในขอบเขตตามตัวกรอง</p>'+
  '<p class="footnote" id="villageCoverage"></p><label class="boundaryInput">นำเข้าขอบเขตหมู่บ้าน (GeoJSON)<input id="villageFile" type="file" accept=".geojson,.json"></label><p class="footnote">ใช้ Polygon หรือ MultiPolygon พิกัด WGS 84 และระบุชื่อหมู่บ้านใน name หรือ ชื่อหมู่บ้าน</p><p role="alert" id="boundaryError"></p>';
}
document.addEventListener('change',async e=>{
  if(e.target.id!=='villageFile'||!e.target.files[0])return;
  const file=e.target.files[0];
  try{
    const json=JSON.parse(await file.text());
    const features=json.type==='Feature'?[json]:json.features;
    if(!Array.isArray(features)||!features.length)throw Error('ไม่พบพื้นที่ในไฟล์');
    for(const f of features){
      if(!['Polygon','MultiPolygon'].includes(f?.geometry?.type))throw Error('ต้องใช้ขอบเขตแบบ Polygon หรือ MultiPolygon');
      const polygons=polygonsOf(f);
      if(!Array.isArray(polygons)||!polygons.length)throw Error('พบพื้นที่ว่าง');
      for(const rings of polygons){
        if(!Array.isArray(rings)||!rings.length)throw Error('ขาดแนวเขต');
        for(const ring of rings){
          if(!Array.isArray(ring)||ring.length<4||!ring.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90)||ring[0][0]!==ring.at(-1)[0]||ring[0][1]!==ring.at(-1)[1])throw Error('ตรวจแนวเขตปิดและพิกัด WGS 84 ในไฟล์');
        }
      }
    }
    const data={name:file.name,features};
    localStorage.setItem(villageStorage,JSON.stringify(data));uploadedVillages=data;render();
  }catch(error){const msg=$('#boundaryError');if(msg)msg.textContent='นำเข้าขอบเขตไม่สำเร็จ · '+error.message}
});
