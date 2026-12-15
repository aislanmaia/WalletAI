import { useEffect, useState } from "react";

import { listDisbursementCandidates } from "../../../../../api/debts";
import { useKeyedResource } from "../../../cards/model/hooks/requestKey.js";
import { debtRequestKey } from "../debtFormat.js";

export const CANDIDATES_DEBOUNCE_MS = 300;

/**
 * E32: entradas já lançadas que podem ser o dinheiro do empréstimo (só data e valor). Pede quando valor, data e moeda
 * existem, com espera (`debounce`) para não pedir a cada tecla. A chave leva a organização: resposta atrasada de outra
 * organização nunca chega à tela. `{ status, data: { items, account_anchors }, retry }` como os demais hooks de leitura.
 */
export function useDisbursementCandidates({ organizationId, amount, date, currency, enabled = true, debounceMs = CANDIDATES_DEBOUNCE_MS }) {
  const wanted = amount && date && currency ? { amount, date, currency } : null;
  const wantedKey = wanted ? `${amount}|${date}|${currency}` : null;
  const [settled, setSettled] = useState(wanted);
  useEffect(() => {
    if (!wanted) { setSettled(null); return undefined; }
    const timer = setTimeout(() => setSettled(wanted), debounceMs);
    return () => clearTimeout(timer);
    // `wanted` é refeito a cada render; a chave de texto é o que muda de verdade.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedKey, debounceMs]);
  const query = settled && wantedKey === `${settled.amount}|${settled.date}|${settled.currency}` ? settled : null;
  return useKeyedResource({
    key: query && enabled ? debtRequestKey("disbursement-candidates", organizationId, query.amount, query.date, query.currency) : null,
    load: () => listDisbursementCandidates(organizationId, query),
    enabled,
  });
}
