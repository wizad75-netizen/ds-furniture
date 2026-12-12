// 홈페이지 견적·문의 → 수파베이스 inquiries 표에 저장
// 열쇠 값은 코드에 쓰지 않고 Vercel 환경변수(SUPABASE_URL, SUPABASE_ANON_KEY)에서 읽습니다.
// 공개용(anon/publishable) 열쇠만 사용하며, 표는 RLS로 「쓰기만」 허용되어 있습니다.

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
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Supabase request error', err);
    return res.status(502).json({ ok: false, error: '저장하지 못했습니다. 잠시 후 다시 시도해 주세요.' });
  }
}
