import { getTransactionDebtLinkOptions } from "../../../../../api/debts";
import { useKeyedResource } from "../../../cards/model/hooks/requestKey.js";
import { debtRequestKey } from "../debtFormat.js";

/**
 * K4 E33: as dívidas para onde esta transação pode ir (só data e valor). A chave leva a organização e a transação: resposta
 * atrasada de outra organização ou de outra transação nunca chega à tela. `{ status, data: { items, reason }, retry }`.
 */
export function useTransactionDebtLinkOptions({ organizationId, transactionId, enabled = true }) {
  return useKeyedResource({
    key: transactionId != null && enabled ? debtRequestKey("tx-link-options", organizationId, String(transactionId)) : null,
    load: () => getTransactionDebtLinkOptions(organizationId, transactionId),
    enabled,
  });
}
