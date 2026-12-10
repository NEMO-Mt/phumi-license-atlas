const emsDraft={a:null,b:null,radius:3,placing:'a',wasAssessed:false};
const emsSavedKey='license-atlas.ems-comparisons.v1';
const emsColors={gained:'#147655',lost:'#bd442f',both:'#356689',outside:'#6c7473'};
const emsLabels={gained:'เข้าเกณฑ์ใหม่',lost:'หลุดเกณฑ์',both:'อยู่ในรัศมีทั้งคู่',outside:'อยู่นอกรัศมีทั้งคู่'};
const emsCoord=p=>p?p.map(n=>n.toFixed(5)).join(', '):'ยังไม่ได้เลือก';

function emsView(r){
  const mapped=r.events.filter(hasCoords).length;
  return '<section class="panel"><div class="panelhead"><div><h2>เปรียบเทียบจุดจอดรถ 1 คัน</h2><p class="small">'+esc(r.p.label)+' · '+esc(state.area||'ทุกตำบล')+' · ใช้ได้ '+fmt(mapped)+' เหตุ · ขาดพิกัด '+fmt(r.events.length-mapped)+' เหตุ</p></div></div>'+
    '<div class="emsLayout"><div><div id="emsMap" aria-label="แผนที่เลือกจุดจอดรถฉุกเฉิน"></div><p class="footnote">A จุดเดิม · B จุดทดลอง · วงกลมแสดงรัศมีเส้นตรง</p><div class="legend">'+accidentLegend()+'</div></div>'+
    '<aside class="lookup"><h3>กำหนดจุดจอด</h3><div id="emsStations"></div><details><summary>ระบุพิกัดโดยตรง</summary><form id="emsCoordForm"><label>จุดจอด <select name="station"><option value="a">A จุดเดิม</option><option value="b">B จุดทดลอง</option></select></label><label>ละติจูด<input required name="lat" type="number" min="-90" max="90" step="any"></label><label>ลองจิจูด<input required name="lng" type="number" min="-180" max="180" step="any"></label><button class="btn">ใช้พิกัดนี้</button></form></details><label for="emsRadius">รัศมีเส้นตรง (กม.)</label><input id="emsRadius" type="number" min="0.01" step="any" value="'+(Number.isFinite(emsDraft.radius)?emsDraft.radius:'')+'"><p class="footnote">ใช้รัศมีเดียวกันทั้งสองจุด</p>'+
    '<details id="hospitalOptions"><summary>เกณฑ์ระยะถึงโรงพยาบาล</summary><label>ระยะที่ถือว่าไกล (กม.)<input type="number" id="farKm" min="0" step="any" value="10"></label><p class="footnote">ใช้คอลัมน์ “ระยะจากเหตุถึงโรงพยาบาล (กม.)” ของแต่ละเหตุ หากไม่มีระยะในไฟล์ สามารถระบุโรงพยาบาลอ้างอิงเพื่อวัดระยะเส้นตรงจากเหตุ</p><label>ละติจูดโรงพยาบาล<input type="number" id="hospitalLat" min="-90" max="90" step="any"></label><label>ลองจิจูดโรงพยาบาล<input type="number" id="hospitalLon" min="-180" max="180" step="any"></label></details>'+
    '<button type="button" class="btn" id="recommendB">แนะนำจุดจอด B สูงสุด 3 จุด</button><div id="recommendations" aria-live="polite"></div>'+
    '<label><input id="emsShops" type="checkbox"> แสดงร้านที่มีพิกัด</label><p id="emsStatus" role="status"></p><div class="tools"><button class="btn primary" id="emsRun">ประเมินจุดนี้</button><button class="btn" id="emsClear">ล้างการเปรียบเทียบ</button></div></aside></div></section>'+
    '<div id="emsResults"></div><section class="panel section"><details id="emsHistory"><summary>ผลเปรียบเทียบที่บันทึกในเบราว์เซอร์นี้</summary><div id="emsSaved"></div><p id="emsHistoryStatus" role="status"></p></details></section>';
}
function coverage(events,a,b,radius){
  const origin=L.latLng(a),candidate=L.latLng(b),meters=radius*1000;
  return events.map(e=>{
    const point=L.latLng(e.lat,e.lon);
    const before=origin.distanceTo(point)<=meters,after=candidate.distanceTo(point)<=meters;
    const status=before?(after?'both':'lost'):(after?'gained':'outside');
    return {e,before,after,status};
  });
}
function recommendParking(events,radius,farKm,hospital){
  const cells=new Map();
  const points=events.map(e=>{
    const {x,y}=projectedPoint(e),key=gridCellAt(x,y);
    if(!cells.has(key))cells.set(key,{lat:0,lon:0,n:0,key});
    const cell=cells.get(key);
    cell.lat+=e.lat;cell.lon+=e.lon;cell.n++;
    const position=L.latLng(e.lat,e.lon);
    const distance=Number.isFinite(e.hospitalKm)?e.hospitalKm:hospital?position.distanceTo(hospital)/1000:null;
    return {position,distance,level:accidentLevel(e).label};
  });
  const ranked=[];
  for(const cell of cells.values()){
    const position=L.latLng(cell.lat/cell.n,cell.lon/cell.n);
    let count=0,fatal=0,serious=0,known=0,far=0;
    for(const point of points){
      if(position.distanceTo(point.position)>radius*1000)continue;
      count++;
      if(point.level==='เสียชีวิต')fatal++;
      if(point.level==='บาดเจ็บสาหัส')serious++;
      if(point.distance!==null){known++;if(point.distance>farKm)far++}
    }
    if(count)ranked.push({position,count,fatal,serious,known,far,score:count+2*fatal+serious+far,key:cell.key});
  }
  return ranked.sort((a,b)=>b.score-a.score||b.count-a.count||a.key.localeCompare(b.key)).slice(0,3);
}
function savedAssessments(){
  try{const list=JSON.parse(localStorage.getItem(emsSavedKey)||'[]');return Array.isArray(list)?list:[]}catch{return []}
}
function renderEmsHistory(message=''){
  const saved=savedAssessments();
  const history=$('#emsSaved');
  history.innerHTML=saved.length?'<div class="tools"><button class="btn" id="emsDeleteAll">ล้างประวัติทั้งหมด ('+fmt(saved.length)+' รายการ)</button></div>'+saved.map((s,index)=>
    '<details class="facts"><summary>'+esc(s.time)+' · '+esc(s.period)+' · '+esc(s.area)+' · '+s.before+' → '+s.after+' จาก '+s.total+' เหตุ</summary>'+
    '<p>'+esc(s.source)+' · รัศมี '+esc(s.radius)+' กม. · เข้าเกณฑ์ใหม่ '+s.gained+' · หลุดเกณฑ์ '+s.lost+'</p><p>A '+esc(emsCoord(s.a))+' · B '+esc(emsCoord(s.b))+'</p><button class="btn" data-delete-saved="'+index+'">ลบรายการนี้</button></details>').reverse().join(''):'<p class="footnote">ยังไม่มีผลที่บันทึก</p>';
  $('#emsHistoryStatus').textContent=message;
  const saveButton=$('#emsSave');
  if(saveButton?.dataset.savedId&&!saved.some(s=>s.id===saveButton.dataset.savedId)){
    saveButton.disabled=false;
    saveButton.textContent='บันทึกผลเปรียบเทียบ';
    delete saveButton.dataset.savedId;
  }
  history.onclick=e=>{
    const button=e.target.closest('#emsDeleteAll,[data-delete-saved]');
    if(!button)return;
    const all=button.id==='emsDeleteAll',index=Number(button.dataset.deleteSaved);
    const question=all?'ล้างประวัติเปรียบเทียบทั้งหมด '+saved.length+' รายการในเครื่องนี้หรือไม่?':'ลบผลที่บันทึกเมื่อ '+saved[index].time+' ('+saved[index].area+') หรือไม่?';
    if(!window.confirm(question))return;
    if(JSON.stringify(savedAssessments())!==JSON.stringify(saved)){
      renderEmsHistory('ประวัติมีการเปลี่ยนแปลง กรุณาเลือกรายการอีกครั้ง');
      return;
    }
    try{
      if(all)localStorage.removeItem(emsSavedKey);
      else localStorage.setItem(emsSavedKey,JSON.stringify(saved.filter((_,i)=>i!==index)));
    }catch{
      $('#emsHistoryStatus').textContent='ลบไม่สำเร็จ กรุณาลองอีกครั้ง';
      return;
    }
    renderEmsHistory(all?'ล้างประวัติทั้งหมดแล้ว':'ลบรายการแล้ว');
    $('#emsHistory > summary').focus();
  };
}
window.addEventListener('storage',e=>{
  if((e.key===emsSavedKey||e.key===null)&&$('#emsSaved'))renderEmsHistory();
});
function mountEms(r){
  const events=r.events.filter(hasCoords),draft=emsDraft;
  const map=L.map('emsMap',{scrollWheelZoom:false});
  streetMap=map;
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
  const positions=[...events.map(e=>[e.lat,e.lon]),draft.a,draft.b].filter(Boolean);
  if(positions.length)map.fitBounds(positions,{padding:[24,24],maxZoom:15});else map.setView([16.245,103.25],12);
  const polygons=L.layerGroup().addTo(map),dots=L.layerGroup().addTo(map),stations=L.layerGroup().addTo(map),shops=L.layerGroup().addTo(map);
  const villages=villageReport(),assignment=new Map(),shopAreas=new Map();
  for(const v of villages){
    for(const e of v.events)assignment.set(e.id,v.index);
    for(const shop of v.shops)shopAreas.set(shop.shop,v.index);
  }
  let result=null,summary=null,subgroup=null;
  function paintBoundaries(){
    polygons.clearLayers();
    for(const v of villages){
      const group=result?.groups.get(v.index),delta=group?group.after-group.before:0;
      L.geoJSON(v.feature,{interactive:false,style:{color:'#617569',weight:1,fillColor:delta>0?emsColors.gained:emsColors.lost,fillOpacity:delta===0?0:.24}}).addTo(polygons);
    }
  }
  function plotEvents(){
    dots.clearLayers();
    for(const item of result?.rows||events.map(e=>({e}))){
      if(subgroup&&!subgroup(item))continue;
      const e=item.e,color=accidentLevel(e).color;
      L.circleMarker([e.lat,e.lon],{radius:5,fillOpacity:.9,color:emsColors[item.status]||'#535b56',weight:1.5,fillColor:color}).on('click',()=>showEvent(e.id)).addTo(dots);
    }
  }
  function updateInputs(message){
    $('#emsStations').innerHTML=['a','b'].map(k=>'<button class="btn stationChoice '+(draft.placing===k?'active':'')+'" data-station="'+k+'" aria-pressed="'+(draft.placing===k)+'">'+k.toUpperCase()+' · '+(k==='a'?'จุดจอดเดิม':'จุดทดลอง')+'</button><p class="footnote">'+esc(emsCoord(draft[k]))+'</p>').join('');
    $('#emsStatus').textContent=message||(!events.length?'ไม่มีเหตุที่มีพิกัดในช่วงและพื้นที่ที่เลือก':draft.placing?'แตะบนแผนที่เพื่อวางจุด '+draft.placing.toUpperCase():'พร้อมประเมินทั้งสองตำแหน่ง');
    $('#emsRun').disabled=!(events.length&&draft.a&&draft.b&&draft.radius>=.01&&Number.isFinite(draft.radius));
    $('#emsRun').textContent=draft.wasAssessed?'ประเมินใหม่':'ประเมินจุดนี้';
    $('#emsClear').disabled=!draft.a&&!draft.b;
  }
  function drawStations(){
    stations.clearLayers();
    for(const k of ['a','b']){
      if(!draft[k])continue;
      const color=k==='a'?'#345779':'#9f491f';
      if(draft.radius>0)L.circle(draft[k],{radius:draft.radius*1000,color,dashArray:k==='a'?'6 5':undefined,weight:2,fillOpacity:.035,interactive:false}).addTo(stations);
      const icon=L.divIcon({className:'emsPin emsPin-'+k,html:k.toUpperCase(),iconSize:[30,30],iconAnchor:[15,15]});
      const marker=L.marker(draft[k],{icon,draggable:true,title:k==='a'?'จุดจอดเดิม':'จุดทดลอง'}).addTo(stations);
      marker.on('dragend',()=>place(k,marker.getLatLng()));
    }
  }
  function dirty(message){
    result=null;summary=null;subgroup=null;$('#emsResults').replaceChildren();paintBoundaries();plotEvents();drawStations();updateInputs(message);
  }
  function place(k,p){
    resetSuggestions();
    draft[k]=[p.lat,p.lng];draft.placing=k==='a'&&!draft.b?'b':null;
    dirty(draft.wasAssessed?'ตำแหน่งเปลี่ยนแล้ว กดประเมินใหม่เพื่ออัปเดตผล':null);
  }
  function clearComparison(){
    resetSuggestions();
    Object.assign(draft,{a:null,b:null,placing:'a',wasAssessed:false});
    $('#emsCoordForm').reset();
    dirty('ล้างการเปรียบเทียบแล้ว แตะบนแผนที่เพื่อวางจุด A');
    if(events.length)map.fitBounds(events.map(e=>[e.lat,e.lon]),{padding:[24,24],maxZoom:15});
    $('#emsStations [data-station="a"]').focus({preventScroll:true});
    $('#emsMap').scrollIntoView({block:'center'});
  }
  const suggestions=L.layerGroup().addTo(map),preview=L.layerGroup().addTo(map);
  const list=$('#recommendations');
  let ranked=[];
  function resetSuggestions(){
    suggestions.clearLayers();preview.clearLayers();ranked=[];list.replaceChildren();
  }
  function compareWithA(point){
    if(!draft.a)return '';
    const rows=coverage(events,draft.a,point,draft.radius);
    const gained=rows.filter(row=>row.status==='gained').length;
    const lost=rows.filter(row=>row.status==='lost').length;
    return '<p>เทียบ A · ครอบคลุมเพิ่ม '+gained+' เหตุ · หลุดจากรัศมี '+lost+' เหตุ</p>';
  }
  function previewPoint(i){
    const point=ranked[i].position;
    preview.clearLayers();
    L.circle(point,{radius:draft.radius*1000,weight:2,color:'#594aa1',dashArray:'4 5',interactive:false}).addTo(preview);
    map.fitBounds(preview.getLayers()[0].getBounds(),{padding:[12,12],maxZoom:16});
  }
  $('#recommendB').onclick=()=>{
    resetSuggestions();
    const lat=$('#hospitalLat'),lon=$('#hospitalLon'),threshold=$('#farKm');
    if(!events.length){list.textContent='ไม่มีเหตุที่มีพิกัดตามตัวกรอง';return}
    if(!Number.isFinite(draft.radius)||draft.radius<0.01){list.textContent='กรุณาระบุรัศมีอย่างน้อย 0.01 กม.';return}
    if(!Number.isFinite(threshold.valueAsNumber)||!threshold.validity.valid||!lat.validity.valid||!lon.validity.valid||Boolean(lat.value)!==Boolean(lon.value)){
      list.textContent='ตรวจเกณฑ์ระยะทาง และกรอกพิกัดโรงพยาบาลให้ครบทั้งคู่หรือเว้นว่างทั้งคู่';return;
    }
    const hospital=lat.value?L.latLng(lat.valueAsNumber,lon.valueAsNumber):null;
    ranked=recommendParking(events,draft.radius,threshold.valueAsNumber,hospital);
    list.innerHTML='<p class="footnote">พื้นที่น่าสำรวจจากตำแหน่งเฉลี่ยของเหตุในแต่ละช่อง 500 ม. โปรดตรวจสถานที่จอดจริง · คะแนนทดลอง: เหตุละ 1 เพิ่ม 2 สำหรับเสียชีวิต หรือ 1 สำหรับสาหัส และเพิ่ม 1 เมื่อไกลโรงพยาบาลเกิน '+threshold.valueAsNumber+' กม.</p>'+
      (ranked.length?'':'<p>ไม่มีพื้นที่ที่ครอบคลุมเหตุในรัศมีนี้</p>')+
      ranked.map((v,i)=>'<div class="facts"><b>อันดับ '+(i+1)+' · '+v.score+' คะแนน</b><p>ครอบคลุม '+v.count+' เหตุ · เสียชีวิต '+v.fatal+' · สาหัส '+v.serious+'</p><p>'+(!v.known?'ไม่มีระยะถึงโรงพยาบาล · ใช้จำนวนเหตุและความรุนแรง':'ไกลโรงพยาบาล '+v.far+' เหตุ · มีระยะทาง '+v.known+' จาก '+v.count+' เหตุ')+'</p>'+compareWithA(v.position)+'<small>'+emsCoord([v.position.lat,v.position.lng])+'</small><div class="tools"><button class="btn" data-look="'+i+'">ดูรัศมี</button><button class="btn" data-use="'+i+'">ใช้จุดนี้เป็น B</button></div></div>').join('');
    ranked.forEach((v,i)=>{
      const icon=L.divIcon({className:'emsPin recommendPin',html:String(i+1),iconSize:[26,26],iconAnchor:[13,13]});
      L.marker(v.position,{icon,title:'จุดแนะนำ '+(i+1)}).on('click',()=>previewPoint(i)).addTo(suggestions);
    });
  };
  list.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.look!==undefined)previewPoint(Number(b.dataset.look));
    if(b.dataset.use!==undefined){
      const point=ranked[Number(b.dataset.use)].position;
      place('b',point);map.panTo(point);
      if(!draft.a){draft.placing='a';updateInputs()}
    }
  };
  $('#hospitalOptions').addEventListener('input',resetSuggestions);
  $('#emsRadius').addEventListener('input',resetSuggestions);
  $('#emsClear').addEventListener('click',resetSuggestions);
  $('#emsStations').onclick=e=>{const b=e.target.closest('[data-station]');if(b){draft.placing=b.dataset.station;updateInputs()}};
  $('#emsCoordForm').onsubmit=e=>{
    e.preventDefault();
    const fields=e.currentTarget.elements,point=L.latLng(fields.lat.valueAsNumber,fields.lng.valueAsNumber);
    place(fields.station.value,point);map.panTo(point);fields.station.value=draft.placing||'b';
  };
  map.on('click',e=>{if(draft.placing)place(draft.placing,e.latlng)});
  $('#emsRadius').oninput=e=>{draft.radius=e.target.valueAsNumber;dirty('เกณฑ์เปลี่ยนแล้ว กรุณาประเมินด้วยรัศมีที่เลือก')};
  $('#emsShops').onchange=e=>{
    shops.clearLayers();if(!e.target.checked)return;
    for(const l of r.mapped)L.circleMarker([l.lat,l.lon],{radius:3,color:'#395c48',weight:1,fillOpacity:.7}).on('click',()=>shopDialog(l.shop,l.id)).addTo(shops);
  };
  function calculate(){
    draft.wasAssessed=true;draft.placing=null;subgroup=null;
    const rows=coverage(events,draft.a,draft.b,draft.radius),groups=new Map(),counts={both:0,gained:0,lost:0,outside:0};
    for(const row of rows){
      counts[row.status]++;
      const key=assignment.get(row.e.id)??(villages.length?'นอกขอบเขต':row.e.area);
      row.group=key;
      if(!groups.has(key))groups.set(key,{name:villages[key]?.name||key,before:0,after:0});
      const g=groups.get(key);g.before+=Number(row.before);g.after+=Number(row.after);
    }
    result={rows,groups};
    summary={time:new Date().toLocaleString('th-TH'),period:r.p.label,area:state.area||'ทุกตำบล',source:db.demo?'ข้อมูลสาธิต':'ข้อมูลจากไฟล์',a:[...draft.a],b:[...draft.b],radius:draft.radius,total:rows.length,before:counts.both+counts.lost,after:counts.both+counts.gained,gained:counts.gained,lost:counts.lost};
    const entries=[...groups.entries()];
    $('#emsResults').innerHTML='<section class="panel section"><h2>ความครอบคลุมของเหตุย้อนหลัง</h2><div class="qualityMetrics">'+[['A จุดเดิม',summary.before],['B จุดทดลอง',summary.after]].map(([label,n])=>'<div><small>'+label+'</small><strong>'+n+' เหตุ</strong>'+((100*n/rows.length).toFixed(1))+'%</div>').join('')+'<div><small>ผลต่าง B − A</small><strong>'+(summary.after-summary.before)+' เหตุ</strong></div></div><p>ระยะเส้นตรง '+draft.radius+' กม. · คิดจาก '+rows.length+' เหตุที่มีพิกัด · ขาดพิกัด '+(r.events.length-rows.length)+' เหตุ</p><div class="tools">'+Object.entries(emsLabels).map(([key,label])=>'<button class="btn" data-status="'+key+'"><span class="emsDot" style="background:'+emsColors[key]+'"></span>'+label+' '+counts[key]+'</button>').join('')+'<button class="link" id="emsAll">แสดงทุกเหตุ</button></div><p class="footnote" id="emsSubset"></p><div class="overflow"><table><thead><tr><th>'+(villages.length?'หมู่บ้าน':'ตำบล')+'</th><th>จุดเดิม</th><th>จุดทดลอง</th><th>ผลต่าง (เหตุ)</th></tr></thead><tbody>'+entries.map(([,g],i)=>'<tr><td><button class="link" data-group="'+i+'">'+esc(g.name)+'</button></td><td>'+g.before+'</td><td>'+g.after+'</td><td>'+((g.after>g.before)?'+':'')+(g.after-g.before)+'</td></tr>').join('')+'</tbody></table></div><p class="footnote">'+esc(villageSource()?.name||'สรุปรายตำบลตามข้อมูลเหตุ')+'</p><div class="tools"><button class="btn" id="emsRetry">ประเมินใหม่</button><button class="btn primary" id="emsSave">บันทึกผลเปรียบเทียบ</button><button class="btn" id="emsClearResult">ล้างการเปรียบเทียบ</button></div></section>';
    $('#emsResults').insertAdjacentHTML('beforeend',exportControls('ems'));
    let shopGroup=null;
    $('#emsResults [data-export-scope]').getTables=()=>emsExportTables(r,summary,result,subgroup,$('#emsSubset').textContent,shopGroup);
    updateInputs('คำนวณผลแล้ว');paintBoundaries();plotEvents();
    const focusEvents=(predicate,label,areaKey)=>{
      shopGroup=null;
      if(areaKey!==undefined){
        shopGroup=shop=>(villages.length?(shopAreas.get(shop.shop)??'นอกขอบเขต'):shop.area)===areaKey;
      }
      subgroup=predicate;plotEvents();
      const visible=result.rows.filter(row=>!predicate||predicate(row));
      $('#emsSubset').textContent=label+' · '+visible.length+' เหตุ';
      if(visible.length)map.fitBounds(visible.map(({e})=>[e.lat,e.lon]),{padding:[24,24],maxZoom:16});
      $('#emsMap').scrollIntoView({block:'center'});
    };
    $('#emsResults').onclick=e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.dataset.status)focusEvents(row=>row.status===b.dataset.status,emsLabels[b.dataset.status]);
      if(b.dataset.group!==undefined){const [key,g]=entries[Number(b.dataset.group)];focusEvents(row=>row.group===key,g.name,key)}
      if(b.id==='emsAll')focusEvents(null,'ทุกเหตุ');
      if(b.id==='emsClearResult')clearComparison();
      if(b.id==='emsRetry'){draft.placing='b';updateInputs('แตะตำแหน่งใหม่สำหรับจุด B');$('#emsMap').scrollIntoView({block:'center'})}
      if(b.id==='emsSave'){
        try{
          const entry={...summary,id:crypto.getRandomValues(new Uint32Array(4)).join('-')};
          const saved=savedAssessments();
          saved.push(entry);
          localStorage.setItem(emsSavedKey,JSON.stringify(saved));
          b.dataset.savedId=entry.id;b.disabled=true;b.textContent='บันทึกแล้ว';
          renderEmsHistory();
        }catch{updateInputs('บันทึกไม่สำเร็จ กรุณาตรวจพื้นที่เก็บข้อมูลของเบราว์เซอร์')}
      }
    };
    $('#emsResults').scrollIntoView({block:'start'});
  }
  $('#emsRun').onclick=calculate;
  $('#emsClear').onclick=clearComparison;
  drawStations();plotEvents();paintBoundaries();renderEmsHistory();updateInputs();
}
