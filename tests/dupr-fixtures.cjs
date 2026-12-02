'use strict';
// Synthetic tournament data for the DUPR Report tests. Team names follow the official draw (they are what links
// Match Control to registrations); every player name, email and DUPR ID here is made up.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadDupr() {
  const ctx = { TextEncoder, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'dupr-report.js'), 'utf8'), ctx);
  return ctx.AOPL_DUPR;
}
const DUPR = loadDupr();

const DIVS = {
  D12: { id: 'div12', code: 'D12', name: 'DUPR 12' },
  D14: { id: 'div14', code: 'D14', name: 'DUPR 14' },
  D16: { id: 'div16', code: 'D16', name: 'DUPR 16' }
};
// Roster of a drawn team: slot 1 woman (captain), 2 man, 3 woman, 4 man. Names are "<code> W1" etc.
function rosterFor(code) {
  const p = (slot, label, gender) => ({
    slot, is_captain: slot === 1, active_entry: true, shirt_size: 'M',
    player: { full_name: `${code} ${label}`, gender, dupr_id: `T${code.replace('-', '')}${slot}`, email: `${code}-${slot}@example.test` }
  });
  return [p(1, 'W1', 'Female'), p(2, 'M1', 'Male'), p(3, 'W2', 'Female'), p(4, 'M2', 'Male')];
}
function registrations() {
  return Object.entries(DUPR.DRAW).map(([code, name], i) => ({
    id: 'reg-' + code, reference: `AOPL-TEST-${String(i + 1).padStart(3, '0')}`, team_name: name, status: 'confirmed',
    payment_status: 'verified', division: DIVS[code.slice(0, 3)], players: rosterFor(code)
  }));
}
const n = (code, label) => `${code} ${label}`;
// A finished game: h/a points, state final, played.
const g = (num, h, a, extra = {}) => ({ n: num, h, a, state: 'final', outcome: 'played', ...extra });
// Mixed lineup for one side: Mixed 1 = M1 + W1, Mixed 2 = M2 + W2.
const lineupSide = code => ({ team: code, xd1: [n(code, 'M1'), n(code, 'W1')], xd2: [n(code, 'M2'), n(code, 'W2')] });
function match(id, home, away, games, extra = {}) {
  return { id, status: 'final', home, away, winner: 'H', version: 9, lineup: { H: lineupSide(home), A: lineupSide(away) }, games, ...extra };
}

module.exports = { DUPR, registrations, rosterFor, match, g, n, lineupSide, DIVS };
