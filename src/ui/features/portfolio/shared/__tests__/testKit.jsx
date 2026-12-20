import { AxiosError } from "axios";

/** Utilidades dos testes das peças compartilhadas da Carteira. */
export const rgb = (hex) => {
  const h = hex.replace("#", "");
  return `rgb(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)})`;
};
export const money = (amount, currency = "BRL") => ({ amount, currency });
/** Erro HTTP como o axios entrega (`detail.error` + `params`). */
export const httpError = (status, error, params = {}) =>
  new AxiosError("fail", undefined, undefined, undefined, { status, data: { detail: { error, params } }, headers: {}, config: {}, statusText: "" });
