// functions/api/admin.js
// 管理员操作代理：验证 session 后，用 secret key 操作 Supabase
// 在 CF Pages 控制台设置环境变量：
//   SUPABASE_URL
//   SUPABASE_SECRET_KEY
//   ADMIN_PASSWORD

export async function onRequestPost(context) {
  const { request, env } = context;

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid request' }, 400);
  }

  // 每次管理员请求都携带密码做验证（简单方案，无需 session token）
  if (!env.ADMIN_PASSWORD) {
    return json({ error: 'server misconfigured' }, 500);
  }

  if (body.password !== env.ADMIN_PASSWORD) {
    return json({ error: 'unauthorized' }, 401);
  }

  const { action, payload } = body;
  const supabaseUrl = env.SUPABASE_URL;
  const secretKey = env.SUPABASE_SECRET_KEY;

  const headers = {
    'Content-Type': 'application/json',
    'apikey': secretKey,
    'Authorization': `Bearer ${secretKey}`,
    'Prefer': 'return=representation',
  };

  try {
    let result;

    switch (action) {
      case 'setPublic': {
        const res = await fetch(
          `${supabaseUrl}/rest/v1/messages?id=eq.${payload.messageId}`,
          { method: 'PATCH', headers, body: JSON.stringify({ is_public: payload.isPublic }) }
        );
        result = await res.json();
        break;
      }

      case 'setPinned': {
        const res = await fetch(
          `${supabaseUrl}/rest/v1/messages?id=eq.${payload.messageId}`,
          { method: 'PATCH', headers, body: JSON.stringify({ is_pinned: payload.pinned }) }
        );
        result = await res.json();
        break;
      }

      case 'getPinnedMessages': {
        const res = await fetch(
          `${supabaseUrl}/rest/v1/messages?is_pinned=eq.true&is_blocked=eq.false&select=id,content,created_at&order=created_at.desc`,
          { headers }
        );
        result = await res.json();
        break;
      }

      case 'getFeaturedMessages': {
        // 获取手动勾选的精选留言
        const res = await fetch(
          `${supabaseUrl}/rest/v1/messages?is_featured=eq.true&is_blocked=eq.false&select=id,content&order=created_at.desc`,
          { headers }
        );
        result = await res.json();
        break;
      }

      case 'setFeatured': {
        const res = await fetch(
          `${supabaseUrl}/rest/v1/messages?id=eq.${payload.messageId}`,
          { method: 'PATCH', headers, body: JSON.stringify({ is_featured: payload.featured }) }
        );
        result = await res.json();
        break;
      }

      case 'getVisitorStats': {
        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
        const sevenDaysAgo = new Date(now - 7 * 86400000).toISOString();

        const [visitors, todayVisitors, recentMessages] = await Promise.all([
          fetch(`${supabaseUrl}/rest/v1/visitors?select=id,created_at`, { headers }).then(r => r.json()),
          fetch(`${supabaseUrl}/rest/v1/visitors?select=id&created_at=gte.${todayStart}`, { headers }).then(r => r.json()),
          fetch(`${supabaseUrl}/rest/v1/messages?select=created_at&created_at=gte.${sevenDaysAgo}&is_blocked=eq.false`, { headers }).then(r => r.json()),
        ]);

        // 近7天每天消息数
        const daily = {};
        for (let i = 6; i >= 0; i--) {
          const d = new Date(now - i * 86400000);
          const key = d.toISOString().slice(0, 10);
          daily[key] = 0;
        }
        for (const m of recentMessages) {
          const key = m.created_at.slice(0, 10);
          if (key in daily) daily[key]++;
        }

        result = {
          totalVisitors: visitors.length,
          todayNewVisitors: todayVisitors.length,
          dailyMessages: Object.entries(daily).map(([date, count]) => ({ date, count })),
        };
        break;
      }

      case 'getReplies': {
        // 获取某条消息的所有回复
        const res = await fetch(
          `${supabaseUrl}/rest/v1/replies?message_id=eq.${payload.messageId}&order=created_at.asc`,
          { headers }
        );
        result = await res.json();
        break;
      }

      case 'addReply': {
        const res = await fetch(`${supabaseUrl}/rest/v1/replies`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            message_id: payload.messageId,
            content: payload.content,
          }),
        });
        result = await res.json();
        // 同时把原消息标为已读
        await fetch(
          `${supabaseUrl}/rest/v1/messages?id=eq.${payload.messageId}`,
          { method: 'PATCH', headers, body: JSON.stringify({ is_read: true }) }
        );
        // 只有前端明确要求发邮件时才发
        if (payload.sendEmail && payload.contact?.includes('@') &&
            env.NOTIFY_RESEND_KEY && env.NOTIFY_EMAIL_FROM) {
          await notifyUserReply(env, payload.contact, payload.content, payload.originalContent);
        }
        break;
      }

      case 'editReply': {
        const res = await fetch(
          `${supabaseUrl}/rest/v1/replies?id=eq.${payload.replyId}`,
          { method: 'PATCH', headers, body: JSON.stringify({ content: payload.content, updated_at: new Date().toISOString() }) }
        );
        result = await res.json();
        break;
      }

      case 'deleteReply': {
        const res = await fetch(
          `${supabaseUrl}/rest/v1/replies?id=eq.${payload.replyId}`,
          { method: 'DELETE', headers }
        );
        result = { deleted: res.ok };
        break;
      }

      case 'getSettings': {
        const res = await fetch(`${supabaseUrl}/rest/v1/settings?select=key,value,description&order=key`, { headers });
        result = await res.json();
        break;
      }

      case 'saveSetting': {
        const res = await fetch(
          `${supabaseUrl}/rest/v1/settings?key=eq.${encodeURIComponent(payload.key)}`,
          { method: 'PATCH', headers, body: JSON.stringify({ value: payload.value }) }
        );
        result = await res.json();
        break;
      }

      case 'getBlockedWords': {
        const res = await fetch(
          `${supabaseUrl}/rest/v1/blocked_words?select=id,word,created_at&order=created_at.desc`,
          { headers }
        );
        result = await res.json();
        break;
      }

      case 'addBlockedWord': {
        const res = await fetch(`${supabaseUrl}/rest/v1/blocked_words`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ word: payload.word.trim() }),
        });
        result = await res.json();
        break;
      }

      case 'deleteBlockedWord': {
        const res = await fetch(
          `${supabaseUrl}/rest/v1/blocked_words?id=eq.${payload.wordId}`,
          { method: 'DELETE', headers }
        );
        result = { deleted: res.ok };
        break;
      }

      case 'releaseWordBlocked': {
        // 放行：清除 is_word_blocked 标记，消息变为正常可见
        const res = await fetch(
          `${supabaseUrl}/rest/v1/messages?id=eq.${payload.messageId}`,
          { method: 'PATCH', headers, body: JSON.stringify({ is_word_blocked: false }) }
        );
        result = await res.json();
        break;
      }

      case 'getMessages': {
        const params = new URLSearchParams({
          select: '*, visitors(is_blocked, note, nickname, avatar_url, bio), replies(id)',
          order: 'created_at.desc',
          ...(payload?.unreadOnly ? { is_read: 'eq.false' } : {}),
          ...(payload?.showBlocked ? {} : { is_blocked: 'eq.false' }),
          // 屏蔽词拦截的消息：只在专门过滤时显示，默认不显示
          ...(payload?.showWordBlocked ? { is_word_blocked: 'eq.true' } : { is_word_blocked: 'eq.false' }),
        });
        const res = await fetch(`${supabaseUrl}/rest/v1/messages?${params}`, { headers });
        result = await res.json();
        break;
      }
      case 'getStats': {
        const [msgs, visitors] = await Promise.all([
          fetch(`${supabaseUrl}/rest/v1/messages?select=id,is_read,is_blocked`, { headers }).then(r => r.json()),
          fetch(`${supabaseUrl}/rest/v1/visitors?select=id`, { headers }).then(r => r.json()),
        ]);
        result = {
          total: msgs.filter(m => !m.is_blocked).length,
          unread: msgs.filter(m => !m.is_read && !m.is_blocked).length,
          visitors: visitors.length,
          blocked_messages: msgs.filter(m => m.is_blocked).length,
        };
        break;
      }

      case 'markRead': {
        const res = await fetch(
          `${supabaseUrl}/rest/v1/messages?id=eq.${payload.messageId}`,
          { method: 'PATCH', headers, body: JSON.stringify({ is_read: true }) }
        );
        result = await res.json();
        break;
      }

      case 'blockVisitor': {
        const res = await fetch(
          `${supabaseUrl}/rest/v1/visitors?id=eq.${payload.visitorId}`,
          { method: 'PATCH', headers, body: JSON.stringify({ is_blocked: payload.block }) }
        );
        result = await res.json();
        // 屏蔽或解除时，如果选择同步操作消息
        if (payload.blockMessages !== undefined) {
          await fetch(
            `${supabaseUrl}/rest/v1/messages?visitor_id=eq.${payload.visitorId}`,
            { method: 'PATCH', headers, body: JSON.stringify({ is_blocked: payload.block }) }
          );
        }
        break;
      }

      case 'blockMessage': {
        // 单独屏蔽/解除屏蔽某条消息
        const res = await fetch(
          `${supabaseUrl}/rest/v1/messages?id=eq.${payload.messageId}`,
          { method: 'PATCH', headers, body: JSON.stringify({ is_blocked: payload.block }) }
        );
        result = await res.json();
        break;
      }

      case 'saveNote': {
        const res = await fetch(
          `${supabaseUrl}/rest/v1/visitors?id=eq.${payload.visitorId}`,
          { method: 'PATCH', headers, body: JSON.stringify({ note: payload.note }) }
        );
        result = await res.json();
        break;
      }

      default:
        return json({ error: 'unknown action' }, 400);
    }

    return json({ ok: true, data: result });
  } catch (e) {
    return json({ error: e.message }, 500);
  }
}

// 回复通知：发邮件告知用户
async function notifyUserReply(env, toEmail, replyContent, originalContent) {
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${env.NOTIFY_RESEND_KEY}`,
      },
      body: JSON.stringify({
        from: env.NOTIFY_EMAIL_FROM,
        to: toEmail,
        subject: '你的留言收到了回复',
        html: `
          <div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px;">
            <h2 style="color:#5c4a3a;">你的留言收到了回复</h2>
            <div style="background:#f7f5f0;border-radius:8px;padding:16px;margin:16px 0;color:#8a8078;font-size:0.9em;">
              <p style="margin:0;white-space:pre-wrap;">${escapeHtml(originalContent)}</p>
            </div>
            <p style="margin-bottom:8px;font-weight:500;">回复：</p>
            <div style="background:#fff;border-left:3px solid #5c4a3a;padding:16px;border-radius:0 8px 8px 0;">
              <p style="margin:0;white-space:pre-wrap;">${escapeHtml(replyContent)}</p>
            </div>
          </div>
        `,
      }),
    });
  } catch { /* 通知失败不影响主流程 */ }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function escapeHtml(str = '') {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
