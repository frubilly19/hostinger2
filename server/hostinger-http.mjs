import http from 'node:http';
import {configurationError, createStorage} from './hostinger-storage.mjs';

export function createApplicationServer(worker, config = process.env, fetcher = fetch) {
  const env = {...config, DB: undefined, BUCKET: undefined};
  const problem = configurationError(env);
  const storage = problem ? null : createStorage(env, fetcher);
  if (storage) {env.DB = storage.DB; env.BUCKET = storage.BUCKET;}
  const configuredOrigin = env.PUBLIC_ORIGIN ? new URL(env.PUBLIC_ORIGIN).origin : null;
  const sendJSON = (res, status, value) => {
    res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'});
    res.end(JSON.stringify(value));
  };
  return http.createServer(async (req, res) => {
    try {
      if (!req.url?.startsWith('/') || req.url.startsWith('//')) return sendJSON(res, 400, {error: 'Invalid request URL.'});
      const host = req.headers.host || 'localhost';
      const url = new URL(req.url, configuredOrigin || `https://${host}`);
      const isAPI = url.pathname.startsWith('/api/');
      if (url.pathname === '/healthz') return sendJSON(res, 200, {status: 'running', authConfigured: !!env.SUPABASE_URL && !!env.SUPABASE_PUBLISHABLE_KEY, storageConfigured: !!storage});
      if (isAPI && problem) return sendJSON(res, 503, {error: problem});
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (name.startsWith('oai-authenticated-')) continue;
        if (Array.isArray(value)) value.forEach(item => headers.append(name, item));
        else if (value !== undefined) headers.set(name, value);
      }
      if (url.pathname === '/api/admin/hosting-health' && req.method === 'GET') {
        const authResponse = await worker.fetch(new Request(url.origin + '/api/rules', {headers}), env);
        const refreshedCookies = authResponse.headers.getSetCookie();
        if (refreshedCookies.length) res.setHeader('Set-Cookie', refreshedCookies);
        const auth = await authResponse.json();
        if (!auth.isAdmin) return sendJSON(res, 403, {error: 'Administrator access required.'});
        await storage.check();
        return sendJSON(res, 200, {status: 'ready', database: 'Supabase HTTPS', files: 'private Supabase Storage'});
      }
      const chunks = []; let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 35 * 1024 * 1024) return sendJSON(res, 413, {error: 'Request must be smaller than 35 MB.'});
        chunks.push(Buffer.from(chunk));
      }
      const options = {method: req.method, headers};
      if (!['GET', 'HEAD'].includes(req.method || 'GET')) options.body = Buffer.concat(chunks);
      const response = await worker.fetch(new Request(url, options), env);
      if (isAPI && !response.headers.get('content-type')?.includes('json') && !response.headers.get('content-disposition')?.startsWith('attachment')) {
        return sendJSON(res, response.ok ? 502 : response.status, {error: 'The application returned an unexpected API response. Check application logs.'});
      }
      res.statusCode = response.status;
      response.headers.forEach((value, name) => {if (name.toLowerCase() !== 'set-cookie') res.setHeader(name, value);});
      const cookies = response.headers.getSetCookie();
      if (cookies.length) res.setHeader('Set-Cookie', cookies);
      res.end(req.method === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      console.error('Hostinger request failed:', error.cause?.code || error.code || error.name);
      if (!res.headersSent) sendJSON(res, 503, {error: 'The server could not complete this request. Check Supabase configuration and application logs.'});
      else res.end();
    }
  });
}
