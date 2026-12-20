// api/incomeConversions.ts
/**
 * E20 `/v1/investments/income-conversions` (SPEC-servidor §4.4; B7 §4): uma Receita antiga que o servidor marca como provável
 * rendimento (`investment_yield` no item de `GET /v1/transactions`, R-V9) vira rendimento da instituição, por decisão da pessoa.
 *
 * O dinheiro fica na forma do fio (`{amount, currency}`). Ausência é `null` e nunca zero (R-G1): `institution_month_gain`
 * e `institution_value`. Nada aqui soma nem converte; a tela só lê o que o servidor entrega (R-CV2, R-CV6).
 * Erros: 409 `NOT_A_YIELD_CANDIDATE` (oferta já decidida, no preview e na decisão), 404 `TRANSACTION_NOT_FOUND`,
 * 404 `REVIEW_NOT_FOUND`, 403. A fixture é `__fixtures__/investments/income_conversion_preview.json`.
 */
import apiClient from './client';

export interface WireMoney {
  amount: string;
  currency: string;
}

/** Quem converteu; `null` = a própria pessoa (sem nome). Do conector, a tela nunca mostra nome (`name` pode vir). */
export type YieldAuthorLabel =
  | { kind: 'consultant'; name: string | null }
  | { kind: 'connector'; name?: string | null; consultant?: boolean };

/** `investment_yield` de um item de Transações (R-V9). `candidate` não traz `review_id`. */
export interface InvestmentYield {
  status: 'candidate' | 'converted';
  review_id: string | null;
  institution_name: string;
  author_label: YieldAuthorLabel | null;
}

/** E20a. `income_month` é "YYYY-MM": o mês de competência da Receita (o "Receitas de outubro" que ela deixa). */
export interface IncomeConversionPreview {
  transaction_id: number;
  account_id: string;
  institution_name: string;
  amount: WireMoney;
  income_month: string;
  income_before: WireMoney;
  income_after: WireMoney;
  institution_month_gain: WireMoney | null;
  institution_month_gain_reason: { code: string; params: Record<string, unknown> } | null;
  institution_value: WireMoney | null;
}

export type ConversionDecision = 'convert' | 'keep';

/**
 * O `undo` do §4.1. No E20 o servidor só devolve `POST` + o caminho fixo do E20c (`_undo` no router), sem corpo: por isso o tipo
 * é estreito e a tela chama `undoIncomeConversion` pelo `review_id` (rota documentada no FRONTEND_API_GUIDE), não reenvia este objeto.
 */
export interface IncomeConversionDecided {
  review_id: string;
  transaction_id: number;
  decision: ConversionDecision;
  undo: { method: 'POST'; path: string; body: null };
}

export interface IncomeConversionUndone {
  review_id: string;
  undone: true;
}

const org = (organizationId: string) => ({ params: { organization_id: organizationId } });

/** E20a: o que converter muda. Não grava nada. */
export const getIncomeConversionPreview = async (
  organizationId: string,
  transactionId: number,
  options?: { signal?: AbortSignal },
): Promise<IncomeConversionPreview> => {
  const response = await apiClient.get<IncomeConversionPreview>('/investments/income-conversions/preview', {
    params: { organization_id: organizationId, transaction_id: transactionId },
    ...(options?.signal ? { signal: options.signal } : null),
  });
  return response.data;
};

/** E20b: `convert` = "Contar como rendimento", `keep` = "Deixar como receita". Uma transação por vez (Q10). */
export const decideIncomeConversion = async (
  organizationId: string,
  transactionId: number,
  decision: ConversionDecision,
): Promise<IncomeConversionDecided> => {
  const response = await apiClient.post<IncomeConversionDecided>(
    '/investments/income-conversions',
    { transaction_id: transactionId, decision },
    org(organizationId),
  );
  return response.data;
};

/** E20c "Desfazer". Idempotente: desfazer de novo responde 200 igual. */
export const undoIncomeConversion = async (organizationId: string, reviewId: string): Promise<IncomeConversionUndone> => {
  const response = await apiClient.post<IncomeConversionUndone>(
    `/investments/income-conversions/${encodeURIComponent(reviewId)}/undo`,
    {},
    org(organizationId),
  );
  return response.data;
};
