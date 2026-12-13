import { getPushBadge, getPushConfig, registerPushSubscription, removePushSubscription } from "../api/push";
import { isIos, isStandalone } from "./platform.js";
import { urlBase64ToUint8Array } from "./pushKey.js";
import { forgetDevice, rememberDevice } from "./pushRotation.js";
import { getSessionUserId } from "./sessionSignal.js";

export const PUSH_OWNER_KEY = "fincla_push_owner";
const READY_TIMEOUT_MS = 3000;

/**
 * Avisos de fatura (Web Push). Tudo recebe o ambiente/dependências por argumento (com padrão real),
 * para testar sem navegador.
 */

/** Lê o que o navegador informa. */
export function readPushEnvironment() {
  if (typeof window === "undefined" || typeof navigator === "undefined") return {};
  return {
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    displayModeStandalone: typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches,
    navStandalone: navigator.standalone === true,
    hasServiceWorker: "serviceWorker" in navigator,
    hasPushManager: "PushManager" in window,
    hasNotification: "Notification" in window,
    permission: "Notification" in window ? Notification.permission : "default",
  };
}

/** `"unsupported"` | `"ios-needs-install"` | `"denied"` | `"available"`. */
export function getPushSupport(env = readPushEnvironment()) {
  const installed = isStandalone(env);
  // No iPhone o push só existe no app instalado na tela inicial.
  if (isIos(env) && !installed) return "ios-needs-install";
  if (!env.hasServiceWorker || !env.hasPushManager || !env.hasNotification) return "unsupported";
  if (env.permission === "denied") return "denied";
  return "available";
}

export { urlBase64ToUint8Array };

/**
 * A assinatura foi feita com a chave VAPID atual? Sem `options.applicationServerKey` (navegador não informa)
 * não há como comparar: tratamos como igual para não derrubar assinaturas boas.
 */
export function subscriptionMatchesKey(subscription, vapidPublicKey) {
  const current = subscription?.options?.applicationServerKey;
  if (!current || !vapidPublicKey) return true;
  const view = ArrayBuffer.isView(current) ? new Uint8Array(current.buffer, current.byteOffset, current.byteLength) : new Uint8Array(current);
  const b = urlBase64ToUint8Array(vapidPublicKey);
  return view.length === b.length && view.every((v, i) => v === b[i]);
}

function bufferToBase64Url(buffer) {
  if (!buffer) return "";
  let bin = "";
  new Uint8Array(buffer).forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Corpo do POST a partir de uma PushSubscription. */
export function toSubscriptionPayload(subscription, userAgent = "") {
  const json = typeof subscription.toJSON === "function" ? subscription.toJSON() : {};
  const keys = json.keys ?? {};
  return {
    endpoint: subscription.endpoint,
    keys: {
      p256dh: keys.p256dh ?? bufferToBase64Url(subscription.getKey?.("p256dh")),
      auth: keys.auth ?? bufferToBase64Url(subscription.getKey?.("auth")),
    },
    user_agent: userAgent,
  };
}

const realDeps = () => ({
  env: readPushEnvironment(),
  api: { getPushConfig, registerPushSubscription, removePushSubscription, getPushBadge },
  getRegistration: () => Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) => { setTimeout(() => reject(new Error("service worker not ready")), READY_TIMEOUT_MS); }),
  ]),
  requestPermission: () => Notification.requestPermission(),
  setBadge: async (count) => {
    if (count > 0 && navigator.setAppBadge) await navigator.setAppBadge(count);
    else if (navigator.clearAppBadge) await navigator.clearAppBadge();
  },
  getToken: () => localStorage.getItem("auth_token"),
  getUserId: getSessionUserId,
  getOwner: () => localStorage.getItem(PUSH_OWNER_KEY),
  setOwner: (id) => { if (id) localStorage.setItem(PUSH_OWNER_KEY, id); else localStorage.removeItem(PUSH_OWNER_KEY); },
  // O que o service worker precisa para trocar a assinatura sozinho quando o navegador a renovar (pushRotation.js).
  rememberDevice: (subscription, vapidPublicKey) => rememberDevice(subscription, vapidPublicKey),
  forgetDevice: () => forgetDevice(),
});

/**
 * Estado deste aparelho: `{serviceWorker, subscription}`. `serviceWorker: false` quando não há SW pronto
 * (nem em 3 s). Nunca lança.
 */
export async function getDeviceState(deps = realDeps()) {
  try {
    if (getPushSupport(deps.env) === "unsupported") return { serviceWorker: false, subscription: null };
    const registration = await deps.getRegistration();
    return { serviceWorker: true, subscription: (await registration.pushManager.getSubscription()) ?? null };
  } catch {
    return { serviceWorker: false, subscription: null };
  }
}

/**
 * Liga os avisos neste aparelho. Chamar SÓ a partir de um toque (a permissão exige gesto), então NENHUMA
 * chamada de rede vem antes de `requestPermission()`: passe a `config` já buscada; sem ela, buscamos depois da permissão.
 * Resultado: `{status: "subscribed"}` | `{status: "denied"|"dismissed"}` | `{status: "unsupported"|"disabled"|"error"}`.
 */
export async function subscribe(config = null, deps = realDeps()) {
  try {
    const support = getPushSupport(deps.env);
    if (support === "denied") return { status: "denied" };
    if (support !== "available") return { status: "unsupported" };
    if (config && (!config.enabled || !config.vapid_public_key)) return { status: "disabled" };
    const permission = await deps.requestPermission();
    if (permission !== "granted") return { status: permission === "denied" ? "denied" : "dismissed" };
    const effective = config ?? (await deps.api.getPushConfig());
    if (!effective.enabled || !effective.vapid_public_key) return { status: "disabled" };
    const registration = await deps.getRegistration();
    let subscription = await registration.pushManager.getSubscription();
    // Chave VAPID trocada no servidor: a assinatura velha não recebe mais nada; refaz.
    if (subscription && !subscriptionMatchesKey(subscription, effective.vapid_public_key)) {
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ??= await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(effective.vapid_public_key),
    });
    await deps.api.registerPushSubscription(toSubscriptionPayload(subscription, deps.env.userAgent ?? ""));
    await deps.rememberDevice?.(subscription, effective.vapid_public_key);
    // Quem criou esta assinatura: o sync só a reaproveita para o MESMO usuário.
    deps.setOwner(deps.getUserId());
    refreshBadge(deps).catch(() => {});
    return { status: "subscribed" };
  } catch {
    return { status: "error" };
  }
}

/**
 * Desliga os avisos neste aparelho. Nunca lança. Reporta navegador e backend separados:
 * `{browser, backend, ok}` (`backend` é true quando não era preciso chamar: `skipBackend`).
 * `token`: logout (o `localStorage` já pode estar limpo). `skipBackend`: sem token não há como autenticar o DELETE;
 * o backend limpa a assinatura sozinho quando o push service responde 410.
 */
export async function unsubscribe(deps = realDeps(), { token, skipBackend = false } = {}) {
  try {
    const registration = await deps.getRegistration();
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      deps.setOwner(null);
      await deps.forgetDevice?.();
      return { browser: true, backend: true, ok: true };
    }
    let backend = true;
    if (!skipBackend) {
      try {
        await deps.api.removePushSubscription(subscription.endpoint, { token });
      } catch {
        backend = false;
      }
    }
    let browser = true;
    try {
      browser = (await subscription.unsubscribe()) !== false;
    } catch {
      browser = false;
    }
    if (browser) {
      deps.setOwner(null);
      await deps.forgetDevice?.();
      Promise.resolve(deps.setBadge(0)).catch(() => {});
    }
    return { browser, backend, ok: browser && backend };
  } catch {
    return { browser: false, backend: false, ok: false };
  }
}

/**
 * Fim de sessão (Sair, token expirado, falha de bootstrap): o aparelho não pode continuar recebendo avisos da
 * conta. Sem esperar, nunca lança. Lê o token já (o logout o apaga em seguida); sem token não chama o backend.
 */
export function teardownPushOnLogout(deps) {
  try {
    const d = deps ?? realDeps();
    if (getPushSupport(d.env) === "unsupported") return Promise.resolve();
    const token = d.getToken();
    return Promise.all([unsubscribe(d, { token, skipBackend: !token }), Promise.resolve(d.setBadge(0)).catch(() => {})]).then(() => undefined, () => undefined);
  } catch {
    return Promise.resolve();
  }
}

async function refreshBadge(deps) {
  const { count } = await deps.api.getPushBadge();
  await deps.setBadge(count);
}

/**
 * Ao abrir o app logado: reenvia ao backend a assinatura deste aparelho e atualiza o selo. Só reaproveita uma
 * assinatura criada pelo MESMO usuário (`fincla_push_owner`); de outro (ou sem dono) é desassinada, nunca re-registrada.
 * Se o navegador perdeu a assinatura que esse usuário criou aqui, reassina sozinho. Sem assinatura nem dono, ou com o
 * backend desligado, limpa o selo. Nunca lança.
 */
export async function syncOnStart(deps = realDeps()) {
  try {
    const userId = deps.getUserId();
    if (!userId || getPushSupport(deps.env) !== "available" || deps.env.permission !== "granted") return false;
    const clearBadge = () => Promise.resolve(deps.setBadge(0)).catch(() => {});
    const registration = await deps.getRegistration();
    let subscription = await registration.pushManager.getSubscription();
    // Sem assinatura e sem dono: a pessoa nunca ligou (ou desligou) os avisos aqui. Nada a fazer.
    if (!subscription && deps.getOwner() !== userId) {
      await clearBadge();
      return false;
    }
    const config = await deps.api.getPushConfig();
    if (!config.enabled) {
      await clearBadge();
      return false;
    }
    // A pessoa ligou os avisos aqui e nunca desligou, mas o navegador perdeu a assinatura (o serviço de push a
    // derrubou ou o Chrome a trocou). Com a permissão já dada, reassinar não precisa de toque: refaz e reenvia,
    // senão os avisos param em silêncio.
    if (!subscription) {
      if (!config.vapid_public_key) {
        await clearBadge();
        return false;
      }
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(config.vapid_public_key),
      });
    }
    // Chave VAPID trocada: sem toque não dá para reassinar. Remove a velha (backend + navegador); a pessoa religa na tela.
    if (!subscriptionMatchesKey(subscription, config.vapid_public_key)) {
      await unsubscribe(deps);
      return false;
    }
    if (deps.getOwner() !== userId) {
      await unsubscribe(deps);
      return false;
    }
    await deps.api.registerPushSubscription(toSubscriptionPayload(subscription, deps.env.userAgent ?? ""));
    await deps.rememberDevice?.(subscription, config.vapid_public_key);
    await refreshBadge(deps);
    return true;
  } catch {
    return false;
  }
}

/** Dispara `syncOnStart` no máximo 1x a cada `minIntervalMs` (padrão 10 min) quando `force` é falso. */
export function createSyncThrottle(run, { minIntervalMs = 10 * 60 * 1000, now = Date.now } = {}) {
  let last = -Infinity;
  return (force = false) => {
    const t = now();
    if (!force && t - last < minIntervalMs) return Promise.resolve(false);
    last = t;
    return run();
  };
}
