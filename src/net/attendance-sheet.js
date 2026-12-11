// The attendance Google Sheet: the second (and last) place this page may send requests to,
// besides Gemini. Requests go to the owner's own Apps Script web app (apps-script/attendance.gs),
// whose address is the repository variable ATTENDANCE_URL. Google answers from a second host
// after a redirect, so the Content-Security-Policy allows both hosts below.
//
// Every request is a POST with a text/plain body (no CORS preflight), so the teacher's PIN
// travels in the body, never in the web address.

import { SITE_CONFIG } from '../site-config.js';

export const SHEET_HOSTS = ['https://script.google.com', 'https://script.googleusercontent.com'];
const URL_PATTERN = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{10,200}\/exec$/;

export const sheetUrl = () => (URL_PATTERN.test(SITE_CONFIG.attendanceUrl || '') ? SITE_CONFIG.attendanceUrl : '');
export const sheetConnected = () => !!sheetUrl();

// Resolves with the script's answer ({ ok: true, … }); rejects with an Error whose `code` is
// 'offline', 'wrong pin', 'too many tries', 'admin pin not set' or the script's message.
export async function callSheet(action, body = {}) {
  const url = sheetUrl();
  if (!url) throw Object.assign(new Error('not connected'), { code: 'not connected' });
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, action }), redirect: 'follow', credentials: 'omit' });
  } catch (e) {
    throw Object.assign(new Error(e?.message || 'offline'), { code: 'offline' });
  }
  let data = null;
  try { data = await res.json(); } catch { /* not JSON: the script is not deployed for "Anyone" */ }
  if (!data || typeof data !== 'object') throw Object.assign(new Error(`HTTP ${res.status}`), { code: 'bad answer' });
  if (!data.ok) throw Object.assign(new Error(String(data.error || 'error')), { code: String(data.error || 'error') });
  return data;
}
