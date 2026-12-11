// Line icons for the menu and the calendar, drawn as inline SVG so nothing is downloaded
// (the page may not load fonts or images from anywhere). Each icon is a 24×24 path list;
// colour follows the text (stroke: currentColor in style.css).

const PATHS = {
  // 古筝 guzheng
  overview: ['M2.5 15.5C8 12.8 15 9.8 21.5 8.5v3C15 12.8 8 15.8 2.5 18.5z', 'M4 13.2C9.5 10.6 15 8.3 20 7', 'M8 13.4v-2.6', 'M12 11.7V9.1', 'M16 10.2V7.7', 'M5.5 18v2.5', 'M19 12.3v6.2'],
  // 笛子 dizi
  sales: ['M4.5 18.5L18.5 4.5a1.4 1.4 0 0 1 2 2L6.5 20.5a1.4 1.4 0 0 1-2-2z', 'M9 16h.01', 'M11.5 13.5h.01', 'M14 11h.01', 'M16.5 8.5h.01', 'M5.5 20.5l-2 1'],
  // 小提琴 violin
  customers: ['M12 9c-2.5 0-4 1.2-4 3 0 1 .8 1.6.8 2.5S7.5 16 7.5 17.5C7.5 19.5 9.5 21 12 21s4.5-1.5 4.5-3.5c0-1.5-1.3-2-1.3-3s.8-1.5.8-2.5c0-1.8-1.5-3-4-3z', 'M12 2.5V17', 'M12 2.5h1.8', 'M10 14.5v2', 'M14 14.5v2', 'M10.8 18.5h2.4'],
  // 钢琴 piano
  payments: ['M3 6h18v12H3z', 'M7.5 12v6', 'M12 12v6', 'M16.5 12v6', 'M6.5 6v6h2V6', 'M11 6v6h2V6', 'M15.5 6v6h2V6'],
  // 鼓 drum
  stock: ['M4 9c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z', 'M4 9v8c0 1.7 3.6 3 8 3s8-1.3 8-3V9', 'M6 11.2l3 8.3 3-7.5 3 7.5 3-8.3', 'M15.5 2.5l3.5 4.5', 'M8.5 2.5L5 7'],
  // 点名册 roll call: a clipboard with ticks
  attendance: ['M9 3.5h6v3H9z', 'M7.5 5H5v16h14V5h-2.5', 'M8 11l1.5 1.5L12 10', 'M14 11.5h2.5', 'M8 16l1.5 1.5L12 15', 'M14 16.5h2.5'],
  // 吉他 guitar
  tasks: ['M10 11c-1.6-1.6-4.2-1.4-5.4.4-.8 1.2-.4 2.4-1 3.3-.7 1.1-.9 2.8.5 4.2s3.1 1.2 4.2.5c.9-.6 2.1-.2 3.3-1 1.8-1.2 2-3.8.4-5.4z', 'M8.5 14.5L18.5 4.5', 'M17.5 3l3.5 3.5-1.5 1.5L16 4.5z', 'M6.2 16.3l1.5 1.5'],
  // 节拍器 metronome
  calendar: ['M9.5 3h5l4.5 18H5z', 'M6.3 16h11.4', 'M12 16l4.5-10', 'M13.4 10.4h2.4'],
  // 音符 music notes (AI)
  brief: ['M4 18a2.5 2 0 1 0 5 0 2.5 2 0 1 0-5 0z', 'M15 16a2.5 2 0 1 0 5 0 2.5 2 0 1 0-5 0z', 'M9 18V7l11-2.5V16', 'M9 10.5L20 8', 'M4 3.5l.6 1.4 1.4.6-1.4.6L4 7.5l-.6-1.4L2 5.5l1.4-.6z'],
  // 麦克风 microphone (vocal)
  chat: ['M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z', 'M6 11a6 6 0 0 0 12 0', 'M12 17v4', 'M9 21h6'],
  // 二胡 erhu
  about: ['M13 2.5V17', 'M13 4.5h2.5', 'M13 7h2.5', 'M10 17h6v4h-6z', 'M4 11.5l16.5 4.5', 'M4 11.5v1.5'],
  lock: ['M6.5 11h11A1.5 1.5 0 0 1 19 12.5v6a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5v-6A1.5 1.5 0 0 1 6.5 11z', 'M8 11V8a4 4 0 0 1 8 0v3'],
  file: ['M7 3h7l5 5v13H7z', 'M14 3v5h5'],
  left: ['M15 6l-6 6 6 6'],
  right: ['M9 6l6 6-6 6'],
  payment: ['M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z', 'M14.5 9.2c-.5-.8-1.4-1.2-2.5-1.2-1.5 0-2.6.8-2.6 2s1.1 1.6 2.6 2 2.6.8 2.6 2-1.1 2-2.6 2c-1.1 0-2-.4-2.5-1.2', 'M12 6.5V8', 'M12 16v1.5'],
  followup: ['M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2'],
  completion: ['M3 6h11v10H3z', 'M14 10h4l3 3v3h-7', 'M7 19.3a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z', 'M17 19.3a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z'],
  task: ['M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4z', 'M8.5 12.5l2.5 2.5 4.5-5'],
  entry: ['M5 4h10l4 4v12H5z', 'M9 12h6', 'M9 16h4'],
};

// Instruments on the Attendance page (core/attendance.js instrumentKey): the same drawings as the menu.
Object.assign(PATHS, {
  piano: PATHS.payments, guzheng: PATHS.overview, violin: PATHS.customers, guitar: PATHS.tasks, drum: PATHS.stock,
  dizi: PATHS.sales, erhu: PATHS.about, vocal: PATHS.chat, notes: PATHS.brief,
  // 调色盘 palette (art)
  art: ['M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.6-1-2.6 0-.9.8-1.5 1.8-1.5h2.1A3.8 3.8 0 0 0 20.5 11 8 7.5 0 0 0 12 3.5z', 'M7.5 11.5h.01', 'M9.5 7.5h.01', 'M14.5 7.5h.01', 'M17 11h.01'],
});

const SVG = 'http://www.w3.org/2000/svg'; // XML namespace name, not a network address

export function icon(name, cls = '') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `ico ${cls}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const d of PATHS[name] || []) {
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}
