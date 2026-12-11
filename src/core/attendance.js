// Attendance ("点名"): the teacher's classes and who came to each lesson. Pure logic shared
// by the Attendance page and the tests; storage/local-state.js keeps the data in this
// browser. These are records the teacher makes during the lesson, not figures from the
// Excel, so nothing here touches the workbook or the reporting date.
//
// Shape: { version: 1,
//          classes:  [{ id, name, students: [name, …] }],
//          sessions: [{ id: `${classId}:${date}`, classId, date: 'YYYY-MM-DD', marks: { name: status }, updated_at }] }
// One session per class per day, so marking the same lesson twice updates it.

export const MARKS = ['present', 'absent', 'late', 'leave'];
// One tap moves a student to the next mark: not marked → present → absent → late → on leave → not marked.
const CYCLE = ['', 'present', 'absent', 'late', 'leave'];
export const nextMark = mark => CYCLE[(CYCLE.indexOf(MARKS.includes(mark) ? mark : '') + 1) % CYCLE.length];
// Late still counts as attended.
export const attended = mark => mark === 'present' || mark === 'late';

// The instrument a student learns, as written in the sheet's 乐器 column → one of the drawn
// icons (src/ui/icons.js). Anything not recognised shows music notes.
const INSTRUMENT_WORDS = [
  ['piano', /钢琴|琴键|键盘|piano|keyboard/i],
  ['guzheng', /古筝|筝|guzheng/i],
  ['violin', /小提琴|中提琴|大提琴|提琴|violin|viola|cello/i],
  ['guitar', /吉他|尤克里里|ukulele|guitar|bass/i],
  ['drum', /鼓|drum|percussion|打击/i],
  ['dizi', /笛|箫|flute|dizi|recorder/i],
  ['erhu', /二胡|erhu/i],
  ['vocal', /声乐|唱|vocal|sing|voice/i],
  ['art', /美术|画|绘|art|draw|paint/i],
];
export const INSTRUMENTS = [...INSTRUMENT_WORDS.map(([k]) => k), 'notes'];
export function instrumentKey(text) {
  const s = String(text ?? '');
  return INSTRUMENT_WORDS.find(([, re]) => re.test(s))?.[0] || 'notes';
}

export const LIMITS = { classes: 50, students: 200, sessions: 3000, name: 80 };
const isIso = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// The names typed for a class: one per line (commas and 、 also split), blanks and repeats dropped.
export function parseStudents(input) {
  const out = [];
  for (const raw of String(input ?? '').split(/[\n\r,，、;；\t]+/)) {
    const name = text(raw, LIMITS.name);
    if (name && !out.includes(name)) out.push(name);
  }
  return out.slice(0, LIMITS.students);
}

// Stored data is untrusted: anything malformed is dropped.
export function cleanAttendance(stored) {
  const out = { version: 1, classes: [], sessions: [] };
  if (!stored || typeof stored !== 'object' || stored.version !== 1) return out;
  for (const c of Array.isArray(stored.classes) ? stored.classes : []) {
    if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(c.id)) continue;
    if (out.classes.some(x => x.id === c.id)) continue;
    const name = text(c.name, LIMITS.name);
    if (!name) continue;
    out.classes.push({ id: c.id, name, students: parseStudents((Array.isArray(c.students) ? c.students : []).filter(s => typeof s === 'string').join('\n')) });
    if (out.classes.length >= LIMITS.classes) break;
  }
  const ids = new Set(out.classes.map(c => c.id));
  const seen = new Set();
  for (const s of Array.isArray(stored.sessions) ? stored.sessions : []) {
    if (!s || typeof s !== 'object' || !ids.has(s.classId) || !isIso(s.date)) continue;
    const id = sessionId(s.classId, s.date);
    if (seen.has(id)) continue;
    const marks = {};
    for (const [name, mark] of Object.entries(s.marks && typeof s.marks === 'object' ? s.marks : {})) {
      const n = text(name, LIMITS.name);
      if (n && MARKS.includes(mark)) marks[n] = mark;
    }
    seen.add(id);
    out.sessions.push({ id, classId: s.classId, date: s.date, marks, updated_at: text(s.updated_at, 40) });
  }
  // Newest lessons first; the oldest are dropped past the limit.
  out.sessions.sort((a, b) => b.date.localeCompare(a.date) || a.classId.localeCompare(b.classId));
  out.sessions = out.sessions.slice(0, LIMITS.sessions);
  return out;
}

export const sessionId = (classId, date) => `${classId}:${date}`;
export const findSession = (data, classId, date) => data.sessions.find(s => s.id === sessionId(classId, date)) || null;

// Sets one student's mark ('' clears it) in the lesson of that class and day, creating the lesson.
export function setMark(data, classId, date, name, mark, at = '') {
  let s = findSession(data, classId, date);
  if (!s) { s = { id: sessionId(classId, date), classId, date, marks: {}, updated_at: at }; data.sessions.unshift(s); }
  if (MARKS.includes(mark)) s.marks[name] = mark; else delete s.marks[name];
  s.updated_at = at;
  return data;
}

// "Everyone present": every student without a mark yet becomes present; marks already given stay.
export function markAllPresent(data, cls, date, at = '') {
  const s = findSession(data, cls.id, date);
  for (const name of cls.students) if (!s?.marks[name]) setMark(data, cls.id, date, name, 'present', at);
  return data;
}

export function clearSession(data, classId, date) {
  data.sessions = data.sessions.filter(s => s.id !== sessionId(classId, date));
  return data;
}

export function deleteClass(data, classId) {
  data.classes = data.classes.filter(c => c.id !== classId);
  data.sessions = data.sessions.filter(s => s.classId !== classId);
  return data;
}

// Counts for one lesson: the class's students plus anyone marked who has since left the class.
export function summary(cls, session) {
  const marks = session?.marks || {};
  const names = [...cls.students, ...Object.keys(marks).filter(n => !cls.students.includes(n))];
  const out = { total: names.length, present: [], late: [], absent: [], leave: [], unmarked: [] };
  for (const n of names) out[marks[n] || 'unmarked'].push(n);
  out.attended = out.present.length + out.late.length;
  return out;
}

// Per student across a class's lessons: how many lessons were marked and how many attended.
export function studentTotals(data, cls) {
  const sessions = data.sessions.filter(s => s.classId === cls.id);
  return cls.students.map(name => {
    const marked = sessions.filter(s => s.marks[name]);
    return { name, marked: marked.length, attended: marked.filter(s => attended(s.marks[name])).length, absent: marked.filter(s => s.marks[name] === 'absent').length };
  });
}

// Every mark as rows for a CSV file (oldest lesson first): [date, class, student, mark].
export function attendanceRows(data, label = m => m) {
  const byId = new Map(data.classes.map(c => [c.id, c]));
  const rows = [];
  for (const s of [...data.sessions].sort((a, b) => a.date.localeCompare(b.date))) {
    const cls = byId.get(s.classId);
    if (!cls) continue;
    for (const [name, mark] of Object.entries(s.marks)) rows.push([s.date, cls.name, name, label(mark)]);
  }
  return rows;
}

const csvCell = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
// A leading = + - @ would make Excel run the cell as a formula: prefix a quote.
const safe = v => (/^[=+\-@]/.test(String(v)) ? `'${v}` : v);
export function toCsv(rows) { return rows.map(r => r.map(c => csvCell(safe(c))).join(',')).join('\r\n') + '\r\n'; }
