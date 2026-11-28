import * as webpushModule from 'web-push';
import { createClient } from '@supabase/supabase-js';

const webpush: typeof webpushModule = (webpushModule as any).default || webpushModule;

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://rpeevqhwwbqixuaxhsot.supabase.co';
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_kHVMAKw9XSrvQ69xIH2gmw_9RcvlYO6';

const VAPID_PUBLIC_KEY =
  process.env.VAPID_PUBLIC_KEY ||
  process.env.VITE_VAPID_PUBLIC_KEY ||
  'BNgC0wpK1EQoeeYg0b-f0_OzNRAVSq6ynFNjvyXGfsSEfUxJkFAn_R0scnytEyoORrRvvUrENi6NwbsLyPrWJ2Q';
const VAPID_PRIVATE_KEY =
  process.env.VAPID_PRIVATE_KEY ||
  'NgRG-8j32Lewl2jfyhpkspQhj-_6zhcNxy4k_sDqoaU';
const VAPID_SUBJECT =
  process.env.VAPID_SUBJECT || 'mailto:notifications@beholdingjesus.org';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false },
});

function setCorsHeaders(res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, apikey, x-client-info, x-bjc-user-id'
  );
}

export default async function handler(req: any, res: any) {
  setCorsHeaders(res);

  // CORS Preflight
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  try {
    let bodyData = req.body;
    if (typeof bodyData === 'string') {
      try {
        bodyData = JSON.parse(bodyData);
      } catch {
        // ignore parse error
      }
    }

    const {
      action,
      old_endpoint,
      endpoint,
      p256dh,
      auth,
      title,
      body,
      url,
      user_id,
      user_ids,
      exclude_user_id,
      broadcast,
      category,
      notification_id,
      tag,
    } = bodyData || {};

    // Special lifecycle action: Background Service Worker subscription rotation sync
    if (action === 'sync_subscription') {
      if (!endpoint || !p256dh || !auth) {
        return res.status(400).json({ error: 'endpoint, p256dh, and auth are required.' });
      }
      if (old_endpoint) {
        const { error: updateErr } = await supabase
          .from('push_subscriptions')
          .update({
            endpoint,
            p256dh,
            auth,
            updated_at: new Date().toISOString(),
          })
          .eq('endpoint', old_endpoint);

        if (updateErr) {
          return res.status(500).json({ error: updateErr.message });
        }
      }
      return res.status(200).json({ success: true, synced: true });
    }

    if (!title || !body) {
      return res.status(400).json({ error: 'title and body are required.' });
    }

    // Configure web-push with VAPID keys
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

    // Resolve target user IDs cleanly (single user_id, array user_ids, or explicit broadcast)
    const targetUserIds: string[] = [];
    if (Array.isArray(user_ids)) {
      for (const id of user_ids) {
        if (typeof id === 'string' && id.trim() && id !== exclude_user_id) {
          targetUserIds.push(id.trim());
        }
      }
    }
    if (typeof user_id === 'string' && user_id.trim() && user_id.trim() !== exclude_user_id) {
      if (!targetUserIds.includes(user_id.trim())) {
        targetUserIds.push(user_id.trim());
      }
    }

    const isBroadcast = Boolean(broadcast) || (!user_id && !Array.isArray(user_ids));
    if (!isBroadcast && targetUserIds.length === 0) {
      return res.status(200).json({
        success: true,
        message: 'No eligible recipients after filtering.',
        sentCount: 0,
        sent_count: 0,
        failedCount: 0,
        failed_count: 0,
        total: 0,
      });
    }

    // 1. Fetch registered device subscriptions
    let query = supabase.from('push_subscriptions').select('*');
    if (!isBroadcast && targetUserIds.length > 0) {
      query = query.in('user_id', targetUserIds);
    } else if (exclude_user_id) {
      query = query.neq('user_id', exclude_user_id);
    }

    const { data: rawSubscriptions, error: subError } = await query;

    if (subError) {
      console.error('[BJC Push] Failed to query push_subscriptions:', subError);
      return res.status(500).json({
        error: 'Database error fetching subscriptions',
        details: subError.message,
      });
    }

    if (!rawSubscriptions || rawSubscriptions.length === 0) {
      return res.status(200).json({
        success: true,
        message: 'No push subscriptions currently registered.',
        sentCount: 0,
        sent_count: 0,
        failedCount: 0,
        failed_count: 0,
        total: 0,
      });
    }

    // 2. Enforce user notification preferences (except explicit manual test notification)
    const catKey = typeof category === 'string' ? category.toLowerCase() : 'feed';
    let subscriptions = rawSubscriptions;
    if (catKey !== 'test') {
      const distinctUserIds = Array.from(new Set(rawSubscriptions.map((s: any) => s.user_id).filter(Boolean)));
      if (distinctUserIds.length > 0) {
        const { data: prefsRows } = await supabase
          .from('push_preferences')
          .select('user_id, push_enabled, categories')
          .in('user_id', distinctUserIds);

        if (Array.isArray(prefsRows) && prefsRows.length > 0) {
          const disabledUsers = new Set<string>();
          for (const pref of prefsRows) {
            if (pref.push_enabled === false) {
              disabledUsers.add(pref.user_id);
              continue;
            }
            if (pref.categories && pref.categories[catKey] === false) {
              disabledUsers.add(pref.user_id);
            }
          }
          subscriptions = rawSubscriptions.filter((s: any) => !disabledUsers.has(s.user_id));
        }
      }
    }

    if (subscriptions.length === 0) {
      return res.status(200).json({
        success: true,
        status: 'skipped',
        reason: 'Disabled by user notification preferences',
        sentCount: 0,
        sent_count: 0,
        failedCount: 0,
        failed_count: 0,
        total: 0,
      });
    }

    // Deduplicate identical endpoints in memory
    const uniqueSubMap = new Map<string, any>();
    for (const sub of subscriptions) {
      if (sub.endpoint && sub.p256dh && sub.auth) {
        uniqueSubMap.set(sub.endpoint, sub);
      }
    }
    const eligibleSubscriptions = Array.from(uniqueSubMap.values());

    // 3. Construct Web Push payload & high-urgency delivery options for closed/locked phones
    const safeUrl =
      typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') ? url : '/';
    const safeTag =
      typeof tag === 'string' && tag.trim()
        ? tag.trim().slice(0, 80)
        : `bjc-${catKey}-${Date.now()}`;

    const pushPayload = JSON.stringify({
      title: String(title).slice(0, 200),
      body: String(body).slice(0, 1000),
      url: safeUrl,
      category: catKey,
      tag: safeTag,
      notification_id: notification_id || `push-${Date.now()}`,
      timestamp: Date.now(),
    });

    let sentCount = 0;
    let failedCount = 0;
    const pruneEndpoints: string[] = [];

    // 4. Dispatch to all eligible devices with urgency='high' (required to wake Android Doze & iOS APNs lock screen)
    const sendPromises = eligibleSubscriptions.map(async (sub: any) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          pushPayload,
          {
            TTL: 86400, // 24 hours
            urgency: 'high',
          }
        );
        sentCount++;
      } catch (err: any) {
        failedCount++;
        const statusCode = err?.statusCode;
        const bodyMsg = String(err?.body || err?.message || '');
        console.warn(
          `[BJC Push] Push failed (${statusCode || 'ERR'}) for endpoint ${sub.endpoint.slice(0, 35)}...:`,
          err?.message || err
        );
        // Prune dead, expired, unsubscribed, or mismatched-VAPID subscriptions
        if (
          statusCode === 404 ||
          statusCode === 410 ||
          statusCode === 403 ||
          statusCode === 401 ||
          (statusCode === 400 && /BadDeviceToken|Unregistered|VapidPkHashMismatch/i.test(bodyMsg))
        ) {
          pruneEndpoints.push(sub.endpoint);
        }
      }
    });

    await Promise.allSettled(sendPromises);

    // 5. Prune dead subscriptions so future broadcasts stay fast
    if (pruneEndpoints.length > 0) {
      await supabase
        .from('push_subscriptions')
        .delete()
        .in('endpoint', pruneEndpoints);
    }

    return res.status(200).json({
      success: sentCount > 0,
      status: sentCount > 0 ? 'success' : 'failed',
      sentCount,
      sent_count: sentCount,
      failedCount,
      failed_count: failedCount,
      pruned_expired: pruneEndpoints.length,
      total: eligibleSubscriptions.length,
    });
  } catch (err: any) {
    console.error('[BJC Push] send-push handler exception:', err);
    return res.status(500).json({
      error: 'Internal push dispatch error',
      details: err?.message || 'Unknown error',
    });
  }
}
