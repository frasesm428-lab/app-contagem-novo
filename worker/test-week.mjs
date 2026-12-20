import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {api} from './api.mjs';
const database=new DatabaseSync(':memory:');
database.exec(readFileSync('migrations/0000_inventory_weeks.sql','utf8'));
const db={prepare(sql){const st=database.prepare(sql);let vals=[];return {bind(...args){vals=args;return this},async first(){return st.get(...vals)??null},async all(){return {results:st.all(...vals)}},async run(){return st.run(...vals)}}}};
const env={DB:db,INVENTORY_OWNER_EMAIL:'owner@example.test'}, host='https://app.example.test';
async function call(path,role='owner',method='GET',body,origin=host){
 const headers=role?{'oai-authenticated-user-email':role+'@example.test','oai-authenticated-user-id':'id-'+role}:{};if(method==='PUT'){headers['content-type']='application/json';headers.origin=origin;}
 const r=await api(new Request(host+path,{method,headers,...(body!==undefined?{body:JSON.stringify(body)}:{})}),env);
 return [r.status,await r.json()];
}
const path='/api/semanas/2026-12-14';
const data={alloc:{'F1-01':['congelada']},sup:{0:'Fornecedor fictício'},counts:{'F1-01':{congelada:[{p:'Freezer',q:'3,5',u:'dúzias'}]}}};
assert.equal((await call('/api/semanas',null))[0],401);
assert.equal((await call(path,'owner','PUT',{revision:0,counts:data},'https://other.example.test'))[0],403);
assert.equal((await call(path,'buyer','PUT',{revision:0,counts:data}))[0],403);
assert.equal((await call(path,'owner','PUT',{revision:0,counts:data}))[0],200);
assert.equal((await call(path,'owner','PUT',{revision:0,counts:data}))[0],409);
assert.equal((await call(path,'owner','PUT',{revision:1,counts:data}))[1].revision,2);
assert.equal((await call('/api/semanas/2026-12-21','owner','PUT',{revision:0,counts:{alloc:{},sup:{},counts:{}}}))[0],200);
assert.deepEqual((await call('/api/semanas','buyer'))[1].weeks.map(x=>x.week),['2026-12-21','2026-12-14']);
assert.equal((await call('/api/semanas/2026-12-20','buyer'))[0],404);
const qty=(await call(path,'buyer'))[1].counts.counts['F1-01'].congelada[0].q;assert.equal(qty,'3,5');
const draft={orders:{'0:0':{'F1-01':{q:'2',u:'dúzias'}}},quotes:{}};
assert.equal((await call(path+'/pedidos','buyer','PUT',draft))[0],200);
assert.deepEqual((await call(path,'buyer'))[1].purchases,draft);
assert.equal((await call(path,'owner'))[1].purchases,null);
assert.equal((await call('/api/semanas/2026-12-21','buyer'))[1].purchases,null);
console.log('SQLite real: duas semanas isoladas, login, comprador sem escrita de contagem, conflito, frações, pedidos isolados.');
