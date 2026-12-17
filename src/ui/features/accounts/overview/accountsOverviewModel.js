/**
 * Minhas Contas (B3 §3), regras puras. O servidor entrega todos os números (E21): aqui só se escolhe, se ordena e se monta
 * o texto. Nenhuma soma de dinheiro (R-G2); ausência nunca vira zero (R-G1, R-MC3).
 */
import { ABSENT, amountOf, fmtDate, fmtMoney, fmtRelativeDate, signOf } from "../../portfolio/model/portfolioFormat.js";

const compareAmount = (a, b) => Number(amountOf(b?.balance) ?? Number.NEGATIVE_INFINITY) - Number(amountOf(a?.balance) ?? Number.NEGATIVE_INFINITY);

/**
 * R-MC1/R-MC8: as contas de dinheiro da grade, maior saldo primeiro (ordem estável). A conta fora do saldo disponível (P15)
 * fica na ordem normal com `outside = true`; ela não entra em `available.total` (o servidor já exclui).
 */
export function cashAccountsView(overview) {
  const rows = (overview?.cash_accounts ?? []).map((a, index) => ({
    id: a.account_id,
    name: a.name,
    type: a.type,
    balance: a.balance,
    change: a.change ?? null,
    stable: Boolean(a.stable),
    lastMovementOn: a.last_movement_on ?? null,
    outside: Boolean(a.outside_available),
    index,
  }));
  return rows.sort((a, b) => compareAmount(a, b) || a.index - b.index).map(({ index: _i, ...row }) => row);
}

/**
 * R-MC11: a variação de uma conta de dinheiro, como o servidor disse. `amount` (valor conhecido; zero conhecido é `stable`),
 * `stable` e `missing` (desconhecido: sem selo, a conta vai para "Sem dados para calcular"). Nunca vira zero por falta de dado.
 */
export function cashChange(account) {
  const change = account?.change ?? null;
  if (account?.stable) return { kind: "stable", month: change?.month ?? null };
  if (!change || signOf(change.amount) == null) return { kind: "missing" };
  if (signOf(change.amount) === 0) return { kind: "stable", month: change.month ?? null };
  return { kind: "amount", amount: change.amount, month: change.month ?? null };
}

/**
 * R-MC3: a variação do Saldo disponível (E21 `available.change`), na moeda mostrada. Com duas moedas e sem total (sem
 * cotação), a variação de uma moeda não fala pelo total que não existe: sem selo.
 */
export function availableChange(overview) {
  const change = overview?.available?.change;
  const list = change?.by_currency ?? [];
  if (!change || list.length === 0) return null;
  const known = list.filter((entry) => signOf(entry.amount) != null);
  if (known.length === 0) return null;
  const target = overview.available.total?.consolidation?.target_currency;
  const entry = list.length === 1 ? known[0] : overview.available.total?.total ? known.find((e) => e.currency === target) : null;
  return entry ? { month: change.month, amount: entry.amount } : null;
}

/** R-MC2: o Investido por moeda, a moeda base primeiro e as outras em ordem alfabética de código; nunca consolidado. */
export function investedLines(overview) {
  const base = overview?.invested?.total?.consolidation?.target_currency ?? null;
  return [...(overview?.invested?.by_currency ?? [])].sort((a, b) => {
    if (a.currency === base) return b.currency === base ? 0 : -1;
    if (b.currency === base) return 1;
    return a.currency.localeCompare(b.currency);
  });
}

/**
 * R-MC13/Q-B3-16: o "rendeu" do topo, o MESMO `last_month` da Carteira (E21 `invested.last_month` = E1 `last_month`), um
 * valor por moeda com rendeu conhecido. Nenhuma moeda conhecida (ou sem mês) → `null`: sem selo, e a meta continua.
 */
export function investedRendeu(overview) {
  const last = overview?.invested?.last_month;
  if (!last?.month) return null;
  const parts = (last.by_currency ?? []).filter((c) => signOf(c.gain) != null).map((c) => c.gain);
  return parts.length ? { month: last.month, parts } : null;
}

const FEW = "ainda não conferido";

/**
 * R-MC9 + Q-B3-14: a meta de uma instituição, partes separadas por " · ", nesta ordem: (a) "previdência"; (b) quantidade
 * ("0,0052 BTC"); (c) "conferido em {dd/mm}" (ou "ainda não conferido"); (d) "entrou {valor} em {dd/mm}" — várias entradas:
 * a soma "desde" a primeira; (e) "estimado até você conferir".
 */
export function institutionMeta(institution, today = null) {
  const parts = [];
  if (institution?.kind === "retirement") parts.push("previdência");
  const quantity = institution?.subtitle_hint?.crypto_quantity;
  if (quantity?.quantity) parts.push(`${String(quantity.quantity).replace(".", ",")} ${quantity.unit}`.trim());
  const checkedOn = institution?.last_check?.checked_on;
  parts.push(checkedOn ? `conferido em ${fmtDate(checkedOn, today)}` : FEW);
  const pending = institution?.pending_new_money;
  if (pending && signOf(pending.amount) != null) {
    const amount = fmtMoney(pending.amount);
    const verb = signOf(pending.amount) < 0 ? "saiu" : "entrou";
    const shown = signOf(pending.amount) < 0 ? amount.replace("−", "") : amount;
    const when = (pending.items?.length ?? 0) > 1 ? `desde ${fmtDate(pending.since, today)}` : `em ${fmtDate(pending.since, today)}`;
    parts.push(`${verb} ${shown} ${when}`);
  }
  if (institution?.value_status === "estimated") parts.push("estimado até você conferir");
  return parts.join(" · ");
}

/** MC23/P15: a meta de uma conta de dinheiro: "fora do saldo disponível", ou "atualizado em {dd/mm}" (hoje/ontem). */
export function cashMeta(account, today = null) {
  const outside = account?.outside ?? account?.outside_available;
  if (outside) return "fora do saldo disponível";
  const on = account?.lastMovementOn ?? account?.last_movement_on ?? null;
  if (!on) return null;
  const when = fmtRelativeDate(on, today);
  return when === ABSENT ? null : `atualizado ${when === "hoje" || when === "ontem" ? when : `em ${when}`}`;
}

/** MC18/MC24: "No saldo disponível · 3 contas", "Investido · 5 contas". */
export function availableLabel(group, count) {
  const head = group === "invested" ? "Investido" : "No saldo disponível";
  return `${head} · ${count} ${count === 1 ? "conta" : "contas"}`;
}
