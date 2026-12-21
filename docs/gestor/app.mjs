import {readXlsx,parseNFeZip,records,summarize,resolvePeriod,date,bySku} from './import.mjs';
const $=id=>document.getElementById(id), roles=['xml','entradas','compras','resumo','detalhe'];
const labels={xml:'ZIP de NF-e',entradas:'Lançamentos de entrada',compras:'Compras por produto',resumo:'Resumo de vendas',detalhe:'Detalhe de vendas'};
const moeda=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const fmt=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:4});
const fmtMoney=c=>moeda.format(c/100);
const d=v=>v?v.split('-').reverse().join('/'):'—';
let cur=null, cmc='geral', generation=0;
const el=(tag,s,className)=>{const e=document.createElement(tag);if(s!==undefined)e.textContent=s;if(className)e.className=className;return e};
const showTab=(t)=>{
  for(const a of document.querySelectorAll('main>section'))a.hidden=a.id!==t;
  for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===t));
};
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>showTab(b.dataset.tab);
for(const b of document.querySelectorAll('[data-cmc]'))b.onclick=()=>{cmc=b.dataset.cmc;for(const x of document.querySelectorAll('[data-cmc]'))x.setAttribute('aria-pressed',String(x===b));drawCmc()};
const warn=s=>$('alerts').append(el('p',s,'warning'));
const card=(label,value,foot)=>{const c=el('div',undefined,'stat');c.append(el('span',label),el('strong',value),el('small',foot));$('cards').append(c)};
function drawCmc(){
  $('cmc-titulo').textContent=({geral:'CMC geral',categoria:'CMC por categoria',setor:'CMC por setor'})[cmc];
  $('cmc-explica').textContent=({geral:'Faltam conciliar XML, lançamentos, devoluções e compras por produto. As fontes se sobrepõem e não são somadas.',categoria:'Sem vínculo entre SKU, unidade de compra e categoria. Não distribuir custos por nome aproximado.',setor:'Sem vínculo cadastrado ou regra validada entre SKU, categoria e setor. Não repartir custos por estimativa.'})[cmc];
  $('cmc-bruto').textContent=cur?.data.entradas?'Controle auxiliar de entradas: '+fmtMoney(cur.stats.entryCents)+' em '+fmt.format(cur.stats.spanEntries)+' lançamentos no período; não representa CMC apurado.':'Sem controle de lançamentos importado.';
}
function drawSku(){
  const region=$('resultado-vendas');region.replaceChildren();
  if(!cur?.data.resumo){region.append(el('p','Sem vendas resumidas importadas.'));return}
  const rows=bySku(cur.stats.sales,$('buscar-sku').value);
  if(!rows.length){region.append(el('p','Nenhum código ou produto encontrado.'));return}
  region.append(el('p',fmt.format(rows.length)+' combinações de código e unidade. Mostrando até 20.'));
  for(const r of rows.slice(0,20)){
    const a=el('div',undefined,'sale'),c=el('span'), b=el('span'),v=el('span');
    c.append(el('strong',r.name||'Produto sem nome'),el('small','Código '+r.sku+' · '+(r.unit||'unidade não informada')));
    b.append(el('strong',fmt.format(r.qty)+' vendidos'),el('small',fmt.format(r.operation)+' operações'));
    v.append(el('strong',fmtMoney(r.amount)),el('small','No resumo de origem'));
    a.append(c,b,v);region.append(a);
  }
}
$('buscar-sku').oninput=drawSku;
function draw(){
 $('cards').replaceChildren();$('alerts').replaceChildren();
 if(!cur){$('escopo').textContent='Nenhuma prévia disponível.';drawSku();drawCmc();return}
 const {data,stats:s,errors}=cur;
 $('escopo').textContent='Período solicitado: '+d(s.from)+' a '+d(s.to)+'. Leitura local; nenhum dado gravado e nenhum fechamento gerado.';
 for(const [role,msg] of Object.entries(errors))warn(labels[role]+': '+msg);
 const missing=roles.filter(r=>r!=='detalhe'&&!data[r]&&!errors[r]).map(r=>labels[r]);
 if(missing.length)warn('Fontes não carregadas: '+missing.join(', ')+'.');
 if(data.entradas){
   const x=data.entradas;
   card('Controle bruto de entradas',fmtMoney(s.entryCents),fmt.format(s.spanEntries)+' no período por ENTRADA; '+fmt.format(s.rowsEntry)+' lançamentos válidos no arquivo. Não é CMC.');
   if(x.invalid||x.conflicts||x.duplicates)warn('Entradas: '+x.invalid+' linhas inválidas, '+x.conflicts+' chaves conflitantes excluídas e '+x.duplicates+' duplicadas ignoradas.');
   if(!s.entrySpan||s.from<s.entrySpan[0]||s.to>s.entrySpan[1])warn('Os lançamentos não comprovam cobertura de todo o período. Datas observadas de ENTRADA: '+(s.entrySpan?s.entrySpan.map(d).join(' a '):'nenhuma')+'. Dias sem linha não são saldo zero.');
 }
 if(data.xml){
   const x=data.xml;
   card('NF-e únicas / itens XML',fmt.format(s.noteCount)+' / '+fmt.format(s.itemCount),'Arquivo inteiro; '+fmt.format(s.emittedCount)+' notas por EMISSÃO no período. Não equivale a ENTRADA.');
   if(x.duplicate||x.conflitantes||x.invalid||x.missingStatus||x.notAuthorized||x.badItems)warn('XML: '+x.duplicate+' repetições, '+x.conflitantes+' chaves conflitantes excluídas, '+x.invalid+' XMLs inválidos, '+x.missingStatus+' sem protocolo informado, '+x.notAuthorized+' com status não aceito e '+x.badItems+' itens com unidade/valor/quantidade a conferir.');
   if(!s.emissionSpan||s.from<s.emissionSpan[0]||s.to>s.emissionSpan[1])warn('O ZIP não comprova cobertura de todo o período. Datas observadas de EMISSÃO: '+(s.emissionSpan?s.emissionSpan.map(d).join(' a '):'nenhuma')+'.');
 }
 if(data.compras)card('Compras por produto',fmt.format(s.purchaseLines)+' linhas','Somente referência por ID e unidade. Exportação sem data por item; compras não são adicionadas às NF-e/lançamentos.');
 if(data.resumo){
   card('Vendas · arquivo de origem',fmtMoney(s.salesSourceCents),fmt.format(s.distinctSales)+' códigos internos; '+fmt.format(s.salesLines)+' linhas no resumo.');
   if(s.salesPeriodCents===null)warn('Receita do período selecionado indisponível. Resumo sem datas por linha; não rateamos o total.');
   else card('Vendas · período declarado',fmtMoney(s.salesPeriodCents),'Período informado por você coincide; o arquivo não comprova o filtro.');
   if(data.resumo.invalid)warn('Resumo: '+fmt.format(data.resumo.invalid)+' linhas numéricas não puderam ser validadas.');
 }
 if(data.detalhe){
   card('Detalhe · só auditoria',fmt.format(s.detailLines)+' linhas','Subtotais e grupos textuais ignorados; este arquivo não entra na receita.');
   if(data.resumo&&s.detailExtras)warn(fmt.format(s.detailExtras)+' códigos aparecem só no detalhe. Mantidos fora da receita; revise a diferença de horário, se necessário.');
 }
 warn('NF-e, lançamentos, compras por produto e vendas são fontes distintas. Nada foi unido ou totalizado entre fontes.');
 drawSku();drawCmc();
}
$('executar').onclick=async()=>{
  const g=++generation;
  let range,vA,vB;
  try {
    range=resolvePeriod($('inicio').value,$('fim').value);
    vA=$('vInicio').value;vB=$('vFim').value;
    if(vA||vB)resolvePeriod(vA,vB);
    if(!roles.some(r=>$(r).files.length))throw Error('Selecione pelo menos um arquivo para conferir.');
  }catch(e){$('status').textContent=e.message;return}
  $('executar').disabled=true;$('status').textContent='Conferindo os arquivos no navegador…';
  const data={},errors={};
  try{
    for(const r of roles){
      const f=$(r).files[0];if(!f)continue;
      if(f.size>41943040){errors[r]='Arquivo acima de 40 MB.';continue}
      try{
        const b=new Uint8Array(await f.arrayBuffer());
        data[r]=r==='xml'?await parseNFeZip(b):records(await readXlsx(b),r);
      }catch(e){errors[r]=String(e.message||'Falha na leitura.').slice(0,180);}
      if(g!==generation)return;
    }
    cur={data,errors,stats:summarize(data,...range,vA,vB)};draw();showTab('conferencia');
    $('status').textContent=Object.keys(errors).length?'Prévia parcial. Confira os avisos.':'Prévia concluída. Nada foi salvo.';
  }finally{if(g===generation)$('executar').disabled=false}
};
$('limpar').onclick=()=>{generation++;cur=null;for(const r of roles)$(r).value='';for(const id of ['inicio','fim','vInicio','vFim','buscar-sku'])$(id).value='';$('executar').disabled=false;$('status').textContent='Prévia apagada da tela.';draw();};
draw();
