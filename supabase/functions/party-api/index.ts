const allowedOrigins = new Set(['https://kuratnika-sys.github.io','http://127.0.0.1:3010','http://localhost:3010']);
const encoder = new TextEncoder();
const maxBytes = 8192;

function serviceHeaders() {
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
  const key = keys.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!key) throw new Error('Backend is not configured');
  return { apikey: key, ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}), 'Content-Type': 'application/json' };
}
function canonical(value: string) { return value.toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/\s+/g,' ').trim(); }

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('Origin');
  const cors: Record<string,string> = {
    'Access-Control-Allow-Origin': origin && allowedOrigins.has(origin) ? origin : 'https://kuratnika-sys.github.io',
    'Access-Control-Allow-Headers': 'content-type,apikey,x-party-guest',
    'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  const send = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type':'application/json; charset=utf-8' } });
  if (origin && !allowedOrigins.has(origin)) return send(403,{error:'Недопустимый источник запроса'});
  if (req.method==='OPTIONS') return new Response(null,{status:204,headers:cors});
  if (!new URL(req.url).pathname.endsWith('/api/entries')) return send(404,{error:'Не найдено'});
  if (!['GET','POST','DELETE'].includes(req.method)) return send(405,{error:'Метод не поддерживается'});
  // An unguessable browser credential authenticates ownership. Never return it or its digest.
  const guest = req.headers.get('x-party-guest') || '';
  if (!/^[0-9a-f-]{36}\.[0-9a-f-]{36}$/.test(guest)) return send(401,{error:'Не удалось узнать гостя. Обнови страницу.'});
  try {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(guest)));
    const owner = Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('');
    const base = Deno.env.get('SUPABASE_URL')!;
    const headers = serviceHeaders();
    if (req.method==='GET') {
      const response = await fetch(`${base}/rest/v1/party_entries?select=id,owner_hash,kind,name,title,note&order=created_at.asc`,{headers});
      if (!response.ok) throw new Error('Read failed');
      const rows = await response.json();
      return send(200,rows.map(({owner_hash,...entry}:Record<string,unknown>)=>({...entry,mine:owner_hash===owner})));
    }
    if (!(req.headers.get('content-type')||'').startsWith('application/json')) return send(415,{error:'Нужен JSON'});
    const reader = req.body?.getReader();
    if (!reader) return send(400,{error:'Не удалось прочитать запись'});
    const chunks: Uint8Array[] = []; let length=0;
    while (true) { const {done,value}=await reader.read(); if(done)break; length+=value.byteLength; if(length>maxBytes){await reader.cancel();return send(413,{error:'Слишком длинная запись'});}chunks.push(value); }
    const bytes=new Uint8Array(length); let offset=0; for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    let payload: Record<string,unknown>;
    try { payload=JSON.parse(new TextDecoder().decode(bytes)); } catch { return send(400,{error:'Не удалось прочитать запись'}); }
    if (!payload || Array.isArray(payload) || typeof payload!=='object') return send(400,{error:'Не удалось прочитать запись'});
    const clean=(value:unknown,max:number)=>typeof value==='string'?value.trim().slice(0,max):'';
    const kind=clean(payload.kind,20), name=clean(payload.name,50), title=clean(payload.title,100), note=clean(payload.note,300);
    if (payload.id && (typeof payload.id!=='string'||!/^[0-9a-f-]{36}$/.test(payload.id))) return send(400,{error:'Не удалось найти запись'});
    if(req.method==='POST'&&(!name||!title||!['salad','drink','activity'].includes(kind)))return send(400,{error:'Заполни имя и название'});
    if(kind==='drink'&&['водка','бехеровка','becherovka'].includes(canonical(title)))return send(409,{error:'Это уже принесут Настя и Катя. Выбери другой напиток!'});
    const response=await fetch(`${base}/rest/v1/rpc/party_write_entry`,{method:'POST',headers,body:JSON.stringify({p_owner_hash:owner,p_id:payload.id||null,p_kind:kind||null,p_name:name||null,p_title:title||null,p_note:note,p_delete:req.method==='DELETE'})});
    const result=await response.json();
    if(!response.ok){
      if(result.code==='23505')return send(409,{error:kind==='drink'?'Этот напиток уже забили. Выбери другой!':kind==='salad'?'Этот салат уже забили. Выбери другой!':'Такой движ уже есть. Придумай ещё один!'});
      if(result.code==='42501')return send(403,{error:'Изменять можно только свои записи'});
      if(result.code==='P0001')return send(result.message==='Запись уже удалена'?404:409,{error:result.message});
      throw new Error('Write failed');
    }
    return send(200,{ok:true});
  } catch(error) {
    console.error(error instanceof Error?error.message:'Backend error');
    return send(500,{error:'Не получилось сохранить. Попробуй ещё раз.'});
  }
});
