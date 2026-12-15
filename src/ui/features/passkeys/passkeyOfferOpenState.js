// "O convite de passkey está aberto?": leitura e assinatura para quem espera a vez dele (a pergunta única do fuso).
// Módulo mínimo, SEM `@simplewebauthn`: quem só lê não leva o convite (nem a biblioteca) para o bundle principal.
let open = false;
const listeners = new Set();

export const isPasskeyOfferOpen = () => open;

export function subscribePasskeyOffer(listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Só o `PasskeyOffer` chama: avisa quem assina quando o estado muda. */
export function publishPasskeyOfferOpen(next) {
  if (open === next) return;
  open = next;
  listeners.forEach((listener) => listener());
}
