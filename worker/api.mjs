const security = {'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin'};
const response=(data,status=200)=>Response.json(data,{status,headers:security});
const ruleId=/^F[1-8]-[0-9]{2}$/;
const buckets=new Set(['congelada','fria','fechado','cima']);
const units=new Set(['un','kg','caixas','pacotes','dúzias','peças','bandejas','fardos','L','potes']);
const quant=s=>typeof s==='string'&&/^\d{1,9}([,.]\d{1,3})?$/.test(s);
const obj=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const pairs=o=>Object.entries(obj(o)?o:{});
const str=(o,n)=>typeof o==='string'&&o.length<=n;
function asWeek(v){
 if(typeof v!=='string'||!/^20[2-9]\d-\d{2}-\d{2}$/.test(v))return false;
 const d=new Date(v+'T12:00:00Z');
 return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v&&d.getUTCDay()===1;
}
function countsValid(v){
 if(!obj(v)||!obj(v.alloc)||!obj(v.sup)||!obj(v.counts))return false;
 return pairs(v.alloc).every(([id,a])=>ruleId.test(id)&&Array.isArray(a)&&a.length<=4&&new Set(a).size===a.length&&a.every(k=>buckets.has(k)))&&
 pairs(v.sup).every(([i,s])=>/^[0-7]$/.test(i)&&str(s,90))&&
 pairs(v.counts).every(([id,a])=>ruleId.test(id)&&obj(a)&&pairs(a).every(([b,rows])=>buckets.has(b)&&Array.isArray(rows)&&rows.length<=40&&rows.every(x=>obj(x)&&str(x.p,50)&&quant(x.q)&&units.has(x.u))));
}
function ordersValid(v){
 return obj(v)&&obj(v.orders)&&obj(v.quotes)&&
 pairs(v.orders).every(([k,bag])=>/^[0-7]:(?:[0-3]|unico)$/.test(k)&&obj(bag)&&pairs(bag).every(([id,o])=>id.startsWith('F'+(Number(k[0])+1)+'-')&&ruleId.test(id)&&obj(o)&&(o.q===''||quant(o.q))&&units.has(o.u)))&&
 pairs(v.quotes).every(([k,q])=>/^[0-7]:(?:[0-3]|unico)$/.test(k)&&obj(q)&&str(q.name,100)&&str(q.date,50)&&Array.isArray(q.rows)&&q.rows.length<=200&&q.rows.every(y=>obj(y)&&str(y.n,120)&&str(y.stock,140)&&str(y.buy,40)));
}
async function readBody(req){
 if(!/^application\/json\b/i.test(req.headers.get('content-type')||''))return null;
 const raw=await req.text(); if(raw.length>400000)return null;
 try{return JSON.parse(raw)}catch{return null}
}
export async function api(req,env){
 const url=new URL(req.url), path=url.pathname;
 const uid=(req.headers.get('oai-authenticated-user-id')||'').trim();
 const email=(req.headers.get('oai-authenticated-user-email')||'').trim().toLowerCase();
 const ownerEmail=(env.INVENTORY_OWNER_EMAIL||'').trim().toLowerCase();
 if(!uid||!email)return response({error:'Entre na sua conta para abrir as semanas.'},401);
 if(!ownerEmail||!env.DB)return response({error:'O armazenamento online ainda não está disponível.'},503);
 const owner=email===ownerEmail;
 if(req.method==='PUT'&&req.headers.get('origin')!==url.origin)return response({error:'Origem não autorizada.'},403);
 try{
  if(path==='/api/semanas'&&req.method==='GET'){
   const weeks=(await env.DB.prepare('SELECT week, revision, updated_at AS updated FROM inventory_weeks ORDER BY week DESC LIMIT 260').all()).results||[];
   return response({role:owner?'owner':'buyer',weeks});
  }
  const m=path.match(/^\/api\/semanas\/([^/]+)(\/pedidos)?$/);
  if(!m||!asWeek(m[1]))return response({error:'Selecione uma semana válida (segunda-feira).'},404);
  const week=m[1];
  if(m[2]){
   if(req.method!=='PUT')return response({error:'Método não aceito.'},405);
   const data=await readBody(req);
   if(!ordersValid(data))return response({error:'Pedido inválido.'},400);
   const known=await env.DB.prepare('SELECT week FROM inventory_weeks WHERE week=?').bind(week).first();
   if(!known)return response({error:'A semana ainda não foi disponibilizada.'},404);
   const payload=JSON.stringify({orders:data.orders,quotes:data.quotes}), now=new Date().toISOString();
   await env.DB.prepare('INSERT INTO inventory_orders(week,user_id,payload,updated_at) VALUES(?,?,?,?) ON CONFLICT(week,user_id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at').bind(week,uid,payload,now).run();
   return response({saved:true,updated:now});
  }
  if(req.method==='GET'){
   const row=await env.DB.prepare('SELECT payload,revision,updated_at AS updated FROM inventory_weeks WHERE week=?').bind(week).first();
   if(!row)return response({error:'A semana ainda não foi disponibilizada.'},404);
   const drafts=await env.DB.prepare('SELECT payload FROM inventory_orders WHERE week=? AND user_id=?').bind(week,uid).first();
   return response({week,revision:row.revision,updated:row.updated,counts:JSON.parse(row.payload),purchases:drafts?JSON.parse(drafts.payload):null});
  }
  if(req.method==='PUT'){
   if(!owner)return response({error:'Somente o dono pode disponibilizar a contagem.'},403);
   const data=await readBody(req);
   if(!data||!Number.isSafeInteger(data.revision)||data.revision<0||!countsValid(data.counts))return response({error:'Dados da contagem inválidos.'},400);
   const c=data.counts,payload=JSON.stringify({alloc:c.alloc,sup:c.sup,counts:c.counts});
   const now=new Date().toISOString();
   const saved=data.revision===0?await env.DB.prepare('INSERT INTO inventory_weeks(week,payload,revision,updated_at) VALUES(?,?,1,?) ON CONFLICT(week) DO NOTHING RETURNING revision').bind(week,payload,now).first():
   await env.DB.prepare('UPDATE inventory_weeks SET payload=?,revision=revision+1,updated_at=? WHERE week=? AND revision=? RETURNING revision').bind(payload,now,week,data.revision).first();
   if(!saved)return response({error:'Esta semana foi atualizada em outro aparelho. Abra a versão online antes de substituir.'},409);
   return response({week,revision:saved.revision,updated:now});
  }
  return response({error:'Método não aceito.'},405);
 }catch{return response({error:'Falha no armazenamento online. A contagem local não foi removida.'},503)}
}
