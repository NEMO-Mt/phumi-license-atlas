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
function stageImport(sheet,kind){
  const f=fields(kind),missing=f.filter(([k,,,req])=>req&&sheet.map[k]<0);
  const updates=new Map();
  if(missing.length)return {missing:missing.map(v=>v[1]),valid:[],issues:[],duplicates:0,noCoords:0,updates};
  const existingEvents=new Map((kind==='events'&&!db.demo?db.events:[]).map(e=>[e.id,e]));
  const ids=new Set((db.demo?[]:db[kind]).map(r=>r.id)),valid=[],issues=[];let duplicates=0,noCoords=0;
  for(const {line,r} of sheet.rows){
    const obj=Object.fromEntries(f.map(([k])=>[k,String(r[sheet.map[k]]??'').trim()]));
    for(const key of (kind==='licenses'?['issued','start','end']:['date']))obj[key]=parseDate(obj[key],sheet.epoch1904);
    const bad=f.filter(([k,,,req])=>req&&!obj[k]).map(v=>v[1]);
    if(bad.length||(kind==='licenses'&&obj.end<obj.start)){issues.push({line,reason:bad.length?'ตรวจ '+bad.join(', '):'วันหมดอายุก่อนวันที่มีผล'});continue}
    obj.area=obj.area||'ไม่ระบุตำบล';
    const lat=obj.lat===''?NaN:Number(obj.lat),lon=obj.lon===''?NaN:Number(obj.lon);
    const ok=Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180&&(lat!==0||lon!==0);
    obj.lat=ok?lat:null;obj.lon=ok?lon:null;
    if(kind==='licenses'){obj.address=[obj.address,obj.village&&'หมู่ '+obj.village,obj.lane&&'ซอย '+obj.lane,obj.road&&'ถนน '+obj.road,obj.province].filter(Boolean).join(' ');
      obj.shop=obj.shop||JSON.stringify([obj.name,obj.area,obj.address]);obj.id=JSON.stringify([obj.id||obj.shop,obj.start,obj.end,obj.issued]);}
    else if(!obj.id){issues.push({line,reason:'ต้องมีรหัสเหตุเพื่อแยกแต่ละเหตุและป้องกันการนับซ้ำ'});continue}
    if(ids.has(obj.id)){
      const old=updates.get(obj.id)||existingEvents.get(obj.id);
      if(old&&old.date===obj.date&&((!old.severity&&obj.severity)||(!old.description&&obj.description))){
        updates.set(old.id,{...old,severity:old.severity||obj.severity,description:old.description||obj.description});
      }else{duplicates++}
      continue;
    }
    ids.add(obj.id);if(!ok)noCoords++;valid.push(obj);
  }
  return {missing:[],valid,issues,duplicates,noCoords,updates};
}
