/**
 * Lógica pura do service worker de push (montagem da notificação e escolha do destino). Fica fora de sw.js
 * para ser testada sem o ambiente de worker.
 */

export const NOTIFICATION_ICON = "/icon-192.png";
export const NOTIFICATION_BADGE = "/badge-96.png";

export const GENERIC_BODY = "Você tem um aviso no Fincla.";

/** `{title, body, url, tag, badge, icon?}` → o que o `showNotification` precisa. Tolera payload ausente, inválido ou parcial. */
export function buildNotification(raw) {
  let data = null;
  try {
    data = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    data = null;
  }
  const valid = Boolean(data) && typeof data === "object" && !Array.isArray(data);
  if (!valid) data = {};
  const text = (v) => (typeof v === "string" && v.trim() ? v : undefined);
  // Só um número >= 0 mexe no selo (0 limpa); qualquer outra coisa deixa o selo como está.
  const badge = typeof data.badge === "number" && Number.isFinite(data.badge) && data.badge >= 0 ? Math.floor(data.badge) : null;
  // Ícone vindo do aviso (ex.: rosto da Ana): só caminho da própria origem; senão o ícone do app.
  const icon = typeof data.icon === "string" && /^\/(?!\/)[^\\\s]*$/.test(data.icon) ? data.icon : NOTIFICATION_ICON;
  const options = {
    body: valid ? text(data.body) : GENERIC_BODY,
    tag: text(data.tag),
    renotify: Boolean(text(data.tag)),
    icon,
    badge: NOTIFICATION_BADGE,
    data: { url: text(data.url) ?? "/" },
  };
  return { title: text(data.title) ?? "Fincla", options, badge };
}

/** Destino do toque: só mesma origem; qualquer outra coisa (externa, inválida) vira "/". */
export function resolveNotificationUrl(url, origin) {
  try {
    const target = new URL(typeof url === "string" && url ? url : "/", origin);
    if (target.origin !== origin) return "/";
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return "/";
  }
}

export const NAVIGATE_MESSAGE = "fincla:navigate";

/**
 * Toque na notificação: com janela do app aberta (controlada ou não), foca e AVISA o app por mensagem para
 * navegar pelo roteador, sem recarregar (recarregar perderia formulário em edição). Sem janela, `openWindow`.
 * Nunca usa `WindowClient.navigate`.
 */
export async function focusOrOpen(clients, url, origin) {
  const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
  const open = windows.find((w) => {
    try {
      return new URL(w.url).origin === origin;
    } catch {
      return false;
    }
  });
  if (open) {
    try {
      await open.focus();
    } catch {
      /* foco é melhor esforço */
    }
    open.postMessage({ type: NAVIGATE_MESSAGE, url });
    return "messaged";
  }
  await clients.openWindow(url);
  return "opened";
}

/**
 * Troca `icon` e `badge` (caminhos da origem) por `data:` URLs lidas por `load(path)`.
 *
 * O Android baixa as imagens do aviso na hora de mostrar; com o aparelho em repouso essa busca falha e o
 * Chrome cai no sino genérico e numa letra cinza ("A" de app.fincla.com). Com a imagem já dentro do aviso
 * não há busca nenhuma. `load` devolve `{bytes, type}` ou `null`; sem a imagem, fica o caminho original.
 */
export async function inlineNotificationImages(options, load) {
  const inline = async (path) => {
    if (typeof path !== "string" || !path.startsWith("/")) return path;
    try {
      const found = await load(path);
      if (!found?.bytes?.byteLength) return path;
      return `data:${found.type || "image/png"};base64,${bytesToBase64(found.bytes)}`;
    } catch {
      return path;
    }
  };
  const [icon, badge] = await Promise.all([inline(options.icon), inline(options.badge)]);
  return { ...options, icon, badge };
}

function bytesToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}
