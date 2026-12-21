const MB=1024*1024, MAX_INPUT=40*MB, MAX_PART=70*MB, MAX_TOTAL=150*MB;
const td=new TextDecoder('utf-8',{fatal:true});
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?(n>>>1)^0xedb88320:n>>>1;return n>>>0});
function crc32(b){let c=0xffffffff;for(const x of b)c=(c>>>8)^crcTable[(c^x)&255];return (c^0xffffffff)>>>0}
const fail=()=>{throw Error('Arquivo ZIP/XLSX inválido, criptografado ou acima dos limites.')};
export function archive(bytes) {
  if(!(bytes instanceof Uint8Array)||bytes.length>MAX_INPUT||bytes.length<22)fail();
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u=(n)=>v.getUint16(n,true),d=(n)=>v.getUint32(n,true);
  let e=bytes.length-22;
  for(;e>=Math.max(0,bytes.length-65557);e--)if(d(e)===0x06054b50&&e+22+u(e+20)===bytes.length)break;
  if(e<Math.max(0,bytes.length-65557)||u(e+4)||u(e+6)||u(e+8)!==u(e+10))fail();
  const n=u(e+10), start=d(e+16), size=d(e+12);
  if(n>3000||start+size!==e)fail();
  let p=start,total=0;const files=new Map();
  for(let j=0;j<n;j++){
    if(p+46>e||d(p)!==0x02014b50)fail();
    const flag=u(p+8),method=u(p+10),crc=d(p+16),csize=d(p+20),usize=d(p+24),nl=u(p+28),xl=u(p+30),cl=u(p+32),off=d(p+42),np=p+46+nl+xl+cl;
    if(np>e||!nl||nl>1024||flag&0x41||u(p+34)||![0,8].includes(method)||usize>MAX_PART||(total+=usize)>MAX_TOTAL||off+30>start)fail();
    let name;try{name=td.decode(bytes.subarray(p+46,p+46+nl))}catch{fail()}
    if(/[\\\0]/.test(name)||name.startsWith('/')||name.includes(':')||name.split('/').some(x=>x==='..'||x==='.')||files.has(name))fail();
    if(d(off)!==0x04034b50||u(off+6)!==flag||u(off+8)!==method)fail();
    const ln=u(off+26), at=off+30+ln+u(off+28);
    if(ln!==nl||at+csize>start||at<off+30||!bytes.subarray(off+30,off+30+ln).every((value,index)=>value===bytes[p+46+index]))fail();
    if(method===0&&csize!==usize)fail();
    if(!name.endsWith('/'))files.set(name,{at,csize,usize,crc,method});
    p=np;
  }
  if(p!==e)fail();
  return {names:[...files.keys()],async read(name){
    const f=files.get(name);if(!f)throw Error('Parte obrigatória do arquivo ausente.');
    const b=bytes.subarray(f.at,f.at+f.csize);let out;
    if(f.method===0)out=b;
    else {
      if(typeof DecompressionStream!=='function')throw Error('Navegador sem suporte à leitura ZIP. Experimente Chrome ou Edge atualizado.');
      let reader;try{reader=new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()}catch{throw Error('Este navegador não consegue abrir ZIP localmente. Atualize-o antes de importar.')}
      let w=0;out=new Uint8Array(f.usize);
      try{for(;;){const {done,value}=await reader.read();if(done)break;if(w+value.length>f.usize){await reader.cancel();fail()}out.set(value,w);w+=value.length}if(w!==f.usize)fail()}catch{fail()}
    }
    if(crc32(out)!==f.crc)fail();return out;
  }};
}
export function xmlDoc(b){
  const s=typeof b==='string'?b:td.decode(b);
  if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error('XML com declaração não permitida.');
  const x=new DOMParser().parseFromString(s,'application/xml');
  if(x.getElementsByTagNameNS('*','parsererror').length)throw Error('Parte XML inválida.');
  return x;
}
const all=(n,s)=>[...n.getElementsByTagNameNS('*',s)];
const child=(n,s)=>[...n.children].find(x=>x.localName===s);
const val=(n,s)=>n?child(n,s)?.textContent?.trim()||'':'';
function numcol(ref){
  const m=/^([A-Z]{1,3})\d+$/.exec(ref);
  if(!m)throw Error('Referência de coluna inválida.');
  return [...m[1]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
}
export async function readXlsx(bytes) {
  const zip=archive(bytes);
  if(!zip.names.includes('xl/workbook.xml'))throw Error('Selecione um Excel .xlsx.');
  const book=xmlDoc(await zip.read('xl/workbook.xml'));
  if(all(book,'workbookPr')[0]?.getAttribute('date1904')==='1')throw Error('Calendário Excel 1904 não suportado.');
  const sheet=all(book,'sheet').find(e=>!['hidden','veryHidden'].includes(e.getAttribute('state')));
  if(!sheet)throw Error('Nenhuma aba visível no Excel.');
  const rid=sheet.getAttribute('r:id')||[...sheet.attributes].find(a=>a.localName==='id')?.value;
  const rels=xmlDoc(await zip.read('xl/_rels/workbook.xml.rels'));
  const rel=all(rels,'Relationship').find(e=>e.getAttribute('Id')===rid);
  const t=rel?.getAttribute('Target')||'';
  const part=t.startsWith('/')?t.slice(1):'xl/'+t;
  if(rel?.getAttribute('TargetMode')==='External'||!/^xl\/worksheets\/[^/]+\.xml$/.test(part))throw Error('Aba externa ou estrutura de Excel não suportada.');
  let shared=[];
  if(zip.names.includes('xl/sharedStrings.xml')){
    shared=all(xmlDoc(await zip.read('xl/sharedStrings.xml')),'si').map(e=>all(e,'t').map(x=>x.textContent).join(''));
  }
  const ws=xmlDoc(await zip.read(part));const rows=[];
  for(const row of all(ws,'row')){
    const cells=[];
    for(const c of row.children){
      if(c.localName!=='c')continue;
      const i=numcol(c.getAttribute('r')||'');
      if(i>80)continue;
      const type=c.getAttribute('t'), v=val(c,'v');
      if(type==='s'){
        const j=Number(v);
        if(v===''||!Number.isInteger(j)||j<0||j>=shared.length)throw Error('Texto de célula inválido.');
        cells[i]=shared[j];
      }else if(type==='inlineStr')cells[i]=child(c,'is')?all(child(c,'is'),'t').map(n=>n.textContent).join(''):'';
      else if(type==='e'||type==='b')cells[i]=null;
      else cells[i]=v||null;
    }
    if(cells.some(v=>v!==null&&v!==''&&v!==undefined))rows.push(cells);
    if(rows.length>90000)throw Error('Planilha acima de 90 mil linhas por aba.');
  }
  if(!rows.length)throw Error('Planilha sem linhas.');
  return rows;
}
export async function parseNFeZip(bytes) {
  const zip=archive(bytes), files=zip.names.filter(n=>n.toLowerCase().endsWith('.xml'));
  if(!files.length)throw Error('O ZIP não contém XML de NF-e.');
  const seen=new Map(), conflict=new Set();
  let invalid=0, duplicate=0, missingStatus=0, notAuthorized=0, badItems=0;
  for(const name of files){
    let parsed;
    try {
      const raw=await zip.read(name), xp=xmlDoc(raw), info=all(xp,'infNFe')[0], prot=all(xp,'infProt')[0];
      const key=(info?.getAttribute('Id')||'').replace(/^NFe/,'');
      const pkey=val(prot,'chNFe'), status=val(prot,'cStat');
      if(!info||!/^\d{44}$/.test(key)||(pkey&&pkey!==key))throw Error();
      if(status&&!['100','150'].includes(status)){notAuthorized++;continue}
      if(!status)missingStatus++;
      const ide=child(info,'ide'), emission=(val(ide,'dhEmi')||val(ide,'dEmi')).slice(0,10);
      if(!date(emission))throw Error();
      const items=[];
      for(const det of info.children){
        if(det.localName!=='det')continue;
        const pr=child(det,'prod');
        const q=number(val(pr,'qCom')), value=cents(val(pr,'vProd'));
        const unit=val(pr,'uCom').toUpperCase();
        if(q===null||q<=0||value===null||!unit)badItems++;
        items.push({supplierCode:val(pr,'cProd'),ean:val(pr,'cEAN'),name:val(pr,'xProd'),unit,q,value});
      }
      if(!items.length)throw Error();
      parsed={key,emission,items,fingerprint:crc32(raw),length:raw.length};
    } catch {invalid++;continue}
    const old=seen.get(parsed.key);
    if(old){
      if(old.fingerprint===parsed.fingerprint&&old.length===parsed.length)duplicate++;else conflict.add(parsed.key);
    }else seen.set(parsed.key,parsed);
  }
  const notes=[...seen.values()].filter(x=>!conflict.has(x.key));
  return {notes,files:files.length,duplicate,conflitantes:conflict.size,invalid,missingStatus,notAuthorized,badItems};
}
export const token=(v)=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/\s+/g,' ').trim().toUpperCase();
export function date(v){
  const s=String(v??'').trim();
  let a=/^(\d{4})-(\d{2})-(\d{2})(?:[ T].*)?$/.exec(s);
  if(!a){const m=/^(\d{2})\/(\d{2})\/(\d{4})(?:[ T].*)?$/.exec(s);if(m)a=[null,m[3],m[2],m[1]];}
  if(a){const t=[a[1],a[2],a[3]].join('-'),p=new Date(t+'T00:00:00Z');return Number.isFinite(+p)&&p.toISOString().slice(0,10)===t?t:null;}
  if(/^\d{5}(?:\.\d+)?$/.test(s)&&+s>25568&&+s<73050)return new Date(Date.UTC(1899,11,30)+Math.floor(+s)*86400000).toISOString().slice(0,10);
  return null;
}
function dec(v){
  let s=String(v??'').trim().replace(/R\$\s*/gi,'').replace(/\s+/g,'');
  if(!s)return null;
  if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');
  return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d{1,2})?$/i.test(s)&&Number.isFinite(+s)?s:null;
}
export function number(v){const s=dec(v);return s===null?null:+s}
export function cents(v){const s=dec(v);if(s===null)return null;const n=+s,result=Math.sign(n)*Math.round((Math.abs(n)+Number.EPSILON)*100);return Number.isSafeInteger(result)?result:null}
const id=(v)=>/^\d+$/.test(String(v??'').trim())?String(v).trim():null;
const index=(h,col)=>{const n=h.indexOf(token(col));if(n<0)throw Error('Coluna obrigatória ausente: '+col);return n;}
export function records(rows, role) {
  let p=0;
  const first=rows.slice(0,25).findIndex(r=>r?.some(v=>['IDLOJA','CODIGO INTERNO'].includes(token(v))));
  if(first<0)throw Error('Cabeçalho de relatório não identificado.');
  const h=rows[first].map(token), rest=rows.slice(first+1), map=new Map(), counters={ignored:0,invalid:0,duplicates:0,conflicts:0};
  if(role==='entradas'){
    const k=index(h,'ID_NFENTRADA'), l=index(h,'IDLOJA'), e=index(h,'ENTRADA'), m=index(h,'EMISSÃO'), v=index(h,'VALOR');
    const conflicts=new Set();
    for(const r of rest){
      const j=id(r[k]);if(!j){counters.ignored++;continue}
      const loja=String(r[l]??'').trim(), entrance=date(r[e]), emission=date(r[m]), amount=cents(r[v]), key=loja+'|'+j;
      if(!loja||!entrance||amount===null){counters.invalid++;continue}
      const old=map.get(key),entry={key,entrance,emission,amount};
      if(old){if(old.entrance===entrance&&old.emission===emission&&old.amount===amount)counters.duplicates++;else conflicts.add(key);}
      else map.set(key,entry);
    }
    for(const c of conflicts)map.delete(c);counters.conflicts=conflicts.size;
    return {role,rows:[...map.values()],...counters};
  }
  if(role==='compras'){
    const k=index(h,'ID_PRODUTO'), q=index(h,'QTD.'), u=index(h,'UND'), v=index(h,'TOTAL (R$)'), nm=index(h,'ITEM');
    const items=[];
    for(const r of rest){
      const sku=id(r[k]);if(!sku){counters.ignored++;continue}
      const qty=number(r[q]), unit=token(r[u]), amount=cents(r[v]);
      if(!unit||qty===null||amount===null){counters.invalid++;continue}
      items.push({sku,qty,unit,amount,name:String(r[nm]??'').slice(0,160)});
    }
    return {role,rows:items,...counters,hasDate:false};
  }
  if(role!=='resumo'&&role!=='detalhe')throw Error('Tipo inválido.');
  const k=index(h,'CÓDIGO INTERNO'), q=index(h,'QTDE VENDA'), o=index(h,'QTDE OPERAÇÃO'), u=index(h,'UND VENDA'), v=index(h,'VALOR VENDA TOTAL (R$)'), nm=index(h,'NOME DO ITEM');
  // O layout diferencia resumo (operação antes da quantidade) e detalhe (unidade primeiro).
  if(role==='resumo'&&!(o<q&&q<u)||role==='detalhe'&&!(u<q&&q<o))throw Error('Este arquivo está no campo de vendas errado. Resumo e detalhe têm colunas em ordens diferentes.');
  const items=[];
  for(const r of rest){
    const sku=id(r[k]);if(!sku){counters.ignored++;continue}
    const qty=number(r[q]), operation=number(r[o]), unit=token(r[u]), amount=cents(r[v]);
    if(qty===null||amount===null){counters.invalid++;continue}
    items.push({sku,name:String(r[nm]??'').slice(0,160),unit,qty,operation,amount});
  }
  return {role,rows:items,...counters,hasDate:false};
}
const sum=(rs,key)=>rs.reduce((n,r)=>n+r[key],0);
const active=(a,b,s)=>s&&s>=a&&s<=b;
const lifespan=(rows,key)=>{const dates=rows.map(x=>x[key]).filter(Boolean).sort();return dates.length?[dates[0],dates.at(-1)]:null};
export function resolvePeriod(a,b){
  const lo=date(a),hi=date(b);
  if(!lo||!hi||lo>hi)throw Error('Informe um período válido de início e fim.');
  return [lo,hi];
}
export function summarize(data,from,to,salesFrom,salesTo){
  [from,to]=resolvePeriod(from,to);
  const logs=data.entradas?.rows||[], notes=data.xml?.notes||[], sales=data.resumo?.rows||[], detail=data.detalhe?.rows||[];
  const uniqueSales=new Set(sales.map(x=>x.sku));
  const summaryOnly=detail.length?new Set(detail.map(x=>x.sku).filter(x=>!uniqueSales.has(x))).size:0;
  const chosen=logs.filter(r=>active(from,to,r.entrance));
  const emitted=notes.filter(n=>active(from,to,n.emission));
  const srlo=date(salesFrom), srhi=date(salesTo), samePeriod=Boolean(srlo&&srhi&&srlo===from&&srhi===to);
  return {
    from,to,entrySpan:lifespan(logs,'entrance'),emissionSpan:lifespan(notes,'emission'),
    rowsEntry:logs.length, spanEntries:chosen.length, entryCents:sum(chosen,'amount'),
    noteCount:notes.length,itemCount:notes.reduce((n,x)=>n+x.items.length,0),
    emittedCount:emitted.length, distinctSales:uniqueSales.size, salesLines:sales.length,
    salesSourceCents:sum(sales,'amount'), salesPeriodCents:samePeriod&&data.resumo?sum(sales,'amount'):null, salesFrom:srlo,salesTo:srhi,
    detailLines:detail.length,detailExtras:summaryOnly, purchaseLines:data.compras?.rows.length||0,
    sales
  }
}
export function bySku(rows, searched){
  const out=new Map(),term=token(searched);
  for(const r of rows){
    if(term&&!r.sku.includes(term)&&!token(r.name).includes(term))continue;
    const key=r.sku+'|'+r.unit;
    const c=out.get(key)||{...r,qty:0,operation:0,amount:0};
    c.qty+=r.qty;c.operation+=r.operation??0;c.amount+=r.amount;out.set(key,c);
  }
  return [...out.values()].sort((a,b)=>b.amount-a.amount);
}
