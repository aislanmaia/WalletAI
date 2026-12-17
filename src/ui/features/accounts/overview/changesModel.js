/**
 * "O que mudou" (B3 §3: R-MC4–R-MC7), regras puras sobre E21 `changes`. A seleção olha os dois grupos juntos e mostra cada
 * um agrupado; a barra é proporcional ao maior |valor| entre as linhas visíveis. Nenhuma conta de dinheiro: só ordem e razão
 * de tamanho (que não é dinheiro mostrado).
 */
import { amountOf, fmtDate, fmtMoney, monthName, signOf } from "../../portfolio/model/portfolioFormat.js";

const abs = (money) => Math.abs(Number(amountOf(money) ?? 0));
const byBigThenName = (a, b) => b.size - a.size || a.name.localeCompare(b.name, "pt-BR");
const round1 = (n) => Math.round(n * 10) / 10;

/**
 * R-MC4/R-MC5/R-MC6: as linhas que aparecem. `limit` = 5 no computador, 3 no celular; `expanded` mostra todas ("Ver todas").
 * Escolhe os N maiores |valor| juntando os dois grupos (empate: nome A→Z) e devolve cada grupo, maior primeiro.
 * `widthPct` = |valor| ÷ maior |valor| visível (uma casa; 100 = a maior); `side` = onde a barra cresce.
 * `showAll` = há mais linhas com mudança que o limite (botão "Ver todas ({total})", `total` = `changed_count`).
 */
export function selectChanges(changes, { limit = 5, expanded = false } = {}) {
  const rows = [
    ...(changes?.cash?.items ?? []).map((i) => ({ group: "cash", id: i.account_id, name: i.name, money: i.amount })),
    ...(changes?.investments?.items ?? []).map((i) => ({ group: "investments", id: i.account_id, name: i.name, money: i.gain })),
  ]
    .filter((r) => (signOf(r.money) ?? 0) !== 0)
    .map((r) => ({ ...r, size: abs(r.money) }));
  const ranked = [...rows].sort(byBigThenName);
  const visible = expanded ? ranked : ranked.slice(0, limit);
  const biggest = Math.max(0, ...visible.map((r) => r.size));
  const shape = (r) => ({ id: r.id, name: r.name, money: r.money, side: signOf(r.money) < 0 ? "down" : "up", widthPct: biggest ? round1((r.size / biggest) * 100) : 0 });
  const total = changes?.changed_count ?? rows.length;
  return {
    cash: visible.filter((r) => r.group === "cash").map(shape),
    investments: visible.filter((r) => r.group === "investments").map(shape),
    cashMonth: changes?.cash?.month ?? null,
    investmentsMonth: changes?.investments?.month ?? null,
    total,
    hiddenCount: Math.max(0, rows.length - visible.length),
    showAll: total > limit,
  };
}

/** Q-B3-7: o motivo curto da linha "Sem dados para calcular": "novembro não conferido" / "novembro sem resposta"; outros códigos, nenhum. */
export function reasonShort(reason) {
  const month = monthName(reason?.params?.month);
  if (!month) return null;
  if (reason.code === "NOT_CHECKED_IN_MONTH") return `${month} não conferido`;
  if (reason.code === "FLOW_ANSWER_MISSING") return `${month} sem resposta`;
  return null;
}

/**
 * R-MC7: as linhas quietas do fim do painel, cada uma só se tiver item. `stable` e `no_data` vêm de E21; a conta de dinheiro
 * sem variação (R-MC3 `null`) entra em "Sem dados para calcular" com o nome. "Colocado por você" usa o nome curto da
 * instituição, sem artigo (O5).
 */
export function quietLines(changes, { cashAccounts = [], institutions = [], today = null } = {}) {
  const lines = [];
  const stable = (changes?.stable ?? []).map((s) => s.name);
  if (stable.length) lines.push({ kind: "stable", label: "Sem mudança:", text: stable.join(", ") });

  const noData = (changes?.no_data ?? []).map((n) => {
    const why = reasonShort(n.reason);
    return why ? `${n.name} · ${why}` : n.name;
  });
  const listed = new Set((changes?.no_data ?? []).map((n) => n.account_id));
  const stableIds = new Set((changes?.stable ?? []).map((s) => s.account_id));
  for (const account of cashAccounts) {
    if (!account.stable && !account.change && !listed.has(account.account_id) && !stableIds.has(account.account_id)) noData.push(account.name);
  }
  if (noData.length) lines.push({ kind: "no_data", label: "Sem dados para calcular:", text: noData.join("; ") });

  const byId = Object.fromEntries(institutions.map((i) => [i.account_id, i]));
  const placed = (changes?.new_money_not_yield ?? []).map((n) => {
    const inst = byId[n.account_id];
    const where = inst?.short_name ?? n.name;
    const many = (inst?.pending_new_money?.items?.length ?? 0) > 1;
    return `${fmtMoney(n.amount)} em ${where}, ${many ? "desde" : "em"} ${fmtDate(n.since, today)}`;
  });
  if (placed.length) lines.push({ kind: "new_money", label: "Colocado por você:", text: `${placed.join("; ")} · fica fora do que rendeu.` });
  return lines;
}
