// The Attendance page's logic: one tap per student, "Everyone present", counts, the CSV,
// and stored data treated as untrusted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextMark, setMark, markAllPresent, summary, studentTotals, cleanAttendance, parseStudents, attendanceRows, toCsv, clearSession, deleteClass } from '../src/core/attendance.js';
import { createStateStore, memoryStorage } from '../src/storage/local-state.js';

const cls = { id: 'c-1', name: '周六钢琴班', students: ['小明', '小红', '小刚'] };
const fresh = () => ({ version: 1, classes: [structuredClone(cls)], sessions: [] });

test('one tap marks present; further taps cycle through absent, late, on leave, not marked', () => {
  assert.deepEqual(['', 'present', 'absent', 'late', 'leave'].map(nextMark), ['present', 'absent', 'late', 'leave', '']);
});

test('"Everyone present" fills only the students not yet marked', () => {
  const d = fresh();
  setMark(d, 'c-1', '2026-12-11', '小红', 'absent');
  markAllPresent(d, cls, '2026-12-11');
  const s = summary(cls, d.sessions[0]);
  assert.deepEqual(s.present, ['小明', '小刚']);
  assert.deepEqual(s.absent, ['小红']);
  assert.equal(s.attended, 2);
  assert.equal(d.sessions.length, 1, 'one lesson per class per day');
});

test('totals per student and the CSV rows', () => {
  const d = fresh();
  markAllPresent(d, cls, '2026-12-04');
  setMark(d, 'c-1', '2026-12-11', '小明', 'late');
  setMark(d, 'c-1', '2026-12-11', '小刚', 'absent');
  const t = Object.fromEntries(studentTotals(d, cls).map(x => [x.name, x]));
  assert.deepEqual([t['小明'].attended, t['小明'].marked], [2, 2]);
  assert.deepEqual([t['小刚'].attended, t['小刚'].absent], [1, 1]);
  const rows = attendanceRows(d);
  assert.equal(rows[0][0], '2026-12-04', 'oldest lesson first');
  assert.equal(rows.length, 5);
  assert.equal(toCsv([['=SUM(A1)', 'a,b']]), "'=SUM(A1),\"a,b\"\r\n", 'no formulas, commas quoted');
  clearSession(d, 'c-1', '2026-12-11');
  assert.equal(d.sessions.length, 1);
  deleteClass(d, 'c-1');
  assert.deepEqual([d.classes.length, d.sessions.length], [0, 0]);
});

test('names typed in are split, trimmed and not repeated', () => {
  assert.deepEqual(parseStudents(' 小明\n小红、小刚, 小明\n\n'), ['小明', '小红', '小刚']);
});

test('stored attendance is cleaned and kept under the site prefix', () => {
  assert.deepEqual(cleanAttendance({ version: 1, classes: [{ id: 'BAD ID', name: 'x' }, null], sessions: [{ classId: 'nope', date: '2026-01-01' }] }), { version: 1, classes: [], sessions: [] });
  const storage = memoryStorage();
  const store = createStateStore(storage, 'bd-starter.v1@/shop/');
  const d = fresh();
  setMark(d, 'c-1', '2026-12-11', '小明', 'present');
  d.sessions[0].marks['坏'] = 'teleported';
  assert.ok(store.saveAttendance(d));
  assert.ok(storage.getItem('bd-starter.v1@/shop/.attendance'));
  assert.deepEqual(store.attendance().sessions[0].marks, { 小明: 'present' });
});
