import {readFileSync,writeFileSync,mkdirSync,copyFileSync,cpSync} from 'node:fs';
const html=readFileSync('web/index.html','utf8'), api=readFileSync('worker/api.mjs','utf8').replace('export async function api','async function api');
mkdirSync('dist/server',{recursive:true});mkdirSync('dist/.openai',{recursive:true});
const wrapper=`
const html=${JSON.stringify(html)};
export default {async fetch(request,env){
 const path=new URL(request.url).pathname;
 if(path.startsWith('/api/'))return api(request,env);
 if(path!=='/')return new Response('Not found',{status:404});
 if(!request.headers.get('oai-authenticated-user-id'))return new Response('Acesso privado',{status:401,headers:{'cache-control':'no-store'}});
 return new Response(html,{headers:{...security,'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
}};
`;
writeFileSync('dist/server/index.js',api+'\n'+wrapper);
copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
cpSync('migrations','dist/.openai/drizzle',{recursive:true});
