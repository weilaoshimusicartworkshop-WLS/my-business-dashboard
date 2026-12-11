// Attendance ("点名"): during a lesson the teacher taps each student's name once to mark them
// present (tap again: absent → late → on leave → not marked), or presses "Everyone present".
// Works without an Excel file: the class lists are typed in (or taken from the Customers
// sheet when a workbook is open). Saved in this browser only (storage/local-state.js).
//
// The lesson date defaults to today on this computer: it is the date of the lesson the
// teacher is marking now, not a business reporting date (those come from the workbook).

import { h, t, add, modal, toast } from '../dom.js';
import { pageHead } from '../components.js';
import { sheetConnected } from '../../net/attendance-sheet.js';
import { renderOnlineAttendance } from './attendance-online.js';
import { view, scenario } from '../view-state.js';
import { rerender } from '../router.js';
import { formatDate, todayIso, nowIso, isIsoDate } from '../../core/dates.js';
import { tr, tl } from '../../i18n/i18n.js';
import {
  nextMark, setMark, markAllPresent, clearSession, deleteClass, findSession, summary, studentTotals,
  parseStudents, attendanceRows, toCsv, LIMITS,
} from '../../core/attendance.js';

const MARK_TEXT = { present: () => tr('Present'), absent: () => tr('Absent'), late: () => tr('Late'), leave: () => tr('On leave'), '': () => tr('Not marked') };
// A symbol as well as a colour, so the mark never depends on colour alone.
const MARK_SYMBOL = { present: '✓', absent: '✗', late: '⏱', leave: '—', '': '' };

const state = { classId: '', date: '' };
const data = () => view.store.attendance();

function save(d) {
  if (view.store.saveAttendance(d)) return true;
  toast(tr('Could not save in this browser. The change was not kept.'), { error: true, ms: 7000 });
  return false;
}

export function renderAttendance() {
  if (sheetConnected()) return renderOnlineAttendance();
  const root = renderLocal();
  root.insertBefore(h('div', { class: 'banner info' }, t('p', tr('This page is not connected to a Google Sheet yet, so attendance stays in this browser and you cannot see other teachers\' records. To let teachers log in and see everything in your back office, follow docs/ATTENDANCE_SETUP.md.'), 'small')), root.children[1] || null);
  return root;
}

function renderLocal() {
  const d = data();
  if (!isIsoDate(state.date)) state.date = todayIso();
  if (!d.classes.some(c => c.id === state.classId)) state.classId = d.classes[0]?.id || '';
  const cls = d.classes.find(c => c.id === state.classId);
  const root = h('div', {}, pageHead(tl('Attendance'), h('button', { class: 'btn primary small', onclick: () => editClass(null) }, tl('+ Add class'))));

  if (!d.classes.length) {
    add(root, h('div', { class: 'card att-empty' },
      t('h2', tr('Take attendance with one tap')),
      t('p', tr('Add a class and its students once. Then, in every lesson, tap a student\'s name to mark them present, or press "Everyone present" and tap only the ones who are missing.'), 'ink2'),
      h('button', { class: 'btn primary', onclick: () => editClass(null) }, tl('+ Add class'))));
    add(root, saveNote());
    return root;
  }

  // Class choice
  add(root, h('div', { class: 'pill-tabs', role: 'tablist', 'aria-label': tr('Classes') },
    ...d.classes.map(c => h('button', { class: c.id === state.classId ? 'active' : '', role: 'tab', 'aria-selected': String(c.id === state.classId), onclick: () => { state.classId = c.id; rerender(); } }, c.name))));

  const session = findSession(d, cls.id, state.date);
  const sum = summary(cls, session);

  // Lesson toolbar
  add(root, h('div', { class: 'card att-bar' },
    h('div', { class: 'row' },
      h('label', {}, tr('Lesson date '), h('input', { type: 'date', value: state.date, onchange: e => { if (isIsoDate(e.target.value)) { state.date = e.target.value; rerender(); } } })),
      state.date !== todayIso() ? h('button', { class: 'btn ghost small', onclick: () => { state.date = todayIso(); rerender(); } }, tl('Today')) : null,
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn ghost small', onclick: () => editClass(cls) }, tl('Edit class…'))),
    h('div', { class: 'row att-actions' },
      h('button', { class: 'btn primary att-all', disabled: !cls.students.length || !sum.unmarked.length, onclick: () => { if (save(markAllPresent(d, cls, state.date, nowIso()))) rerender(); } }, tl('Everyone present')),
      h('button', { class: 'btn', disabled: !session, onclick: () => copyResult(cls, sum) }, tl('Copy the result')),
      h('button', { class: 'btn ghost', disabled: !session, onclick: () => confirmClear(cls) }, tl('Clear this lesson…'))),
    h('p', { class: 'att-sum', 'aria-live': 'polite' },
      h('b', {}, tr('{0} of {1} here', sum.attended, sum.total)), ' · ',
      tr('Present {0} · Late {1} · Absent {2} · On leave {3} · Not marked {4}', sum.present.length, sum.late.length, sum.absent.length, sum.leave.length, sum.unmarked.length))));

  // Student names: one tap each
  const grid = h('div', { class: 'att-grid' });
  const marks = session?.marks || {};
  const names = [...cls.students, ...Object.keys(marks).filter(n => !cls.students.includes(n))];
  for (const name of names) {
    const mark = marks[name] || '';
    add(grid, h('button', {
      class: `att-student ${mark || 'unmarked'}`,
      'aria-label': `${name}: ${MARK_TEXT[mark]()}`,
      title: tr('Tap to change: present → absent → late → on leave → not marked'),
      onclick: () => { if (save(setMark(d, cls.id, state.date, name, nextMark(mark), nowIso()))) rerender(); },
    }, t('span', name, 'att-name'), h('span', { class: 'att-mark' }, MARK_SYMBOL[mark] ? `${MARK_SYMBOL[mark]} ` : '', MARK_TEXT[mark]())));
  }
  if (!names.length) add(grid, t('div', tr('This class has no students yet. Press "Edit class…" to add their names.'), 'empty'));
  add(root, h('div', { class: 'card' }, t('p', tr('Tap a name once to mark the student present. Tap again to change: absent, late, on leave, not marked.'), 'small muted'), grid));

  add(root, historyCard(d, cls), saveNote());
  return root;
}

function saveNote() {
  return h('p', { class: 'small muted' },
    view.persistent ? tr('Attendance is saved only in this browser, on this computer. Download the records now and then to keep a copy or to share them.') : tr('This browser does not allow saving: attendance is lost when you close the page. Download the records before you close it.'));
}

// Earlier lessons of this class and each student's attendance.
function historyCard(d, cls) {
  const lessons = d.sessions.filter(s => s.classId === cls.id);
  const card = h('div', { class: 'card' }, h('div', { class: 'row' }, t('h2', tr('Lessons of {0}', cls.name)), h('span', { class: 'spacer' }),
    h('button', { class: 'btn small', disabled: !d.sessions.length, onclick: () => downloadCsv(d) }, tl('Download all records (CSV)'))));
  if (!lessons.length) { add(card, t('p', tr('No lessons marked yet.'), 'muted')); return card; }
  add(card, h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, t('th', tr('Date')), h('th', { class: 'num' }, tr('Here')), t('th', tr('Absent')), t('th', tr('Late')), t('th', tr('On leave')))),
    h('tbody', {}, ...lessons.slice(0, 30).map(s => {
      const sum = summary(cls, s);
      const open = () => { state.date = s.date; rerender(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
      return h('tr', { class: `clickable ${s.date === state.date ? 'att-current' : ''}`, tabindex: '0', onclick: open, onkeydown: e => { if (e.key === 'Enter') open(); } },
        t('td', formatDate(s.date)), t('td', `${sum.attended} / ${sum.total}`, 'num'), t('td', sum.absent.join('、') || '—'), t('td', sum.late.join('、') || '—'), t('td', sum.leave.join('、') || '—'));
    })))));
  if (lessons.length > 30) add(card, t('p', tr('Showing the latest 30 lessons. The download has them all.'), 'small muted'));
  const totals = studentTotals(d, cls).filter(x => x.marked);
  if (totals.length) {
    add(card, t('h3', tr('Each student')), h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, t('th', tr('Student')), h('th', { class: 'num' }, tr('Came')), h('th', { class: 'num' }, tr('Absent')), h('th', { class: 'num' }, tr('Lessons marked')))),
      h('tbody', {}, ...totals.map(x => h('tr', {}, t('td', x.name), t('td', String(x.attended), 'num'), t('td', String(x.absent), 'num'), t('td', String(x.marked), 'num')))))));
  }
  return card;
}

// A short text for the class chat or the parents' group.
function copyResult(cls, sum) {
  const lines = [
    tr('{0} · {1} · {2} of {3} here', cls.name, formatDate(state.date), sum.attended, sum.total),
    sum.absent.length ? tr('Absent: {0}', sum.absent.join('、')) : '',
    sum.late.length ? tr('Late: {0}', sum.late.join('、')) : '',
    sum.leave.length ? tr('On leave: {0}', sum.leave.join('、')) : '',
    sum.unmarked.length ? tr('Not marked: {0}', sum.unmarked.join('、')) : '',
  ].filter(Boolean).join('\n');
  const show = () => modal(tr('Attendance result'), h('div', {}, t('p', tr('Copy this text:'), 'small muted'), h('textarea', { rows: 6, readonly: true, class: 'att-copy' }, lines)));
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(lines).then(() => toast(tr('Copied. You can paste it into the class chat.')), show);
  else show();
}

function downloadCsv(d) {
  const rows = [[tr('Date'), tr('Class'), tr('Student'), tr('Status')], ...attendanceRows(d, m => MARK_TEXT[m]())];
  // The BOM lets Excel open the Chinese names correctly.
  const url = URL.createObjectURL(new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = h('a', { href: url, download: `attendance-${todayIso()}.csv`, hidden: true });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function confirmClear(cls) {
  modal(tr('Clear this lesson'), t('p', tr('This removes every mark for {0} on {1}. The class and its students stay.', cls.name, formatDate(state.date))), { actions: [
    { label: tl('Clear this lesson'), danger: true, onclick: () => { if (save(clearSession(data(), cls.id, state.date))) rerender(); } },
  ] });
}

// The customers' names in the open Excel, for filling a class quickly.
function customerNames() {
  const s = scenario();
  if (!s?.ok) return [];
  return (s.records.customers || []).filter(c => c.type !== 'prospect').map(c => c.name).filter(Boolean);
}

function editClass(cls) {
  const name = h('input', { type: 'text', maxlength: String(LIMITS.name), value: cls?.name || '', placeholder: tr('e.g. Saturday piano group') });
  const students = h('textarea', { rows: 10, placeholder: tr('One name per line') }, (cls?.students || []).join('\n'));
  const fromExcel = customerNames();
  const count = t('span', '', 'small muted');
  const recount = () => { count.textContent = tr('{0} student(s)', parseStudents(students.value).length); };
  students.addEventListener('input', recount); recount();
  const body = h('div', { class: 'att-form' },
    h('label', {}, t('span', tr('Class name')), name),
    h('label', {}, t('span', tr('Students (one name per line)')), students), count,
    fromExcel.length ? h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', onclick: () => {
      const merged = parseStudents([students.value, ...fromExcel].join('\n'));
      students.value = merged.join('\n'); recount();
    } }, tl('Add the customers from my Excel ({0})', fromExcel.length))) : null,
    cls ? t('p', tr('Removing a name keeps the marks already given to that student in earlier lessons.'), 'small muted') : null);
  const actions = [{ label: tl('Save'), primary: true, onclick: () => {
    const n = name.value.trim();
    if (!n) { toast(tr('Give the class a name.'), { error: true }); return true; }
    const d = data();
    if (!cls && d.classes.length >= LIMITS.classes) { toast(tr('You can keep up to {0} classes.', LIMITS.classes), { error: true }); return true; }
    const list = parseStudents(students.value);
    if (cls) { const c = d.classes.find(x => x.id === cls.id); if (c) { c.name = n; c.students = list; } }
    else { const id = `c-${Date.now().toString(36)}`; d.classes.push({ id, name: n, students: list }); state.classId = id; }
    if (save(d)) { toast(tr('Saved in this browser')); rerender(); }
    return false;
  } }];
  if (cls) actions.push({ label: tl('Delete class…'), danger: true, onclick: () => { confirmDelete(cls); return true; } });
  modal(cls ? tr('Edit class') : tr('Add class'), body, { actions });
}

function confirmDelete(cls) {
  modal(tr('Delete class'), t('p', tr('This deletes {0} and all of its attendance records in this browser. It cannot be undone. Download the records first if you want to keep them.', cls.name)), { actions: [
    { label: tl('Delete class'), danger: true, onclick: () => { if (save(deleteClass(data(), cls.id))) { state.classId = ''; rerender(); } } },
  ] });
}
