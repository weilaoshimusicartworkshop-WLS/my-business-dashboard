/**
 * 点名后台 · Attendance back end (Google Apps Script)
 *
 * 把这整个文件贴进你的 Google 表格：扩展程序 → Apps Script。教程：docs/ATTENDANCE_SETUP.md
 * Paste this whole file into your Google Sheet: Extensions → Apps Script.
 *
 * 表格里有四个分页（第一次执行 setup 会自动建好）：
 *   老师      老师名字 | PIN | 在职（是/否）
 *   学生      老师名字 | 学生名字 | 乐器
 *   点名记录  保存时间 | 上课日期 | 老师 | 学生 | 乐器 | 状态     ← 网站写进来，你可以直接看
 *   设定      项目 | 值      （「后台 PIN」= 你自己看后台用的 PIN）
 *
 * 网站只把请求以 POST 送来（PIN 不会出现在网址里）。老师只能读写自己学生的点名；
 * 后台 PIN 才能看全部老师。同一个名字连续输错 PIN 10 次，要等 10 分钟才能再试。
 */

var TAB = { teachers: '老师', students: '学生', records: '点名记录', settings: '设定' };
var STATUS_ZH = { present: '到', absent: '缺席', late: '迟到', leave: '请假' };
var MAX_FAILS = 10;

// 第一次：在 Apps Script 上方选 setup，按「执行」。会建好四个分页和示范资料。
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureTab_(ss, TAB.teachers, ['老师名字', 'PIN（4-8 位数字）', '在职（是/否）'], [['示范老师', '1234', '是']], [2]);
  ensureTab_(ss, TAB.students, ['老师名字', '学生名字', '乐器'], [['示范老师', '小明', '钢琴'], ['示范老师', '小红', '古筝'], ['示范老师', '阿杰', '鼓']], []);
  ensureTab_(ss, TAB.records, ['保存时间', '上课日期', '老师', '学生', '乐器', '状态'], [], [2]);
  ensureTab_(ss, TAB.settings, ['项目', '值'], [['后台 PIN', '请改成你自己的 6 位数字']], [2]);
}

function ensureTab_(ss, name, header, sample, textColumns) {
  var sh = ss.getSheetByName(name);
  if (sh) return sh;
  sh = ss.insertSheet(name);
  textColumns.forEach(function (c) { sh.getRange(1, c, sh.getMaxRows(), 1).setNumberFormat('@'); });
  sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
  if (sample.length) sh.getRange(2, 1, sample.length, header.length).setValues(sample);
  sh.setFrozenRows(1);
  return sh;
}

function doGet() { return json_({ ok: true, service: 'attendance' }); }

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    return json_(handle_(req));
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

function handle_(req) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  switch (req.action) {
    case 'teachers':
      return { ok: true, teachers: teachers_(ss).filter(function (t) { return t.active; }).map(function (t) { return t.name; }) };
    case 'login': {
      var t = checkTeacher_(ss, req);
      return { ok: true, teacher: t.name, students: students_(ss, t.name) };
    }
    case 'lesson': {
      var t2 = checkTeacher_(ss, req);
      var date = checkDate_(req.date);
      var marks = {};
      records_(ss).forEach(function (r) { if (r.teacher === t2.name && r.date === date) marks[r.student] = r.status; });
      return { ok: true, date: date, marks: marks };
    }
    case 'save':
      return save_(ss, req);
    case 'admin':
      return admin_(ss, req);
    default:
      throw new Error('unknown action');
  }
}

function cell_(v) { return v === null || v === undefined ? '' : String(v).trim(); }
function dateCell_(ss, v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  return cell_(v);
}
function checkDate_(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) throw new Error('bad date');
  return String(d);
}
function rows_(ss, name) {
  var sh = ss.getSheetByName(name);
  if (!sh) throw new Error('missing tab: ' + name + ' (run setup)');
  var v = sh.getDataRange().getValues();
  return v.slice(1);
}

function teachers_(ss) {
  return rows_(ss, TAB.teachers).map(function (r) {
    return { name: cell_(r[0]), pin: cell_(r[1]), active: cell_(r[2]) !== '否' && cell_(r[2]).toLowerCase() !== 'no' };
  }).filter(function (t) { return t.name; });
}

function students_(ss, teacher) {
  var out = [];
  rows_(ss, TAB.students).forEach(function (r) {
    var name = cell_(r[1]);
    if (name && cell_(r[0]) === teacher && !out.some(function (s) { return s.name === name; })) out.push({ name: name, instrument: cell_(r[2]) });
  });
  return out;
}

function records_(ss) {
  var back = {};
  Object.keys(STATUS_ZH).forEach(function (k) { back[STATUS_ZH[k]] = k; });
  return rows_(ss, TAB.records).map(function (r) {
    return { savedAt: cell_(r[0]), date: dateCell_(ss, r[1]), teacher: cell_(r[2]), student: cell_(r[3]), instrument: cell_(r[4]), status: back[cell_(r[5])] || '' };
  }).filter(function (r) { return r.teacher && r.student && r.status; });
}

// Wrong PINs: at most MAX_FAILS tries per name in 10 minutes.
function guard_(who, ok) {
  var cache = CacheService.getScriptCache();
  var key = 'fail:' + who;
  var fails = Number(cache.get(key) || 0);
  if (fails >= MAX_FAILS) throw new Error('too many tries');
  if (!ok) { cache.put(key, String(fails + 1), 600); throw new Error('wrong pin'); }
}

function checkTeacher_(ss, req) {
  var name = cell_(req.teacher);
  var t = teachers_(ss).filter(function (x) { return x.active && x.name === name; })[0];
  guard_('t:' + name, !!t && /^\d{4,8}$/.test(t.pin) && t.pin === cell_(req.pin));
  return t;
}

function adminPin_(ss) {
  var pin = '';
  rows_(ss, TAB.settings).forEach(function (r) { if (cell_(r[0]) === '后台 PIN') pin = cell_(r[1]); });
  return pin;
}

function save_(ss, req) {
  var t = checkTeacher_(ss, req);
  var date = checkDate_(req.date);
  var roster = students_(ss, t.name);
  var marks = req.marks && typeof req.marks === 'object' ? req.marks : {};
  var now = Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm');
  var rows = [];
  roster.forEach(function (s) {
    var status = marks[s.name];
    if (STATUS_ZH[status]) rows.push([now, date, t.name, s.name, s.instrument, STATUS_ZH[status]]);
  });
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = ss.getSheetByName(TAB.records);
    var values = sh.getDataRange().getValues();
    // Remove this teacher's earlier save for the same day (bottom up, in runs), then append.
    for (var i = values.length - 1; i >= 1;) {
      if (cell_(values[i][2]) === t.name && dateCell_(ss, values[i][1]) === date) {
        var end = i;
        while (i - 1 >= 1 && cell_(values[i - 1][2]) === t.name && dateCell_(ss, values[i - 1][1]) === date) i--;
        sh.deleteRows(i + 1, end - i + 1);
      }
      i--;
    }
    if (rows.length) {
      var start = sh.getLastRow() + 1;
      sh.getRange(start, 2, rows.length, 1).setNumberFormat('@');
      sh.getRange(start, 1, rows.length, 6).setValues(rows);
    }
  } finally {
    lock.releaseLock();
  }
  return { ok: true, saved: rows.length, at: now };
}

function admin_(ss, req) {
  var pin = adminPin_(ss);
  if (!/^\d{4,12}$/.test(pin)) throw new Error('admin pin not set');
  guard_('admin', pin === cell_(req.pin));
  var from = checkDate_(req.from);
  var to = checkDate_(req.to);
  var roster = {};
  teachers_(ss).filter(function (t) { return t.active; }).forEach(function (t) { roster[t.name] = students_(ss, t.name); });
  return {
    ok: true,
    sheetUrl: ss.getUrl(),
    roster: roster,
    records: records_(ss).filter(function (r) { return r.date >= from && r.date <= to; }),
  };
}
