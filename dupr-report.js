/* DUPR Report for the ALL-OUT Admin (Reports → DUPR Report).
   READ-ONLY. Builds a workbook from two existing read feeds and changes nothing anywhere:
     • registrations: the admin's registrations_snapshot (team names, players, gender, DUPR IDs)
     • scores:        get_allout_admin_scores_v1() from Match Control (matches, game scores, mixed lineups,
                      Match Control team/player corrections)
   Rules:
     • Who played is never guessed. Mixed Doubles 1/2 players come from the lineup Match Control recorded for that
       match. Women's/Men's Doubles players are the team's two women / two men: every team has exactly two of each
       (confirmed by the organizer, no substitutions), the same rule Match Control uses. Anything that cannot be resolved goes to Data Exceptions, not to DUPR.
     • DUPR Ready holds only finished, played (not forfeited) doubles games of finalized matches, with all four
       players identified and all four DUPR IDs present. Dreambreakers (4-player rotation) are excluded by rule.
   Exposes window.AOPL_DUPR = { build, toXlsx, toCsv, DUPR_COLUMNS }. */
(function (root) {
'use strict';

const EVENT = { name: "DND's ALL-OUT Pickleball League", date: '2026-11-14', venue: 'Kingcourts Pickleball, San Fernando, Pampanga' };
const DIVISION_LABEL = { D12: 'DUPR 12', D14: 'DUPR 14', D16: 'DUPR 16' };

// Official draw: Match Control's team codes and the team name each code was drawn with (published roster).
// Match Control keys every match by these codes; registrations do not store them, so teams are linked by name.
const DRAW = {
  'D12-A1': 'Dink Republic', 'D12-A2': 'KENYO PICKLEBALL', 'D12-A3': 'Sorry-Sorry-Two', 'D12-A4': 'CROSSCOURTCLUB',
  'D12-B1': 'NIGHTKIDS', 'D12-B2': 'Smash Mob', 'D12-B3': 'MORNING MADNESS', 'D12-B4': 'Smash Titans',
  'D12-C1': 'F4', 'D12-C2': 'Harmony', 'D12-C3': 'Kootings', 'D12-C4': 'Eurobrands4less',
  'D14-A1': 'THE PICKLE CAVE', 'D14-A2': '3M Smash Squad', 'D14-A3': 'TCA x PD', 'D14-A4': 'North Wind Lykns Team',
  'D14-B1': 'Netflicks and Chill', 'D14-B2': 'SUNRISE', 'D14-B3': 'The Coincidinks', 'D14-B4': 'Team Sapik',
  'D14-C1': 'NIGHTHAWKS', 'D14-C2': 'Kingcourts pickleball', 'D14-C3': 'Soft Queens', 'D14-C4': 'Tarlac Aces',
  'D14-D1': 'Dinkity Dink Pickleball Community', 'D14-D2': 'Sneaker Sniper PH', 'D14-D3': 'DINKISTA', 'D14-D4': 'Northzone Pickleball Courts',
  'D16-A1': 'ACES United', 'D16-A2': 'Team Paddle Lab X The Kitchen Paddles', 'D16-A3': 'Dinkista', 'D16-A4': 'Midnight Dinkers'
};

// Official 10-court schedule (match id → scheduled time, court), same as Match Control's.
const SCHEDULE = {
  'D14-A1-A2': ['09:00', 1], 'D14-A3-A4': ['09:00', 2], 'D14-B1-B2': ['09:00', 3], 'D14-B3-B4': ['09:00', 4], 'D14-C1-C2': ['09:00', 5],
  'D14-C3-C4': ['09:00', 6], 'D14-D1-D2': ['09:00', 7], 'D14-D3-D4': ['09:00', 8],
  'D14-A1-A3': ['10:30', 1], 'D14-A2-A4': ['10:30', 2], 'D14-B1-B3': ['10:30', 3], 'D14-B2-B4': ['10:30', 4], 'D14-C1-C3': ['10:30', 5],
  'D14-C2-C4': ['10:30', 6], 'D14-D1-D3': ['10:30', 7], 'D14-D2-D4': ['10:30', 8],
  'D14-A1-A4': ['12:00', 1], 'D14-A2-A3': ['12:00', 2], 'D14-B1-B4': ['12:00', 3], 'D14-B2-B3': ['12:00', 4], 'D16-A1-A2': ['12:00', 5],
  'D16-A3-A4': ['12:00', 6], 'D14-C1-C4': ['12:00', 7], 'D14-C2-C3': ['12:00', 8], 'D14-D1-D4': ['12:00', 9], 'D14-D2-D3': ['12:00', 10],
  'D12-A1-A2': ['13:30', 1], 'D12-A3-A4': ['13:30', 2], 'D12-B1-B2': ['13:30', 3], 'D16-A1-A3': ['13:30', 4], 'D14-SF1': ['13:30', 5],
  'D14-SF2': ['13:30', 6], 'D16-A2-A4': ['13:30', 7], 'D12-B3-B4': ['13:30', 8], 'D12-C1-C2': ['13:30', 9], 'D12-C3-C4': ['13:30', 10],
  'D12-A1-A3': ['15:00', 1], 'D12-A2-A4': ['15:00', 2], 'D12-B1-B3': ['15:00', 3], 'D16-A1-A4': ['15:00', 4], 'D14-GM': ['15:00', 5],
  'D14-BR': ['15:00', 6], 'D16-A2-A3': ['15:00', 7], 'D12-B2-B4': ['15:00', 8], 'D12-C1-C3': ['15:00', 9], 'D12-C2-C4': ['15:00', 10],
  'D12-A1-A4': ['16:30', 2], 'D12-A2-A3': ['16:30', 3], 'D12-B1-B4': ['16:30', 4], 'D16-SF1': ['16:30', 5], 'D16-SF2': ['16:30', 6],
  'D12-B2-B3': ['16:30', 7], 'D12-C1-C4': ['16:30', 8], 'D12-C2-C3': ['16:30', 9],
  'D12-SF1': ['18:00', 4], 'D16-BR': ['18:00', 5], 'D16-GM': ['18:00', 6], 'D12-SF2': ['18:00', 7],
  'D12-BR': ['19:30', 5], 'D12-GM': ['19:30', 6]
};
const ROUND_OF_PAIR = { '1-2': 1, '3-4': 1, '1-3': 2, '2-4': 2, '1-4': 3, '2-3': 3 };
const KNOCKOUT_STAGE = { SF1: 'Semifinal 1', SF2: 'Semifinal 2', BR: 'Bronze Match', GM: 'Gold Match' };
const STAGE_ORDER = { pool: 1, SF1: 2, SF2: 2, BR: 3, GM: 4 };
const GAME = {
  1: { code: 'WD', name: "Women's Doubles" }, 2: { code: 'MD', name: "Men's Doubles" },
  3: { code: 'XD1', name: 'Mixed Doubles 1' }, 4: { code: 'XD2', name: 'Mixed Doubles 2' }, 5: { code: 'DB', name: 'Dreambreaker' }
};

/* DUPR-ready layout: DUPR's official bulk-upload template ("single-match-import.csv", supplied 2026-12-02).
   One DUPR match per row. Every ALL-OUT game (WD, MD, XD1, XD2) is a separate DUPR match because each has a different
   set of four players, so its one game score goes in Game 1 and Games 2-5 stay empty. External IDs are optional and
   left empty. Each `get` receives one eligible game row. */
const DUPR_EVENT = {
  matchType: 'D',                                            // doubles
  scoreType: 'RALLY',                                        // ALL-OUT games were rally scoring to 21 (template example: SIDEOUT)
  location: 'Kingcourts Pickleball, San Fernando, Pampanga'
};
const DUPR_COLUMNS = [
  ['matchType', () => DUPR_EVENT.matchType],
  ['event', () => EVENT.name],
  ['date', g => g.date],
  ['playerA1', g => g.sides[0].players[0].name],
  ['playerA1DuprId', g => g.sides[0].players[0].duprId],
  ['playerA1ExternalId', () => ''],
  ['playerA2', g => g.sides[0].players[1].name],
  ['playerA2DuprId', g => g.sides[0].players[1].duprId],
  ['playerA2ExternalId', () => ''],
  ['playerB1', g => g.sides[1].players[0].name],
  ['playerB1DuprId', g => g.sides[1].players[0].duprId],
  ['playerB1ExternalId', () => ''],
  ['playerB2', g => g.sides[1].players[1].name],
  ['playerB2DuprId', g => g.sides[1].players[1].duprId],
  ['playerB2ExternalId', () => ''],
  ['teamAGame1', g => g.sides[0].points],
  ['teamBGame1', g => g.sides[1].points],
  ...[2, 3, 4, 5].flatMap(k => [[`teamAGame${k}`, () => ''], [`teamBGame${k}`, () => '']]),
  ['location', () => DUPR_EVENT.location],
  ['scoreType', () => DUPR_EVENT.scoreType]
];
const DUPR_TEMPLATE_IS_OFFICIAL = true;

/* ------------------------------------------------------------------ helpers */
const norm = v => String(v ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[.,'’]/g, '').replace(/\s+/g, ' ').trim();
const isFemale = g => /^f/i.test(String(g || '').trim());
const isMale = g => /^m/i.test(String(g || '').trim());
const INACTIVE = ['cancelled', 'rejected', 'withdrawn'];

function parseMatchId(id) {
  const m = String(id || '').match(/^(D1[246])-(?:([A-D])([1-4])-([A-D])([1-4])|(SF1|SF2|BR|GM))$/);
  if (!m) return null;
  const div = m[1];
  if (m[6]) return { div, code: m[6], pool: false, bracket: 'Knockout', stage: KNOCKOUT_STAGE[m[6]], order: STAGE_ORDER[m[6]] };
  const lo = Math.min(+m[3], +m[5]), hi = Math.max(+m[3], +m[5]);
  return { div, code: `${m[2]}${m[3]}-${m[4]}${m[5]}`, pool: true, bracket: `Bracket ${m[2]}`,
    stage: `Preliminary · Round ${ROUND_OF_PAIR[`${lo}-${hi}`] || '?'}`, order: STAGE_ORDER.pool,
    home: `${div}-${m[2]}${m[3]}`, away: `${div}-${m[4]}${m[5]}` };
}
function fmtTime(hhmm) {
  if (!hhmm) return '';
  const [h, mi] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(mi).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/* ------------------------------------------------------------------ build */
function build({ registrations = [], scores = {}, generatedAt = new Date() } = {}) {
  const exceptions = [];
  const addEx = (e) => exceptions.push({ kind: 'Needs review', matchId: '', gameId: '', division: '', team: '', player: '', ...e });

  const active = registrations.filter(r => !INACTIVE.includes(String(r.status || '')));
  const regDiv = r => r.division?.code || '';
  const members = r => (r.players || []).filter(m => m.active_entry !== false)
    .slice().sort((x, y) => (y.is_captain ? 1 : 0) - (x.is_captain ? 1 : 0) || Number(x.slot || 0) - Number(y.slot || 0))
    .map(m => ({ name: String(m.player?.full_name || '').trim(), gender: m.player?.gender || '', duprId: String(m.player?.dupr_id || '').trim(),
                 captain: !!m.is_captain }));

  // ---- Match Control corrections (team name / player names), keyed by team code
  const edits = new Map((scores.teams || []).filter(t => t && t.id).map(t => [t.id, t]));

  // ---- link every drawn team to its registration (division + team name; draw name or Match Control name)
  const teams = new Map();   // code -> { code, div, bracket, name, reg, roster, aliasIssue }
  const linkedRegIds = new Set();
  for (const [code, drawName] of Object.entries(DRAW)) {
    const div = code.slice(0, 3), bracket = 'Bracket ' + code[4];
    const edit = edits.get(code);
    const names = new Set([norm(drawName), edit?.name ? norm(edit.name) : null].filter(Boolean));
    let cands = active.filter(r => regDiv(r) === div && names.has(norm(r.team_name)));
    if (cands.length > 1) { const conf = cands.filter(r => r.status === 'confirmed'); if (conf.length === 1) cands = conf; }
    const reg = cands.length === 1 ? cands[0] : null;
    const name = edit?.name || reg?.team_name || drawName;
    const t = { code, div, bracket, name, reg, roster: reg ? members(reg) : [], unresolvedMc: [] };
    if (reg) linkedRegIds.add(reg.id);
    else addEx({ record: 'Team', division: DIVISION_LABEL[div], team: name,
      issue: cands.length ? `${cands.length} active registrations in ${DIVISION_LABEL[div]} match the team name "${name}".`
                          : `No active ${DIVISION_LABEL[div]} registration has the team name "${name}" (Match Control code ${code}).`,
      action: 'Correct the team name so the registration and Match Control agree, then export again.' });
    teams.set(code, t);
  }
  const findPlayer = (t, name) => {
    if (!t || !name) return null;
    const hits = t.roster.filter(p => norm(p.name) === norm(name));
    return hits.length === 1 ? hits[0] : null;
  };
  // Match Control player names that do not match the registration roster = the game-day roster differs.
  for (const t of teams.values()) {
    const ed = edits.get(t.code);
    if (!t.reg || !Array.isArray(ed?.players)) continue;
    for (const p of ed.players) if (p && p.name && !findPlayer(t, p.name)) t.unresolvedMc.push(p.name);
    if (t.unresolvedMc.length) addEx({ record: 'Team', division: DIVISION_LABEL[t.div], team: t.name, player: t.unresolvedMc.join(', '),
      issue: `Match Control's roster lists ${t.unresolvedMc.map(n => `"${n}"`).join(', ')}, who ${t.unresolvedMc.length > 1 ? 'are' : 'is'} not on the registration roster.`,
      action: "Check whether this was a substitute or a name correction. Women's/Men's Doubles players for this team cannot be confirmed until it is resolved." });
  }

  // ---- Sheet 1: Teams & Players (every active registration; drawn teams first, in draw order)
  const teamRows = [];
  const drawByReg = new Map([...teams.values()].filter(t => t.reg).map(t => [t.reg.id, t]));
  const regsSorted = active.slice().sort((a, b) => {
    const ta = drawByReg.get(a.id), tb = drawByReg.get(b.id);
    if (!!ta !== !!tb) return ta ? -1 : 1;
    if (ta && tb) return ta.code.localeCompare(tb.code);
    return regDiv(a).localeCompare(regDiv(b)) || String(a.team_name || '').localeCompare(String(b.team_name || ''), undefined, { sensitivity: 'base' });
  });
  for (const r of regsSorted) {
    const t = drawByReg.get(r.id);
    for (const p of members(r)) {
      teamRows.push([DIVISION_LABEL[regDiv(r)] || r.division?.name || regDiv(r), t ? t.bracket : 'Not in draw', t ? t.code : '',
        t ? t.name : r.team_name || '', p.name, p.gender, p.duprId, p.captain ? 'Captain' : '', r.reference || '', r.status || '']);
      if (t && !p.duprId) addEx({ record: 'Player', division: DIVISION_LABEL[t.div], team: t.name, player: p.name,
        issue: 'No DUPR ID on the registration.', action: "Add the player's DUPR ID to the registration. Their games stay out of DUPR Ready until then." });
    }
  }

  // ---- games
  const snaps = (scores.matches || []).filter(m => m && parseMatchId(m.id));
  const games = [];
  const seen = new Set();
  const lookup = (t, name) => {
    const p = findPlayer(t, name);
    return p ? { name: p.name, duprId: p.duprId, resolved: true } : { name: String(name || ''), duprId: '', resolved: false };
  };
  for (const m of snaps) {
    const info = parseMatchId(m.id);
    const sideCodes = [m.home || info.home || null, m.away || info.away || null];
    for (const g of (m.games || []).slice().sort((a, b) => a.n - b.n)) {
      const gameDef = GAME[g.n];
      if (!gameDef) continue;
      const gameId = `${m.id}-${gameDef.code}`;
      const issues = [];
      let kind = 'Needs review';
      if (seen.has(gameId)) { addEx({ record: 'Game', matchId: m.id, gameId, division: DIVISION_LABEL[info.div], issue: 'Duplicate game record: only the first copy is reported.', action: 'Check Match Control for a duplicated game.' }); continue; }
      seen.add(gameId);

      const sides = sideCodes.map((code, i) => {
        const t = code ? teams.get(code) : null;
        const key = i === 0 ? 'H' : 'A';
        const points = i === 0 ? Number(g.h) : Number(g.a);
        let players = [], source = '';
        if (!t) { issues.push(`Team for side ${i === 0 ? 'A' : 'B'} is not recorded.`); }
        else if (g.n === 1 || g.n === 2) {
          source = g.n === 1 ? "Roster: team's 2 women" : "Roster: team's 2 men";
          const pick = t.roster.filter(p => g.n === 1 ? isFemale(p.gender) : isMale(p.gender));
          if (!t.reg) issues.push(`${t.name}: team not linked to a registration.`);
          else if (pick.length !== 2) issues.push(`${t.name}: registration has ${pick.length} ${g.n === 1 ? 'women' : 'men'}, so the ${gameDef.name} pair cannot be determined.`);
          else if (t.unresolvedMc.length) issues.push(`${t.name}: Match Control roster differs from the registration (${t.unresolvedMc.join(', ')}).`);
          if (pick.length === 2) players = pick.map(p => ({ name: p.name, duprId: p.duprId, resolved: true }));
        } else if (g.n === 3 || g.n === 4) {
          source = 'Recorded lineup';
          const lu = m.lineup && m.lineup[key];
          const pair = lu && lu.team === t.code ? (g.n === 3 ? lu.xd1 : lu.xd2) : null;
          if (!Array.isArray(pair) || pair.length !== 2 || pair.some(n => !String(n || '').trim())) {
            source = 'Not recorded';
            issues.push(`${t.name}: ${gameDef.name} lineup was not recorded in Match Control.`);
          } else {
            players = pair.map(n => lookup(t, n));
            players.filter(p => !p.resolved).forEach(p => issues.push(`${t.name}: lineup name "${p.name}" is not on the registration roster.`));
            if (!t.reg) issues.push(`${t.name}: team not linked to a registration.`);
          }
        } else {
          source = '4-player rotation';
        }
        players.filter(p => p.resolved && !p.duprId).forEach(p => issues.push(`${p.name} (${t.name}) has no DUPR ID.`));
        return { code, team: t ? t.name : '', points, players, source };
      });

      const forfeit = g.outcome === 'forfeit_home' || g.outcome === 'forfeit_away';
      const finished = g.state === 'final';
      let winner = null;
      if (finished) {
        if (g.outcome === 'forfeit_home') winner = 1; else if (g.outcome === 'forfeit_away') winner = 0;
        else if (sides[0].points !== sides[1].points) winner = sides[0].points > sides[1].points ? 0 : 1;
      }
      const ruleExcl = [];
      if (g.n === 5) ruleExcl.push('Dreambreaker: a 4-player rotation, not a fixed doubles pairing.');
      if (forfeit) ruleExcl.push(`Forfeit: ${sides[g.outcome === 'forfeit_home' ? 0 : 1].team || 'a team'} forfeited this game, so it was not played out.`);
      if (m.status !== 'final') issues.push(`Match is ${m.status || 'not finalized'} in Match Control, not final.`);
      if (!finished) issues.push('Game is not finished.');
      if (finished && !forfeit && winner === null) issues.push(`Score ${g.h}-${g.a} has no winner.`);
      const eligible = !ruleExcl.length && !issues.length;

      // Player names Match Control did not record (or that match nobody on the roster): highlighted in the workbook.
      const missingNames = g.n === 5 ? [] : sides.flatMap(s => s.source === 'Not recorded' ? [`${s.team}: ${gameDef.name} pair not recorded`]
        : s.players.length < 2 ? [`${s.team || 'Unknown team'}: players unknown (team not linked to a registration)`]
        : s.players.filter(p => !p.resolved).map(p => `${s.team}: "${p.name}" is not on the roster`));
      const sched = SCHEDULE[m.id] || [];
      const row = { matchId: m.id, gameId, gameNo: g.n, date: EVENT.date, div: info.div, divisionLabel: DIVISION_LABEL[info.div],
        bracket: info.bracket, stage: info.stage, stageOrder: info.order, time: sched[0] || '', court: sched[1] || '',
        category: gameDef.name, sides, finished, forfeit, winner, matchStatus: m.status || '', eligible, issues, ruleExcl, missingNames };
      games.push(row);
      ruleExcl.forEach(r => exceptions.push({ kind: 'Excluded by rule', record: 'Game', matchId: m.id, gameId, division: row.divisionLabel,
        team: sides.map(s => s.team).join(' vs '), player: '', issue: r, action: 'None: kept in Game Results, left out of DUPR Ready.' }));
      issues.forEach(r => addEx({ record: 'Game', names: /lineup was not recorded|is not on the registration roster|not linked to a registration/.test(r), matchId: m.id, gameId, division: row.divisionLabel, team: sides.map(s => s.team).join(' vs '),
        issue: r, action: 'Correct it in Match Control or the registration, then export again.' }));
    }
  }
  // scheduled matches with no recorded result
  const recorded = new Set(snaps.filter(m => (m.games || []).length).map(m => m.id));
  for (const id of Object.keys(SCHEDULE)) if (!recorded.has(id)) {
    const info = parseMatchId(id);
    addEx({ record: 'Match', matchId: id, division: DIVISION_LABEL[info.div], issue: 'No game scores are recorded for this scheduled match.',
      action: 'If it was played, record it in Match Control. If not, ignore.' });
  }
  games.sort((a, b) => a.div.localeCompare(b.div) || a.stageOrder - b.stageOrder || (a.time || '').localeCompare(b.time || '')
    || Number(a.court || 0) - Number(b.court || 0) || a.matchId.localeCompare(b.matchId) || a.gameNo - b.gameNo);

  const yesNo = v => v ? 'Yes' : 'No';
  const pl = (s, i) => s.players[i] || { name: '', duprId: '' };
  const resultType = g => !g.finished ? 'In progress' : g.forfeit ? 'Forfeit' : 'Played';

  // ---- Sheet 2: Game Results
  const gameRows = games.map(g => [g.matchId, g.gameId, g.date, g.divisionLabel, g.bracket, g.stage, fmtTime(g.time), g.court, g.gameNo, g.category,
    g.sides[0].team, pl(g.sides[0], 0).name, pl(g.sides[0], 0).duprId, pl(g.sides[0], 1).name, pl(g.sides[0], 1).duprId,
    g.sides[1].team, pl(g.sides[1], 0).name, pl(g.sides[1], 0).duprId, pl(g.sides[1], 1).name, pl(g.sides[1], 1).duprId,
    g.sides[0].points, g.sides[1].points, g.winner === null ? '' : g.sides[g.winner].team, resultType(g),
    g.gameNo === 5 ? g.sides[0].source : [...new Set(g.sides.map(s => s.source))].join(' / '), g.matchStatus, yesNo(g.eligible), g.missingNames.join('; '),
    [...g.ruleExcl, ...g.issues].join(' ')]);

  // ---- Sheet 3: Individual Player Match History (finished doubles games with identified players)
  const hist = [];
  for (const g of games) {
    if (g.gameNo === 5 || !g.finished) continue;
    g.sides.forEach((s, i) => {
      const o = g.sides[1 - i];
      s.players.forEach((p, j) => {
        if (!p.resolved) return;
        const partner = s.players[1 - j] || { name: '', duprId: '' };
        const res = g.winner === null ? '' : (g.winner === i ? 'Win' : 'Loss') + (g.forfeit ? ' (forfeit)' : '');
        hist.push([p.name, p.duprId, s.team, g.divisionLabel, g.date, g.matchId, g.gameId, g.stage, g.category, partner.name, partner.duprId,
          pl(o, 0).name, pl(o, 0).duprId, pl(o, 1).name, pl(o, 1).duprId, s.points, o.points, res, yesNo(g.eligible), s.code, g]);
      });
    });
  }
  hist.sort((a, b) => a[0].localeCompare(b[0], undefined, { sensitivity: 'base' }) || a[2].localeCompare(b[2]) || games.indexOf(a[20]) - games.indexOf(b[20]));
  const histRows = hist.map(r => r.slice(0, 19));

  // ---- Sheet 4: DUPR Ready (eligible games only; duplicates impossible: one row per unique game id)
  const eligible = games.filter(g => g.eligible);
  const duprRows = eligible.map(g => DUPR_COLUMNS.map(([, get]) => get(g)));

  // ---- Sheet 5: Data Exceptions
  const exRows = exceptions.map(e => [e.kind, e.record, e.matchId, e.gameId, e.division, e.team, e.player, e.issue, e.action]);

  // ---- Summary
  const finalMatches = snaps.filter(m => m.status === 'final').length;
  const summary = [
    ['Report', 'DUPR Report'], ['Event', EVENT.name], ['Match date', EVENT.date], ['Venue', EVENT.venue],
    ['Generated', generatedAt.toISOString()],
    ['Teams in the draw', Object.keys(DRAW).length], ['Drawn teams linked to a registration', [...teams.values()].filter(t => t.reg).length],
    ['Matches with scores', recorded.size], ['Matches final', finalMatches], ['Games recorded', games.length],
    ['Doubles games finished', games.filter(g => g.finished && g.gameNo !== 5).length],
    ['Games in DUPR Ready', eligible.length],
    ['Games missing player names (highlighted yellow)', games.filter(g => g.missingNames.length).length],
    ['Exceptions needing review', exceptions.filter(e => e.kind === 'Needs review').length],
    ['Games excluded by rule (Dreambreaker, forfeit)', exceptions.filter(e => e.kind === 'Excluded by rule').length],
    ['DUPR Ready layout', DUPR_TEMPLATE_IS_OFFICIAL ? 'Official DUPR bulk-upload template' : 'INTERIM: not yet the official DUPR template. Do not upload until it is updated.'],
    ['Who played', "Mixed Doubles 1 and 2: the lineup recorded in Match Control. Women's and Men's Doubles: the team's two women / two men (every team has exactly two of each; no substitutions)."],
    ['DUPR upload', `One row per game, in DUPR's bulk-upload layout: matchType ${DUPR_EVENT.matchType}, scoreType ${DUPR_EVENT.scoreType}, location "${DUPR_EVENT.location}". The game score is in Game 1.`],
    ['Read-only', 'Generating this report changes nothing in registrations, scores, standings or the bracket.']
  ];

  const sheets = [
    { name: 'Summary', header: ['Item', 'Value'], rows: summary, widths: [44, 110] },
    { name: 'Teams & Players', header: ['Division', 'Bracket', 'Team Code', 'Team', 'Player', 'Gender', 'DUPR ID', 'Role', 'Registration Ref', 'Registration Status'],
      rows: teamRows, widths: [10, 12, 10, 34, 28, 9, 14, 9, 16, 18] },
    { name: 'Game Results', header: ['Matchup ID', 'Game ID', 'Match Date', 'Division', 'Bracket', 'Stage', 'Scheduled', 'Court', 'Game #', 'Game Category',
      'Team A', 'Team A Player 1', 'Team A Player 1 DUPR ID', 'Team A Player 2', 'Team A Player 2 DUPR ID',
      'Team B', 'Team B Player 1', 'Team B Player 1 DUPR ID', 'Team B Player 2', 'Team B Player 2 DUPR ID',
      'Team A Score', 'Team B Score', 'Winning Team', 'Result Type', 'Players From', 'Match Status', 'DUPR Eligible', 'Missing Names', 'Notes'],
      rows: gameRows, widths: [12, 16, 11, 9, 10, 22, 10, 6, 7, 17, 28, 24, 14, 24, 14, 28, 24, 14, 24, 14, 8, 8, 28, 11, 30, 11, 9, 44, 60],
      highlight: new Set(games.map((g, i) => g.missingNames.length ? i : -1).filter(i => i >= 0)) },
    { name: 'Player Match History', header: ['Player', 'DUPR ID', 'Team', 'Division', 'Match Date', 'Matchup ID', 'Game ID', 'Stage', 'Game Category',
      'Partner', 'Partner DUPR ID', 'Opponent 1', 'Opponent 1 DUPR ID', 'Opponent 2', 'Opponent 2 DUPR ID', 'Points Earned', 'Points Conceded', 'Result', 'DUPR Eligible'],
      rows: histRows, widths: [24, 14, 28, 9, 11, 12, 16, 22, 17, 24, 14, 24, 14, 24, 14, 8, 8, 14, 9] },
    { name: 'DUPR Ready', header: DUPR_COLUMNS.map(([h]) => h), rows: duprRows, widths: DUPR_COLUMNS.map(([h]) => Math.max(12, h.length + 2)) },
    { name: 'Data Exceptions', header: ['Type', 'Record', 'Matchup ID', 'Game ID', 'Division', 'Team', 'Player', 'Issue', 'Action Needed'],
      rows: exRows, widths: [16, 8, 12, 16, 9, 40, 24, 70, 60],
      highlight: new Set(exceptions.map((e, i) => e.names ? i : -1).filter(i => i >= 0)) }
  ];
  return { sheets, games, eligible, exceptions, teams: [...teams.values()],
    counts: { games: games.length, eligible: eligible.length, review: exceptions.filter(e => e.kind === 'Needs review').length,
              excluded: exceptions.filter(e => e.kind === 'Excluded by rule').length, finalMatches,
              missingNames: games.filter(g => g.missingNames.length).length } };
}

/* ------------------------------------------------------------------ CSV (the DUPR Ready sheet) */
function toCsv(sheet) {
  const cell = v => { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
  return [sheet.header, ...sheet.rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/* ------------------------------------------------------------------ XLSX (minimal, dependency-free writer)
   Office Open XML workbook, stored (uncompressed) zip. Inline strings, numbers as numbers, bold frozen header,
   auto-filter and column widths. Opens in Excel, Google Sheets (File → Import) and LibreOffice. */
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint16(8, 0, true);
    local.setUint16(10, 0, true); local.setUint16(12, 0x21, true); local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true); local.setUint32(22, data.length, true); local.setUint16(26, name.length, true); local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), name, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true); cen.setUint16(10, 0, true);
    cen.setUint16(12, 0, true); cen.setUint16(14, 0x21, true); cen.setUint32(16, crc, true); cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true);
    cen.setUint16(28, name.length, true); cen.setUint16(30, 0, true); cen.setUint16(32, 0, true); cen.setUint16(34, 0, true); cen.setUint16(36, 0, true);
    cen.setUint32(38, 0, true); cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cenSize = central.reduce((s, p) => s + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cenSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}
const xmlEsc = v => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = i => { let s = ''; i++; while (i) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };
function sheetXml(sheet) {
  const width = sheet.header.length, rows = [sheet.header, ...sheet.rows];
  // Style 1 = bold header; style 2 = yellow row (sheet.highlight holds 0-based data row indexes).
  const cell = (v, r, c, style) => {
    const ref = colName(c) + (r + 1), s = style ? ` s="${style}"` : '';
    if (style !== 1 && typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
  };
  const styleOf = r => r === 0 ? 1 : sheet.highlight && sheet.highlight.has(r - 1) ? 2 : 0;
  const body = rows.map((row, r) => `<row r="${r + 1}">${row.slice(0, width).map((v, c) => cell(v, r, c, styleOf(r))).join('')}</row>`).join('');
  const cols = (sheet.widths || []).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const last = colName(width - 1) + rows.length;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`
    + `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    + (cols ? `<cols>${cols}</cols>` : '') + `<sheetData>${body}</sheetData>`
    + (rows.length > 1 ? `<autoFilter ref="A1:${last}"/>` : '') + `</worksheet>`;
}
function toXlsx(sheets) {
  const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xmlEsc(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${sheets.some(s => s.rows.length) ? `<definedNames>${sheets.map((s, i) => s.rows.length ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xmlEsc(s.name.slice(0, 31)).replace(/'/g, "''")}'!$A$1:$${colName(s.header.length - 1)}$${s.rows.length + 1}</definedName>` : '').join('')}</definedNames>` : ''}</workbook>`;
  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE7E6E6"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFEB3B"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  return zip([
    { name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: rels },
    { name: 'xl/workbook.xml', data: wb }, { name: 'xl/_rels/workbook.xml.rels', data: wbRels }, { name: 'xl/styles.xml', data: styles },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) }))
  ]);
}

root.AOPL_DUPR = { build, toXlsx, toCsv, DUPR_COLUMNS, DUPR_EVENT, DRAW, SCHEDULE, DUPR_TEMPLATE_IS_OFFICIAL };
})(typeof window !== 'undefined' ? window : globalThis);
