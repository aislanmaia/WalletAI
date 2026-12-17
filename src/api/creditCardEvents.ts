// api/creditCardEvents.ts
//
// "Um cartão foi criado" como evento, sem NENHUM import. `overviewCache` (carregado por
// várias telas) assina aqui em vez de importar `api/creditCards`: assim, assinar não puxa a camada de API (nem o
// axios real) para dentro de quem só quer ouvir — o que fazia o `vi.mock` de cada teste chegar tarde demais.

export type CreditCardCreatedListener = (organizationId: string) => void;
const listeners = new Set<CreditCardCreatedListener>();

/** Assina o evento. Devolve o cancelamento. */
export const onCreditCardCreated = (listener: CreditCardCreatedListener): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** Avisa os assinantes; um assinante com defeito não desfaz a criação. */
export const emitCreditCardCreated = (organizationId: string): void => {
  for (const listener of Array.from(listeners)) {
    try { listener(organizationId); } catch { /* ignorado de propósito */ }
  }
};
