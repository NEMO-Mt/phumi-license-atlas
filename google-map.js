const mapsKeyName='license-atlas.googleMapsBrowserKey';
let mapsKey='';
try{mapsKey=localStorage.getItem(mapsKeyName)||''}catch{}
let streetViewOnly=false;
let streetMap;
let mapsLoader;
function mapSettings(){
  return '<details class="mapSettings"><summary>เชื่อมชั้นข้อมูลกับ Google Maps</summary><form id="mapsConfig"><label>Maps JavaScript API key <input name="key" type="password" autocomplete="off" placeholder="คีย์สำหรับเว็บไซต์นี้"></label> <button class="btn">บันทึกคีย์</button></form><p class="footnote">ใช้คีย์ที่จำกัดสิทธิ์สำหรับโดเมนนี้เพื่อซ้อนร้าน เหตุ และความหนาแน่นบนแผนที่ถนน คีย์เก็บในเบราว์เซอร์นี้</p></details>';
}
function locationPreview(point){
  if(!hasCoords(point))return;
  const details=document.createElement('details');
  details.className='locationPreview';
  details.innerHTML='<summary>ดูจุดนี้บน Google Maps</summary>';
  details.addEventListener('toggle',()=>{
    if(!details.open||details.querySelector('iframe'))return;
    const frame=document.createElement('iframe');
    frame.title='ตำแหน่งบน Google Maps';frame.allowFullscreen=true;
    frame.src='https://maps.google.com/maps?'+new URLSearchParams({q:point.lat+','+point.lon,z:'17',hl:'th',output:'embed'});
    details.append(frame);
  });
  document.getElementById('detailBody').append(details);
}
function loadGoogle(){
  if(window.google?.maps?.Map)return Promise.resolve();
  if(!mapsLoader)mapsLoader=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    window.atlasGoogleReady=resolve;
    window.gm_authFailure=()=>{mapsFailure();reject(Error('auth'))};
    script.onerror=()=>reject(Error('network'));
    script.src='https://maps.googleapis.com/maps/api/js?'+new URLSearchParams({key:mapsKey,callback:'atlasGoogleReady',loading:'async',language:'th',v:'weekly'});
    document.head.append(script);
  });
  return mapsLoader;
}
function mapsFailure(){
  const node=document.getElementById('googleBase');
  if(node)node.innerHTML='<p class="warn" role="alert">โหลดชั้นข้อมูล Google Maps ไม่สำเร็จ ตรวจคีย์ การอนุญาตโดเมน และการเชื่อมต่อ หรือเลือกดูแผนที่ถนน</p>';
}
function pointGroup(records){
  if(records.length===1){
    const p=records[0];if(p.kind==='shop')shopDialog(p.shop,p.id);else showEvent(p.id);
    return;
  }
  $('#detailBody').innerHTML='<h2>เลือกรายการที่จุดนี้</h2>'+shopButtons(records.filter(p=>p.kind==='shop'))+eventList(records.filter(p=>p.kind==='event'));
  $('#detail').showModal();
}
function visitLayers(addCell,addPoint){
  const groups=new Map(),rad=Math.PI/180,R=6371008.8,k=Math.cos(16*rad);
  const lat=y=>Math.asin(Math.min(1,Math.max(-1,y*500*k/R)))/rad;
  const lon=x=>x*500/(R*rad*k);
  for(const [key,g] of gridDetails){
    if(state.mode==='density'){
      const [x,y]=key.split(',').map(Number);
      addCell({south:lat(y),north:lat(y+1),west:lon(x),east:lon(x+1)},shopDensityColor(g.shops.length),()=>{
        state.selection=key;
        if(page()!=='map'){location.hash='map';return}
        render();
      },key===state.selection);
    }
    for(const p of (state.mode==='points'?g.shops.concat(g.events):g.events)){
      const position=p.lat+','+p.lon;
      if(!groups.has(position))groups.set(position,[]);
      groups.get(position).push(p);
    }
  }
  for(const records of groups.values())addPoint(records);
}
function plotStreetMap(host,points,center,zoom,villages){
  const map=L.map(host,{zoomControl:true,scrollWheelZoom:false});
  streetMap=map;
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
  }).addTo(map);
  if(points.length)map.fitBounds(points.map(p=>[p.lat,p.lon]),{maxZoom:16,padding:[22,22]});
  else map.setView(center,zoom);
  if(villages.length){
    const bounds=L.latLngBounds([]);
    for(const v of villages){
      bounds.extend(v.bounds);
      L.geoJSON(v.feature,{style:{color:'#3c625a',weight:1.2,fillColor:villageColor(v.shops.length),fillOpacity:.73}})
        .bindTooltip(document.createTextNode(v.name+' · '+v.shops.length+' ร้าน'))
        .on('click',()=>villageDialog(v)).addTo(map);
    }
    map.fitBounds(bounds,{padding:[12,12],maxZoom:16});
  }
  visitLayers((b,color,select,selected)=>{
    L.rectangle([[b.south,b.west],[b.north,b.east]],{color:selected?'#132d23':'#52886f',weight:selected?4:1,fillColor:color,fillOpacity:.78}).on('click',select).addTo(map);
  },records=>{
    const p=records[0],event=groupedAccidentLevel(records);
    const title=(records.length>1?records.length+' รายการที่พิกัดนี้':p.name||'อุบัติเหตุ '+p.id)+(event?' · '+event.label:'');
    const icon=L.divIcon({className:'atlasPin '+(event?'eventPin':'shopPin'),iconSize:[22,22],iconAnchor:[11,11]});
    const marker=L.marker([p.lat,p.lon],{icon,title,alt:title,zIndexOffset:event?100:0}).addTo(map);
    if(event)marker.getElement().style.setProperty('--accident-color',event.color);
    marker.getElement().setAttribute('aria-label',title);
    marker.on('click',()=>pointGroup(records));
  });
}
async function drawGoogleBase(){
  const host=document.getElementById('googleBase');if(!host)return;
  const points=[...gridDetails.values()].flatMap(g=>g.shops.concat(g.events));
  const extent=points.reduce((b,p)=>({south:Math.min(b.south,p.lat),north:Math.max(b.north,p.lat),east:Math.max(b.east,p.lon),west:Math.min(b.west,p.lon)}),{south:90,north:-90,east:-180,west:180});
  const center=points.length?{lat:(extent.south+extent.north)/2,lng:(extent.east+extent.west)/2}:{lat:16.246,lng:103.25};
  const span=Math.max(extent.north-extent.south,extent.east-extent.west,.002);
  const zoom=points.length?Math.max(1,Math.min(16,Math.floor(Math.log2(250/span)))):12;
  if(streetViewOnly){
    const frame=document.createElement('iframe');frame.title='Google Maps · แผนที่ถนน';frame.allowFullscreen=true;
    frame.referrerPolicy='strict-origin-when-cross-origin';
    frame.src='https://maps.google.com/maps?'+new URLSearchParams({ll:center.lat+','+center.lng,z:String(zoom),t:'m',hl:'th',output:'embed'});
    host.replaceChildren(frame);return;
  }
  const villages=state.mode==='villages'?villageReport():[];
  const coverage=document.getElementById('villageCoverage');
  if(coverage&&villages.length){
    const r=report(),assigned=villages.reduce((sum,v)=>sum+v.shops.length,0);
    coverage.textContent='ระบุหมู่บ้านจากพิกัดได้ '+fmt(assigned)+' จาก '+fmt(r.active.length)+' ร้าน · อยู่นอกขอบเขต '+fmt(r.mapped.length-assigned)+' · ขาดพิกัด '+fmt(r.active.length-r.mapped.length);
  }
  if(!mapsKey){plotStreetMap(host,points,center,zoom,villages);return}
  try{
    await loadGoogle();if(!host.isConnected)return;
    const api=google.maps,map=new api.Map(host,{center,zoom,mapTypeId:'roadmap',streetViewControl:false,clickableIcons:false});
    if(points.length>1&&span>.002)map.fitBounds(extent,28);
    if(villages.length){
      const bounds=new api.LatLngBounds();
      for(const v of villages){
        map.data.addGeoJson({...v.feature,id:v.index,properties:{index:v.index}});
        bounds.extend(v.bounds.getSouthWest());bounds.extend(v.bounds.getNorthEast());
      }
      map.data.setStyle(feature=>({strokeWeight:1.2,strokeColor:'#3c625a',fillColor:villageColor(villages[feature.getProperty('index')].shops.length),fillOpacity:.73}));
      map.data.addListener('click',e=>villageDialog(villages[e.feature.getProperty('index')]));
      map.fitBounds(bounds,12);
    }
    visitLayers((bounds,fillColor,select,selected)=>{
      const box=new api.Rectangle({map,bounds,fillColor,fillOpacity:.78,strokeWeight:selected?4:1,strokeColor:selected?'#132d23':'#52886f'});
      box.addListener('click',select);
    },records=>{
      const p=records[0],event=groupedAccidentLevel(records);
      const marker=new api.Marker({map,position:{lat:p.lat,lng:p.lon},title:records.length>1?records.length+' รายการ':p.name||p.id,icon:{path:event?'M 0,-1 L 1,0 0,1 -1,0 z':api.SymbolPath.CIRCLE,scale:6,fillColor:event?.color||'#137459',fillOpacity:1,strokeColor:'#fff',strokeWeight:1.3}});
      marker.addListener('click',()=>pointGroup(records));
    });
  }catch{if(host.isConnected)mapsFailure()}
}
document.addEventListener('submit',e=>{
  if(e.target.id!=='mapsConfig')return;e.preventDefault();
  const field=e.target.elements.key,key=field.value.trim();
  try{if(key)localStorage.setItem(mapsKeyName,key);else localStorage.removeItem(mapsKeyName)}catch{field.setCustomValidity('ไม่สามารถบันทึกคีย์ในเบราว์เซอร์ได้');field.reportValidity();return}
  location.reload();
});
