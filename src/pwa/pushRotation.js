/**
 * Quando o navegador troca sozinho a assinatura de push deste aparelho (evento `pushsubscriptionchange`), o service
 * worker avisa o backend — sem o app aberto e sem sessão (o token fica no `localStorage`, que o SW não lê).
 *
 * A prova de que o pedido vem deste aparelho é o segredo `auth` da assinatura velha: só o navegador e o backend o
 * conhecem. Como o Chrome costuma disparar o evento sem `oldSubscription`, a página guarda endpoint, segredo e chave
 * VAPID no Cache Storage (que o SW lê) sempre que registra a assinatura no backend.
 */

export const PUSH_META_CACHE = "fincla-push-meta";
const META_URL = "/__fincla/push-device";

function authOf(subscription) {
  const json = typeof subscription?.toJSON === "function" ? subscription.toJSON() : {};
  return json?.keys?.auth ?? null;
}

function keysOf(subscription) {
  const json = typeof subscription?.toJSON === "function" ? subscription.toJSON() : {};
  return { p256dh: json?.keys?.p256dh ?? "", auth: json?.keys?.auth ?? "" };
}

/** Guarda a assinatura que o backend acabou de aceitar. Nunca lança. */
export async function rememberDevice(subscription, vapidPublicKey, cacheStorage = globalThis.caches) {
  try {
    const auth = authOf(subscription);
    if (!cacheStorage || !subscription?.endpoint || !auth) return;
    const cache = await cacheStorage.open(PUSH_META_CACHE);
    const body = JSON.stringify({ endpoint: subscription.endpoint, auth, vapid: vapidPublicKey ?? null });
    await cache.put(META_URL, new Response(body, { headers: { "Content-Type": "application/json" } }));
  } catch {
    /* sem o registro só se perde a troca automática; o resto segue */
  }
}

/** A pessoa desligou os avisos (ou saiu): nada para trocar depois. Nunca lança. */
export async function forgetDevice(cacheStorage = globalThis.caches) {
  try {
    if (cacheStorage) await cacheStorage.delete(PUSH_META_CACHE);
  } catch {
    /* idem */
  }
}

/** ArrayBuffer/view → base64url (a chave VAPID que o navegador informa na assinatura). */
function keyToBase64Url(key) {
  if (!key) return null;
  const bytes = ArrayBuffer.isView(key) ? new Uint8Array(key.buffer, key.byteOffset, key.byteLength) : new Uint8Array(key);
  let bin = "";
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function readDevice(cacheStorage) {
  try {
    const cache = await cacheStorage.open(PUSH_META_CACHE);
    const res = await cache.match(META_URL);
    return res ? await res.json() : null;
  } catch {
    return null;
  }
}

/**
 * Trata o `pushsubscriptionchange`. Devolve `true` quando o backend aceitou a assinatura nova. Nunca lança.
 * `deps`: `{ caches, pushManager, fetch, apiBase, toKey }` (`toKey`: base64url → Uint8Array).
 */
export async function handleSubscriptionChange(event, deps) {
  try {
    const stored = await readDevice(deps.caches);
    const old = event?.oldSubscription
      ? { endpoint: event.oldSubscription.endpoint, auth: authOf(event.oldSubscription) ?? stored?.auth }
      : stored;
    // Sem a assinatura velha não há como provar de quem é o aparelho: a pessoa religa na tela.
    if (!old?.endpoint || !old?.auth) return false;

    let next = event?.newSubscription ?? (await deps.pushManager.getSubscription());
    if (!next) {
      const key = event?.oldSubscription?.options?.applicationServerKey ?? (stored?.vapid ? deps.toKey(stored.vapid) : null);
      if (!key) return false;
      next = await deps.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    }
    if (!next?.endpoint || next.endpoint === old.endpoint) return false;

    const res = await deps.fetch(`${deps.apiBase}/push/subscriptions/rotate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ old_endpoint: old.endpoint, old_auth: old.auth, endpoint: next.endpoint, keys: keysOf(next) }),
    });
    if (!res.ok) return false;
    // Guarda a chave junto, senão a próxima troca sem `oldSubscription` não consegue reassinar.
    const vapid = stored?.vapid ?? keyToBase64Url(event?.oldSubscription?.options?.applicationServerKey);
    await rememberDevice(next, vapid, deps.caches);
    return true;
  } catch {
    return false;
  }
}
