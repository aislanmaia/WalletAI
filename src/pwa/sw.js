/// <reference lib="webworker" />
import { clientsClaim } from "workbox-core";
import { isCacheableAssetResponse } from "./assetResponse.js";
import { buildNotification, focusOrOpen, inlineNotificationImages, resolveNotificationUrl } from "./pushPayload.js";
import { handleSubscriptionChange } from "./pushRotation.js";
import { urlBase64ToUint8Array } from "./pushKey.js";
import { API_CONFIG } from "../api/config";
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from "workbox-precaching";
import { ExpirationPlugin } from "workbox-expiration";
import { registerRoute } from "workbox-routing";
import { CacheFirst, NetworkOnly } from "workbox-strategies";

/*
 * Service worker do Fincla. Regras:
 * - Precache: só offline.html e ícones. O index.html NUNCA.
 * - Assets com hash (/assets/*.js|css|woff|woff2, mesma origem): CacheFirst em runtime, cache próprio com expiração.
 *   Nome com hash no arquivo = conteúdo imutável, então é seguro.
 * - Navegação: sempre a rede. Se falhar, a página offline.html. Nada de index.html em cache,
 *   para ninguém ficar preso numa versão velha enquanto está online.
 * - Nada de API: nenhuma outra rota é interceptada (api.fincla.com e /v1/ passam direto).
 * - Versão nova NÃO assume sozinha (sem skipWaiting no install): espera a mensagem SKIP_WAITING
 *   enviada pelo botão "Atualizar".
 */
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(
  ({ url, request }) => request.mode !== "navigate" && url.origin === self.location.origin && /^\/assets\/.+\.(?:js|css|woff2?)$/.test(url.pathname),
  new CacheFirst({
    cacheName: "fincla-assets-v1",
    plugins: [
      { cacheWillUpdate: async ({ request, response }) => (isCacheableAssetResponse(response, new URL(request.url).pathname) ? response : null) },
      new ExpirationPlugin({ maxEntries: 80, maxAgeSeconds: 30 * 24 * 60 * 60, purgeOnQuotaError: true }),
    ],
  }),
);

const networkOnly = new NetworkOnly();
registerRoute(
  ({ request }) => request.mode === "navigate",
  async (options) => {
    try {
      return await networkOnly.handle(options);
    } catch {
      return (await matchPrecache("/offline.html")) ?? Response.error();
    }
  },
);

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

/** Imagem do aviso direto do precache (sem rede); `null` se não estiver lá. */
async function loadPrecachedImage(path) {
  const res = await matchPrecache(path);
  if (!res?.ok) return null;
  return { bytes: await res.arrayBuffer(), type: res.headers.get("content-type") };
}

/* Push de fatura: mostra a notificação e acerta o selo do ícone. */
self.addEventListener("push", (event) => {
  let raw = null;
  try {
    raw = event.data ? event.data.text() : null;
  } catch {
    raw = null;
  }
  const { title, options, badge } = buildNotification(raw);
  const setBadge = async () => {
    if (badge === null) return;
    try {
      if (badge > 0 && self.navigator?.setAppBadge) await self.navigator.setAppBadge(badge);
      else if (self.navigator?.clearAppBadge) await self.navigator.clearAppBadge();
    } catch {
      /* selo é cortesia */
    }
  };
  const show = async () => self.registration.showNotification(title, await inlineNotificationImages(options, loadPrecachedImage));
  event.waitUntil(Promise.all([show(), setBadge()]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = resolveNotificationUrl(event.notification.data?.url, self.location.origin);
  event.waitUntil(focusOrOpen(self.clients, url, self.location.origin));
});

/*
 * O navegador trocou a assinatura sozinho (o serviço de push a renovou). Sem isso o backend seguiria mandando para a
 * velha, que responde "gone", e os avisos parariam até a pessoa abrir o app. Pouco disparado pelo Chrome hoje.
 */
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    handleSubscriptionChange(event, {
      caches: self.caches,
      pushManager: self.registration.pushManager,
      fetch: (...args) => self.fetch(...args),
      apiBase: API_CONFIG.BASE_URL,
      toKey: urlBase64ToUint8Array,
    }),
  );
});

// Só assume as abas depois que a pessoa aceitou a atualização (skipWaiting acima).
clientsClaim();
