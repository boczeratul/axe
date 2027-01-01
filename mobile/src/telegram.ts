import type { Todo } from "./todos";

export function telegramAsk(row: Todo, username?: string) {
  const domain = username?.trim().replace(/^@/, "");
  if (!domain || !/^[A-Za-z0-9_]+$/.test(domain) || !row.telegram || !row.board) return;
  // --reply-to takes the local bot_messages ID, as in card:N.
  const draft = `請找出看板項目 #${row.key.slice(1)}（Telegram 訊息 #${row.telegram}）的原始任務和問題，並用 --reply-to ${row.telegram} 回覆原訊息。\n${row.question}`;
  const text = encodeURIComponent(draft);
  return { draft, app: `tg://resolve?domain=${domain}&text=${text}`, web: `https://t.me/${domain}?text=${text}` };
}

type Links = {
  canOpenURL(url: string): Promise<boolean>;
  openURL(url: string): Promise<unknown>;
};

export async function openTelegram(ask: NonNullable<ReturnType<typeof telegramAsk>>, links: Links) {
  try {
    if (await links.canOpenURL(ask.app)) {
      await links.openURL(ask.app);
      return;
    }
  } catch {
    // The app can disappear between the scheme check and the handoff.
  }
  await links.openURL(ask.web);
}
