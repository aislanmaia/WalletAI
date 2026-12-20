import { clearShapeStorage } from "./dashboardShape.js";
import { clearOverviewCache } from "./overviewCache.js";

/**
 * Cache em memória da Visão Geral que sobrou depois da migração para `GET /v1/overview`: a moeda base já conhecida
 * da organização (sem ela toda quantia seria esqueleto ao voltar à tela). O cache do próprio overview mora em
 * `overviewCache.js`.
 *
 * Dados de outra organização nunca aparecem: trocar de organização zera a vaga. Logout limpa tudo, inclusive
 * formato e alturas guardados (`clearDashboardCache`).
 */
let cachedOrg = null;
let currency = null;

function scope(orgId) {
  if (cachedOrg !== orgId) {
    currency = null;
    cachedOrg = orgId;
  }
}

/** Moeda base já conhecida da organização: sem ela toda quantia seria esqueleto ao voltar à tela. */
export const readCachedBaseCurrency = (orgId) => {
  if (!orgId) return null;
  scope(orgId);
  return currency;
};
export const writeCachedBaseCurrency = (orgId, code) => {
  if (!orgId || !code) return;
  scope(orgId);
  currency = code;
};

/** Só os dados em memória (troca de conta em exibição); formato e alturas guardados ficam. */
export function clearDashboardMemory() {
  currency = null;
  cachedOrg = null;
  clearOverviewCache();
}

export function clearDashboardCache() {
  clearDashboardMemory();
  clearShapeStorage();
}
