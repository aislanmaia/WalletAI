import { toFiniteNumber } from "../../../api/money";
import { fmtValorDaLinha } from "./shared/transactionFormat.js";
import { mergeTransferRows } from "./transferRows.js";

/**
 * Movimentações de dívida como linhas da lista de Transações (SPEC-telas B7, R-TX5, TX13–TX15, TX18).
 *
 * Molde de `transferRows.js`: a movimentação não é uma transação (sem editar, excluir, liquidar nem selecionar), fica
 * FORA de Receitas e do Resultado e entra na lista por data. Diferente da transferência, vale com ou sem conta filtrada
 * e só existe quando `summary.debt_movements ≠ null` — quem decide isso é a página.
 */

const ymdOf = (value) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ""));
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
};

/** R-TX7: o selo de uma parcela. “Financiamento do carro · 13/48”; sem total, “· 11ª”; sem vínculo ou custo, sem selo. */
export function debtBadgeLabel(link) {
  if (!link || link.role === "movement_cost") return null;
  const name = link.debt_name;
  // K7: a parte descontada do desconto em folha (receita ligada à parcela): “Desconto em folha · {dívida}”.
  if (link.role === "payroll_offset") return name ? `Desconto em folha · ${name}` : null;
  const n = link.installment_number;
  if (!name || n == null) return null;
  return link.installments_total != null ? `${name} · ${n}/${link.installments_total}` : `${name} · ${n}ª`;
}

/** TX13: movimentação de quitação → “{nome} · quitada”; as demais levam só o nome da dívida (a SPEC não escreve outro texto). */
export function movementBadgeLabel(movement) {
  const name = movement?.debt?.name;
  if (!name) return null;
  return movement.kind === "settlement" ? `${name} · quitada` : name;
}

/** TX17: o emoji da categoria da dívida — imóvel 🏠, veículo 🚗, o resto 🏦. */
export function debtMovementIcon(productType) {
  if (productType === "mortgage") return "🏠";
  if (productType === "vehicle_loan") return "🚗";
  return "🏦";
}

/**
 * Quitação do cheque especial: não há “abateu a dívida” nem juros. `amount` é o valor pago e `cost_amount` o excedente sobre o
 * saldo calculado (0,00 no pagamento exato). `null` fora desse caso ou sem valor pago legível.
 */
export function overdraftSettlement(movement) {
  if (movement?.kind !== "settlement" || movement.debt?.product_type !== "overdraft") return null;
  const paid = toFiniteNumber(movement.amount);
  if (paid == null) return null;
  const cost = toFiniteNumber(movement.cost_amount);
  const excess = cost != null && cost > 0 ? cost : 0;
  return { settled: Math.round((paid - excess) * 100) / 100, excess };
}

/**
 * TX15: “R$ 49.403,17 abateu a dívida · R$ 606,83 juros (gasto)”. Só a quitação, e só no computador (quem chama decide).
 * Sem custo informado, só a primeira metade: ausência não vira “R$ 0,00”.
 */
export function settlementSplitLine(movement) {
  if (movement?.kind !== "settlement") return null;
  const od = overdraftSettlement(movement);
  if (od) {
    const cur = movement.amount.currency;
    const first = `Quitou o saldo ${fmtValorDaLinha(od.settled, cur)}`;
    return od.excess > 0 ? `${first} · ${fmtValorDaLinha(od.excess, cur)} além do saldo calculado` : first;
  }
  const principal = toFiniteNumber(movement.principal_amount);
  if (principal == null) return null;
  // Zero conhecido não precisa de linha: “R$ 0,00 juros (gasto)” só confunde.
  const cost = toFiniteNumber(movement.cost_amount) > 0 ? toFiniteNumber(movement.cost_amount) : null;
  const first = `${fmtValorDaLinha(principal, movement.principal_amount.currency)} abateu a dívida`;
  return cost == null ? first : `${first} · ${fmtValorDaLinha(cost, movement.cost_amount.currency)} juros (gasto)`;
}

/**
 * Movimentações (E24) → linhas da lista. TX22: sem conta, a movimentação não mexeu em conta nenhuma e não aparece.
 *
 * @param {Array<import("../../../api/debtsTypes").DebtMovement>} movements
 * @param {{ dateStart?: string, dateEnd?: string }} range  limites do período (YYYY-MM-DD, inclusivos)
 */
export function debtMovementsToRows(movements, { dateStart, dateEnd } = {}) {
  const rows = [];
  for (const m of Array.isArray(movements) ? movements : []) {
    if (!m || m.reversed || !m.account) continue;
    const ymd = ymdOf(m.occurred_on);
    if (!ymd) continue;
    if (dateStart && ymd < dateStart) continue;
    if (dateEnd && ymd > dateEnd) continue;
    const val = toFiniteNumber(m.signed_amount);
    if (val == null) continue;
    const [y, mo, d] = ymd.split("-");
    rows.push({
      id: `debt-movement:${m.id}`,
      kind: "debtMovement",
      movement: m,
      movementKind: m.label,
      debtBadge: movementBadgeLabel(m),
      debtId: m.debt?.id ?? null,
      desc: m.description,
      cat: m.label,
      type: "debt_movement",
      val,
      currency: m.signed_amount?.currency ?? null,
      date: `${d}/${mo}/${y}`,
      listDateYmd: ymd,
      method: "",
      accountLabel: m.account.name,
      icon: debtMovementIcon(m.debt?.product_type),
      tags: [],
      detailTagIds: [],
      rec: false,
      settled: true,
      settleable: false,
      status: "confirmado",
      accountId: String(m.account.id),
    });
  }
  return rows;
}

/** Intercala as movimentações nas linhas da página, por data, com a mesma janela das transferências (lista paginada). */
export function mergeDebtMovementRows(rows, movementRows, options = {}) {
  return mergeTransferRows(rows, movementRows, options);
}

/**
 * Pedidos do E24 para o período e as contas do filtro. `null` quando não dá para perguntar: sem organização, ou sem as
 * DUAS datas do período (o E24 exige o intervalo inteiro). O E24 recebe UMA conta, então com várias há um pedido por
 * conta (a movimentação tem uma conta só). `key` identifica o pedido para descartar respostas atrasadas de outro filtro.
 */
export function debtMovementsRequest(organizationId, range, accountIds = []) {
  const dateStart = range?.date_start;
  const dateEnd = range?.date_end;
  if (!organizationId || !dateStart || !dateEnd) return null;
  const query = { dateStart, dateEnd };
  return {
    key: JSON.stringify([organizationId, dateStart, dateEnd, accountIds]),
    queries: accountIds.length ? accountIds.map((accountId) => ({ ...query, accountId })) : [query],
  };
}
