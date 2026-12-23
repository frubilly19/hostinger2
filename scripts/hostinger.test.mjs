import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createApplicationServer} from '../server/hostinger-http.mjs';
import {createStorage} from '../server/hostinger-storage.mjs';
import worker from '../dist/server/index.js';
const registry = JSON.parse(fs.readFileSync(new URL('../server/hostinger-queries.json', import.meta.url)));
const config = {SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'fixture-public', SUPABASE_SERVICE_ROLE_KEY: 'fixture-secret', ADPILOT_ADMIN_EMAIL: 'owner@example.com'};
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve('http://127.0.0.1:' + server.address().port)));
const stop = server => new Promise(resolve => {server.closeAllConnections();server.close(resolve);});

test('homepage starts with missing settings; API errors remain JSON', async () => {
  const server = createApplicationServer(worker, {}); const base = await listen(server);
  try {
    assert.equal((await fetch(base)).status, 200);
    const response = await fetch(base + '/api/account');
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /SUPABASE_URL/);
    assert.equal((await (await fetch(base + '/healthz')).json()).status, 'running');
  } finally {await stop(server);}
});

test('all source SQL is registered; unknown SQL and malformed parameters are rejected', async () => {
  const storage = createStorage(config, async () => Response.json({results: [], changes: 0}));
  for (const file of ['api.js', 'customer.js', 'openai-integration.js']) {
    const source = fs.readFileSync(new URL('../server/' + file, import.meta.url), 'utf8');
    for (const match of source.matchAll(/\.prepare\(('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")\)/g)) assert.doesNotThrow(() => storage.DB.prepare(match[1].slice(1,-1)));
  }
  assert.throws(() => storage.DB.prepare('DROP TABLE customer_accounts'), /Unregistered/);
  await assert.rejects(storage.DB.prepare('SELECT * FROM provider_settings WHERE provider=?').all(), /parameter count/);
  await assert.rejects(storage.DB.prepare('SELECT * FROM provider_settings WHERE provider=?').bind({sql:'malicious'}).all(), /Invalid database parameter/);
});

test('HTML upstream failure is reported as a readable application error', async () => {
  const storage = createStorage(config, async () => new Response('<!DOCTYPE html>', {headers: {'content-type': 'text/html'}}));
  await assert.rejects(storage.DB.prepare('SELECT * FROM provider_settings WHERE provider=?').bind('openai').first(), /unexpected response/);
});

test('full HTTP/login/account/files/audits/admin flow using the HTTPS storage adapter', async () => {
  let database, execute, cleanup;
  if (process.env.HOSTINGER_PGLITE_MODULE) {
    const {PGlite} = await import(process.env.HOSTINGER_PGLITE_MODULE);
    database = new PGlite();
    await database.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');
    const setup = fs.readFileSync(new URL('../SUPABASE_SETUP.sql', import.meta.url), 'utf8');
    await database.exec(setup);
    await database.exec(setup); // Setup is repeatable and retains existing tables.
    execute = async (id, args) => (await database.query('SELECT public.adpilot_hostinger_query($1,$2::jsonb) AS result', [id, JSON.stringify(args)])).rows[0].result;
    await database.exec('SET ROLE anon');
    await assert.rejects(database.query("SELECT public.adpilot_hostinger_query('q001','[]'::jsonb)"), /permission denied/);
    await database.exec('RESET ROLE');
    await database.exec('SET ROLE authenticated');
    await assert.rejects(database.query("SELECT public.adpilot_hostinger_query('q001','[]'::jsonb)"), /permission denied/);
    await database.exec('RESET ROLE');
    await database.exec('SET ROLE service_role');
    assert.ok((await database.query("SELECT public.adpilot_hostinger_query('q001','[]'::jsonb) AS value")).rows[0].value.results);
    await database.exec('RESET ROLE');
    cleanup = () => database.close();
  } else {
    database = new DatabaseSync(':memory:');
    for (const file of ['0000_rules','0001_customers','0002_resume','0003_human_reviews','0004_provider_settings']) database.exec(fs.readFileSync(new URL('../drizzle/' + file + '.sql', import.meta.url),'utf8'));
    execute = async (id,args) => {
      const entry = registry.find(item => item.id === id); if (!entry) throw Error('Unknown query');
      const statement = database.prepare(entry.sql);
      if (entry.read) {const rows = statement.all(...args); return {results: rows, changes: rows.length};}
      return {results: [], changes: statement.run(...args).changes};
    };
    cleanup = () => database.close();
  }
  const objects = new Map(); let bucketExists = false; let quotaClaim;
  const ids = {owner:'00000000-0000-4000-8000-000000000001', other:'00000000-0000-4000-8000-000000000002'};
  const user = token => token in ids ? {id:ids[token],email:token === 'owner' ? 'owner@example.com' : 'other@example.com', email_confirmed_at:'2026-01-01T00:00:00Z'} : null;
  const originalFetch = globalThis.fetch;
  const fixture = async (input, options={}) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== 'fixture.supabase.co') return originalFetch(input,options);
    const headers = new Headers(options.headers);
    const body = typeof options.body === 'string' ? JSON.parse(options.body) : null;
    if (url.pathname === '/auth/v1/user') {const found=user(headers.get('authorization')?.replace('Bearer ',''));return Response.json(found || {}, {status: found ? 200 : 401});}
    if (url.pathname === '/auth/v1/token') {const name = body.email === 'owner@example.com' ? 'owner' : 'other';return Response.json({user:user(name),access_token:name,refresh_token:'refresh-'+name,expires_in:3600});}
    if (url.pathname === '/auth/v1/signup') return Response.json({user:{email:body.email}});
    assert.equal(headers.get('apikey'), 'fixture-secret');
    if (url.pathname.startsWith('/rest/v1/rpc/')) return Response.json(await execute(body.p_query_id,body.p_args));
    if (url.pathname === '/storage/v1/bucket' && options.method === 'POST') {assert.equal(body.public,false);bucketExists=true;return Response.json({id:'adpilot-private'});}
    if (url.pathname.startsWith('/storage/v1/bucket/')) return bucketExists ? Response.json({public:false}) : Response.json({message:'Bucket not found'},{status:404});
    if (options.method === 'DELETE') {for (const key of body.prefixes) objects.delete(key);return Response.json([]);}
    const key = url.pathname.split('/').slice(options.method === 'POST' ? 5 : 6).map(decodeURIComponent).join('/');
    if (options.method === 'POST') {objects.set(key, Buffer.from(typeof options.body === 'string' ? options.body : new Uint8Array(options.body)));return Response.json({Key:key});}
    return objects.has(key) ? new Response(objects.get(key)) : Response.json({message:'Object not found'},{status:404});
  };
  globalThis.fetch = fixture;
  const server = createApplicationServer(worker, config, fixture); const base = await listen(server);
  const origin = base.replace('http:', 'https:');
  const call = (path, method='GET', value, token='owner') => originalFetch(base+path,{method,headers:{...(token?{Cookie:`__Host-adpilot_access=${token}`}:{'oai-authenticated-user-id':'spoof','oai-authenticated-user-email':'owner@example.com'}),...(method!=='GET'?{Origin:origin}:{}),...(value!==undefined?{'Content-Type':'application/json'}:{})},...(value!==undefined?{body:JSON.stringify(value)}:{})});
  try {
    assert.equal((await call('/api/account','GET',undefined,null)).status,401);
    const login = await call('/api/auth/login','POST',{email:'owner@example.com',password:'test-password-only'});
    assert.equal(login.status,200);assert.equal(login.headers.getSetCookie().length,2);
    const signup=await call('/api/auth/signup','POST',{email:'new@example.com',password:'test-password-only'});assert.equal(signup.status,202);
    assert.equal((await call('/api/account')).status,200);
    assert.equal((await call('/api/account','POST',{},'other')).status,200);
    const file = await originalFetch(base+'/api/uploads',{method:'POST',headers:{Cookie:'__Host-adpilot_access=owner',Origin:origin,'X-File-Name':encodeURIComponent("Robert'); DROP TABLE customer_accounts;--.csv")},body:'a,b\n1,2'});
    assert.equal(file.status,201);const fileId=(await file.json()).id;
    assert.equal(await (await call('/api/files/'+fileId)).text(),'a,b\n1,2');
    assert.equal((await call('/api/files/'+fileId,'GET',undefined,'other')).status,404);
    assert.equal((await call('/api/admin/files','GET',undefined,'other')).status,403);
    assert.equal((await call('/api/admin/files')).status,200);
    const input={context:{industry:'Plumbing',service:'Drain clearance',platform:'Google Ads',campaignType:'SEARCH',request:'More calls',conversionActions:'Calls',accountId:'123',campaignId:'C1',entityId:'A1',entityType:'ad',start:'2026-11-01',end:'2026-11-30',asOf:'2026-12-20',currency:'EUR',timeZone:'Europe/Vilnius'},records:[{accountId:'123',campaignId:'C1',entityId:'A1',entityType:'ad',start:'2026-11-01',end:'2026-11-30',metrics:{impressions:100,clicks:10,cost:5,conversions:1,value:20}}]};
    const draftId='00000000-0000-4000-8000-000000000003';
    const audit=await call('/api/audits','POST',{audits:[input],draftId});const auditData=await audit.json();assert.equal(audit.status,200,JSON.stringify(auditData));
    assert.equal((await call('/api/audits/'+auditData.id)).status,200);
    assert.equal((await call('/api/audits/'+auditData.id,'GET',undefined,'other')).status,404);
    assert.equal((await (await call('/api/audits','POST',{audits:[input],draftId})).json()).reused,true);
    assert.equal((await call('/api/audits','POST',{audits:[input]})).status,429);
    const review=await call('/api/human-reviews','POST',{auditId:auditData.id,reportIndex:0});assert.equal(review.status,200);
    assert.equal((await call('/api/admin/human-reviews')).status,200);
    const rules=await (await call('/api/rules')).json();
    const draft=await call('/api/admin/rules','POST',{rules:rules.rules});assert.equal(draft.status,201);const ruleId=(await draft.json()).id;
    assert.equal((await call('/api/admin/rules/'+ruleId+'/review','POST',{confirm:true})).status,200);
    assert.equal((await call('/api/admin/hosting-health')).status,200);
    assert.equal((await call('/api/admin/openai','DELETE')).status,200);
    assert.equal((await (await call('/api/admin/openai')).json()).configured,false);
    assert.equal((await call('/api/files/'+fileId,'DELETE')).status,200);
    assert.equal((await call('/api/files/'+fileId)).status,404);
    console.log('Validated account isolation, SQL-injection-shaped filename, private files, audit persistence/idempotency/quota, rules review and admin health.');
  } finally {await stop(server);globalThis.fetch=originalFetch;await cleanup();}
});
