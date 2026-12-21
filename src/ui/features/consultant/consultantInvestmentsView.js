import { DASH, fmtMoneyIn } from "./consultantFormat.js";

/**
 * Modelo puro do bloco "Investimentos dos clientes" do Painel da base (B12, E23).
 *
 * O FE não soma nem converte: cada número vem pronto do servidor (R-PC1, R-PC2, R-PC7) e aqui só se
 * escolhe o texto. Duas regras valem em tudo:
 * - ausência nunca vira zero: sem investimento é "—", nunca "R$ 0,00" (R-K5);
 * - moedas nunca se somam: uma moeda em destaque, as outras em "+ US$ …" (R-PC2). O `total`
 *   consolidado só existe com cotação e a prancha não o mostra, então esta tela não o lê.
 */

/** Linhas de cliente antes de "Ver todos" (Q-B12-9). */
export const PANEL_ROW_LIMIT = 5;

const fmtWire = (money) => (money ? fmtMoneyIn(money.amount, money.currency) : DASH);

/** "2026-10-31" → "31/10" (data do dia da organização; sem passar por `Date`, sem fuso). */
const ddmm = (iso) => {
  const [, m, d] = String(iso ?? "").slice(0, 10).split("-");
  return m && d ? `${d}/${m}` : null;
};

/** `ddmm` que nunca escreve "null": data ausente vira o traço (ausência não é dado). */
const ddmmOrDash = (iso) => ddmm(iso) ?? DASH;

const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0] ?? "";

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * `AggregatedMoney` → a moeda de destaque (a 1ª de `by_currency`) e as demais.
 * A ordem de `by_currency` é garantida pelo servidor (decisoes-orquestrador F45): a moeda de
 * `consolidation.target_currency` primeiro, as outras em ordem alfabética do código.
 */
function splitCurrencies(aggregated) {
  const list = Array.isArray(aggregated?.by_currency) ? aggregated.by_currency : [];
  return { primary: list[0] ?? null, others: list.slice(1) };
}

/** Todas as moedas escritas, unidas por " + " — nunca somadas. */
function fmtByCurrency(aggregated) {
  const list = Array.isArray(aggregated?.by_currency) ? aggregated.by_currency : [];
  return list.length === 0 ? DASH : list.map(fmtWire).join(" + ");
}

/** PC7/PC8: "Investido pelos clientes" (valor grande + apoio). */
export function baseInvestedView(base) {
  const { primary, others } = splitCurrencies(base?.invested);
  const informed = `${base?.informed_clients ?? 0} de ${base?.total_clients ?? 0} clientes informaram`;
  if (!primary) return { value: DASH, support: informed };
  const extra = others.map((m) => `+ ${fmtWire(m)}`);
  return { value: fmtWire(primary), support: [...extra, informed].join(" · ") };
}

/** PC9: "Sem atualizar" (contagem conhecida: "0 clientes" é dado, Q-B12-5). */
export function baseStaleView(base) {
  return {
    value: plural(base?.stale_clients ?? 0, "cliente", "clientes"),
    support: "uma instituição ou mais passou um mês sem conferir",
  };
}

/** PC10: "Vencem em 30 dias": "{valor por moeda} · {Nome} em {dd/mm}, …" (R-PC7, Q-B12-7). */
export function baseMaturitiesView(base) {
  const m = base?.maturities_30d;
  const count = m?.count ?? 0;
  const value = plural(count, "investimento", "investimentos");
  const items = Array.isArray(m?.items) ? m.items : [];
  if (count === 0 || items.length === 0) return { value, support: DASH };
  const shown = items.slice(0, 3).map((i) => `${firstName(i.client_name)} em ${ddmmOrDash(i.maturity_on)}`);
  const rest = count - shown.length;
  const names = `${shown.join(", ")}${rest > 0 ? ` + ${rest}` : ""}`;
  return { value, support: `${fmtByCurrency(m.amount)} · ${names}` };
}

/** PC13: "Investido" da linha — `primary` "—" quando não há investimento (R-PC1). */
export function clientInvestedView(client) {
  const { primary, others } = splitCurrencies(client?.invested);
  if (!primary) return { primary: DASH, others: [] };
  return { primary: fmtWire(primary), others: others.map((m) => `+ ${fmtWire(m)}`) };
}

/** PC14 / R-PC4 + Q-B12-3: o texto da coluna Conferência e se leva a etiqueta "sem atualizar". */
export function clientConferenceView(client) {
  if (client?.state === "none") return { stale: false, text: "nenhum investimento informado", empty: true };
  const total = client?.institutions_total ?? 0;
  const upToDate = client?.institutions_up_to_date ?? 0;
  const stale = Array.isArray(client?.stale) ? client.stale : [];
  if (stale.length > 0) {
    const oldest = ddmmOrDash(stale.map((s) => s.last_checked_on).filter(Boolean).sort()[0]);
    if (stale.length === 1 && total === 1) return { stale: true, text: `desde ${oldest} · 1 instituição` };
    if (stale.length === 1) return { stale: true, text: `${stale[0].name} desde ${oldest} · ${upToDate} de ${total} em dia` };
    return { stale: true, text: `${stale.length} instituições desde ${oldest} · ${upToDate} de ${total} em dia` };
  }
  // F46-1: o número de "em dia" é sempre o do servidor; instituição nunca conferida não conta.
  if (client?.all_checked_on) return { stale: false, text: `${upToDate} de ${total} conferidas em ${ddmmOrDash(client.all_checked_on)}` };
  return { stale: false, text: `${upToDate} de ${total} em dia` };
}

/** T1 (decisoes-orquestrador): 0 → "vence hoje", 1 → "vence amanhã", 2+ → "vence em N dias". */
function maturityTag(daysLeft) {
  const n = Number(daysLeft);
  if (n === 0) return "vence hoje";
  if (n === 1) return "vence amanhã";
  return `vence em ${daysLeft} dias`;
}

/** PC15 / R-PC8: "vence em {d} dias" + "{investimento} · {valor}"; `null` quando não há vencimento (tela: "—"). */
export function clientMaturityView(client) {
  const next = client?.next_maturity;
  if (!next) return null;
  const more = Number(next.more_count) > 0 ? Number(next.more_count) : 0;
  // F45: `more_count` = outros vencimentos em 30 dias além do mais próximo → T17 "{investimento} em {dd/mm} + {n}".
  const text = more > 0 ? `${next.position_name} em ${ddmmOrDash(next.maturity_on)} + ${more}` : `${next.position_name} · ${fmtWire(next.value)}`;
  return { tag: maturityTag(next.days_left), text };
}

/** As linhas do bloco: a ordem é a do servidor (R-K7), a tela não reordena; só corta em 5. */
export function panelRows(clients) {
  return Array.isArray(clients) ? clients.slice(0, PANEL_ROW_LIMIT) : [];
}

/** Texto de leitura do leitor de tela de uma linha (B12 §6 A11y). */
export function clientRowLabel(client) {
  const invested = clientInvestedView(client);
  const conference = clientConferenceView(client);
  const maturity = clientMaturityView(client);
  const parts = [`${client.client_name}, investido ${invested.primary}`, conference.text];
  if (maturity) parts.push(`${maturity.tag} ${maturity.text}`);
  return parts.join(", ");
}

/**
 * Põe em cada cliente da carteira (`GET /consultant/clients`) o investido consolidado do E23, para a ordem
 * "Investimentos" de Clientes (R-PC11). `investments_total` = `clients[].invested.total.amount` (moeda base do
 * consultor, só existe com cotação); `null` quando não há (sem investimento, sem cotação, ou ausente do E23).
 * Pura: devolve cópias.
 */
export function withInvestmentTotals(clients, overview) {
  const byOrg = new Map((overview?.clients ?? []).map((c) => [c.organization_id, c]));
  return (Array.isArray(clients) ? clients : []).map((c) => ({
    ...c,
    investments_total: byOrg.get(c.organization_id)?.invested?.total?.amount ?? null,
  }));
}

/** PC-M5 (celular): o resumo no lugar da faixa de 3 números. */
export function baseMobileSummary(base) {
  const { primary, others } = splitCurrencies(base?.invested);
  const parts = primary
    ? others.map((m) => `+ ${fmtWire(m)}`)
    : [`${base?.informed_clients ?? 0} de ${base?.total_clients ?? 0} clientes informaram`];
  const count = base?.maturities_30d?.count ?? 0;
  parts.push(`${base?.stale_clients ?? 0} sem atualizar`, `${count} ${count === 1 ? "vence" : "vencem"} em 30 dias`);
  return { value: primary ? fmtWire(primary) : DASH, support: parts.join(" · ") };
}
