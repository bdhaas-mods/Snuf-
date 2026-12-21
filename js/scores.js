// scores.js — scorebord voor de speedruns, per parcours ('fluisterwoud' = bos-start → spiraalpoort, 'hemeltoren', …).
// API: submit({ name, ms, portals, mode, course }) → Promise<boolean>, top(n, course) → Promise<rows[]>
//      (course weglaten = 'fluisterwoud'; oude rijen zonder course tellen als 'fluisterwoud')
// Opslag: als SCORES_URL + SCORES_KEY leeg zijn → localStorage (alleen op dit toestel).
// Gedeeld online (vrienden zien elkaars tijden): vul hieronder een Supabase-project in. Verwachte tabel 'scores':
//   create table scores (id bigserial primary key, name text not null, ms integer not null, portals boolean default false,
//                        mode text default 'adult', course text default 'fluisterwoud', at timestamptz default now());
//   Bestaande tabel bijwerken:  alter table scores add column course text default 'fluisterwoud';
//   + Row Level Security: select voor iedereen, insert voor anon met check (ms > 10000 and char_length(name) <= 16).
// Lukt online niet (offline, fout), dan valt alles terug op localStorage.
export const SCORES_URL = '';   // bv. 'https://abcd1234.supabase.co'
export const SCORES_KEY = '';   // de publieke 'anon' key van dat project

const LS_KEY = 'snuf_scores';
const MIN_MS = 10000, MAX_ROWS_LOCAL = 200;

// naam schoonmaken: geen HTML/stuurtekens, ingekort tot 16 tekens
export function cleanName(name) {
  return String(name ?? '').replace(/[<>&"'`\\]/g, '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
}
export const DEFAULT_COURSE = 'fluisterwoud';
const courseOf = c => (/^[a-z0-9_-]{1,24}$/.test(String(c || '')) ? String(c) : DEFAULT_COURSE);
function valid(row) { return row.name && Number.isFinite(row.ms) && row.ms > MIN_MS && row.ms < 6 * 3600 * 1000; }
function localRows() { try { const a = JSON.parse(localStorage.getItem(LS_KEY) || '[]'); return Array.isArray(a) ? a.filter(valid) : []; } catch { return []; } }
function localSave(rows) { try { localStorage.setItem(LS_KEY, JSON.stringify(rows.slice(0, MAX_ROWS_LOCAL))); } catch {} }
const remote = () => !!(SCORES_URL && SCORES_KEY);
const headers = () => ({ apikey: SCORES_KEY, Authorization: 'Bearer ' + SCORES_KEY, 'Content-Type': 'application/json' });

export async function submit({ name, ms, portals = false, mode = 'adult', course = DEFAULT_COURSE }) {
  const row = { name: cleanName(name), ms: Math.round(ms), portals: !!portals, mode: mode === 'kids' ? 'kids' : 'adult', course: courseOf(course), at: Date.now() };
  if (!valid(row)) return false;
  // altijd ook lokaal bewaren (dan zie je je eigen tijd meteen, ook offline)
  const rows = localRows(); rows.push(row); rows.sort((a, b) => a.ms - b.ms); localSave(rows);
  if (remote()) {
    try {
      const r = await fetch(SCORES_URL.replace(/\/$/, '') + '/rest/v1/scores', { method: 'POST', headers: { ...headers(), Prefer: 'return=minimal' },
        body: JSON.stringify({ name: row.name, ms: row.ms, portals: row.portals, mode: row.mode, course: row.course }) });
      return r.ok;
    } catch { return true; }
  }
  return true;
}

export async function top(n = 10, course = DEFAULT_COURSE) {
  const c = courseOf(course);
  if (remote()) {
    try {
      const f = c === DEFAULT_COURSE ? '&or=(course.is.null,course.eq.' + c + ')' : '&course=eq.' + c;
      const r = await fetch(SCORES_URL.replace(/\/$/, '') + '/rest/v1/scores?select=name,ms,portals,mode,course&order=ms.asc&limit=' + (n | 0) + f, { headers: headers() });
      if (r.ok) { const rows = await r.json(); return rows.map(x => ({ ...x, course: courseOf(x.course), name: cleanName(x.name) })).filter(valid); }
    } catch {}
  }
  return localRows().filter(r => courseOf(r.course) === c).sort((a, b) => a.ms - b.ms).slice(0, n);
}

// tijd als m:ss.cc
export function fmt(ms) {
  const t = Math.max(0, Math.round(ms / 10)), cs = t % 100, s = Math.floor(t / 100) % 60, m = Math.floor(t / 6000);
  return m + ':' + String(s).padStart(2, '0') + '.' + String(cs).padStart(2, '0');
}
