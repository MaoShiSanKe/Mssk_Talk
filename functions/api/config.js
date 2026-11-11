// functions/api/config.js
// 将配置下发给前端，包括从 Supabase settings 表读取的动态配置
// 敏感信息（SUPABASE_SECRET_KEY、ADMIN_PASSWORD）不在这里暴露

const PUBLIC_SETTING_KEYS = [
  'site_title',
  'site_description',
  'show_history',
  'allow_messages',
  'require_contact',
  'max_message_length',
  'daily_limit',
  'show_replies',
  'show_pinned',
  'show_featured',
  'featured_count',
  'featured_auto',
  'show_public_board',
  'public_board_title',
];

export async function onRequestGet(context) {
  const { env } = context;

  const supabaseUrl = env.SUPABASE_URL ?? '';
  const secretKey = env.SUPABASE_SECRET_KEY ?? '';

  if (!supabaseUrl || !secretKey) {
    return new Response(JSON.stringify({ error: 'server misconfigured' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const dbHeaders = {
    'apikey': secretKey,
    'Authorization': `Bearer ${secretKey}`,
  };

  // 并行读取 settings 和精选留言
  let settings = {};
  let featuredMessages = [];
  let pinnedMessages = [];
  let publicMessages = [];

  try {
    const publicSettings = PUBLIC_SETTING_KEYS.join(',');
    const [settingsRes, featuredRes, pinnedRes, publicRes] = await Promise.all([
      fetch(`${supabaseUrl}/rest/v1/settings?key=in.(${publicSettings})&select=key,value`, { headers: dbHeaders }),
      fetch(`${supabaseUrl}/rest/v1/messages?is_featured=eq.true&is_blocked=eq.false&is_word_blocked=eq.false&select=id,content&order=created_at.desc`, { headers: dbHeaders }),
      fetch(`${supabaseUrl}/rest/v1/messages?is_pinned=eq.true&is_blocked=eq.false&is_word_blocked=eq.false&select=id,content,created_at&order=created_at.desc`, { headers: dbHeaders }),
      fetch(`${supabaseUrl}/rest/v1/messages?is_public=eq.true&is_blocked=eq.false&is_word_blocked=eq.false&select=id,content,created_at,visitors(nickname,avatar_url)&order=created_at.desc&limit=100`, { headers: dbHeaders }),
    ]);

    const rows = await settingsRes.json();
    if (Array.isArray(rows)) {
      for (const row of rows) settings[row.key] = row.value;
    }

    const featured = await featuredRes.json();
    if (Array.isArray(featured)) featuredMessages = featured;

    const pinned = await pinnedRes.json();
    if (Array.isArray(pinned)) pinnedMessages = pinned;

    const pub = await publicRes.json();
    if (Array.isArray(pub)) publicMessages = pub;
  } catch { }

  const showFeatured = settings.show_featured === 'true';
  const featuredAuto = settings.featured_auto !== 'false';
  const featuredCount = parseInt(settings.featured_count ?? '10');

  // 如果开启自动补齐且手动勾选数量不足，随机补齐
  let bubbles = featuredMessages;
  if (showFeatured && featuredAuto && bubbles.length < featuredCount) {
    try {
      const need = featuredCount - bubbles.length;
      const featuredIds = new Set(bubbles.map(m => m.id));
      const poolRes = await fetch(
        `${supabaseUrl}/rest/v1/messages?is_public=eq.true&is_blocked=eq.false&is_word_blocked=eq.false&select=id,content&order=created_at.desc&limit=200`,
        { headers: dbHeaders }
      );
      const pool = await poolRes.json();
      const candidates = pool.filter(m => !featuredIds.has(m.id));
      // 随机取 need 条
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
      }
      bubbles = [...bubbles, ...candidates.slice(0, need)];
    } catch { }
  }

  const config = {
    defaultLang: 'zh',
    settings: {
      showHistory: settings.show_history === 'true',
      allowMessages: settings.allow_messages !== 'false',
      requireContact: settings.require_contact === 'true',
      maxMessageLength: parseInt(settings.max_message_length ?? '2000'),
      dailyLimit: parseInt(settings.daily_limit ?? '0'),
      showFeatured,
      featuredCount,
      featuredAuto,
      showReplies: settings.show_replies !== 'false',
      showPinned: settings.show_pinned !== 'false',
      siteTitle: settings.site_title || '留言给我',
      siteDescription: settings.site_description || '你的消息会以匿名方式送达，联系方式完全可选。',
      showPublicBoard: settings.show_public_board === 'true',
      publicBoardTitle: settings.public_board_title || '留言板',
    },
    // 精选留言气泡数据（仅内容，无隐私信息）
    featuredBubbles: showFeatured ? bubbles.map(m => ({
      id: m.id,
      content: m.content.slice(0, 20) + (m.content.length > 20 ? '…' : ''),
    })) : [],
    // 置顶消息（showPinned 开启时下发）
    pinnedMessages: settings.show_pinned !== 'false' ? pinnedMessages.map(m => ({
      id: m.id,
      content: m.content,
      created_at: m.created_at,
    })) : [],
    // 公开留言板（showPublicBoard 开启时下发，不含联系方式和图片）
    publicMessages: settings.show_public_board === 'true' ? publicMessages.map(m => ({
      id: m.id,
      content: m.content,
      created_at: m.created_at,
      nickname: m.visitors?.nickname || null,
      avatar_url: normalizeHttpUrl(m.visitors?.avatar_url) || null,
    })) : [],
  };

  return new Response(JSON.stringify(config), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache',
    },
  });
}

function normalizeHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}
