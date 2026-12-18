export function sanitizeProTalkText(text: unknown): string {
  if (text === null || text === undefined) return '';
  // Remove 🧠 emoji (and optional variation selector) which breaks ProTalk completion parser
  return String(text).replace(/\u{1F9E0}\uFE0F?/gu, '');
}

export function isProTalkCompletionErrorReply(replyText: unknown): boolean {
  if (!replyText || typeof replyText !== 'string') return false;
  return /\[\s*##\s*error\s*##[^\]]*\]|##\s*error\s*##\s*completion/i.test(replyText);
}

export async function sendProTalkRestartOnce({
  endpointUrl,
  authHeader,
  formattedChatId,
  botId,
  botTokenRaw,
  extraHeaders = {},
}: {
  endpointUrl: string;
  authHeader: string;
  formattedChatId: string;
  botId: string | number;
  botTokenRaw: string;
  extraHeaders?: Record<string, string>;
}): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authHeader}`,
        ...extraHeaders,
      },
      body: JSON.stringify({
        model: formattedChatId,
        messages: [{ role: 'user', name: formattedChatId, content: '/restart' }],
        temperature: 0,
        stream: false,
        bot_id: botId,
        bot_token: botTokenRaw,
        bot_chat_id: formattedChatId,
        chat_id: formattedChatId,
        user_id: formattedChatId,
        user: formattedChatId,
        client: formattedChatId,
        client_id: formattedChatId,
        client_name: formattedChatId,
        session_id: formattedChatId,
        external_id: formattedChatId,
        dialog_id: formattedChatId,
      }),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

const dedupInFlightMap = new Map<string, Promise<any>>();
const dedupRecentCache = new Map<string, { expiresAt: number; value: any }>();

export async function runProTalkDeduped<T>(
  fingerprint: string,
  ttlMs: number,
  worker: () => Promise<T>
): Promise<T> {
  if (ttlMs > 0) {
    const cached = dedupRecentCache.get(fingerprint);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as T;
    }
  }

  const active = dedupInFlightMap.get(fingerprint);
  if (active) {
    return active as Promise<T>;
  }

  const promise = worker()
    .then((result) => {
      if (ttlMs > 0) {
        dedupRecentCache.set(fingerprint, { expiresAt: Date.now() + ttlMs, value: result });
        if (dedupRecentCache.size > 120) {
          const oldest = dedupRecentCache.keys().next().value;
          if (oldest) dedupRecentCache.delete(oldest);
        }
      }
      return result;
    })
    .finally(() => {
      dedupInFlightMap.delete(fingerprint);
    });

  dedupInFlightMap.set(fingerprint, promise);
  return promise;
}

