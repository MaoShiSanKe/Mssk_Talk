// functions/api/history.js
// User-facing message history. Reads with the service key and returns only
// fields needed by the browser history UI.

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const visitorId = url.searchParams.get('visitorId') ?? '';
  const messageId = url.searchParams.get('messageId') ?? '';

  if (!isUuid(visitorId)) {
    return json({ error: 'invalid visitor' }, 400);
  }
  if (messageId && !isUuid(messageId)) {
    return json({ error: 'invalid message' }, 400);
  }

  const supabaseUrl = env.SUPABASE_URL ?? '';
  const secretKey = env.SUPABASE_SECRET_KEY ?? '';
  if (!supabaseUrl || !secretKey) {
    return json({ error: 'server misconfigured' }, 500);
  }

  const headers = {
    'apikey': secretKey,
    'Authorization': `Bearer ${secretKey}`,
  };

  try {
    const settings = await loadHistorySettings(supabaseUrl, headers);
    if (!settings.showHistory) return json([]);

    if (messageId) {
      return await getRepliesForMessage(supabaseUrl, headers, settings, visitorId, messageId);
    }
    return await getMessagesForVisitor(supabaseUrl, headers, visitorId);
  } catch {
    return json({ error: 'history unavailable' }, 500);
  }
}

async function getMessagesForVisitor(supabaseUrl, headers, visitorId) {
  const params = new URLSearchParams({
    visitor_id: `eq.${visitorId}`,
    is_blocked: 'eq.false',
    is_word_blocked: 'eq.false',
    select: 'id,content,image_url,created_at',
    order: 'created_at.asc',
  });
  const res = await fetch(`${supabaseUrl}/rest/v1/messages?${params}`, { headers });
  if (!res.ok) throw new Error('messages fetch failed');

  const rows = await res.json();
  return json(Array.isArray(rows) ? rows.map(toPublicMessage) : []);
}

async function getRepliesForMessage(supabaseUrl, headers, settings, visitorId, messageId) {
  if (!settings.showReplies) return json([]);

  const messageParams = new URLSearchParams({
    id: `eq.${messageId}`,
    visitor_id: `eq.${visitorId}`,
    is_blocked: 'eq.false',
    is_word_blocked: 'eq.false',
    select: 'id',
    limit: '1',
  });
  const messageRes = await fetch(`${supabaseUrl}/rest/v1/messages?${messageParams}`, { headers });
  if (!messageRes.ok) throw new Error('message ownership check failed');

  const messages = await messageRes.json();
  if (!Array.isArray(messages) || messages.length === 0) return json([]);

  const replyParams = new URLSearchParams({
    message_id: `eq.${messageId}`,
    select: 'id,content,created_at',
    order: 'created_at.asc',
  });
  const replyRes = await fetch(`${supabaseUrl}/rest/v1/replies?${replyParams}`, { headers });
  if (!replyRes.ok) throw new Error('replies fetch failed');

  const replies = await replyRes.json();
  return json(Array.isArray(replies) ? replies.map(toPublicReply) : []);
}

function toPublicMessage(row) {
  return {
    id: row.id,
    content: row.content,
    image_url: normalizeHttpUrl(row.image_url) || null,
    created_at: row.created_at,
  };
}

function toPublicReply(row) {
  return {
    id: row.id,
    content: row.content,
    created_at: row.created_at,
  };
}

function normalizeHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

async function loadHistorySettings(supabaseUrl, headers) {
  const res = await fetch(
    `${supabaseUrl}/rest/v1/settings?key=in.(show_history,show_replies)&select=key,value`,
    { headers }
  );
  if (!res.ok) throw new Error('settings fetch failed');

  const rows = await res.json();
  const values = {};
  if (Array.isArray(rows)) {
    for (const row of rows) values[row.key] = row.value;
  }

  return {
    showHistory: values.show_history === 'true',
    showReplies: values.show_replies !== 'false',
  };
}

function isUuid(value) {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
