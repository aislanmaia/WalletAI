// api/transfers.ts
import apiClient from './client';
import { toCurrency, toFiniteNumber } from './money';
import type { Money } from './portfolioTypes';
import type { CreateTransferRequest, Quotation, RawTransfer, Transfer } from './types';

/**
 * `investment_effect` de `POST /v1/transfers` (B9; servidor R-D2..R-D4): a instituição da carteira antes e depois da
 * transferência. `null` entre contas comuns e quando o servidor não conseguiu ler o efeito (a transferência foi criada
 * do mesmo jeito). Dinheiro fica na forma do fio (`{amount, currency}`); `idle_cash_*` é `null` em instituição ainda não
 * declarada (não há balde). Só vem no POST.
 */
export interface TransferInvestmentEffect {
  account_id: string;
  name: string;
  value_before: Money;
  value_after: Money;
  value_status: 'checked' | 'estimated';
  idle_cash_before: Money | null;
  idle_cash_after: Money | null;
  source_account: { account_id: string; balance_before: Money; balance_after: Money };
}

/** A transferência gravada, com o efeito sobre a carteira (só o POST traz). */
export type CreatedTransfer = Transfer & { investment_effect: TransferInvestmentEffect | null };

/** Resposta crua do POST: a transferência + `investment_effect`. */
type RawCreatedTransfer = RawTransfer & { investment_effect?: TransferInvestmentEffect | null };

/**
 * Este módulo devolvia `response.data` cru. Os valores agora chegam na forma
 * canônica `{amount, currency}` (fincla-api#140), e o extrato SOMA transferências:
 * `0 + {…}` em JavaScript vira a string `"0[object Object]"`, sem erro nenhum.
 *
 * As moedas são extraídas dos próprios valores, porque entre moedas diferentes as
 * duas pontas têm unidades distintas e mostrar as duas com o mesmo símbolo é o
 * erro que este ticket inteiro existe para eliminar.
 */
const normalizeTransfer = (raw: RawTransfer): Transfer => ({
  ...raw,
  amount: toFiniteNumber(raw?.amount),
  to_amount: toFiniteNumber(raw?.to_amount),
  from_currency: toCurrency(raw?.amount) ?? 'BRL',
  to_currency: toCurrency(raw?.to_amount) ?? 'BRL',
});

/** Cria uma transferência entre contas próprias da org. */
export const createTransfer = async (
  organizationId: string,
  body: CreateTransferRequest,
): Promise<CreatedTransfer> => {
  const response = await apiClient.post<RawCreatedTransfer>('/transfers', body, {
    params: { organization_id: organizationId },
  });
  // O efeito vem do servidor e passa intacto: o dinheiro dele NÃO é convertido em número (a tela mostra antes → depois
  // como o servidor disse, R-TR2). Ausente é `null`, nunca um efeito inventado.
  return { ...normalizeTransfer(response.data), investment_effect: response.data?.investment_effect ?? null };
};

/** Lista transferências da org (opcionalmente filtradas por conta). */
export const listTransfers = async (
  organizationId: string,
  accountId?: string,
): Promise<Transfer[]> => {
  const response = await apiClient.get<RawTransfer[]>('/transfers', {
    params: { organization_id: organizationId, account_id: accountId },
  });
  return Array.isArray(response.data) ? response.data.map(normalizeTransfer) : [];
};

/** Remove uma transferência. */
export const deleteTransfer = async (
  transferId: string,
  organizationId: string,
): Promise<void> => {
  await apiClient.delete(`/transfers/${transferId}`, {
    params: { organization_id: organizationId },
  });
};

/**
 * A taxa do par, para PRÉ-PREENCHER o valor de destino na tela.
 *
 * Só sugere. O que vai para o backend é o que o usuário confirmar — o banco cobra
 * spread e IOF, e a taxa de mercado não é o que caiu na conta. Mostre sempre a
 * `quoted_on` junto: uma taxa de sexta apresentada como de hoje é um número
 * inventado.
 */
export const getQuotation = async (
  organizationId: string,
  base: string,
  quote: string,
): Promise<Quotation> => {
  const response = await apiClient.get<Quotation>(`/quotations/${base}/${quote}`, {
    params: { organization_id: organizationId },
  });
  return response.data;
};
