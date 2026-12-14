/**
 * Telegram webhook. Telegram calls this with each update; we answer with the
 * bolus for the message and return 200 so it does not retry.
 *
 * Setup (once):
 *   1. In Telegram, message @BotFather → /newbot → note the token.
 *   2. netlify env:set TELEGRAM_TOKEN 123456:ABC...   (and deploy)
 *   3. Point Telegram at this function:
 *      curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<site>/api/telegram&secret_token=<TELEGRAM_SECRET>"
 *   4. netlify env:set TELEGRAM_SECRET <the same secret>
 *
 * Without TELEGRAM_SECRET the endpoint still works but anyone who knows the URL
 * can drive it, so set one.
 */

import { answerDoseMessage, helpText } from "../../src/telegram.js";

const TELEGRAM_API = "https://api.telegram.org";

/** Send one message. Never throws; returns {ok, error?}. */
async function sendMessage(token, chatId, text) {
  try {
    const res = await fetch(`${TELEGRAM_API}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "Markdown",
        disable_web_page_preview: true
      }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined
    });
    if (!res.ok) {
      const detail = await res.text();
      return { ok: false, error: `Telegram HTTP ${res.status}: ${detail.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || "network error" };
  }
}

/** What to reply to one update, or null when there is nothing to answer. */
export function replyForUpdate(update) {
  const message = update?.message || update?.edited_message;
  const text = message?.text;
  if (!text) return null;

  const chatId = message.chat?.id;
  const trimmed = String(text).trim();

  if (/^\/(start|help)\b/i.test(trimmed)) return { chatId, text: helpText() };
  if (/^\/\w+/.test(trimmed)) return { chatId, text: 'Unknown command. Send "9.0 60" — glucose then carbs.' };

  // Nothing personal is stored: the default profile is used for now.
  return { chatId, text: answerDoseMessage(trimmed) };
}

export default async function handler(req) {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ ok: true, bot: "glycobalance-telegram" }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  }

  const secret = process.env.TELEGRAM_SECRET;
  if (secret) {
    const given = req.headers.get("x-telegram-bot-api-secret-token");
    if (given !== secret) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
    }
  }

  const token = process.env.TELEGRAM_TOKEN;
  if (!token) {
    // Answer 200 anyway: a 5xx makes Telegram retry the same update forever.
    return new Response(JSON.stringify({ ok: false, error: "TELEGRAM_TOKEN is not set" }), { status: 200 });
  }

  let update;
  try {
    update = await req.json();
  } catch {
    return new Response(JSON.stringify({ ok: false }), { status: 200 });
  }

  const reply = replyForUpdate(update);
  if (!reply || !reply.chatId) {
    return new Response(JSON.stringify({ ok: true, ignored: true }), { status: 200 });
  }

  const sent = await sendMessage(token, reply.chatId, reply.text);
  // Always 200: a failed send must not make Telegram replay the update.
  return new Response(JSON.stringify({ ok: sent.ok, ...(sent.error ? { error: sent.error } : {}) }), {
    status: 200,
    headers: { "Content-Type": "application/json" }
  });
}
