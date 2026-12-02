'use strict';
// Shared test helpers. Serves the repo root locally and intercepts every
// network request, so tests can never reach the production Supabase project.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon' };

function startServer() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(req.url.split('?')[0]);
    let file = path.join(ROOT, urlPath);
    if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function launch() {
  return chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
}

// Minimal stand-in for supabase-js: always signed in as a fixed test user.
const FAKE_SUPABASE = `
window.supabase = { createClient: function () { return { auth: {
  getSession: async () => ({ data: { session: { access_token: 'test-token', user: { id: 'test-user' } } } }),
  onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  signOut: async () => ({}), signInWithPassword: async () => ({ data: { session: null }, error: null }),
  updateUser: async () => ({ error: null })
}, rpc: async function (fn, args) {
  const r = await fetch(window.AOPL_CONFIG.supabaseUrl + '/rest/v1/rpc/' + fn, { method: 'POST', body: JSON.stringify(args || {}) });
  const b = await r.json();
  return r.ok ? { data: b, error: null } : { data: null, error: b };
} }; } };`;

/**
 * Opens the admin page with all backend traffic mocked.
 * `handlers` maps an admin-access action name to a response body (or function). A body with `__status` is sent as that error.
 */
async function openAdmin(browser, baseUrl, handlers, pagePath = '/index.html') {
  const context = await browser.newContext();
  const page = await context.newPage();
  const blocked = [];
  const calls = [];
  page.on('pageerror', e => calls.push({ pageerror: String(e) }));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (/supabase-js/.test(url.pathname)) return route.fulfill({ contentType: 'text/javascript', body: FAKE_SUPABASE });
    if (url.hostname === '127.0.0.1' && url.pathname.endsWith('.html')) {
      // The fake client cannot match the vendored file's integrity hash, so drop that attribute in tests only.
      // pinned-scripts.test.cjs checks the real file against the hash.
      const res = await route.fetch();
      const body = (await res.text()).replace(/(<script[^>]*supabase-js[^>]*?)\s+integrity="[^"]*"/g, '$1');
      return route.fulfill({ response: res, body });
    }
    if (url.hostname === '127.0.0.1') return route.continue();
    if (url.pathname.endsWith('/functions/v1/admin-access')) {
      const { action, ...payload } = JSON.parse(route.request().postData() || '{}');
      calls.push({ action, payload });
      const h = handlers[action];
      const body = typeof h === 'function' ? h(payload) : h;
      if (!body) return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'TEST_UNMOCKED_' + action }) });
      if (body.__status) { const { __status, ...rest } = body; return route.fulfill({ status: __status, contentType: 'application/json', body: JSON.stringify({ ok: false, ...rest }) }); }
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, ...body }) });
    }
    // Database functions called with client.rpc(): handlers['rpc:<name>'] (a body with __status is sent as that error).
    const rpc = url.pathname.match(/\/rest\/v1\/rpc\/([\w]+)$/);
    if (rpc) {
      calls.push({ rpc: rpc[1], payload: JSON.parse(route.request().postData() || '{}') });
      const h = handlers['rpc:' + rpc[1]];
      const body = typeof h === 'function' ? h() : h;
      if (!body) return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function public.' + rpc[1] }) });
      if (body.__status) { const { __status, ...rest } = body; return route.fulfill({ status: __status, contentType: 'application/json', body: JSON.stringify(rest) }); }
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (url.hostname === 'x' || url.pathname === '/x') return route.fulfill({ status: 404, body: '' });
    // Anything else (including any request to a real Supabase host) is blocked and recorded.
    blocked.push(route.request().url());
    return route.abort();
  });
  await page.goto(baseUrl + pagePath);
  return { page, context, blocked, calls };
}

module.exports = { startServer, launch, openAdmin };
