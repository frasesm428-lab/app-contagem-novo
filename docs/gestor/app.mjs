import {readXlsx,parseNFeZip,records,summarize,resolvePeriod,date,bySku} from './import.mjs';
const $=id=>document.getElementById(id), roles=['xml','entradas','compras','resumo','detalhe'];
const labels={xml:'ZIP de NF-e',entradas:'Lançamentos de entrada',compras:'Compras por produto',resumo:'Resumo de vendas',detalhe:'Detalhe de vendas'};
const moeda=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const fmt=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:4});
const fmtMoney=c=>moeda.format(c/100);
const d=v=>v?v.split('-').reverse().join('/'):'—';
let cur=null, cmc='geral', generation=0;
const el=(tag,s,className)=>{const e=document.createElement(tag);if(s!==undefined)e.textContent=s;if(className)e.className=className;return e};
let visao='fontes', stale=false;
const narrow=matchMedia('(max-width:760px)');
function menu(open){document.body.classList.toggle('fechado',!open);$('alternar').setAttribute('aria-expanded',String(open))}
menu(!narrow.matches);narrow.onchange=()=>menu(!narrow.matches);
$('alternar').onclick=()=>menu(document.body.classList.contains('fechado'));
const showTab=(t,foco)=>{
  for(const a of document.querySelectorAll('main>section'))a.hidden=a.id!==t;
  for(const b of document.querySelectorAll('[data-tab]')){
    if(b.dataset.tab===t&&(!b.dataset.foco||b.dataset.foco===(foco||'inicio')))b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  }
  document.body.dataset.tela=t;
  if(narrow.matches)menu(false);
  scrollTo(0,0);
  (foco?$(foco):$('conteudo')).focus();
};
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>showTab(b.dataset.tab,b.dataset.foco);
const press=(attr,fn)=>{const all=document.querySelectorAll('['+attr+']');for(const b of all)b.onclick=()=>{for(const x of all)x.setAttribute('aria-pressed',String(x===b));fn(b)}};
press('data-cmc',b=>{cmc=b.dataset.cmc;drawCmc()});
press('data-visao',b=>{visao=b.dataset.visao;$('buscar-sku').value='';drawTable()});
const warn=s=>$('alerts').append(el('p',s,'warning'));
function ficha(title,pairs){
  $('ficha-titulo').textContent=title;
  $('ficha-dados').replaceChildren(...pairs.flatMap(([k,v])=>[el('dt',k),el('dd',v)]));
  $('ficha').showModal();
}
$('fechar').onclick=()=>$('ficha').close();
function drawCmc(){
  $('cmc-titulo').textContent=({geral:'CMC geral',categoria:'CMC por categoria',setor:'CMC por setor'})[cmc];
  $('cmc-explica').textContent=({geral:'Faltam conciliar XML, lançamentos, devoluções e compras por produto. As fontes se sobrepõem e não são somadas.',categoria:'Sem vínculo entre SKU, unidade de compra e categoria. Não distribuir custos por nome aproximado.',setor:'Sem vínculo cadastrado ou regra validada entre SKU, categoria e setor. Não repartir custos por estimativa.'})[cmc];
  $('cmc-bruto').textContent=!stale&&cur?.data.entradas?'Controle auxiliar de entradas: '+fmtMoney(cur.stats.entryCents)+' em '+fmt.format(cur.stats.spanEntries)+' lançamentos no período; não representa CMC apurado.':'Sem controle de lançamentos importado.';
}
const n=v=>fmt.format(v);
const pl=(v,um,varios)=>n(v)+' '+(v===1?um:varios);
// Contagens de leitura de cada fonte, sem unir nem somar fontes.
function leitura(r){
  const x=stale?null:cur?.data[r];
  if(!stale&&cur?.errors[r])return {estado:'Recusado',lido:'Nada',fora:'Arquivo inteiro',motivo:cur.errors[r],dup:0,div:0};
  if(!x)return {estado:stale?'A reconferir':'Não carregado',lido:'—',fora:'—',motivo:stale?'O período ou os arquivos mudaram.':r==='detalhe'?'Opcional.':'Fonte ausente.',dup:0,div:0};
  if(r==='xml'){
    const out=x.duplicate+x.conflitantes+x.invalid+x.notAuthorized;
    return {estado:out||x.missingStatus||x.badItems?'Lido com ressalvas':'Lido',lido:pl(x.notes.length,'nota','notas'),fora:out?pl(out,'ocorrência','ocorrências'):'Nada',dup:x.duplicate,div:x.conflitantes+x.invalid+x.notAuthorized+x.missingStatus+x.badItems,
      motivo:`${x.files} XML no ZIP. ${x.duplicate} repetições, ${x.conflitantes} chaves conflitantes excluídas, ${x.invalid} XMLs inválidos, ${x.notAuthorized} com status não aceito, ${x.missingStatus} sem protocolo e ${x.badItems} itens a conferir (os dois últimos permanecem lidos).`};
  }
  const out=x.invalid+x.conflicts+x.duplicates+x.ignored;
  return {estado:x.invalid||x.conflicts||x.duplicates?'Lido com ressalvas':'Lido',lido:pl(x.rows.length,'linha','linhas'),fora:out?pl(out,'ocorrência','ocorrências'):'Nada',dup:x.duplicates,div:x.invalid+x.conflicts,
    motivo:`${x.invalid} linhas inválidas, ${x.conflicts} chaves conflitantes excluídas, ${x.duplicates} duplicadas ignoradas e ${x.ignored} linhas sem código (cabeçalhos, subtotais ou grupos).`};
}
function table(cols,rows){
  const region=$('resultado-vendas');region.replaceChildren();
  if(!rows.length){region.append(el('p',cur?'Nenhum dado desta fonte para mostrar.':'Carregue os arquivos para ver esta tabela.','vazio'));return}
  region.append(el('p',rows.length>200?`Mostrando 200 de ${n(rows.length)} linhas. Use a busca.`:pl(rows.length,'linha','linhas')));
  const box=el('div',undefined,'rolagem'),t=el('table'),head=t.createTHead().insertRow(),tb=t.createTBody();
  for(const [name,num] of cols)head.append(el('th',name,num?'num':''));
  for(const row of rows.slice(0,200)){
    const tr=tb.insertRow(),open=()=>ficha(row.title,row.pairs);
    row.cells.forEach((v,i)=>{
      const td=tr.insertCell();td.className=cols[i][1]?'num':'';td.dataset.label=cols[i][0];
      td.append(i?el('span',v):el('button',v,'link'));
      if(!i&&row.mobile)td.append(el('small',row.mobile,'mobile-meta'));
    });
    tr.onclick=open;
  }
  box.append(t);region.append(box);
}
function drawTable(){
  const q=$('buscar-sku').value,low=q.trim().toLowerCase();
  const match=(...v)=>!low||v.join(' ').toLowerCase().includes(low);
  const row=(cells,pairs,title=cells[0],mobile='')=>({cells,title,pairs,mobile});
  if(stale){const region=$('resultado-vendas');region.replaceChildren(el('p','A prévia anterior ficou desatualizada. Confira novamente para mostrar as tabelas.','vazio'));return;}
  const data=cur?.data||{};
  if(visao==='fontes'){
    table([['Fonte'],['Situação'],['Lido',1],['Fora',1]],!cur?[]:roles.filter(r=>match(labels[r])).map(r=>{const l=leitura(r);return row([labels[r],l.estado,l.lido,l.fora],[['Situação',l.estado],['Lido',l.lido],['Ficou de fora',l.fora],['Detalhe',l.motivo]])}));
  }else if(visao==='vendas'){
    table([['Produto'],['Código'],['Unidade'],['Qtd. vendida',1],['Operações',1],['Valor no resumo',1]],!data.resumo?[]:bySku(cur.stats.sales,q).map(r=>{const c=[r.name||'Produto sem nome',r.sku,r.unit||'Não informada',n(r.qty),n(r.operation),fmtMoney(r.amount)];return row(c,[['Código',c[1]],['Unidade',c[2]],['Quantidade vendida',c[3]],['Número de operações',c[4]],['Valor no resumo',c[5]],['Origem','Resumo de vendas']],c[0],`${c[3]} vendidos · ${c[4]} operações · ${c[2]}`)}));
  }else if(visao==='compras'){
    table([['Item'],['Código'],['Unidade'],['Quantidade',1],['Total no relatório',1]],(data.compras?.rows||[]).filter(r=>match(r.name,r.sku)).map(r=>{const c=[r.name||'Item sem nome',r.sku,r.unit,n(r.qty),fmtMoney(r.amount)];return row(c,[['Código',c[1]],['Unidade',c[2]],['Quantidade',c[3]],['Total',c[4]],['Data','Não existe por linha; não entra no período.']],c[0],`${c[3]} ${c[2]}`)}));
  }else if(visao==='entradas'){
    table([['Loja e nota'],['Entrada'],['Emissão'],['No período'],['Valor bruto',1]],(data.entradas?.rows||[]).filter(r=>match(r.key)).map(r=>{const [loja,id]=r.key.split('|'),c=[`Loja ${loja}, nota ${id}`,d(r.entrance),d(r.emission),r.entrance>=cur.stats.from&&r.entrance<=cur.stats.to?'Sim':'Não',fmtMoney(r.amount)];return row(c,[['Data de entrada',c[1]],['Emissão',c[2]],['No período (pela entrada)',c[3]],['Valor bruto',c[4]]])}));
  }else{
    table([['Chave da NF-e'],['Emissão'],['Itens',1]],(data.xml?.notes||[]).filter(x=>match(x.key,...x.items.map(i=>i.name))).map(x=>row(['…'+x.key.slice(-12),d(x.emission),n(x.items.length)],[['Chave',x.key],['Emissão',d(x.emission)],...x.items.map((i,k)=>['Item '+(k+1),`${i.name||'Sem nome'}: ${i.q===null?'quantidade inválida':n(i.q)} ${i.unit}, ${i.value===null?'valor inválido':fmtMoney(i.value)}`])],'NF-e')));
  }
}
$('buscar-sku').oninput=drawTable;
function li(list,title,text,tag,go){
  const e=el('li'),box=el('div');box.append(el('strong',title),el('small',text));e.append(box,el('span',tag,'tag'));
  if(go){const b=el('button','Ver');b.setAttribute('aria-label','Ver: '+title);b.onclick=go;e.append(b)}
  $(list).append(e);
}
const goView=v=>()=>{document.querySelector(`[data-visao="${v}"]`).click();showTab('conferencia')};
function drawPanel(){
  for(const id of ['pendencias','requisitos'])$(id).replaceChildren();
  const atual=stale?null:cur;
  const all=roles.map(leitura),missing=roles.filter(r=>r!=='detalhe'&&!atual?.data[r]),dup=all.reduce((s,l)=>s+l.dup,0),div=all.reduce((s,l)=>s+l.div,0),extra=atual?.data.resumo?atual.stats.detailExtras:0;
  const a=$('inicio').value,b=$('fim').value;
  $('topo-periodo').textContent=a&&b?d(a)+' a '+d(b):'Não selecionado';
  const estado=!cur?'Não iniciada':stale?'Desatualizada':missing.length||div||extra||Object.keys(cur.errors).length?'Com pendências':'Lida, não conciliada';
  $('topo-estado').textContent=estado;
  const [passo,botao,tab,foco]=!a||!b?['Escolha o início e o fim da semana.','Selecionar período','importar','inicio']
    :!cur||stale?[stale?'Período ou arquivos mudaram. Confira novamente.':'Escolha os arquivos e confira.','Carregar arquivos','importar','xml']
    :missing.length?['Faltam arquivos obrigatórios para a conferência.','Completar arquivos','importar','xml']
    :div||extra||roles.some(r=>cur.errors[r])?['Há ressalvas ou arquivos recusados a conferir.','Conferir diferenças','conferencia']
    :['Veja o que ainda impede o fechamento.','Revisar fechamento','fechamento'];
  $('passo').textContent=passo;$('proximo').textContent=botao;$('proximo').onclick=()=>showTab(tab,foco);
  li('pendencias','Arquivos faltantes',missing.length?missing.map(r=>labels[r]+(atual?.errors[r]?' (recusado)':'')).join(', '):'Fontes obrigatórias carregadas.',String(missing.length),()=>showTab('importar','xml'));
  li('pendencias','Divergências de leitura',atual?'Inválidos, conflitos, status e ressalvas em cada fonte.':'Ainda não verificado.',atual?n(div):'—',atual&&goView('fontes'));
  li('pendencias','Duplicidades',atual?'Repetições compatíveis ignoradas.':'Ainda não verificado.',atual?n(dup):'—',atual&&goView('fontes'));
  const bad=roles.filter(r=>atual?.errors[r]);
  if(bad.length)li('pendencias','Arquivos recusados',bad.map(r=>labels[r]+': '+cur.errors[r]).join(' '),n(bad.length),()=>showTab('importar',bad[0]));
  if(extra)li('pendencias','Códigos só no detalhe de vendas','Fora da receita.',n(extra),goView('fontes'));
  const req=(t,x,ok)=>li('requisitos',t,x,ok||'Pendente');
  req('Período','Início e fim da conferência.',cur&&!stale&&'Informado');
  req('Arquivos obrigatórios','NF-e, entrada, compras e resumo lidos.',cur&&!stale&&!missing.length&&'Carregados');
  req('Cobertura do período','As datas das fontes não comprovam que todos os dias estão completos.');
  req('Conciliação entre fontes','Esta prévia não cruza NF-e, lançamentos e compras.');
  req('Vínculo de produtos e unidades','Sem cadastro nem conversões conferidas.');
  req('Contagem de estoque','Sem contagem inicial e final.');
  req('CMC geral, por categoria e por setor','Depende dos itens acima.','Não apurado');
  req('CMV piloto de refrigerantes','Depende de contagem e vínculos.','Não apurado');
}
const card=(label,value,foot)=>{const c=el('div');c.append(el('dt',label),el('dd',value),el('small',foot));$('alerts').querySelector('dl').append(c)};
function draw(){
 $('alerts').replaceChildren();
 for(const r of roles){const l=leitura(r);$('res-'+r).textContent=stale?'A reconferir':cur?`${l.estado}. Lido: ${l.lido}. Fora: ${l.fora}.${cur.errors[r]?' '+l.motivo:''}`:'Não carregado';$('res-'+r).className='res'+(!stale&&cur?.errors[r]?' erro':'')}
 drawPanel();drawTable();drawCmc();
 if(!cur||stale){$('escopo').textContent=stale?'Prévia desatualizada. Volte a Período e arquivos e confira novamente.':'Nenhuma prévia disponível.';return}
 $('alerts').append(el('dl',undefined,'resumo'));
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
  const data={},errors={},snapshot=Object.fromEntries(roles.map(r=>[r,$(r).files[0]]));
  try{
    for(const r of roles){
      const f=snapshot[r];if(!f)continue;
      if(f.size>41943040){errors[r]='Arquivo acima de 40 MB.';continue}
      try{
        const b=new Uint8Array(await f.arrayBuffer());
        data[r]=r==='xml'?await parseNFeZip(b):records(await readXlsx(b),r);
      }catch(e){errors[r]=String(e.message||'Falha na leitura.').slice(0,180);}
      if(g!==generation)return;
    }
    if(g!==generation)return;
    cur={data,errors,stats:summarize(data,...range,vA,vB)};stale=false;$('buscar-sku').value='';draw();showTab('conferencia');
    $('status').textContent=Object.keys(errors).length?'Prévia parcial. Confira os avisos.':'Prévia concluída. Nada foi salvo.';
  }finally{if(g===generation)$('executar').disabled=false}
};
$('limpar').onclick=()=>{generation++;cur=null;stale=false;for(const r of roles)$(r).value='';for(const id of ['inicio','fim','vInicio','vFim','buscar-sku'])$(id).value='';$('executar').disabled=false;$('status').textContent='Prévia apagada da tela.';draw();};
for(const id of [...roles,'inicio','fim','vInicio','vFim'])$(id).onchange=()=>{
 const cancelou=$('executar').disabled;generation++;stale=!!cur;$('executar').disabled=false;
 if($('ficha').open)$('ficha').close();
 if(cancelou||stale)$('status').textContent='Período ou arquivos mudaram. Confira novamente.';
 draw();
};
document.body.dataset.tela='painel';
draw();
