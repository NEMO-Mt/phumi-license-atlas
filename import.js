const licenseFields=[
 ['name','ชื่อสถานประกอบการ',['ชื่อสถานประกอบการ','ชื่อร้าน'],true],['issued','วันที่ออกใบอนุญาต',['วันที่ออกใบอนุญาต','วันออกใบอนุญาต'],true],
 ['start','วันที่มีผลบังคับใช้',['วันที่มีผลบังคับใช้','วันที่เริ่ม','วันเริ่มต้น'],true],['end','วันที่หมดอายุ',['วันที่หมดอายุ','วันหมดอายุ'],true],
 ['area','ตำบล',['ตำบล','แขวง']],['id','เลขที่ใบอนุญาต',['เลขที่ใบอนุญาต','เลขใบอนุญาต','รหัสใบอนุญาต']],['shop','รหัสสถานประกอบการ',['รหัสสถานประกอบการ','รหัสร้าน']],
 ['type','ประเภทกิจการ',['ประเภทกิจการ','ประเภทธุรกิจ','ประเภทร้าน','ประเภทร้านค้า']],['address','เลขที่ตั้ง',['เลขที่ตั้ง','ที่อยู่']],['village','หมู่ที่',['หมู่ที่','หมู่']],['lane','ซอย',['ซอย']],['road','ถนน',['ถนน']],['province','จังหวัด',['จังหวัด']],
 ['lat','ละติจูด',['ละติจูด','ละติจุด','latitude','lat']],['lon','ลองจิจูด',['ลองจิจูด','longitude','lng','lon']]];
const accidentFields=[
  ['date','วันที่เกิดเหตุ',['วันที่เกิดเหตุ','วันเวลาเกิดเหตุ','วันที่'],true],
  ['id','รหัสเหตุ',['รหัสเหตุ','เลขที่เหตุ'],true],
  ...licenseFields.filter(f=>['area','lat','lon'].includes(f[0])),
  ['hospitalKm','ระยะจากเหตุถึงโรงพยาบาล (กม.)',['ระยะจากเหตุถึงโรงพยาบาล(กม.)','ระยะทางไปโรงพยาบาล(กม.)','hospitalkm']],
  ['severity','ความรุนแรง',['ความรุนแรง','ระดับความรุนแรง','ความรุนแรงของอุบัติเหตุ','severity']],
  ['description','รายละเอียดเหตุ',['รายละเอียดเหตุ','รายละเอียดอุบัติเหตุ','รายละเอียด','ลักษณะการเกิดเหตุ','description']]
];
const fields=kind=>kind==='licenses'?licenseFields:accidentFields;
function csvRows(text){
  const s=text.replace(/^\ufeff/,''); const delim=s.split(/\r?\n/,1)[0].includes('\t')?'\t':',';
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<s.length;i++){const c=s[i];
    if(c==='"'){if(quoted&&s[i+1]==='"'){cell+='"';i++}else quoted=!quoted}
    else if(!quoted&&c===delim){row.push(cell);cell=''}
    else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&s[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell=''}
    else cell+=c;
  }
  if(quoted)throw Error('พบเครื่องหมายคำพูดที่ปิดไม่ครบในไฟล์ CSV');
  if(cell||row.length){row.push(cell);rows.push(row)}return rows;
}
const xmlNodes=(root,tag)=>Array.from(root.getElementsByTagNameNS('*',tag));
async function readSheets(file){
  if(/\.csv$/i.test(file.name))return [{name:'CSV',rows:csvRows(await file.text())}];
  if(!/\.xlsx$/i.test(file.name))throw Error('กรุณาเลือกไฟล์ .xlsx หรือ .csv');
  const zip=await JSZip.loadAsync(await file.arrayBuffer());
  const xml=async path=>{const entry=zip.file(path);if(!entry)throw Error('ไม่พบส่วนประกอบของไฟล์ Excel');return new DOMParser().parseFromString(await entry.async('string'),'application/xml')};
  const book=await xml('xl/workbook.xml'),rels=xmlNodes(await xml('xl/_rels/workbook.xml.rels'),'Relationship');
  const shared=zip.file('xl/sharedStrings.xml')?xmlNodes(await xml('xl/sharedStrings.xml'),'si').map(n=>xmlNodes(n,'t').map(t=>t.textContent).join('')):[];
  const epoch1904=['1','true'].includes(xmlNodes(book,'workbookPr')[0]?.getAttribute('date1904'));
  const sheets=[];
  for(const sheet of xmlNodes(book,'sheet')){
    const rel=rels.find(r=>r.getAttribute('Id')===sheet.getAttribute('r:id'));if(!rel||!rel.getAttribute('Type').endsWith('/worksheet'))continue;
    const path=new URL(rel.getAttribute('Target'),'https://workbook.local/xl/workbook.xml').pathname.slice(1);
    const rows=[];
    for(const row of xmlNodes(await xml(path),'row')){
      const cells=[];for(const cell of xmlNodes(row,'c')){
        const ref=(cell.getAttribute('r')||'').match(/^[A-Z]+/)?.[0];if(!ref)continue;
        const col=[...ref].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
        const t=cell.getAttribute('t'),v=xmlNodes(cell,'v')[0]?.textContent??'';
        cells[col]=t==='s'?shared[Number(v)]??'':t==='inlineStr'?xmlNodes(cell,'t').map(n=>n.textContent).join(''):v;
      }
      if(cells.some(v=>String(v).trim())){cells.line=Number(row.getAttribute('r'));rows.push(cells)}
    }
    sheets.push({name:sheet.getAttribute('name'),rows,epoch1904});
  }
  if(!sheets.length)throw Error('ไม่พบชีตข้อมูล');return sheets;
}
const normalize=s=>String(s??'').trim().toLowerCase().replace(/\s/g,'');
function getColumns(sheet,kind){
  const rows=sheet.rows,f=fields(kind);
  if(!rows.length)throw Error('ชีตนี้ไม่มีข้อมูล');
  const hits=r=>r.filter(c=>f.some(x=>x[2].includes(normalize(c)))).length;
  let head=0;rows.slice(0,12).forEach((r,i)=>{if(hits(r)>hits(rows[head]))head=i});
  let first=head,last=head;
  if(head&&hits(rows[head-1]))first--;
  if(last+1<rows.length&&hits(rows[last+1])>0&&!rows[last+1].some(v=>/^\d/.test(String(v).trim())))last++;
  const n=Math.max(...rows.slice(first,last+1).map(r=>r.length));
  const headers=Array.from({length:n},(_,i)=>String(rows[last][i]||rows[first][i]||'คอลัมน์ '+(i+1)).trim());
  const map=Object.fromEntries(f.map(([k,,aliases])=>[k,headers.findIndex(h=>aliases.includes(normalize(h)))]));
  return {headers,map,rows:rows.slice(last+1).map((r,i)=>({line:r.line||last+i+2,r})).filter(v=>v.r.some(x=>String(x??'').trim())),epoch1904:sheet.epoch1904};
}
function parseDate(value,epoch1904){
  const s=String(value??'').trim().replace(/[๐-๙]/g,c=>String(c.charCodeAt(0)-3664));
  let y,m,d;
  if(/^\d{4,5}(\.\d+)?$/.test(s)){const dt=new Date(Date.UTC(epoch1904?1904:1899,epoch1904?0:11,epoch1904?1:30)+Math.floor(Number(s))*86400000);y=dt.getUTCFullYear();m=dt.getUTCMonth()+1;d=dt.getUTCDate()}
  else{const parts=s.match(/^(\d{1,4})[\/-](\d{1,2})[\/-](\d{1,4})(?:$|T|\s)/);if(!parts)return '';
    [y,m,d]=parts[1].length===4?[+parts[1],+parts[2],+parts[3]]:[+parts[3],+parts[2],+parts[1]];if(y>=2400)y-=543;
  }
  const check=new Date(Date.UTC(y,m-1,d));
  return y>=1900&&y<=2200&&check.getUTCFullYear()===y&&check.getUTCMonth()===m-1&&check.getUTCDate()===d?iso(y,m,d):'';
}
const qualityActions={add:'เพิ่ม',update:'เติมรายละเอียดเหตุเดิม',skip:'ข้ามรายการ'};
function stageImport(sheet,kind){
  const schema=fields(kind);
  const missing=schema.filter(([key,,,required])=>required&&!(sheet.map[key]>=0)).map(field=>field[1]);
  const result={missing,valid:[],updates:new Map(),rows:[],boundary:''};
  if(missing.length)return result;
  const source=villageSource();
  result.boundary=source?.name||'ยังตรวจพิกัดนอกพื้นที่ไม่ได้';
  const polygons=source?.features.flatMap(polygonsOf);
  const existing=new Map((db.demo?[]:db[kind]).map(record=>[record.id,record]));
  const seen=new Set(existing.keys());
  for(const {line,r} of sheet.rows){
    const obj=Object.fromEntries(schema.map(([key])=>[key,String(r[sheet.map[key]]??'').trim()]));
    const item={line,name:obj.name||obj.id||'—',action:'add',problems:[]};
    result.rows.push(item);
    function problem(type,detail,block=false){
      item.problems.push({type,detail});
      if(block)item.action='skip';
    }
    for(const [key,label,,required] of schema){
      if(required&&!obj[key])problem('ข้อมูลไม่ครบ','ขาด'+label,true);
    }
    for(const key of kind==='licenses'?['issued','start','end']:['date']){
      const raw=obj[key];
      obj[key]=parseDate(raw,sheet.epoch1904);
      if(raw&&!obj[key])problem('วันที่ผิด',schema.find(f=>f[0]===key)[1]+' “'+raw+'” อ่านไม่ได้',true);
    }
    if(obj.start&&obj.end&&obj.end<obj.start)problem('วันที่ผิด','วันหมดอายุ '+thaiDate(obj.end)+' ก่อนวันเริ่ม '+thaiDate(obj.start),true);
    if(kind==='events'){
      const raw=obj.hospitalKm;
      obj.hospitalKm=raw===''?null:Number(raw);
      if(raw&&(!Number.isFinite(obj.hospitalKm)||obj.hospitalKm<0)){
        problem('ระยะทางผิด','ระยะถึงโรงพยาบาล “'+raw+'” ต้องเป็นกิโลเมตรตั้งแต่ 0 ขึ้นไป');
        obj.hospitalKm=null;
      }
    }
    const lat=Number(obj.lat),lon=Number(obj.lon);
    const coords=obj.lat+' / '+obj.lon;
    if(!obj.lat||!obj.lon||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180||(!lat&&!lon)){
      problem('พิกัดขาดหรือผิด','ละติจูด / ลองจิจูด “'+coords+'” แสดงบนแผนที่ไม่ได้');
      obj.lat=obj.lon=null;
    }else{
      obj.lat=lat;obj.lon=lon;
      if(polygons&&!polygons.some(([outer,...holes])=>inRing(lon,lat,outer)&&!holes.some(h=>inRing(lon,lat,h))))
        problem('นอกพื้นที่',coords+' อยู่นอก '+source.name);
    }
    obj.area=obj.area||'ไม่ระบุตำบล';
    if(kind==='licenses'){
      obj.address=[obj.address,obj.village&&'หมู่ '+obj.village,obj.lane&&'ซอย '+obj.lane,obj.road&&'ถนน '+obj.road,obj.province].filter(Boolean).join(' ');
      obj.shop=obj.shop||JSON.stringify([obj.name,obj.area,obj.address]);
      obj.id=JSON.stringify([obj.id||obj.shop,obj.start,obj.end,obj.issued]);
    }
    if(seen.has(obj.id)){
      const old=result.updates.get(obj.id)||existing.get(obj.id);
      if(kind==='events'&&old&&old.date===obj.date&&((!old.severity&&obj.severity)||(!old.description&&obj.description)||(old.hospitalKm==null&&obj.hospitalKm!=null))){
        if(item.action!=='skip'){
          item.action='update';
          result.updates.set(old.id,{...old,severity:old.severity||obj.severity,description:old.description||obj.description,hospitalKm:old.hospitalKm??obj.hospitalKm});
        }
      }else problem('ข้อมูลซ้ำ','พบรหัสรายการเดียวกันในไฟล์หรือทะเบียนเดิม',true);
    }
    if(item.action==='add'){result.valid.push(obj);seen.add(obj.id)}
  }
  return result;
}
function qualityGroup(row){return row.action==='skip'?'ข้ามรายการ':row.problems.length?'นำเข้าได้แต่ต้องตรวจสอบ':'พร้อมนำเข้า'}
function qualityMatches(row){
  const filter=upload.qualityFilter;
  return (!filter||qualityGroup(row)===filter||row.problems.some(p=>p.type===filter))&&
    row.name.toLowerCase().includes((upload.qualitySearch||'').trim().toLowerCase());
}
function qualityTable(rows){
  return '<div class="overflow"><table><thead><tr><th>แถวต้นฉบับ</th><th>ชื่อร้าน / รหัสเหตุ</th><th>ผลนำเข้า</th><th>ค่าที่พบและเหตุผล</th></tr></thead><tbody>'+
    (rows.map(r=>'<tr><td>'+r.line+'</td><td>'+esc(r.name)+'</td><td>'+qualityActions[r.action]+'</td><td>'+esc(r.problems.map(p=>p.detail).join(' · ')||'ผ่านการตรวจ')+'</td></tr>').join('')||'<tr><td colspan="4">ไม่มีรายการตรงเงื่อนไข</td></tr>')+'</tbody></table></div>';
}
function qualityPanel(stage){
  const groups=['พร้อมนำเข้า','นำเข้าได้แต่ต้องตรวจสอบ','ข้ามรายการ'];
  const types=[...new Set(stage.rows.flatMap(row=>row.problems.map(p=>p.type)))];
  const button=(key,label)=>'<button type="button" class="btn '+((upload.qualityFilter||'')===key?'primary':'')+'" data-quality="'+esc(key)+'">'+label+'</button>';
  return '<h3>ตรวจคุณภาพข้อมูล</h3><p>'+esc(upload.file)+' · '+esc(upload.sheets[upload.index].name)+' · ตรวจ '+stage.rows.length+' แถว</p><div class="tools">'+
    button('','ทุกแถว')+groups.map(g=>button(g,g+' '+stage.rows.filter(r=>qualityGroup(r)===g).length)).join('')+'</div><div class="tools">'+types.map(t=>button(t,t)).join('')+
    '<label>ค้นหาชื่อร้านหรือรหัสเหตุ <input type="search" id="qualitySearch" value="'+esc(upload.qualitySearch)+'"></label></div><p class="footnote">'+esc(stage.boundary)+'</p><div id="qualityRows">'+qualityTable(stage.rows.filter(qualityMatches))+'</div>'+exportControls('import')+
    '<p class="facts">เพิ่ม '+stage.valid.length+' รายการ · อัปเดต '+stage.updates.size+' รายการ · ข้าม '+stage.rows.filter(r=>r.action==='skip').length+' แถว</p>';
}
