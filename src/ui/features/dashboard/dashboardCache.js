import { onCreditCardCreated } from "../../../api/creditCardEvents";
import { clearShapeStorage } from "./dashboardShape.js";
import { clearOverviewCache } from "./overviewCache.js";

/**
 * Cache em memória (stale-while-revalidate) da Visão Geral: ao voltar à tela os últimos dados
 * aparecem na hora e são atualizados em silêncio. Sem storage; some ao recarregar a página.
 *
 * Regras (revisão r1):
 *  - Dados de outra organização nunca aparecem: trocar de organização zera tudo, e quem grava informa a
 *    organização de ONDE o dado veio (`orgId`) — um dado que chegou depois da troca é descartado.
 *  - Cada entrada leva o `token` (a versão de "transações salvas") em que foi lida. Com outro token o dado é
 *    VELHO: o dashboard principal ainda o mostra, mas esmaecido e `aria-busy` (nunca como atual); os demais
 *    (contas, reserva, limites, sinais, próximos 14 dias) simplesmente não são usados.
 *  - Logout limpa tudo, inclusive formato e alturas guardados (`clearDashboardCache`).
 */
const data = new Map();
const signals = new Map();
let cachedOrg = null;
const slots = { currency: null, accounts: null, budgets: null, reserved: null, upcoming: null, invoices: null };

function scope(orgId) {
  if (cachedOrg !== orgId) {
    data.clear();
    signals.clear();
    for (const k of Object.keys(slots)) slots[k] = null;
    cachedOrg = orgId;
  }
}

/** Escreve numa vaga só se o dado é da organização em tela. */
function writeSlot(name, orgId, dataOrgId, token, value) {
  if (!orgId || (dataOrgId !== undefined && dataOrgId !== orgId)) return;
  scope(orgId);
  slots[name] = { token, value };
}

/** Lê uma vaga: só devolve se a organização e o token (quando pedido) batem. */
function readSlot(name, orgId, token) {
  if (!orgId) return undefined;
  scope(orgId);
  const e = slots[name];
  if (!e) return undefined;
  if (token !== undefined && e.token !== token) return undefined;
  return e.value;
}

export const dashboardDataKey = (orgId, start, end) => `${orgId}|${start}|${end}`;
export const signalsKey = (orgId, today) => `${orgId}|${today}`;

/** `{ snapshot, token }` ou `null`. O chamador compara o token: diferente = dado velho (esmaecido). */
export function readDashboardCache(orgId, start, end) {
  if (!orgId) return null;
  scope(orgId);
  return data.get(dashboardDataKey(orgId, start, end)) ?? null;
}
export function writeDashboardCache(orgId, start, end, snapshot, dataOrgId = orgId) {
  if (!orgId || dataOrgId !== orgId) return;
  scope(orgId);
  data.set(dashboardDataKey(orgId, start, end), snapshot);
}

export function readSignalsCache(orgId, today, token) {
  if (!orgId) return null;
  scope(orgId);
  const e = signals.get(signalsKey(orgId, today));
  if (!e || (token !== undefined && e.token !== token)) return null;
  return e.value;
}
export function writeSignalsCache(orgId, today, snapshot, token = 0, dataOrgId = orgId) {
  if (!orgId || dataOrgId !== orgId) return;
  scope(orgId);
  signals.set(signalsKey(orgId, today), { token, value: snapshot });
}

/** Moeda base já conhecida da organização: sem ela toda quantia seria esqueleto ao voltar à tela. */
export const readCachedBaseCurrency = (orgId) => readSlot("currency", orgId) ?? null;
export const writeCachedBaseCurrency = (orgId, code) => { if (code) writeSlot("currency", orgId, orgId, 0, code); };

export const readCachedAccounts = (orgId, token) => readSlot("accounts", orgId, token) ?? null;
export const writeCachedAccounts = (orgId, list, token = 0, dataOrgId = orgId) => { if (Array.isArray(list)) writeSlot("accounts", orgId, dataOrgId, token, list); };

export const readCachedBudgets = (orgId, token) => readSlot("budgets", orgId, token) ?? null;
export const writeCachedBudgets = (orgId, map, token = 0, dataOrgId = orgId) => { if (map instanceof Map) writeSlot("budgets", orgId, dataOrgId, token, map); };

/** Reserva das metas (`undefined` = nunca lida; `null` = lida e sem reserva, ou falhou). */
export const readCachedReserved = (orgId, token) => readSlot("reserved", orgId, token);
export const writeCachedReserved = (orgId, value, token = 0, dataOrgId = orgId) => writeSlot("reserved", orgId, dataOrgId, token, value);

/** Linhas dos "Próximos 14 dias" (a janela é de hoje: outro dia, outra janela). */
export const readCachedUpcoming = (orgId, today, token) => {
  const v = readSlot("upcoming", orgId, token);
  return v && v.today === today ? v.rows : null;
};
export const writeCachedUpcoming = (orgId, today, rows, token = 0, dataOrgId = orgId) => writeSlot("upcoming", orgId, dataOrgId, token, { today, rows });

/** Faturas dos cartões da última leitura (do mesmo dia e da mesma versão): o card e os avisos voltam sem esqueleto. */
export const readCachedInvoices = (orgId, today, token) => {
  const v = readSlot("invoices", orgId, token);
  return v && v.today === today ? v.state : null;
};
export const writeCachedInvoices = (orgId, today, state, token = 0, dataOrgId = orgId) => writeSlot("invoices", orgId, dataOrgId, token, { today, state });

/** Um cartão novo muda o que o card de faturas mostra ("sem cartão" deixa de valer): a leitura guardada vai embora e o card relê. */
export const invalidateCachedInvoices = (orgId) => { if (orgId && cachedOrg === orgId) slots.invoices = null; };

/** Cartão criado em qualquer tela, com a Visão Geral desmontada: ao voltar, a leitura de "0 cartões" não pode estar guardada. */
onCreditCardCreated(invalidateCachedInvoices);

/** Só os dados em memória (troca de conta em exibição); formato e alturas guardados ficam. */
export function clearDashboardMemory() {
  data.clear();
  signals.clear();
  for (const k of Object.keys(slots)) slots[k] = null;
  cachedOrg = null;
  clearOverviewCache();
}

export function clearDashboardCache() {
  clearDashboardMemory();
  clearShapeStorage();
}
