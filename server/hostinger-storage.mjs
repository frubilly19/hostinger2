import {readFileSync} from 'node:fs';
const registry = JSON.parse(readFileSync(new URL('./hostinger-queries.json', import.meta.url), 'utf8'));
const queries = new Map(registry.map(item => [item.sql, item]));

export function configurationError(config) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.SUPABASE_URL || '')) return 'Set SUPABASE_URL to your existing Supabase project URL.';
  if (!config.SUPABASE_PUBLISHABLE_KEY) return 'Set SUPABASE_PUBLISHABLE_KEY in Hostinger.';
  if (!config.SUPABASE_SERVICE_ROLE_KEY) return 'Set SUPABASE_SERVICE_ROLE_KEY in Hostinger (server-side only).';
  return null;
}

export function createStorage(config, fetcher = fetch) {
  const problem = configurationError(config);
  if (problem) throw new Error(problem);
  const base = config.SUPABASE_URL;
  const bucket = config.SUPABASE_STORAGE_BUCKET || 'adpilot-private';
  const secret = config.SUPABASE_SERVICE_ROLE_KEY;
  const headers = {apikey: secret, Authorization: `Bearer ${secret}`};
  async function send(path, options = {}) {
    let response;
    try {
      response = await fetcher(base + path, {...options, headers: {...headers, ...options.headers}, signal: AbortSignal.timeout(60000)});
    } catch (error) {
      console.error('Supabase HTTPS connection failed:', error.cause?.code || error.name);
      throw new Error('Supabase is unreachable. Check application logs and project availability.');
    }
    const type = response.headers.get('content-type') || '';
    if (!response.ok) {
      let detail = {};
      try { if (type.includes('json')) detail = await response.json(); } catch {}
      console.error('Supabase request failed:', response.status, detail.code || '');
      const error = new Error(detail.code === 'PGRST202' || detail.code === '42883'
        ? 'Account storage setup is missing. Run SUPABASE_SETUP.sql in your existing Supabase project.'
        : response.status === 401 || response.status === 403
          ? 'Supabase rejected the server credential. Check SUPABASE_SERVICE_ROLE_KEY belongs to this project.'
          : 'Supabase storage request failed. Check project setup and application logs.');
      error.status = response.status;
      error.detail = detail;
      throw error;
    }
    return response;
  }
  async function responseJSON(response) {
    if (!response.headers.get('content-type')?.includes('json')) throw new Error('Supabase returned an unexpected response. Check SUPABASE_URL.');
    return response.json();
  }
  async function execute(entry, values) {
    if (values.length !== entry.parts.length - 1) throw new Error('Database parameter count mismatch.');
    if (values.some(value => value !== null && (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') || typeof value === 'number' && !Number.isFinite(value))) throw new Error('Invalid database parameter.');
    const response = await send('/rest/v1/rpc/adpilot_hostinger_query', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({p_query_id: entry.id, p_args: values})
    });
    const data = await responseJSON(response);
    if (!Array.isArray(data?.results) || !Number.isInteger(data.changes)) throw new Error('Invalid storage response. Re-run SUPABASE_SETUP.sql.');
    return data;
  }
  const DB = {
    prepare(sql) {
      const entry = queries.get(sql);
      if (!entry) throw new Error('Unregistered application query. Rebuild the Hostinger migration package.');
      function statement(values = []) {
        return {
          bind: (...args) => statement(args),
          async first(column) { const result = await execute(entry, values); const row = result.results[0]; return row ? column ? row[column] : row : null; },
          async all() { const result = await execute(entry, values); return {...result, success: true}; },
          async run() { const result = await execute(entry, values); return {...result, success: true, meta: {changes: result.changes}}; }
        };
      }
      return statement();
    }
  };
  let bucketReady;
  async function ensureBucket() {
    if (!bucketReady) bucketReady = (async () => {
      let response;
      try { response = await send('/storage/v1/bucket/' + encodeURIComponent(bucket)); }
      catch (error) {
        const detail = error.detail || {};
        if (error.status !== 404 && !/bucket.*not found/i.test(detail.message || detail.error || '')) throw error;
        try {
          await send('/storage/v1/bucket', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id: bucket, name: bucket, public: false, file_size_limit: 36700160})});
        } catch (creationError) {
          if (creationError.status !== 409 && !/already exists|duplicate/i.test(creationError.detail?.message || creationError.detail?.error || '')) throw creationError;
        }
        response = await send('/storage/v1/bucket/' + encodeURIComponent(bucket));
      }
      const result = await responseJSON(response);
      if (result.public !== false) throw new Error('The audit file bucket must be private. Turn off Public bucket in Supabase Storage.');
    })().catch(error => {bucketReady = undefined; throw error;});
    return bucketReady;
  }
  function objectPath(key, authenticated = false) {
    if (typeof key !== 'string' || !key || key.split('/').some(part => part === '.' || part === '..')) throw new Error('Invalid file key.');
    return '/storage/v1/object/' + (authenticated ? 'authenticated/' : '') + encodeURIComponent(bucket) + '/' + key.split('/').map(encodeURIComponent).join('/');
  }
  const BUCKET = {
    async put(key, body, options = {}) {
      await ensureBucket();
      await send(objectPath(key), {method: 'POST', headers: {'Content-Type': options.httpMetadata?.contentType || 'application/octet-stream', 'x-upsert': 'true'}, body});
    },
    async get(key) {
      await ensureBucket();
      let response;
      try { response = await send(objectPath(key, true)); }
      catch (error) {
        if (error.status === 404 || /object.*not found|not_found|resource was not found/i.test(error.detail?.message || error.detail?.error || '')) return null;
        throw error;
      }
      return {body: response.body, json: () => response.json(), arrayBuffer: () => response.arrayBuffer(), text: () => response.text()};
    },
    async delete(key) {
      objectPath(key);
      await ensureBucket();
      await send('/storage/v1/object/' + encodeURIComponent(bucket), {method: 'DELETE', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({prefixes: [key]})});
    }
  };
  return {DB, BUCKET, async check() {await DB.prepare('SELECT * FROM provider_settings WHERE provider=?').bind('__hostinger_health__').first(); await ensureBucket();}};
}
