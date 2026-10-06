// functions/api/visitor.js — 访客相关操作（需要 secret key）

export async function onRequestPost(context) {
  const { request, env } = context;
  const json = (d, status = 200) => new Response(JSON.stringify(d), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

  const supabaseUrl = env.SUPABASE_URL;
  const secretKey = env.SUPABASE_SECRET_KEY;
  const headers = {
    'Content-Type': 'application/json',
    'apikey': secretKey,
    'Authorization': `Bearer ${secretKey}`,
    'Prefer': 'return=representation',
  };

  const url = new URL(request.url);
  const action = url.searchParams.get('action');

  if (!supabaseUrl || !secretKey) {
    return json({ error: 'server misconfigured' }, 500);
  }

  if (action === 'ensure') {
    let body = {};
    try { body = await request.json(); } catch { }

    const visitorId = typeof body.visitorId === 'string' ? body.visitorId.trim() : '';
    if (visitorId && !isUuid(visitorId)) return json({ error: '无效 visitorId' }, 400);

    if (visitorId) {
      const checkRes = await fetch(
        `${supabaseUrl}/rest/v1/visitors?id=eq.${visitorId}&select=id&limit=1`,
        { headers }
      );
      if (!checkRes.ok) return json({ error: '访客验证失败' }, 500);
      const checkData = await checkRes.json();
      if (Array.isArray(checkData) && checkData[0]?.id) {
        return json({ ok: true, data: { id: visitorId, created: false } });
      }
    }

    const createRes = await fetch(`${supabaseUrl}/rest/v1/visitors`, {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    });
    if (!createRes.ok) return json({ error: '创建访客失败' }, 500);
    const createData = await createRes.json();
    if (!createData?.[0]?.id) return json({ error: '创建访客失败' }, 500);
    return json({ ok: true, data: { id: createData[0].id, created: true } });
  }

  if (action === 'updateCard') {
    let body;
    try { body = await request.json(); } catch { return json({ error: '参数错误' }, 400); }

    const { visitorId, nickname, avatarUrl, bio } = body;
    if (!visitorId) return json({ error: '缺少 visitorId' }, 400);
    if (!isUuid(visitorId)) return json({ error: '无效 visitorId' }, 400);

    const cleanNickname = typeof nickname === 'string' ? nickname.trim() : '';
    const cleanAvatarUrl = typeof avatarUrl === 'string' ? avatarUrl.trim() : '';
    const cleanBio = typeof bio === 'string' ? bio.trim() : '';
    const normalizedAvatarUrl = cleanAvatarUrl ? normalizeHttpUrl(cleanAvatarUrl) : '';

    if (cleanAvatarUrl && !normalizedAvatarUrl) {
      return json({ error: '头像链接无效' }, 400);
    }

    // 更新名片字段（null 表示清空）
    const patch = {
      nickname: cleanNickname || null,
      avatar_url: normalizedAvatarUrl || null,
      bio: cleanBio || null,
    };

    const res = await fetch(
      `${supabaseUrl}/rest/v1/visitors?id=eq.${visitorId}`,
      { method: 'PATCH', headers, body: JSON.stringify(patch) }
    );
    const data = await res.json();

    if (!res.ok || !Array.isArray(data) || !data.length) return json({ error: '访客不存在' }, 404);
    return json({ ok: true });
  }

  return json({ error: '未知操作' }, 400);
}

function isUuid(value) {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function normalizeHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}
