import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
const config = JSON.parse(await readFile(new URL('../public/production-config.json', import.meta.url), 'utf8'));
const endpoint = config.apiBase + '/api/entries';
const suffix = Date.now();
const owners = [randomUUID()+'.'+randomUUID(),randomUUID()+'.'+randomUUID()];
async function call(owner,method='GET',payload,origin='https://kuratnika-sys.github.io') {
  const response = await fetch(endpoint,{method,headers:{apikey:config.apiKey,'x-party-guest':owner,Origin:origin,...(payload?{'Content-Type':'application/json'}:{})},body:payload?JSON.stringify(payload):undefined});
  return { status:response.status, data:await response.json() };
}
try {
  const initial=await call(owners[0]);
  assert.equal(initial.status,200,JSON.stringify(initial.data));
  const salad={kind:'salad',name:'Проверка сайта',title:`Проверка салата ${suffix}`};
  const race=await Promise.all(owners.map(owner=>call(owner,'POST',salad)));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  const owner=race[0].status===200?owners[0]:owners[1];
  const other=owner===owners[0]?owners[1]:owners[0];
  const own=(await call(owner)).data.find(e=>e.mine&&e.title===salad.title);
  assert.ok(own);assert.equal('owner_hash' in own,false);
  assert.equal((await call(other,'POST',{...salad,id:own.id})).status,403);
  assert.equal((await call(other,'DELETE',{id:own.id})).status,403);
  assert.equal((await call(owner,'POST',{...salad,id:own.id,title:`Другой тест ${suffix}`})).status,200);
  assert.equal((await call(other,'POST',salad)).status,200);
  assert.equal((await call(owner,'POST',{kind:'drink',name:'Проверка сайта',title:'Водка'})).status,409);
  const drink={kind:'drink',name:'Проверка сайта',title:`Тест напитка ${suffix}`,note:'2 бутылки'};
  assert.equal((await call(owner,'POST',drink)).status,200);
  assert.equal((await call(other,'POST',drink)).status,409);
  assert.equal((await call(owner,'POST',{...drink,name:''})).status,400);
  assert.equal((await call(owner,'POST',drink,'https://other.example')).status,403);
  assert.equal((await call('invalid')).status,401);
  const restRoot=new URL(config.apiBase).origin;
  const direct=await fetch(restRoot+'/rest/v1/party_entries?select=*',{headers:{apikey:config.apiKey}});
  assert.ok([401,403].includes(direct.status),'Direct database access must be denied');
  console.log('Live API passed: shared records, conflict race, ownership, editing, host drinks, input validation, CORS, private database.');
} finally {
  for(const owner of owners){
    const result=await call(owner);
    if(result.status===200)for(const e of result.data.filter(e=>e.mine&&e.name==='Проверка сайта')){const deleted=await call(owner,'DELETE',{id:e.id});assert.equal(deleted.status,200);}
  }
}
