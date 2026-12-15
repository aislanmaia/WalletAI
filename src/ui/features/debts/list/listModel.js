/**
 * Regras puras da Lista de dívidas (SPEC-telas B1 R-L1–R-L13, B2 R-V1–R-V4). Os números vêm do BE (`totals`, `groups`,
 * `card_commitments`); aqui só se escolhe o texto. Ausência é “—” e nunca zero (R-G1).
 */
import { ABSENT, fmtDate, fmtDayMonth, fmtMoney, fmtRate, isCalculationUnavailable, remainingTotalText } from "../model/debtFormat.js";
import { familyLabel } from "../model/debtFamilies.js";
import { isDeclaredOutsideBrazil } from "../model/revolvingModel.js";

export const SORT_FAMILY = "family";
export const SORT_RATE = "rate_desc";
const SORT_STORAGE_KEY = "fincla.debts.listSort";

/** Ordem guardada por pessoa neste aparelho (`localStorage`, com try/catch). Valor inválido → por tipo. */
export function readSortPreference(storage = typeof window !== "undefined" ? window.localStorage : null) {
  try {
    const value = storage?.getItem(SORT_STORAGE_KEY);
    return value === SORT_RATE ? SORT_RATE : SORT_FAMILY;
  } catch {
    return SORT_FAMILY;
  }
}
export function writeSortPreference(sort, storage = typeof window !== "undefined" ? window.localStorage : null) {
  try { storage?.setItem(SORT_STORAGE_KEY, sort); } catch { /* sem armazenamento: vale só nesta visita */ }
}

// ---------------------------------------------------------------- dinheiro agregado (R-L1, R-L13)

/** Valor de um `AggregatedMoney`: o total na moeda-alvo; `null` (parte desconhecida ou sem cotação) → “—”. */
export const aggregateText = (aggregate) => (aggregate?.total ? fmtMoney(aggregate.total) : ABSENT);

/** L45: duas moedas sem cotação — “R$ 366.783,88 + US$ 4.200,00”; `null` quando não há quebra a mostrar. */
export function currencyBreakdown(aggregate) {
  const list = aggregate?.by_currency ?? [];
  if (aggregate?.total || list.length < 2) return null;
  return list.map((m) => fmtMoney(m)).join(" + ");
}

/** Há duas moedas e o BE não converteu (estado “sem cotação”). */
export const isUnconverted = (aggregate) => !aggregate?.total && (aggregate?.by_currency?.length ?? 0) >= 2;

// ---------------------------------------------------------------- textos de contagem (R-L3, R-L9, R-L10)

const plural = (n, one, many) => (n === 1 ? one : many);

/** R-L9: “3 dívidas ativas · cartões à parte, só leitura”; sem cartões, sem o complemento. */
export function activeCountText(count, hasCards) {
  const base = `${count} ${plural(count, "dívida ativa", "dívidas ativas")}`;
  return hasCards ? `${base} · cartões à parte, só leitura` : base;
}

/** Cabeçalho do grupo: “1 dívida” / “2 dívidas”. */
export const groupCountText = (count) => `${count} ${plural(count, "dívida", "dívidas")}`;

/** R-L3 + L11/L42: partes do “dezembro · 1 paga · 2 a pagar” (“1 paga · 1 atrasada · 1 a pagar”). `null` = sem parcela no mês. */
export function monthCountParts(counts, monthName) {
  const { paid = 0, due = 0, overdue = 0, to_confirm: toConfirm = 0 } = counts ?? {};
  if (paid + due + overdue + toConfirm === 0) return { lead: `${monthName} · nenhuma parcela`, parts: [] };
  const parts = [];
  if (paid) parts.push({ key: "paid", text: `${paid} ${plural(paid, "paga", "pagas")}` });
  if (overdue) parts.push({ key: "overdue", text: `${overdue} ${plural(overdue, "atrasada", "atrasadas")}` });
  if (toConfirm) parts.push({ key: "to_confirm", text: `${toConfirm} a confirmar` });
  if (due) parts.push({ key: "due", text: `${due} a pagar` });
  return { lead: monthName, parts };
}

/** R-L10: texto da faixa de atraso; 1 → “1 parcela atrasada · {dívida} · R$ x venceu em dd/mm”. */
export function overdueStripText(overdue) {
  if (!overdue || !overdue.count) return null;
  const items = overdue.items ?? [];
  if (overdue.count === 1 && items[0]) {
    return `1 parcela atrasada · ${items[0].debt_name} · ${fmtMoney(items[0].amount)} venceu em ${fmtDayMonth(items[0].due_date)}`;
  }
  const oldest = [...items].sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))[0];
  return `${overdue.count} parcelas atrasadas · ${aggregateText(overdue.amount)}${oldest ? ` · a mais antiga venceu em ${fmtDayMonth(oldest.due_date)}` : ""}`;
}

// ---------------------------------------------------------------- juros que ainda vão correr (R-L4)

const joinNames = (names) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`);

/** Apoio de L15: “no carro e no apartamento, até a última parcela”; 3 ou mais → “em {n} dívidas, até a última parcela”. */
export function interestSupportText(items) {
  const calculated = (items ?? []).filter((i) => i.future_interest && i.calculation?.status !== "unavailable");
  if (calculated.length === 0) return null;
  if (calculated.length >= 3) return `em ${calculated.length} dívidas, até a última parcela`;
  return `no ${joinNames(calculated.map((i) => shortName(i.name)))}, até a última parcela`;
}

/** Nome curto para a frase: “Financiamento do carro” → “carro”, “Apartamento” → “apartamento”. */
export function shortName(name) {
  const text = String(name ?? "").trim();
  const m = /^Financiamento d[oa]s? (.+)$/i.exec(text);
  return (m ? m[1] : text).toLowerCase();
}

/** Cheque especial calculado: o BE o põe sempre em `future_interest_excluded` (sem prazo, sem juros futuros), mas ele TEM taxa. */
const isCalculatedRevolving = (item) => item?.amortization === "revolving";

/** Frase de L15 para o cheque especial: ele conta no “quanto deve”, não nos juros a correr. `null` sem cheque especial calculado. */
export function revolvingInterestNote(items) {
  return (items ?? []).some(isCalculatedRevolving) ? "O cheque especial não entra: não tem prazo, os juros correm todo mês." : null;
}

/**
 * Aviso “{n} dívida(s) sem taxa informada não entra(m) nesta conta · {nome} ›”; `null` sem exclusões.
 * Com `items`, o cheque especial calculado sai da conta do aviso: ele não está “sem taxa”, só não tem juros futuros a somar.
 */
export function excludedWarning(totals, items = null) {
  const revolving = new Set((items ?? []).filter(isCalculatedRevolving).map((i) => i.id));
  const byId = new Map((items ?? []).map((i) => [i.id, i]));
  // “Completar taxa” só aponta para dívida em que a taxa destrava o cálculo: cheque especial declarado fora do Brasil fica de fora
  // do atalho (a lista não traz `jurisdiction`; aqui vale a moeda, ver `isOutsideBrazil`).
  const excluded = (totals?.future_interest_excluded ?? []).filter((e) => !revolving.has(e.debt_id));
  const offerable = excluded.filter((e) => !isDeclaredOutsideBrazil(byId.get(e.debt_id)));
  const dropped = (totals?.future_interest_excluded ?? []).length - excluded.length;
  const count = (totals?.future_interest_excluded_count ?? (totals?.future_interest_excluded ?? []).length) - dropped;
  if (!count) return null;
  const lead = `${count} ${plural(count, "dívida sem taxa informada não entra", "dívidas sem taxa informada não entram")} nesta conta`;
  return { count, lead, first: offerable[0] ?? null };
}

// ---------------------------------------------------------------- linha de dívida (R-L7, R-L8)

const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0] ?? "";

/** R-L7: meta da linha. consultor > rápido > SAC > só o credor; “conta indisponível” vem no lugar (R-G18). */
export function rowMeta(item) {
  const lender = item.counterparty_name ? String(item.counterparty_name).trim() : null;
  if (isCalculationUnavailable(item)) return { text: [lender, "conta indisponível"].filter(Boolean).join(" · "), tone: "unavailable" };
  const parts = [lender];
  if (item.created_by?.role === "consultant") parts.push(`cadastrada por ${firstName(item.created_by.name)} · consultoria`);
  else if (item.entry_mode === "quick") parts.push("cadastro rápido");
  else if (item.amortization === "sac") parts.push("SAC, parcela caindo");
  return { text: parts.filter(Boolean).join(" · "), tone: "plain" };
}

/** R-L8: “33/240 · faltam 207”; sem `total` (rápido sem o total do contrato) só “faltam {remaining}”. */
export function progressText(installments) {
  if (!installments) return ABSENT;
  const { paid, total, remaining } = installments;
  return total == null ? `faltam ${remaining}` : `${paid}/${total} · faltam ${remaining}`;
}

/** Progresso da linha: cheque especial não tem parcelas (“sem parcelas”, nunca “faltam 0”). */
export const itemProgressText = (item) => (item.product_type === "overdraft" ? "sem parcelas" : progressText(item.installments));

/** Taxa da coluna: “1,79% a.m.”; taxa estimada aceita leva “≈” (R-G5); sem taxa → `null` (a tela põe “sem taxa”). */
export function rateText(item) {
  if (!item.rate) return null;
  const text = fmtRate(item.rate);
  return item.rate_source === "implied_rate" ? `≈ ${text}` : text;
}

/** Taxa anual da fila (“23,73% a.a.”); `null` sem taxa. */
export const annualRateText = (item) => (item.rate_annual ? fmtRate(item.rate_annual) : null);

/** Total a pagar da linha: o do BE, ou “{n} × R$ {parcela}” (oferta pendente / conta indisponível). */
export const rowTotalText = (item) => remainingTotalText(item);

/** Próximo vencimento “20/12”; sem parcela futura “—”. */
export const nextDueText = (item) => (item.next_installment ? fmtDayMonth(item.next_installment.due_date) : ABSENT);

/** “atrasada desde 10/12” (L43). */
export const overdueSinceText = (item) => (item.overdue ? `atrasada desde ${fmtDayMonth(item.overdue.since)}` : null);

// ---------------------------------------------------------------- grupos (R-L5) e fila (R-L6)

/** Dívidas de um grupo na ordem do BE (`debt_ids`), próximo vencimento mais cedo primeiro, sem vencimento no fim. */
export function groupItems(group, items) {
  const byId = new Map(items.map((i) => [i.id, i]));
  return (group.debt_ids ?? []).map((id) => byId.get(id)).filter(Boolean)
    .sort((a, b) => {
      const da = a.next_installment?.due_date ?? "9999-99-99";
      const db = b.next_installment?.due_date ?? "9999-99-99";
      return da.localeCompare(db);
    });
}

/** A parcela do mês do grupo está paga (L24): há parcela do mês e todas estão pagas. */
export function groupMonthPaid(groupItemsList) {
  const withMonth = groupItemsList.filter((i) => i.this_month);
  return withMonth.length > 0 && withMonth.every((i) => i.this_month.status === "paid");
}

/** Barra por família (R-L2): partes em ordem decrescente de valor; família com 0 não entra; cartões como parte própria. */
export function familyBarParts(groups, cardCommitments, colorOf) {
  const parts = groups.map((g) => ({ key: g.family, label: familyLabel(g.family), amount: g.remaining_total?.total?.amount ?? null, currency: g.remaining_total?.total?.currency ?? null, color: colorOf(g.family) }))
    .filter((p) => p.amount == null || Number(p.amount) > 0);
  if (cardCommitments?.status === "ok" && cardCommitments.total?.total && Number(cardCommitments.total.total.amount) > 0) {
    parts.push({ key: "cards", label: familyLabel("cards"), amount: cardCommitments.total.total.amount, currency: cardCommitments.total.total.currency, color: colorOf("cards") });
  }
  return parts.sort((a, b) => Number(b.amount ?? -1) - Number(a.amount ?? -1));
}

// ---------------------------------------------------------------- vazio (R-V1–R-V4)

/** R-V4: Vazio só quando não há ativa (`totals = null`). */
export const isEmptyList = (list) => Boolean(list) && list.totals == null;

/** R-V1/R-V2: texto do aviso de recorrências, e se todas vieram pela categoria. */
export function recurrenceNotice(candidates) {
  const n = candidates.length;
  if (n === 0) return null;
  const lead = n === 1 ? "Encontramos 1 recorrência que parece parcela." : `Encontramos ${n} recorrências que parecem parcelas.`;
  const ask = n === 1 ? "Quer transformá-la em dívida?" : "Quer transformá-las em dívidas?";
  const allByCategory = candidates.every((c) => (c.reasons ?? []).includes("category"));
  const categoryLine = allByCategory ? (n === 1 ? "Ela está na categoria Financiamentos e dívidas." : `${n === 2 ? "As duas estão" : "Todas estão"} na categoria Financiamentos e dívidas.`) : null;
  const tail = "Virando dívida, a parcela passa a contar uma vez só.";
  return { lead, ask, categoryLine, tail, seeLabel: n === 1 ? "Ver a 1" : `Ver as ${n}` };
}

// ---------------------------------------------------------------- quitadas e arquivadas (R-L11)

/** Link do fim só com quitadas ou arquivadas (P1). */
export const closedLinkText = (counts) => {
  const total = (counts?.settled ?? 0) + (counts?.archived ?? 0);
  return total > 0 ? `Dívidas quitadas e arquivadas (${total}) ›` : null;
};

/** Meta das linhas da gaveta (L47): “Loja Exemplo · quitada em 14/08/2026” / “… arquivada em {data} · não foi paga até o fim no Fincla”. */
export function closedRowMeta(item) {
  const lender = item.counterparty_name ? `${item.counterparty_name} · ` : "";
  if (item.status === "archived") return `${lender}arquivada em ${fmtDate(item.archived_at)} · não foi paga até o fim no Fincla`;
  return `${lender}quitada em ${fmtDate(item.settled_on)}`;
}

const MAX_OVERDUE_CARD_LINES = 2;

/**
 * B3: one sentence per card with a past-due unpaid invoice (oldest due date first), at most two, then "e mais N cartões".
 * Fincla does not record a partial invoice payment, so it warns about what it knows: past due and not marked as paid.
 * `null` when there is nothing to warn about (or the cards block is not `ok`).
 */
export function cardOverdueWarnings(cards) {
  if (cards?.status !== "ok") return null;
  const late = (cards.by_card ?? []).filter((c) => c.overdue_invoice)
    // Oldest due date first; same day → by card name, then id, so the two shown never swap between reloads.
    .sort((a, b) => String(a.overdue_invoice.due_date).localeCompare(String(b.overdue_invoice.due_date))
      || String(a.card_name ?? "").localeCompare(String(b.card_name ?? ""), "pt-BR")
      || Number(a.card_id) - Number(b.card_id));
  if (late.length === 0) return null;
  const lines = late.slice(0, MAX_OVERDUE_CARD_LINES).map((c) => ({
    key: c.card_id,
    text: `Fatura do ${c.card_name} venceu em ${fmtDayMonth(c.overdue_invoice.due_date)} e não está marcada como paga. Se pagou só uma parte, o resto vira rotativo, com juros altos.`,
  }));
  const more = late.length - lines.length;
  return { lines, moreText: more > 0 ? `e mais ${more} ${more === 1 ? "cartão" : "cartões"}` : null };
}
