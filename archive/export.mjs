// A small, uncompressed Office Open XML workbook containing numbers and inline strings.
const encoder = new TextEncoder();
const escape = v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'');
function crc32(bytes) {
  let crc=-1;
  for(const byte of bytes){ crc^=byte; for(let b=0;b<8;b++) crc=(crc>>>1)^((crc&1)?0xedb88320:0); }
  return (crc^-1)>>>0;
}
function header(size,fields) {
  const bytes=new Uint8Array(size), view=new DataView(bytes.buffer);
  for(const [pos,value,width] of fields) width===2?view.setUint16(pos,value,true):view.setUint32(pos,value,true);
  return bytes;
}
function zip(files) {
  const local=[],central=[];let offset=0,centralSize=0;
  for(const [path,xml] of Object.entries(files)){
    const name=encoder.encode(path),data=encoder.encode(xml),crc=crc32(data),n=name.length;
    const first=header(30,[[0,0x04034b50],[4,20,2],[14,crc],[18,data.length],[22,data.length],[26,n,2]]);
    local.push(first,name,data);
    central.push(header(46,[[0,0x02014b50],[4,20,2],[6,20,2],[16,crc],[20,data.length],[24,data.length],[28,n,2],[42,offset]]),name);
    offset+=first.length+n+data.length;centralSize+=46+n;
  }
  const count=Object.keys(files).length;
  return new Blob([...local,...central,header(22,[[0,0x06054b50],[8,count,2],[10,count,2],[12,centralSize],[16,offset]])],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
export function workbook(rows) {
  const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships',main='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel=(target,type)=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+office+'/'+type+'" Target="'+target+'"/></Relationships>';
  const data=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{
    const ref=String.fromCharCode(65+j)+(i+1);
    if(v==null)return '';
    return typeof v==='number'?'<c r="'+ref+'"><v>'+v+'</v></c>':'<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+escape(v)+'</t></is></c>';
  }).join('')+'</row>').join('');
  return zip({'[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels':rel('xl/workbook.xml','officeDocument'),'xl/workbook.xml':'<workbook xmlns="'+main+'" xmlns:r="'+office+'"><sheets><sheet name="学习档案" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':rel('worksheets/sheet1.xml','worksheet'),'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+main+'"><sheetData>'+data+'</sheetData></worksheet>'});
}
export function csv(rows){
 const cell=v=>{let s=String(v??'');if(typeof v==='string' && /^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 return new Blob(['\uFEFF',rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
}
