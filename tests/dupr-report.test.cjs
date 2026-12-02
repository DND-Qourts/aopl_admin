'use strict';
// DUPR Report builder (dupr-report.js): who played, what is DUPR-eligible, and what goes to Data Exceptions.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { DUPR, registrations, match, g, n } = require('./dupr-fixtures.cjs');

// Game IDs behind the DUPR Ready rows (the DUPR layout itself has no game id column; rows follow this order).
const readyIds = rep => JSON.parse(JSON.stringify(rep.eligible.map(g => g.gameId)));
const sheet = (rep, name) => rep.sheets.find(s => s.name === name);
const col = (s, header) => s.header.indexOf(header);
// The builder runs in its own vm realm: JSON round-trip so deepStrictEqual compares plain values.
const rowsOf = (rep, name) => { const s = sheet(rep, name); return JSON.parse(JSON.stringify(s.rows.map(r => Object.fromEntries(s.header.map((h, i) => [h, r[i]]))))); };

// Pool match that goes 2-2 and needs a Dreambreaker, plus a knockout decided 3-0.
function baseScores() {
  return {
    matches: [
      match('D14-A1-A2', 'D14-A1', 'D14-A2', [g(1, 21, 15), g(2, 18, 21), g(3, 25, 24), g(4, 12, 21), g(5, 21, 17)]),
      match('D14-GM', 'D14-B1', 'D14-C1', [g(1, 21, 10), g(2, 21, 19), g(3, 23, 21)])
    ],
    teams: []
  };
}

test('happy path: every played doubles game is DUPR-ready with its actual players, Dreambreaker excluded by rule', () => {
  const rep = DUPR.build({ registrations: registrations(), scores: baseScores() });
  const games = rowsOf(rep, 'Game Results');
  assert.strictEqual(games.length, 8, '5 games + 3 games');
  const wd = games.find(r => r['Game ID'] === 'D14-A1-A2-WD');
  assert.deepStrictEqual([wd['Team A Player 1'], wd['Team A Player 2'], wd['Team B Player 1'], wd['Team B Player 2']],
    [n('D14-A1', 'W1'), n('D14-A1', 'W2'), n('D14-A2', 'W1'), n('D14-A2', 'W2')]);
  assert.strictEqual(wd['Team A Player 1 DUPR ID'], 'TD14A11');
  assert.strictEqual(wd['Players From'], "Roster: team's 2 women");
  assert.strictEqual(wd['Winning Team'], 'THE PICKLE CAVE');
  const xd1 = games.find(r => r['Game ID'] === 'D14-A1-A2-XD1');
  assert.deepStrictEqual([xd1['Team A Player 1'], xd1['Team A Player 2']], [n('D14-A1', 'M1'), n('D14-A1', 'W1')]);
  assert.strictEqual(xd1['Players From'], 'Recorded lineup');
  assert.deepStrictEqual([xd1['Team A Score'], xd1['Team B Score']], [25, 24]);
  const xd2 = games.find(r => r['Game ID'] === 'D14-A1-A2-XD2');
  assert.deepStrictEqual([xd2['Team B Player 1'], xd2['Team B Player 2']], [n('D14-A2', 'M2'), n('D14-A2', 'W2')]);
  assert.strictEqual(xd2['Winning Team'], '3M Smash Squad');
  const db = games.find(r => r['Game ID'] === 'D14-A1-A2-DB');
  assert.strictEqual(db['DUPR Eligible'], 'No');
  assert.strictEqual(db['Team A Player 1'], '');
  const gm = games.filter(r => r['Matchup ID'] === 'D14-GM');
  assert.deepStrictEqual(gm.map(r => [r.Bracket, r.Stage, r.Scheduled, r.Court]), Array(3).fill(['Knockout', 'Gold Match', '3:00 PM', 5]));

  const dupr = rowsOf(rep, 'DUPR Ready');
  const ids = readyIds(rep);
  assert.strictEqual(dupr.length, 7, 'all doubles games, no Dreambreaker');
  assert.deepStrictEqual(ids, ['D14-A1-A2-WD', 'D14-A1-A2-MD', 'D14-A1-A2-XD1', 'D14-A1-A2-XD2', 'D14-GM-WD', 'D14-GM-MD', 'D14-GM-XD1']);
  assert.strictEqual(new Set(ids).size, dupr.length, 'no duplicates');
  // Official DUPR layout: one DUPR match per game, game score in Game 1 only.
  assert.deepStrictEqual(dupr[2], {
    matchType: 'D', event: "DND's ALL-OUT Pickleball League", date: '2026-11-14',
    playerA1: n('D14-A1', 'M1'), playerA1DuprId: 'TD14A12', playerA1ExternalId: '', playerA2: n('D14-A1', 'W1'), playerA2DuprId: 'TD14A11', playerA2ExternalId: '',
    playerB1: n('D14-A2', 'M1'), playerB1DuprId: 'TD14A22', playerB1ExternalId: '', playerB2: n('D14-A2', 'W1'), playerB2DuprId: 'TD14A21', playerB2ExternalId: '',
    teamAGame1: 25, teamBGame1: 24, teamAGame2: '', teamBGame2: '', teamAGame3: '', teamBGame3: '', teamAGame4: '', teamBGame4: '', teamAGame5: '', teamBGame5: '',
    location: 'Kingcourts Pickleball, San Fernando, Pampanga', scoreType: 'RALLY'
  });

  const ex = rowsOf(rep, 'Data Exceptions');
  const ruled = ex.filter(e => e.Type === 'Excluded by rule');
  assert.deepStrictEqual(ruled.map(e => e['Game ID']), ['D14-A1-A2-DB']);
  // The other 58 scheduled matches have no scores yet.
  assert.strictEqual(ex.filter(e => e.Record === 'Match').length, 58);
  assert.strictEqual(ex.filter(e => e.Type === 'Needs review' && e.Record !== 'Match').length, 0);
});

test('player history: one row per player per finished doubles game, with partner, opponents, points and result', () => {
  const rep = DUPR.build({ registrations: registrations(), scores: baseScores() });
  const hist = rowsOf(rep, 'Player Match History');
  assert.strictEqual(hist.length, 7 * 4);
  const w1 = hist.filter(r => r.Player === n('D14-A1', 'W1'));
  assert.deepStrictEqual(w1.map(r => r['Game Category']), ["Women's Doubles", 'Mixed Doubles 1'], 'W1 plays WD and XD1 only');
  assert.deepStrictEqual(w1[1], {
    Player: n('D14-A1', 'W1'), 'DUPR ID': 'TD14A11', Team: 'THE PICKLE CAVE', Division: 'DUPR 14', 'Match Date': '2026-11-14',
    'Matchup ID': 'D14-A1-A2', 'Game ID': 'D14-A1-A2-XD1', Stage: 'Preliminary · Round 1', 'Game Category': 'Mixed Doubles 1',
    Partner: n('D14-A1', 'M1'), 'Partner DUPR ID': 'TD14A12', 'Opponent 1': n('D14-A2', 'M1'), 'Opponent 1 DUPR ID': 'TD14A22',
    'Opponent 2': n('D14-A2', 'W1'), 'Opponent 2 DUPR ID': 'TD14A21', 'Points Earned': 25, 'Points Conceded': 24, Result: 'Win', 'DUPR Eligible': 'Yes'
  });
  const m2 = hist.filter(r => r.Player === n('D14-A2', 'M2')).map(r => [r['Game Category'], r['Points Earned'], r['Points Conceded'], r.Result]);
  assert.deepStrictEqual(m2, [["Men's Doubles", 21, 18, 'Win'], ['Mixed Doubles 2', 21, 12, 'Win']]);
});

test('missing lineup, unknown lineup name, missing DUPR ID, forfeit and an unfinished match never reach DUPR Ready', () => {
  const regs = registrations();
  regs.find(r => r.team_name === 'Soft Queens').players[1].player.dupr_id = '';       // D14-C3 M1
  const scores = {
    matches: [
      match('D14-A1-A2', 'D14-A1', 'D14-A2', [g(1, 21, 15), g(2, 18, 21), g(3, 21, 11), g(4, 12, 21), g(5, 21, 17)],
        { lineup: { H: { team: 'D14-A1', xd1: [n('D14-A1', 'M1'), n('D14-A1', 'W1')], xd2: [n('D14-A1', 'M2'), n('D14-A1', 'W2')] } } }),  // away side never set
      match('D14-A3-A4', 'D14-A3', 'D14-A4', [g(1, 21, 9), g(2, 21, 7), g(3, 21, 3), g(4, 21, 19)],
        { lineup: { H: { team: 'D14-A3', xd1: ['Somebody Else', n('D14-A3', 'W1')], xd2: [n('D14-A3', 'M2'), n('D14-A3', 'W2')] },
                    A: { team: 'D14-A4', xd1: [n('D14-A4', 'M1'), n('D14-A4', 'W1')], xd2: [n('D14-A4', 'M2'), n('D14-A4', 'W2')] } } }),
      match('D14-C1-C3', 'D14-C1', 'D14-C3', [g(1, 21, 5), g(2, 21, 15, { outcome: 'forfeit_away' }), g(3, 21, 16), g(4, 21, 17)]),
      match('D14-B1-B2', 'D14-B1', 'D14-B2', [g(1, 21, 15), g(2, 9, 7, { state: 'live' })], { status: 'live', winner: null })
    ],
    teams: []
  };
  const rep = DUPR.build({ registrations: regs, scores });
  const ready = new Set(readyIds(rep));
  const notes = Object.fromEntries(rowsOf(rep, 'Game Results').map(r => [r['Game ID'], r]));
  // A1-A2: away side never submitted mixed pairs → XD1 and XD2 out, WD/MD in.
  assert.ok(ready.has('D14-A1-A2-WD') && ready.has('D14-A1-A2-MD'));
  assert.ok(!ready.has('D14-A1-A2-XD1') && !ready.has('D14-A1-A2-XD2'));
  assert.match(notes['D14-A1-A2-XD1'].Notes, /3M Smash Squad: Mixed Doubles 1 lineup was not recorded/);
  assert.strictEqual(notes['D14-A1-A2-XD1']['Team B Player 1'], '', 'nobody is guessed');
  assert.strictEqual(notes['D14-A1-A2-XD1']['Missing Names'], '3M Smash Squad: Mixed Doubles 1 pair not recorded');
  assert.strictEqual(notes['D14-A1-A2-WD']['Missing Names'], '');
  // Games missing names are highlighted: exactly A1-A2 XD1/XD2 and A3-A4 XD1.
  const gr = sheet(rep, 'Game Results');
  const lit = [...gr.highlight].map(i => gr.rows[i][1]).sort();
  assert.deepStrictEqual(lit, ['D14-A1-A2-XD1', 'D14-A1-A2-XD2', 'D14-A3-A4-XD1']);
  assert.strictEqual(rep.counts.missingNames, 3);
  const exs = sheet(rep, 'Data Exceptions');
  assert.deepStrictEqual([...exs.highlight].map(i => exs.rows[i][3]).sort(), ['D14-A1-A2-XD1', 'D14-A1-A2-XD2', 'D14-A3-A4-XD1']);
  // The yellow highlight survives into the .xlsx.
  if (hasPython()) {
    const file = path.join(os.tmpdir(), `dupr-hl-${process.pid}.xlsx`);
    fs.writeFileSync(file, DUPR.toXlsx(rep.sheets));
    const fills = JSON.parse(execFileSync('python3', ['-I', '-c', `
import json, sys, openpyxl
ws = openpyxl.load_workbook(sys.argv[1])['Game Results']
print(json.dumps({r[1].value: r[0].fill.fgColor.rgb for r in ws.iter_rows(min_row=2) if r[0].fill.fill_type == 'solid'}))
`, file]).toString());
    fs.unlinkSync(file);
    assert.deepStrictEqual(Object.keys(fills).sort(), ['D14-A1-A2-XD1', 'D14-A1-A2-XD2', 'D14-A3-A4-XD1']);
    assert.ok(Object.values(fills).every(c => c === 'FFFFEB3B'));
  }
  // A3-A4: a lineup name that is not on the registration roster.
  assert.ok(!ready.has('D14-A3-A4-XD1'));
  assert.match(notes['D14-A3-A4-XD1'].Notes, /lineup name "Somebody Else" is not on the registration roster/);
  assert.ok(ready.has('D14-A3-A4-XD2'));
  // C1-C3: forfeit is excluded by rule; the C3 man without a DUPR ID keeps MD and XD1 out.
  assert.ok(!ready.has('D14-C1-C3-MD'));
  assert.strictEqual(notes['D14-C1-C3-MD']['Result Type'], 'Forfeit');
  assert.ok(!ready.has('D14-C1-C3-XD1'));
  assert.match(notes['D14-C1-C3-XD1'].Notes, /D14-C3 M1 \(Soft Queens\) has no DUPR ID/);
  assert.ok(ready.has('D14-C1-C3-WD') && ready.has('D14-C1-C3-XD2'));
  // B1-B2 is still live: nothing from it.
  assert.ok(![...ready].some(id => id.startsWith('D14-B1-B2')));
  assert.match(notes['D14-B1-B2-WD'].Notes, /Match is live in Match Control/);

  const ex = rowsOf(rep, 'Data Exceptions');
  assert.ok(ex.some(e => e.Record === 'Player' && e.Player === 'D14-C3 M1' && /No DUPR ID/.test(e.Issue)));
  assert.ok(ex.some(e => e.Type === 'Excluded by rule' && e['Game ID'] === 'D14-C1-C3-MD' && /Forfeit: Soft Queens forfeited/.test(e.Issue)));
  // Every game that is not DUPR-ready has at least one exception row explaining why.
  for (const r of rowsOf(rep, 'Game Results')) if (r['DUPR Eligible'] === 'No') assert.ok(ex.some(e => e['Game ID'] === r['Game ID']), r['Game ID']);
  // History has no rows for unidentified players or unfinished games.
  const hist = rowsOf(rep, 'Player Match History');
  assert.ok(!hist.some(h => h.Player === 'Somebody Else'));
  assert.ok(!hist.some(h => h['Game ID'] === 'D14-B1-B2-MD'));
  assert.ok(hist.some(h => h['Game ID'] === 'D14-C1-C3-MD' && h.Result === 'Win (forfeit)'));
});

test('team links: a Match Control team rename still links; an unknown team and a changed game-day roster are flagged', () => {
  const regs = registrations();
  regs.find(r => r.team_name === 'SUNRISE').team_name = 'Sunrise PB';            // renamed in the registration admin…
  regs.find(r => r.team_name === 'Team Sapik').team_name = 'Something Else';      // …and one that no longer matches anything
  const scores = {
    matches: [
      match('D14-B1-B2', 'D14-B1', 'D14-B2', [g(1, 21, 15), g(2, 21, 15), g(3, 21, 15), g(4, 15, 21)]),
      match('D14-B3-B4', 'D14-B3', 'D14-B4', [g(1, 21, 15), g(2, 21, 15), g(3, 21, 15), g(4, 15, 21)]),
      match('D14-C1-C2', 'D14-C1', 'D14-C2', [g(1, 21, 15), g(2, 21, 15), g(3, 21, 15), g(4, 15, 21)])
    ],
    teams: [
      { id: 'D14-B2', name: 'Sunrise PB', players: null, version: 1 },              // …and the same in Match Control
      { id: 'D14-C2', name: null, version: 1, players: [{ name: n('D14-C2', 'W1') }, { name: n('D14-C2', 'M1') }, { name: 'Sub Player' }, { name: n('D14-C2', 'M2') }] }
    ]
  };
  const rep = DUPR.build({ registrations: regs, scores });
  const ready = new Set(readyIds(rep));
  assert.deepStrictEqual(['WD', 'MD', 'XD1', 'XD2'].filter(c => ready.has('D14-B1-B2-' + c)), ['WD', 'MD', 'XD1', 'XD2']);
  assert.strictEqual(rowsOf(rep, 'Game Results').find(r => r['Game ID'] === 'D14-B1-B2-WD')['Team B'], 'Sunrise PB');
  assert.deepStrictEqual(['WD', 'MD', 'XD1', 'XD2'].filter(c => ready.has('D14-B3-B4-' + c)), []);
  const ex = rowsOf(rep, 'Data Exceptions');
  assert.ok(ex.some(e => e.Record === 'Team' && /No active DUPR 14 registration has the team name "Team Sapik"/.test(e.Issue)));
  // C2 roster changed on the day: its WD/MD pairs can't be confirmed; its recorded mixed pairs are still fine.
  assert.ok(ex.some(e => e.Record === 'Team' && e.Player === 'Sub Player'));
  assert.deepStrictEqual(['WD', 'MD', 'XD1', 'XD2'].filter(c => ready.has('D14-C1-C2-' + c)), ['XD1', 'XD2']);
  // Teams & Players: the unmatched registration is still listed, as not in the draw.
  const tp = rowsOf(rep, 'Teams & Players');
  assert.ok(tp.some(r => r.Team === 'Something Else' && r.Bracket === 'Not in draw'));
  assert.strictEqual(tp.length, 32 * 4);
});

test('Teams & Players lists every active registration in draw order with DUPR IDs; inactive ones are left out', () => {
  const regs = registrations();
  regs.push({ id: 'x', reference: 'AOPL-X', team_name: 'Cancelled', status: 'cancelled', division: { code: 'D14' }, players: [] });
  const rep = DUPR.build({ registrations: regs, scores: { matches: [] } });
  const tp = rowsOf(rep, 'Teams & Players');
  assert.strictEqual(tp.length, 128);
  assert.deepStrictEqual(tp[0], { Division: 'DUPR 12', Bracket: 'Bracket A', 'Team Code': 'D12-A1', Team: 'Dink Republic', Player: 'D12-A1 W1',
    Gender: 'Female', 'DUPR ID': 'TD12A11', Role: 'Captain', 'Registration Ref': 'AOPL-TEST-001', 'Registration Status': 'confirmed' });
  assert.strictEqual(rowsOf(rep, 'DUPR Ready').length, 0);
});

test('CSV is the DUPR Ready sheet, quoted where needed', () => {
  const rep = DUPR.build({ registrations: registrations(), scores: baseScores() });
  const csv = DUPR.toCsv(sheet(rep, 'DUPR Ready'));
  const lines = csv.trimEnd().split('\r\n');
  assert.strictEqual(lines.length, 8);
  // Header is exactly DUPR's single-match-import.csv template.
  assert.strictEqual(lines[0], 'matchType,event,date,playerA1,playerA1DuprId,playerA1ExternalId,playerA2,playerA2DuprId,playerA2ExternalId,'
    + 'playerB1,playerB1DuprId,playerB1ExternalId,playerB2,playerB2DuprId,playerB2ExternalId,teamAGame1,teamBGame1,teamAGame2,teamBGame2,'
    + 'teamAGame3,teamBGame3,teamAGame4,teamBGame4,teamAGame5,teamBGame5,location,scoreType');
  assert.strictEqual(lines[1], "D,DND's ALL-OUT Pickleball League,2026-11-14,D14-A1 W1,TD14A11,,D14-A1 W2,TD14A13,,D14-A2 W1,TD14A21,,D14-A2 W2,TD14A23,,"
    + '21,15,,,,,,,,,"Kingcourts Pickleball, San Fernando, Pampanga",RALLY');
  assert.strictEqual(DUPR.toCsv({ header: ['a'], rows: [['x, "y"']] }), 'a\r\n"x, ""y"""\r\n');
});

test('XLSX opens in openpyxl with all six sheets, frozen headers, text DUPR IDs and numeric scores', { skip: !hasPython() }, () => {
  const rep = DUPR.build({ registrations: registrations(), scores: baseScores() });
  const file = path.join(os.tmpdir(), `dupr-${process.pid}.xlsx`);
  fs.writeFileSync(file, DUPR.toXlsx(rep.sheets));
  const out = JSON.parse(execFileSync('python3', ['-I', '-c', `
import json, sys, openpyxl
wb = openpyxl.load_workbook(sys.argv[1])
gr = wb['Game Results']
print(json.dumps({'sheets': wb.sheetnames, 'freeze': gr.freeze_panes, 'rows': {s: wb[s].max_row for s in wb.sheetnames},
  'dupr': gr['M2'].value, 'score': gr['U2'].value, 'scoreType': type(gr['U2'].value).__name__, 'filter': gr.auto_filter.ref}))
`, file]).toString());
  assert.deepStrictEqual(out.sheets, ['Summary', 'Teams & Players', 'Game Results', 'Player Match History', 'DUPR Ready', 'Data Exceptions']);
  assert.strictEqual(out.freeze, 'A2');
  assert.strictEqual(out.rows['Game Results'], 9);
  assert.strictEqual(out.rows['DUPR Ready'], 8);
  assert.strictEqual(out.dupr, 'TD14A11');
  assert.deepStrictEqual([out.score, out.scoreType], [21, 'int']);
  assert.strictEqual(out.filter, 'A1:AC9');
  fs.unlinkSync(file);
});

function hasPython() {
  try { execFileSync('python3', ['-I', '-c', 'import openpyxl'], { stdio: 'ignore' }); return true; } catch { return false; }
}
