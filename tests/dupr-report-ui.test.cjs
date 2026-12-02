'use strict';
// Reports → DUPR Report: the button reads the registrations snapshot and Match Control's admin score feed, downloads
// the workbook / CSV, and sends nothing that writes.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { startServer, launch, openAdmin } = require('./helpers.cjs');
const { snapshot } = require('./fixtures.cjs');
const { registrations, match, g } = require('./dupr-fixtures.cjs');

let server, browser, baseUrl;
test.before(async () => { server = await startServer(); baseUrl = 'http://127.0.0.1:' + server.address().port; browser = await launch(); });
test.after(async () => { await browser.close(); server.close(); });

const scores = {
  serverTime: '2026-11-14T13:00:00Z',
  matches: [match('D16-A1-A2', 'D16-A1', 'D16-A2', [g(1, 21, 15), g(2, 18, 21), g(3, 21, 11), g(4, 12, 21), g(5, 21, 17)])],
  teams: []
};

async function openReports({ perms, rpc = scores, page: pagePath } = {}) {
  const me = perms ? { ...snapshot.me, permissions: perms } : snapshot.me;
  const ctx = await openAdmin(browser, baseUrl, {
    snapshot: { ...snapshot, me },
    registrations_snapshot: { registrations: registrations(), divisions: [], summary: { total: 32, statusCounts: {} }, event: { id: 'ev' }, warnings: [] },
    'rpc:get_allout_admin_scores_v1': rpc
  }, pagePath);
  ctx.page.setDefaultTimeout(5000);
  await ctx.page.waitForSelector('#appRoot:not(.production-hidden)');
  await ctx.page.evaluate(() => openView('reports'));
  await ctx.page.waitForSelector('.report-card');
  return ctx;
}

{
  const pagePath = '/index.html';
  test(`${pagePath}: Export DUPR Report downloads the workbook, reading only`, async () => {
    const { page, context, calls, blocked } = await openReports({ page: pagePath });
    const card = page.locator('.report-card', { hasText: 'DUPR Report' });
    assert.doesNotMatch(await card.innerText(), /interim layout/);
    const [download] = await Promise.all([page.waitForEvent('download'), card.locator('button', { hasText: 'Export DUPR Report' }).click()]);
    assert.match(download.suggestedFilename(), /^all-out-dupr-report-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const file = path.join(os.tmpdir(), `dupr-ui-${process.pid}.xlsx`);
    await download.saveAs(file);
    assert.strictEqual(fs.readFileSync(file).subarray(0, 2).toString(), 'PK');
    if (hasPython()) {
      const out = execFileSync('python3', ['-I', '-c', `
import sys, openpyxl
wb = openpyxl.load_workbook(sys.argv[1])
print('|'.join(wb.sheetnames), wb['Game Results'].max_row, wb['DUPR Ready'].max_row)`, file]).toString().trim();
      assert.strictEqual(out, 'Summary|Teams & Players|Game Results|Player Match History|DUPR Ready|Data Exceptions 6 5');
    }
    fs.unlinkSync(file);
    await page.waitForFunction(() => /4 DUPR-ready game\(s\) of 5 recorded/.test(document.body.innerText));
    // Read-only: one registrations read, one score-feed read, nothing else.
    const actions = calls.filter(c => c.action).map(c => c.action);
    assert.ok(actions.every(a => ['snapshot', 'registrations_snapshot'].includes(a)), actions.join(','));
    assert.deepStrictEqual(calls.filter(c => c.rpc).map(c => c.rpc), ['get_allout_admin_scores_v1']);
    assert.deepStrictEqual(calls.filter(c => c.pageerror), []);
    assert.deepStrictEqual(blocked, []);
    await context.close();
  });
}

test('DUPR CSV downloads only the DUPR-ready games', async () => {
  const { page, context } = await openReports();
  const card = page.locator('.report-card', { hasText: 'DUPR Report' });
  const [download] = await Promise.all([page.waitForEvent('download'), card.locator('button', { hasText: 'DUPR CSV' }).click()]);
  assert.match(download.suggestedFilename(), /^all-out-dupr-ready-\d{4}-\d{2}-\d{2}\.csv$/);
  const lines = fs.readFileSync(await download.path(), 'utf8').trimEnd().split('\r\n');
  assert.strictEqual(lines.length, 5);
  assert.ok(lines[0].startsWith('matchType,event,date,playerA1,'));
  // WD, MD, XD1, XD2 of D16-A1-A2 (playerA1 of each), no Dreambreaker.
  assert.deepStrictEqual(lines.slice(1).map(l => l.split(',')[3]), ['D16-A1 W1', 'D16-A1 M1', 'D16-A1 M1', 'D16-A1 M2']);
  await context.close();
});

test('a role without Match Control access gets a clear message and no file', async () => {
  const { page, context } = await openReports({ rpc: { __status: 403, code: '42501', message: 'Your admin role cannot see match lineups.' } });
  let downloaded = false;
  page.on('download', () => { downloaded = true; });
  await page.locator('.report-card', { hasText: 'DUPR Report' }).locator('button', { hasText: 'Export DUPR Report' }).click();
  await page.waitForFunction(() => /Record match scores or Correct final scores/.test(document.body.innerText));
  assert.strictEqual(downloaded, false);
  await context.close();
});

test('DUPR Report is view-only without the Export Reports permission', async () => {
  const { page, context } = await openReports({ perms: snapshot.me.permissions.filter(p => p !== 'reports_export') });
  const card = page.locator('.report-card', { hasText: 'DUPR Report' });
  assert.strictEqual(await card.locator('button').count(), 0);
  assert.match(await card.innerText(), /View only/);
  await context.close();
});

// The live Admin is the root page; admin/index.html is an older copy without config.js, kept in step.
test('admin/index.html carries the same DUPR Report code', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin', 'index.html'), 'utf8');
  for (const needle of ['<script src="../dupr-report.js"></script>', 'window.exportDuprReport=async function(format)', "exportDuprReport('xlsx')", "exportDuprReport('csv')", 'client.rpc("get_allout_admin_scores_v1")'])
    assert.ok(html.includes(needle), needle);
});

function hasPython() {
  try { execFileSync('python3', ['-I', '-c', 'import openpyxl'], { stdio: 'ignore' }); return true; } catch { return false; }
}
