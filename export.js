'use strict';

const exportTitles={
  registry:'ทะเบียนร้าน',overview:'ภาพรวมใบอนุญาต',map:'แผนที่พื้นที่',
  ems:'ประเมินจุดจอดรถฉุกเฉิน',survey:'เทียบร้านสำรวจ',import:'รายการที่ต้องแก้'
};
function exportControls(scope){
  const hint=scope==='map'?'เลือกช่องบนแผนที่เพื่อส่งออกรายชื่อร้านในช่องนั้น · ':scope==='registry'?'นับวันคงเหลือจากวันสิ้นงวด · ':'';
  return '<details class="panel section" data-export-scope="'+scope+'"><summary>ส่งออกข้อมูล · '+exportTitles[scope]+'</summary>'+
    '<div class="tools"><label>ตาราง <select aria-label="เลือกตารางที่จะส่งออก"></select></label>'+
    '<button type="button" class="btn" data-format="xlsx">Excel (.xlsx)</button> '+
    '<button type="button" class="btn" data-format="csv">CSV (.csv)</button></div>'+
    '<p class="footnote">'+hint+'เมื่อเลือกหลายตาราง Excel จะแยกชีต ส่วน CSV จะรวมไฟล์ไว้ใน ZIP</p>'+
    '<p class="footnote" role="status"></p></details>';
}

const exportShopHeaders=['รหัสรายการใบอนุญาต','ชื่อสถานประกอบการ','ประเภทกิจการ','ชื่อใบอนุญาต','เล่มที่','วันที่ออก','วันที่มีผล','วันที่หมดอายุ','ที่อยู่','หมู่ที่','ตำบล','ละติจูด','ลองจิจูด'];
const exportDay=s=>s?new Date(s+'T00:00:00Z'):null;
function shopExportRow(l){
  return [l.id,l.name,l.type,l.licenseName,l.volume,exportDay(l.issued),exportDay(l.start),exportDay(l.end),l.address,l.village,l.area,l.lat,l.lon];
}
function exportTable(name,headers,rows,condition=''){
  return {name,headers,rows,condition};
}
function shopExport(name,records,condition){
  return exportTable(name,exportShopHeaders,records.map(shopExportRow),condition);
}
function registryConditions(){
  const coords={all:'ทุกสถานะพิกัด',present:'มีพิกัด',missing:'ไม่มีพิกัด'};
  return [coords[state.regCoords],state.search&&'ค้นหา “'+state.search+'”'].filter(Boolean).join(' · ');
}
function registryExports(r){
  const issued=state.only==='issued', base=issued?'ใบอนุญาตที่ออกในงวด':state.expiry==='expired'?'ทะเบียนถึงวันสิ้นงวด':'ร้านที่มีผล ณ สิ้นงวด';
  const days=Number(state.expiry)||30;
  const visible=visibleRegistryRows(r);
  const condition=base+' · '+registryConditions()+' · ณ '+thaiDate(r.p.end)+(state.expiry==='expired'?' · หมดอายุแล้ว':state.expiry?' · ภายใน '+days+' วัน':'');
  const expiring=expiryRows(visible,r.p.end,days);
  return [shopExport('รายการทะเบียน',visible,condition),shopExport('ใบอนุญาตใกล้หมดอายุ',expiring,condition+' · ภายใน '+days+' วัน')];
}
function overviewExports(r){
  const areas=areaSummary(r).map(([area,[issued,active,mapped,events]])=>[area,issued,active,mapped,db.hasEvents?events:null]);
  const months=monthlyLicenseCounts(r).map((n,i)=>[state.year+543,i+1,LONG_MONTHS[i],n])
    .filter(row=>!state.month||row[1]===state.month);
  return [exportTable('สรุปรายตำบล',['ตำบล','ใบอนุญาตที่ออก (ฉบับ)','ร้านที่มีผล (แห่ง)','ร้านมีพิกัด (แห่ง)','อุบัติเหตุ (เหตุ)'],areas),
    exportTable('ใบอนุญาตรายเดือน',['ปี พ.ศ.','เดือนที่','เดือน','ใบอนุญาตที่ออก (ฉบับ)'],months)];
}
function mapExports(r){
  const grids=new Map(), query=($('#mapSearch')?.value||'').trim().toLocaleLowerCase('th');
  const match=s=>(s.name+' '+s.area+' '+s.address).toLocaleLowerCase('th').includes(query);
  const note=query?'ค้นหาร้าน “'+query+'”':'';
  function cell(record){
    const {x,y}=projectedPoint(record),key=gridCellAt(x,y);
    if(!grids.has(key))grids.set(key,{shops:[],events:0});
    return grids.get(key);
  }
  for(const shop of r.mapped.filter(match))cell(shop).shops.push(shop);
  for(const event of r.events.filter(hasCoords))cell(event).events++;
  const tables=[];
  if(state.selection)tables.push(shopExport('ร้านในช่องที่เลือก',grids.get(state.selection)?.shops||[],['ช่อง '+state.selection,note].filter(Boolean).join(' · ')));
  tables.push(shopExport('ร้านขาดพิกัด',r.active.filter(s=>!hasCoords(s)&&match(s)),note));
  tables.push(exportTable('สรุปรายช่อง',['ช่องกริด','ร้าน (แห่ง)','อุบัติเหตุ (เหตุ)','ร้านต่อ ตร.กม.'],
    [...grids].map(([key,g])=>[key,g.shops.length,db.hasEvents?g.events:null,g.shops.length*4]),
    [note,'กริด 500 × 500 ม. · นับเหตุที่มีพิกัดทุกเหตุในงวด'].filter(Boolean).join(' · ')));
  return tables;
}
function surveyExports(r){
  const rows=surveyRows(r), groups={'ตรงกัน':[],'ไม่แน่ใจ':[],'ไม่พบใบอนุญาต':[]};
  for(const s of rows){
    const status=String(s.matched||'').trim();
    const group=['พบ','ตรงกัน'].includes(status)?'ตรงกัน':['ไม่พบ','ไม่พบใบอนุญาต'].includes(status)?'ไม่พบใบอนุญาต':'ไม่แน่ใจ';
    groups[group].push([s.id,exportDay(s.date),s.name,s.type,s.village,s.area,s.opens,s.closes,s.outcome,s.matched,s.lat,s.lon]);
  }
  const headers=['รหัสสำรวจ','วันที่สำรวจ','ชื่อร้าน','ประเภทกิจการ','หมู่ที่','ตำบล','เวลาเปิด','เวลาปิด','ผลตรวจหน้าร้าน','ผลเทียบจากต้นทาง','ละติจูด','ลองจิจูด'];
  return Object.entries(groups).map(([name,rows])=>exportTable(name,headers,rows,registryConditions()));
}
function importExports(){
  const stage=stageImport(upload.parsed,upload.kind);
  const file=upload.file,sheet=upload.sheets[upload.index].name;
  return [exportTable('รายการที่ต้องแก้',['ไฟล์','ชีต','แถวต้นฉบับ','ชื่อร้าน / รหัสเหตุ','ผลนำเข้า','ประเภทปัญหา','ค่าที่พบและเหตุผล'],
    stage.rows.filter(r=>r.problems.length&&qualityMatches(r)).map(r=>[file,sheet,r.line,r.name,qualityActions[r.action],r.problems.map(p=>p.type).join(' · '),r.problems.map(p=>p.detail).join(' · ')]),
    [file,sheet,stage.boundary,upload.qualityFilter||'ทุกแถว',upload.qualitySearch].filter(Boolean).join(' · '))];
}
function emsExportTables(r,s,result,subset,subsetLabel,shopGroup){
  const rows=result.rows.filter(row=>!subset||subset(row));
  const note='A '+emsCoord(s.a)+' · B '+emsCoord(s.b)+' · รัศมีเส้นตรง '+s.radius+' กม.'+(subset&&subsetLabel?' · '+subsetLabel:'');
  const criteria=['gained','lost','both','outside'];
  const metrics=[
    ['เหตุที่มีพิกัดในขอบเขตรายงาน',rows.length],['ครอบคลุมที่ A',rows.filter(x=>x.before).length],
    ['ครอบคลุมที่ B',rows.filter(x=>x.after).length],['ผลต่าง B − A',rows.reduce((n,x)=>n+Number(x.after)-Number(x.before),0)],
    ...criteria.map(key=>[emsLabels[key],rows.filter(x=>x.status===key).length])
  ];
  const tables=[exportTable('ผลเปรียบเทียบ A-B',['เกณฑ์','จำนวนเหตุ'],metrics,note)];
  const areas=new Map();
  for(const row of rows){
    if(!areas.has(row.group))areas.set(row.group,[result.groups.get(row.group).name,0,0]);
    const counts=areas.get(row.group);counts[1]+=Number(row.before);counts[2]+=Number(row.after);
  }
  tables.push(exportTable('ผลรายพื้นที่',['พื้นที่','จุด A','จุด B','ผลต่าง B − A'],[...areas.values()].map(a=>[...a,a[2]-a[1]]),note));
  const shopCoverage=coverage(shopGroup?r.mapped.filter(shopGroup):r.mapped,s.a,s.b,s.radius);
  const eventHeaders=['รหัสเหตุ','วันที่เกิดเหตุ','เวลา','ตำบล','ความรุนแรง','รายละเอียด','ละติจูด','ลองจิจูด','ผลเปรียบเทียบ'];
  const eventRow=({e,status})=>[e.id,exportDay(e.date),e.time,e.area,e.severity,e.description,e.lat,e.lon,emsLabels[status]];
  tables.push(exportTable('เหตุทุกเกณฑ์',eventHeaders,rows.map(eventRow),note));
  for(const [point,key] of [['A','before'],['B','after']]){
    tables.push(exportTable('เหตุในรัศมี '+point,eventHeaders,rows.filter(row=>row[key]).map(eventRow),note));
    tables.push(shopExport('ร้านในรัศมี '+point,shopCoverage.filter(row=>row[key]).map(row=>row.e),
      'จุด '+point+' '+emsCoord(point==='A'?s.a:s.b)+' · รัศมีเส้นตรง '+s.radius+' กม.'+(shopGroup?' · '+subsetLabel:'')));
  }
  return tables;
}

function tablesForControl(control){
  if(control.getTables)return control.getTables();
  const scope=control.dataset.exportScope;
  return {registry:registryExports,overview:overviewExports,map:mapExports,survey:surveyExports,import:importExports}[scope](report());
}
function updateExportOptions(control){
  const select=control.querySelector('select'),previous=select.value;
  const tables=tablesForControl(control);
  select.replaceChildren();
  if(tables.length>1)select.add(new Option('ทุกตาราง',''));
  for(const t of tables)select.add(new Option(t.name,t.name));
  if([...select.options].some(o=>o.value===previous))select.value=previous;
}
document.addEventListener('toggle',e=>{
  if(e.target.matches?.('[data-export-scope]')&&e.target.open)updateExportOptions(e.target);
},true);
document.addEventListener('click',async e=>{
  const button=e.target.closest('button[data-format]');
  if(!button)return;
  const control=button.closest('[data-export-scope]'),scope=control.dataset.exportScope;
  const status=control.querySelector('[role=status]'),selected=control.querySelector('select').value;
  try{
    button.disabled=true;
    const tables=tablesForControl(control).filter(t=>!selected||t.name===selected);
    if(!tables.length)throw Error('กรุณาเลือกตารางอีกครั้ง');
    const now=new Date(),stamp=iso(now.getFullYear(),now.getMonth()+1,now.getDate());
    const condition=scope==='import'?'':[period().label,state.area||'ทุกตำบล',state.shopType||'ทุกประเภท'].join(' · ');
    const timestamp=now.toLocaleString('th-TH',{dateStyle:'medium',timeStyle:'medium'});
    const files=tables.map(t=>({...t,metadata:[condition,t.condition,'ส่งออกเมื่อ '+timestamp].filter(Boolean).join(' · ')}));
    const name=(selected||exportTitles[scope])+'-'+stamp,format=button.dataset.format;
    const download=await createExport(files,format,stamp);
    const url=URL.createObjectURL(download.blob),a=document.createElement('a');
    a.href=url;a.download=name+'.'+download.ext;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
    status.textContent=download.ext==='zip'?'ดาวน์โหลด ZIP ที่มี CSV แยกตามตารางแล้ว':'ดาวน์โหลด '+a.download+' แล้ว';
  }catch(error){status.textContent='ส่งออกไม่สำเร็จ · '+error.message}
  finally{button.disabled=false}
});
const sheetNamespace='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const documentRels='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRels='http://schemas.openxmlformats.org/package/2006/relationships';

function xmlText(value){
  return String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function excelColumn(n){
  let label='';
  while(n>0){n--;label=String.fromCharCode(65+n%26)+label;n=Math.floor(n/26)}
  return label;
}
function toSheetXml(table){
  const last=excelColumn(table.headers.length);
  const values=[[table.metadata],[],table.headers,...table.rows];
  const cells=values.map((row,i)=>{
    const body=row.map((v,j)=>{
      const ref=excelColumn(j+1)+(i+1);
      if(v==null)return '';
      if(v instanceof Date)return '<c r="'+ref+'" s="1"><v>'+(v.getTime()/86400000+25569)+'</v></c>';
      if(typeof v==='number'&&Number.isFinite(v))return '<c r="'+ref+'"><v>'+v+'</v></c>';
      return '<c r="'+ref+'" t="inlineStr"'+(i===2?' s="2"':'')+'><is><t xml:space="preserve">'+xmlText(v)+'</t></is></c>';
    }).join('');
    return '<row r="'+(i+1)+'">'+body+'</row>';
  }).join('');
  const columns=table.headers.map((header,j)=>{
    let width=Math.max(16,header.length+3);
    for(const row of table.rows)if(typeof row[j]==='string')width=Math.max(width,Math.min(54,row[j].length+3));
    return '<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+width+'" customWidth="1"/>';
  }).join('');
  return '<worksheet xmlns="'+sheetNamespace+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+columns+'</cols><sheetData>'+cells+'</sheetData><autoFilter ref="A3:'+last+values.length+'"/><mergeCells count="1"><mergeCell ref="A1:'+last+'1"/></mergeCells></worksheet>';
}
async function xlsxBlob(tables){
  const zip=new JSZip();
  const rel=(id,type,target)=>'<Relationship Id="'+id+'" Type="'+documentRels+'/'+type+'" Target="'+target+'"/>';
  const relationships=items=>'<Relationships xmlns="'+packageRels+'">'+items+'</Relationships>';
  const override=(path,type)=>'<Override PartName="/'+path+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+type+'+xml"/>';
  const sheetTags=[],sheetRels=[],overrides=[];
  tables.forEach((t,i)=>{
    const number=i+1,id='rId'+number,path='worksheets/sheet'+number+'.xml';
    zip.file('xl/'+path,toSheetXml(t));
    sheetTags.push('<sheet name="'+xmlText(t.name)+'" sheetId="'+number+'" r:id="'+id+'"/>');
    sheetRels.push(rel(id,'worksheet',path));
    overrides.push(override('xl/'+path,'worksheet'));
  });
  zip.file('xl/workbook.xml','<workbook xmlns="'+sheetNamespace+'" xmlns:r="'+documentRels+'"><sheets>'+sheetTags.join('')+'</sheets></workbook>');
  zip.file('xl/_rels/workbook.xml.rels',relationships(sheetRels.join('')+rel('rStyles','styles','styles.xml')));
  zip.file('_rels/.rels',relationships(rel('rBook','officeDocument','xl/workbook.xml')));
  zip.file('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+override('xl/workbook.xml','sheet.main')+override('xl/styles.xml','styles')+overrides.join('')+'</Types>');
  zip.file('xl/styles.xml','<styleSheet xmlns="'+sheetNamespace+'"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><name val="Tahoma"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
  return zip.generateAsync({type:'blob',compression:'DEFLATE',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function csvText(table){
  function field(value){
    if(value==null)return '';
    if(value instanceof Date)return value.toISOString().slice(0,10);
    if(typeof value==='number')return String(value);
    let s=String(value);
    if(/^\s*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  }
  return '\uFEFF'+[[table.metadata],[],table.headers,...table.rows].map(r=>r.map(field).join(',')).join('\r\n')+'\r\n';
}
async function createExport(tables,format,stamp){
  if(format==='xlsx')return {ext:'xlsx',blob:await xlsxBlob(tables)};
  if(tables.length===1)return {ext:'csv',blob:new Blob([csvText(tables[0])],{type:'text/csv;charset=utf-8'})};
  const zip=new JSZip();
  for(const t of tables)zip.file(t.name+'-'+stamp+'.csv',csvText(t));
  return {ext:'zip',blob:await zip.generateAsync({type:'blob',compression:'DEFLATE'})};
}
