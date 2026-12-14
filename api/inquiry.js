// 홈페이지 견적·문의 → 수파베이스 inquiries 표에 저장
// 열쇠 값은 코드에 쓰지 않고 Vercel 환경변수(SUPABASE_URL, SUPABASE_ANON_KEY)에서 읽습니다.
// 공개용(anon/publishable) 열쇠만 사용하며, 표는 RLS로 「쓰기만」 허용되어 있습니다.
// 저장에 성공하면 내 지메일로 알림을 보냅니다(GMAIL_USER · GMAIL_APP_PASSWORD · NOTIFY_TO 환경변수).
// 앱 비밀번호가 없으면 알림만 건너뛰고 문의 저장은 그대로 됩니다.

import nodemailer from 'nodemailer';

const LIMITS = { name: 50, contact: 100, item: 50, message: 2000 };

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: '허용되지 않은 요청입니다.' });
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    return res.status(500).json({ ok: false, error: '서버 설정이 아직 끝나지 않았습니다.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};

  const row = {};
  for (const [field, max] of Object.entries(LIMITS)) {
    const value = typeof body[field] === 'string' ? body[field].trim() : '';
    if (!value) return res.status(400).json({ ok: false, error: '모든 칸을 채워 주세요.' });
    if (value.length > max) return res.status(400).json({ ok: false, error: '입력한 내용이 너무 깁니다.' });
    row[field] = value;
  }

  try {
    const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/inquiries`, {
      method: 'POST',
      headers: {
        apikey: key,
        // 예전 anon 열쇠(JWT)일 때만 Authorization 에도 넣음. 새 publishable 열쇠는 apikey 만으로 충분
        ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}),
        'Content-Type': 'application/json',
        Prefer: 'return=minimal', // 읽기 권한이 없으므로 결과를 돌려받지 않음
      },
      body: JSON.stringify(row),
    });
    if (!r.ok) {
      console.error('Supabase insert failed', r.status, await r.text());
      return res.status(502).json({ ok: false, error: '저장하지 못했습니다. 잠시 후 다시 시도해 주세요.' });
    }
    await notify(row); // 알림이 실패해도 문의는 이미 저장됨
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Supabase request error', err);
    return res.status(502).json({ ok: false, error: '저장하지 못했습니다. 잠시 후 다시 시도해 주세요.' });
  }
}

// ── 새 문의 알림 메일 ──
async function notify(row) {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  const to = process.env.NOTIFY_TO || user;
  if (!user || !pass) return; // 아직 설정 전이면 건너뜀

  const oneLine = (v) => String(v).replace(/[\r\n]+/g, ' ').slice(0, 60);
  const when = new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
  const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.contact);

  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user, pass: pass.replace(/\s+/g, '') }, // 앱 비밀번호의 띄어쓰기는 지움
    });
    await transporter.sendMail({
      from: `DS 가구 공방 홈페이지 <${user}>`,
      to,
      ...(looksLikeEmail ? { replyTo: row.contact } : {}),
      subject: `[DS 가구 공방] 새 문의 — ${oneLine(row.item)} · ${oneLine(row.name)}`,
      text: [
        '홈페이지에 새 견적 · 문의가 들어왔습니다.',
        '',
        `접수: ${when}`,
        `이름: ${row.name}`,
        `연락처: ${row.contact}`,
        `원하는 가구: ${row.item}`,
        '',
        '내용:',
        row.message,
        '',
        '— 수파베이스 Table Editor → inquiries 에도 저장되어 있습니다.',
      ].join('\n'),
    });
  } catch (err) {
    console.error('Notify mail failed', err && err.message);
  }
}
