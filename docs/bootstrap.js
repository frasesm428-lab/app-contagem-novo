async function configAcesso(){
 const config=await fetch('./api-config.json',{cache:'no-store',referrerPolicy:'no-referrer'});
 if(!config.ok)throw new Error('Este piloto ainda não está conectado ao armazenamento online.');
 const {endpoint}=await config.json();
 const url=new URL(endpoint);
 if(url.protocol!=='https:'||url.username||url.password||url.hash||url.search||url.pathname!=='/api/link')throw new Error('Endereço do armazenamento inválido.');
 const token=new URLSearchParams(location.hash.slice(1)).get('acesso');
 if(!/^[A-Za-z0-9_-]{43}$/.test(token||''))throw new Error('Abra o link de contagem ou de compras que o responsável enviou.');
 const request=(path,params={})=>fetch(url.href+path,{...params,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',headers:{...params.headers,Authorization:'Bearer '+token}});
 const result=await request('/catalogo');
 if(!result.ok){throw new Error(result.status===401?'Este link não está ativo. Peça um novo ao responsável.':'Não foi possível abrir o estoque online.');}
 const catalog=await result.json();if(!Array.isArray(catalog.groups)||catalog.groups.length!==8||!Array.isArray(catalog.suppliers)||catalog.suppliers.length!==4)throw new Error('O catálogo não foi carregado.');
 return {catalog,request};
}
