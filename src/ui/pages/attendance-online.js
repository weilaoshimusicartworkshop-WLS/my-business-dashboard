// Attendance with the owner's Google Sheet (src/net/attendance-sheet.js): each teacher logs in
// with their name and PIN, taps their students (each shows the instrument they learn) and
// presses "Save to the sheet". The owner logs in to the back office with the admin PIN and
// sees every teacher's lessons. Class lists, PINs and instruments are kept in the Google Sheet.
//
// The lesson date defaults to today on this computer: it is the date of the lesson being
// marked, not a business reporting date.

import { h, t, add, toast } from '../dom.js';
import { pageHead, tile } from '../components.js';
import { icon } from '../icons.js';
import { view } from '../view-state.js';
import { rerender } from '../router.js';
import { addDays, formatDate, todayIso, isIsoDate } from '../../core/dates.js';
import { tr, tl } from '../../i18n/i18n.js';
import { callSheet } from '../../net/attendance-sheet.js';
import { nextMark, summary, instrumentKey, toCsv, MARKS } from '../../core/attendance.js';

export const MARK_TEXT = { present: () => tr('Present'), absent: () => tr('Absent'), late: () => tr('Late'), leave: () => tr('On leave'), '': () => tr('Not marked') };
export const MARK_SYMBOL = { present: '✓', absent: '✗', late: '⏱', leave: '—', '': '' };
const INSTRUMENT_TEXT = {
  piano: () => tr('Piano'), guzheng: () => tr('Guzheng'), violin: () => tr('Violin'), guitar: () => tr('Guitar'), drum: () => tr('Drums'),
  dizi: () => tr('Dizi / flute'), erhu: () => tr('Erhu'), vocal: () => tr('Vocal'), art: () => tr('Art'), notes: () => tr('Music'),
};

const st = {
  mode: 'login',            // 'login' | 'admin-login' | 'teacher' | 'admin'
  teachers: null, teachersError: '', loadingTeachers: false,
  pick: '', busy: false, error: '', triedSaved: false,
  teacher: '', pin: '', students: [],
  date: '', marks: {}, saved: {}, loadingLesson: false, savedAt: '',
  admin: { pin: '', day: '', data: null, loading: false },
};

const here = () => view.page === 'attendance';
const redraw = () => { if (here()) rerender(); };
const dirty = () => JSON.stringify(sorted(st.marks)) !== JSON.stringify(sorted(st.saved));
const sorted = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));

window.addEventListener('beforeunload', e => { if (st.mode === 'teacher' && dirty()) { e.preventDefault(); e.returnValue = ''; } });

function problem(e) {
  const code = e?.code || '';
  if (code === 'wrong pin') return st.mode.startsWith('admin') ? tr('Wrong admin PIN.') : tr('Wrong name or PIN.');
  if (code === 'too many tries') return tr('Too many wrong PINs. Wait 10 minutes and try again.');
  if (code === 'admin pin not set') return tr('Set your admin PIN in the 设定 tab of the Google Sheet first (4–12 digits).');
  if (code === 'offline' || code === 'bad answer') return tr('Could not reach the Google Sheet. Check the internet connection. If it keeps happening, check that the Apps Script is deployed with access "Anyone".');
  return tr('The Google Sheet answered: {0}', e?.message || code);
}

export function renderOnlineAttendance() {
  if (st.mode === 'teacher') return teacherView();
  if (st.mode === 'admin') return adminView();
  return loginView();
}

// ---------- logging in ----------

function loadTeachers() {
  st.loadingTeachers = true; st.teachersError = '';
  callSheet('teachers').then(d => { st.teachers = Array.isArray(d.teachers) ? d.teachers.map(String) : []; })
    .catch(e => { st.teachersError = problem(e); })
    .finally(() => { st.loadingTeachers = false; redraw(); });
}

function loginView() {
  // A teacher who logged in on this device before goes straight to their class.
  const saved = view.store.attendanceLogin();
  if (saved && !st.triedSaved) { st.triedSaved = true; st.busy = true; setTimeout(() => login(saved.teacher, saved.pin, { quiet: true })); }
  if (!st.teachers && !st.loadingTeachers && !st.teachersError) { st.loadingTeachers = true; setTimeout(loadTeachers); }

  const root = h('div', {}, pageHead(tl('Attendance')));
  if (st.mode === 'admin-login') { add(root, adminLoginCard()); return root; }

  const pin = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: '8', class: 'att-pin', placeholder: tr('PIN'), 'aria-label': tr('PIN') });
  const go = () => { if (!st.pick) { st.error = tr('Choose your name first.'); redraw(); return; } login(st.pick, pin.value.trim()); };
  pin.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });

  const card = h('div', { class: 'card att-login' }, t('h2', tr('Teacher login')), t('p', tr('Choose your name, then type your PIN.'), 'small muted'));
  if (st.loadingTeachers || (saved && st.busy)) add(card, t('p', tr('Loading from the Google Sheet…'), 'muted'));
  else if (st.teachersError) add(card, h('div', { class: 'banner warning' }, t('p', st.teachersError), h('button', { class: 'btn small', onclick: loadTeachers }, tl('Try again'))));
  else if (st.teachers && !st.teachers.length) add(card, t('p', tr('No teachers yet. Add them in the 老师 tab of the Google Sheet.'), 'muted'));
  else if (st.teachers) {
    add(card, h('div', { class: 'att-teachers', role: 'radiogroup', 'aria-label': tr('Teacher') }, ...st.teachers.map(name =>
      h('button', { class: `att-teacher ${st.pick === name ? 'picked' : ''}`, role: 'radio', 'aria-checked': String(st.pick === name), onclick: () => { st.pick = name; st.error = ''; redraw(); } }, icon('notes'), t('span', name)))));
    add(card, h('div', { class: 'row att-login-row' }, pin, h('button', { class: 'btn primary', disabled: st.busy, onclick: go }, st.busy ? tr('Checking…') : tl('Log in'))));
  }
  if (st.error) add(card, t('p', st.error, 'att-error'));
  add(root, card, h('p', { class: 'small muted' }, tr('Owner? '), h('button', { class: 'linkish', onclick: () => { st.mode = 'admin-login'; st.error = ''; redraw(); } }, tl('Open the back office'))));
  setTimeout(() => { if (st.pick && here()) document.querySelector('.att-pin')?.focus(); });
  return root;
}

function login(teacher, pin, { quiet = false } = {}) {
  st.busy = true; st.error = ''; redraw();
  callSheet('login', { teacher, pin }).then(d => {
    st.teacher = String(d.teacher || teacher); st.pin = pin;
    st.students = (Array.isArray(d.students) ? d.students : []).map(s => ({ name: String(s.name), instrument: String(s.instrument || '') }));
    view.store.setAttendanceLogin({ teacher: st.teacher, pin });
    st.mode = 'teacher'; st.date = todayIso();
    loadLesson();
  }).catch(e => {
    if (quiet) view.store.forgetAttendanceLogin();
    if (!quiet || e?.code !== 'wrong pin') st.error = problem(e);
    st.pick = teacher;
  }).finally(() => { st.busy = false; redraw(); });
}

function logout() {
  if (st.mode === 'teacher' && dirty()) { toast(tr('Save the lesson first, or it will be lost.'), { error: true }); return; }
  view.store.forgetAttendanceLogin();
  Object.assign(st, { mode: 'login', teacher: '', pin: '', students: [], marks: {}, saved: {}, pick: '', error: '', savedAt: '' });
  st.admin = { pin: '', day: '', data: null, loading: false };
  redraw();
}

// ---------- the teacher's lesson ----------

function loadLesson() {
  st.loadingLesson = true; st.marks = {}; st.saved = {}; st.savedAt = ''; redraw();
  const date = st.date;
  callSheet('lesson', { teacher: st.teacher, pin: st.pin, date }).then(d => {
    if (date !== st.date) return;
    const marks = {};
    for (const [n, m] of Object.entries(d.marks || {})) if (MARKS.includes(m)) marks[n] = m;
    st.marks = { ...marks }; st.saved = { ...marks };
  }).catch(e => toast(problem(e), { error: true, ms: 7000 }))
    .finally(() => { st.loadingLesson = false; redraw(); });
}

function saveLesson() {
  st.busy = true; redraw();
  const marks = { ...st.marks };
  callSheet('save', { teacher: st.teacher, pin: st.pin, date: st.date, marks }).then(d => {
    st.saved = marks; st.savedAt = String(d.at || '');
    toast(tr('Saved to the Google Sheet.'));
  }).catch(e => toast(problem(e), { error: true, ms: 8000 }))
    .finally(() => { st.busy = false; redraw(); });
}

function setDate(value) {
  if (!isIsoDate(value) || value === st.date) return;
  if (dirty()) { toast(tr('Save the lesson first, or it will be lost.'), { error: true }); redraw(); return; }
  st.date = value; loadLesson();
}

export function studentCard(s, mark, onclick) {
  const key = instrumentKey(s.instrument);
  return h(onclick ? 'button' : 'div', {
    class: `att-student ${mark || 'unmarked'}`, onclick,
    'aria-label': `${s.name} · ${s.instrument || INSTRUMENT_TEXT[key]()}: ${MARK_TEXT[mark]()}`,
    title: onclick ? tr('Tap to change: present → absent → late → on leave → not marked') : null,
  },
  h('span', { class: `att-inst inst-${key}`, title: s.instrument || INSTRUMENT_TEXT[key]() }, icon(key)),
  t('span', s.name, 'att-name'),
  t('span', s.instrument || INSTRUMENT_TEXT[key](), 'att-inst-name'),
  h('span', { class: 'att-mark' }, MARK_SYMBOL[mark] ? `${MARK_SYMBOL[mark]} ` : '', MARK_TEXT[mark]()));
}

function teacherView() {
  const cls = { students: st.students.map(s => s.name) };
  const sum = summary(cls, { marks: st.marks });
  const changed = dirty();
  const root = h('div', {}, pageHead(tl('Attendance'), h('button', { class: 'btn ghost small', onclick: logout }, tl('Log out'))));
  add(root, h('div', { class: 'card att-bar' },
    h('div', { class: 'row' },
      h('span', { class: 'att-hello' }, icon('notes'), tr('{0} · {1} students', st.teacher, st.students.length)),
      h('span', { class: 'spacer' }),
      h('label', {}, tr('Lesson date '), h('input', { type: 'date', value: st.date, onchange: e => setDate(e.target.value) })),
      st.date !== todayIso() ? h('button', { class: 'btn ghost small', onclick: () => setDate(todayIso()) }, tl('Today')) : null),
    h('div', { class: 'row att-actions' },
      h('button', { class: 'btn att-all', disabled: st.loadingLesson || !sum.unmarked.length, onclick: () => { for (const n of sum.unmarked) st.marks[n] = 'present'; redraw(); } }, tl('Everyone present')),
      h('button', { class: 'btn primary att-save', disabled: st.busy || st.loadingLesson || !changed, onclick: saveLesson }, st.busy ? tr('Saving…') : tl('Save to the sheet')),
      h('button', { class: 'btn', disabled: !Object.keys(st.marks).length, onclick: () => copyResult(st.teacher, sum) }, tl('Copy the result'))),
    h('p', { class: 'att-sum', 'aria-live': 'polite' },
      h('b', {}, tr('{0} of {1} here', sum.attended, sum.total)), ' · ',
      tr('Present {0} · Late {1} · Absent {2} · On leave {3} · Not marked {4}', sum.present.length, sum.late.length, sum.absent.length, sum.leave.length, sum.unmarked.length)),
    st.loadingLesson ? t('p', tr('Loading this lesson from the Google Sheet…'), 'small muted')
      : changed ? h('p', { class: 'att-unsaved' }, '! ', tr('Not saved yet. Press "Save to the sheet" when you finish.'))
      : Object.keys(st.saved).length ? t('p', st.savedAt ? tr('Saved to the Google Sheet ({0}).', st.savedAt) : tr('This lesson is saved in the Google Sheet.'), 'small att-saved') : null));

  const grid = h('div', { class: 'att-grid' });
  for (const s of st.students) add(grid, studentCard(s, st.marks[s.name] || '', st.loadingLesson ? null : () => {
    const m = nextMark(st.marks[s.name]);
    if (m) st.marks[s.name] = m; else delete st.marks[s.name];
    redraw();
  }));
  if (!st.students.length) add(grid, t('div', tr('No students yet. The owner adds them in the 学生 tab of the Google Sheet.'), 'empty'));
  add(root, h('div', { class: 'card' }, t('p', tr('Tap a name once to mark the student present. Tap again to change: absent, late, on leave, not marked.'), 'small muted'), grid));
  return root;
}

function copyResult(who, sum) {
  const lines = [
    tr('{0} · {1} · {2} of {3} here', who, formatDate(st.date), sum.attended, sum.total),
    sum.absent.length ? tr('Absent: {0}', sum.absent.join('、')) : '',
    sum.late.length ? tr('Late: {0}', sum.late.join('、')) : '',
    sum.leave.length ? tr('On leave: {0}', sum.leave.join('、')) : '',
  ].filter(Boolean).join('\n');
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(lines).then(() => toast(tr('Copied. You can paste it into the class chat.')), () => toast(lines, { ms: 10000 }));
  else toast(lines, { ms: 10000 });
}

// ---------- the owner's back office ----------

function adminLoginCard() {
  const pin = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: '12', class: 'att-pin', placeholder: tr('Admin PIN'), 'aria-label': tr('Admin PIN') });
  const go = () => adminLogin(pin.value.trim());
  pin.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  setTimeout(() => { if (here()) pin.focus(); });
  return h('div', { class: 'card att-login' }, t('h2', tr('Back office')),
    t('p', tr('See every teacher\'s attendance. Type the admin PIN from the 设定 tab of your Google Sheet. It is not remembered on this device.'), 'small muted'),
    h('div', { class: 'row att-login-row' }, pin, h('button', { class: 'btn primary', disabled: st.busy, onclick: go }, st.busy ? tr('Checking…') : tl('Open the back office'))),
    st.error ? t('p', st.error, 'att-error') : null,
    h('button', { class: 'linkish small', onclick: () => { st.mode = 'login'; st.error = ''; redraw(); } }, tl('Back to teacher login')));
}

function adminLogin(pin) {
  st.admin.pin = pin; st.admin.day = st.admin.day || todayIso();
  st.busy = true; st.error = '';
  loadAdmin().then(ok => { if (ok) st.mode = 'admin'; }).finally(() => { st.busy = false; redraw(); });
}

function loadAdmin() {
  const a = st.admin;
  a.loading = true; redraw();
  const day = a.day;
  return callSheet('admin', { pin: a.pin, from: addDays(day, -6), to: day }).then(d => {
    if (day !== a.day) return true;
    a.data = { roster: d.roster && typeof d.roster === 'object' ? d.roster : {}, records: Array.isArray(d.records) ? d.records : [], sheetUrl: /^https:\/\/docs\.google\.com\//.test(d.sheetUrl || '') ? d.sheetUrl : '' };
    return true;
  }).catch(e => { st.error = problem(e); if (st.mode === 'admin') toast(st.error, { error: true, ms: 8000 }); return false; })
    .finally(() => { a.loading = false; redraw(); });
}

function adminView() {
  const a = st.admin;
  const d = a.data || { roster: {}, records: [], sheetUrl: '' };
  const teachers = Object.keys(d.roster);
  for (const r of d.records) if (!teachers.includes(r.teacher)) teachers.push(r.teacher);
  const days = Array.from({ length: 7 }, (_, i) => addDays(a.day, i - 6));
  const marksOf = (teacher, day) => {
    const m = {}; let any = false;
    for (const r of d.records) if (r.teacher === teacher && r.date === day && MARKS.includes(r.status)) { m[r.student] = r.status; any = true; }
    return any ? m : null;
  };
  const instrumentOf = (teacher, name) => (d.roster[teacher] || []).find(s => s.name === name)?.instrument || d.records.find(r => r.teacher === teacher && r.student === name)?.instrument || '';

  const root = h('div', {}, pageHead(tl('Back office'), h('button', { class: 'btn ghost small', onclick: logout }, tl('Log out'))));
  add(root, h('div', { class: 'card att-bar' }, h('div', { class: 'row' },
    h('label', {}, tr('Day '), h('input', { type: 'date', value: a.day, onchange: e => { if (isIsoDate(e.target.value)) { a.day = e.target.value; loadAdmin(); } } })),
    a.day !== todayIso() ? h('button', { class: 'btn ghost small', onclick: () => { a.day = todayIso(); loadAdmin(); } }, tl('Today')) : null,
    h('button', { class: 'btn small', disabled: a.loading, onclick: () => loadAdmin() }, a.loading ? tr('Loading…') : tl('Refresh')),
    h('span', { class: 'spacer' }),
    d.sheetUrl ? h('a', { class: 'btn small', href: d.sheetUrl, target: '_blank', rel: 'noopener noreferrer' }, tl('Open the Google Sheet ↗')) : null,
    h('button', { class: 'btn small', disabled: !d.records.length, onclick: () => downloadAdminCsv(d.records) }, tl('Download these 7 days (CSV)')))));

  // The chosen day: one card per teacher.
  let submitted = 0, came = 0, total = 0, absent = 0;
  const cards = h('div', { class: 'att-admin-grid' });
  for (const teacher of teachers) {
    const roster = d.roster[teacher] || [];
    const marks = marksOf(teacher, a.day);
    const sum = summary({ students: roster.map(s => s.name) }, { marks: marks || {} });
    if (marks) { submitted++; came += sum.attended; total += sum.total; absent += sum.absent.length; }
    const missing = [...sum.absent.map(n => [n, 'absent']), ...sum.late.map(n => [n, 'late']), ...sum.leave.map(n => [n, 'leave'])];
    add(cards, h('div', { class: `card att-tcard ${marks ? '' : 'pending'}` },
      h('div', { class: 'row' }, h('b', { class: 'att-tname' }, teacher), h('span', { class: 'spacer' }),
        marks ? h('span', { class: 'badge good' }, '✓ ', tr('Submitted')) : h('span', { class: 'badge warning' }, '! ', tr('Not submitted'))),
      marks ? h('p', { class: 'att-tsum' }, h('b', {}, tr('{0} of {1} here', sum.attended, sum.total))) : t('p', tr('{0} students · no attendance saved for this day', roster.length), 'small muted'),
      missing.length ? h('div', { class: 'att-chips' }, ...missing.map(([n, m]) => { const key = instrumentKey(instrumentOf(teacher, n)); return h('span', { class: `att-chip ${m}` }, icon(key), `${n} ${MARK_SYMBOL[m]} ${MARK_TEXT[m]()}`); })) : null,
      marks && sum.unmarked.length ? t('p', tr('Not marked: {0}', sum.unmarked.join('、')), 'small muted') : null));
  }
  if (!teachers.length) add(cards, t('div', tr('No teachers yet. Add them in the 老师 tab of the Google Sheet.'), 'empty'));
  add(root, h('div', { class: 'tiles' },
    tile({ label: tr('Teachers who submitted'), value: `${submitted} / ${teachers.length}`, foot: formatDate(a.day) }),
    tile({ label: tr('Students who came'), value: total ? `${came} / ${total}` : '—', foot: tr('in the lessons submitted') }),
    tile({ label: tr('Absent'), value: String(absent), cls: absent ? 'alert' : '' })));
  add(root, t('h2', tr('Attendance on {0}', formatDate(a.day)), 'att-h2'), cards);

  // The last 7 days, one row per teacher.
  add(root, h('div', { class: 'card' }, t('h2', tr('The last 7 days')), h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, t('th', tr('Teacher')), ...days.map(x => h('th', { class: 'num' }, `${Number(x.slice(5, 7))}/${Number(x.slice(8))}`)))),
    h('tbody', {}, ...teachers.map(teacher => h('tr', {}, t('td', teacher), ...days.map(x => {
      const m = marksOf(teacher, x);
      if (!m) return t('td', '—', 'num muted');
      const s = summary({ students: (d.roster[teacher] || []).map(r => r.name) }, { marks: m });
      return h('td', { class: 'num clickable-cell', title: tr('Show this day'), onclick: () => { a.day = x; loadAdmin(); } }, `${s.attended}/${s.total}`);
    }))))))));
  return root;
}

function downloadAdminCsv(records) {
  const rows = [[tr('Date'), tr('Teacher'), tr('Student'), tr('Instrument'), tr('Status'), tr('Saved at')],
    ...[...records].sort((x, y) => x.date.localeCompare(y.date) || x.teacher.localeCompare(y.teacher)).map(r => [r.date, r.teacher, r.student, r.instrument, MARK_TEXT[r.status]?.() || r.status, r.savedAt])];
  const url = URL.createObjectURL(new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const link = h('a', { href: url, download: `attendance-${st.admin.day}.csv`, hidden: true });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
