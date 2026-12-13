import { useMemo } from "react";
import { getCurrentCreditCardInvoice, getInvoiceHistory } from "../../../../../api/creditCards";
import { toCents } from "../format.js";
import { toInvoice } from "../invoiceStatus.js";
import { invoiceDates } from "../cardLabels.js";
import { requestKey, useKeyedResource } from "./requestKey.js";

const withCycleDates = (row, card) => {
  if (row.closing_date && row.due_date) return row;
  const { closingDate, dueDate } = invoiceDates(card, { year: row.year, month: row.month });
  return { ...row, closing_date: row.closing_date ?? closingDate, due_date: row.due_date ?? dueDate };
};

/**
 * Faturas passadas do cartão (`invoices/history`, `months` ≤ 24). Cada linha vem normalizada (`toInvoice`) e leva os campos
 * extras que as telas leem: `invoiceId` (mês sem fatura = `null`: não vira linha nem R$ 0,00), `recurringChargesCents` (BE-5:
 * `null` = não sei, nunca 0), `reconciled` e `paidAccountId` (BE-7: opcionais, `undefined` até o backend trazer).
 * Só as faturas que existem entram em `invoices`; `rows` guarda a resposta crua na ordem do servidor.
 *
 * A FATURA ATUAL TEM UMA FONTE SÓ (mesma da tela inicial): `invoices/current`. O histórico do backend termina no mês corrente, então
 * depois do fechamento a aberta é a do mês seguinte e ele não a traz. Por isso `invoices` junta a atual (se o mês dela ainda não está
 * no histórico) e a moldura, o Extrato, o aviso do arquivar, "Ver todas as faturas" e o painel da compra leem a mesma lista.
 * `withCurrent: false` (só quem lê `rows`, como Compromissos) não faz o pedido extra. Falha em qualquer dos dois = `error`, nunca lista sem a aberta.
 */
export function useInvoiceHistory({ organizationId, card, months = 6, includeCategorySeries = false, includeCommitments = false, withCurrent = true, today, enabled = true }) {
  const cardId = card?.id ?? null;
  const safeMonths = Math.min(Math.max(1, months), 24);
  const resource = useKeyedResource({
    key: organizationId && cardId != null && enabled && today ? requestKey("history", organizationId, cardId, safeMonths, includeCategorySeries, includeCommitments, withCurrent) : null,
    load: async () => {
      const [history, current] = await Promise.all([
        getInvoiceHistory(cardId, organizationId, safeMonths, includeCategorySeries, includeCommitments),
        withCurrent ? getCurrentCreditCardInvoice(cardId, organizationId, { emptyAsNull: true }) : Promise.resolve(null),
      ]);
      return { history, current };
    },
  });
  const view = useMemo(() => {
    if (resource.status !== "ready") return null;
    const rows = resource.data?.history?.monthly_data ?? [];
    const current = resource.data?.current ?? null;
    const fromHistory = rows
        .filter((r) => r.invoice_id != null)
        .map((r) => ({
          // O backend grava "open" até pagar: o fechamento sai do ciclo do cartão (entre fechamento e vencimento = fechada).
          ...toInvoice(withCycleDates(r, card), card?.currency ?? null, { today }),
          invoiceId: r.invoice_id,
          recurringChargesCents: toCents(r.recurring_charges_amount),
          reconciled: r.reconciled,
          paidAccountId: r.paid_account_id,
          lastReconciliation: r.last_reconciliation,
        }));
    let invoices = fromHistory;
    if (current) {
      const ref = toInvoice(current, card?.currency ?? null); // `month` vem "AAAA-MM" na fatura avulsa: só para achar ano e mês
      const open = {
        ...toInvoice(withCycleDates({ ...current, year: ref.year, month: ref.month }, card), card?.currency ?? null, { today }),
        invoiceId: current.invoice_id ?? null,
        recurringChargesCents: null, // o detalhe da fatura não traz as recorrências: "não sei", nunca 0
        reconciled: current.reconciled,
        paidAccountId: current.paid_account_id,
        lastReconciliation: current.last_reconciliation,
      };
      if (open.year != null && open.month != null && !fromHistory.some((i) => i.year === open.year && i.month === open.month)) invoices = [...fromHistory, open];
    }
    return { rows, invoices, isEmpty: invoices.length === 0 };
  }, [resource.status, resource.data, card?.currency, card?.closing_day, card?.due_day, card?.cycle_rules, today]);
  // F-H2: sem o hoje da organização a situação das faturas não é derivada: Carregando (nunca o dia do aparelho).
  const waitingToday = Boolean(organizationId && cardId != null && enabled && !today);
  return { ...resource, ...(waitingToday ? { status: "loading" } : {}), ...(view ?? { rows: [], invoices: [], isEmpty: false }) };
}
