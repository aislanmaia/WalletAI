import { useCallback, useState } from "react";
import { transactionsNavOpts } from "./overviewAlertsView.js";

/**
 * Executa a ação da frase do estado (a que fica ao lado da frase no computador e dentro do
 * card no celular). Só a fatura mexe no servidor; as demais navegam ou abrem o lançamento.
 */
export function useOverviewAction(vm) {
  const { organizationId, onNav, onNewTx, invoices, dueInvoice, refetch, reloadAccounts, appliedRange, todayYmd, signals } = vm;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const run = useCallback(
    async (action) => {
      if (!action || pending) return;
      setError("");
      switch (action.kind) {
        case "register-income":
          onNewTx?.({ tipo: "receita" });
          return;
        case "view-invoice":
          onNav("cards");
          return;
        case "view-category":
          // O MESMO link do aviso do orçamento: a categoria por id e o mês inteiro do orçamento (o total da
          // lista fecha com o "já usou 92%"). O nome não serve de filtro: pode não bater com o catálogo.
          onNav("transactions", transactionsNavOpts(signals?.alertsResponse ?? { period_start: `${todayYmd.slice(0, 8)}01`, period_end: todayYmd }, action.categoryTagId ?? action.categoryName));
          return;
        case "see-where-it-went":
          onNav("transactions", { txFrom: appliedRange.start, txTo: appliedRange.end });
          return;
        case "see-income":
          onNav("transactions", { txFrom: todayYmd, txTo: todayYmd });
          return;
        case "mark-invoice-paid": {
          const due = dueInvoice;
          if (!due?.entry || !invoices) return;
          setPending(true);
          try {
            // A mesma leitura do card e dos avisos: pagar aqui atualiza os três.
            if (await invoices.markPaid(due.entry, { reportError: false, announce: true })) {
              refetch();
              // Pagar a fatura mexe no saldo das contas: sem isto o card seguiria com o número de antes.
              reloadAccounts?.();
            } else {
              setError("Não foi possível marcar a fatura como paga. Tente de novo.");
            }
          } finally {
            setPending(false);
          }
          return;
        }
        default:
      }
    },
    [pending, onNav, onNewTx, invoices, dueInvoice, refetch, reloadAccounts, appliedRange, todayYmd, organizationId, signals],
  );

  return { run, pending, error };
}
