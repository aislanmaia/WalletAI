// api/transactions.ts
//
// Os valores de transação, parcela e resumo chegam na forma canônica (fincla-api#131).
// `unwrapMoney` desembrulha em qualquer profundidade — enumerar campo a campo é
// onde se esquece um, e um esquecido vira "R$ NaN" na tela.
import apiClient from './client';
import { stampCurrency, toCurrency, unwrapMoney } from './money';
import {
  IDEMPOTENCY_KEY_HEADER,
  noteIdempotencySupportFromHeaders,
  readIdempotentReplay,
} from './idempotency';
import { repeatArrayParams } from './paramsSerializer';
import type {
  CreateTransactionRequest,
  UpdateTransactionRequest,
  Transaction,
  ListTransactionsQuery,
  PaginatedTransactionsResponse,
  TransactionsSummaryQuery,
  TransactionsSummaryResponse,
  TransactionsFacetsQuery,
  TransactionsFacetsResponse,
  BulkCategorizeResponse,
  LedgerAssistantResponse,
} from './types';
import type { Money } from './debtsTypes';

/**
 * Vínculo de uma transação com uma dívida (SPEC-telas B7 §4, R-TX7). `null` na transação = sem vínculo (dívida excluída
 * ou transação comum). `installment_number`/`installments_total` são `null` fora de parcela / sem total conhecido.
 */
export interface TransactionDebtLink {
  debt_id: string;
  debt_name: string;
  role: 'installment' | 'movement_cost' | 'payroll_offset' | string;
  installment_number: number | null;
  installments_total: number | null;
  part: number | null;
  /** `linked` = vinculada depois a uma transação já lançada (K4). */
  origin: 'materialized' | 'marked_paid' | 'adopted' | 'linked' | string | null;
  debt_status: 'active' | 'settled' | 'archived' | string;
}

/** Uma transação com o vínculo de dívida que `GET /v1/transactions` passa a trazer (a `Transaction` de `types.ts` não o declara). */
export type TransactionWithDebtLink = Transaction & { debt_link?: TransactionDebtLink | null };

/**
 * Bloco `debt_movements` do resumo (B7 §4). `null` no resumo = mês sem movimentação, ou filtro que não é período/conta:
 * a tela volta ao que era (3 números, soma = `balance`). Dinheiro de total vem como número (`unwrapMoney`); as listas
 * `*_by_currency` ficam na forma do fio (`{amount, currency}`), para o modo de moeda da faixa.
 */
export interface DebtMovementsSummary {
  paydown: number | null;
  received: number | null;
  paydown_by_currency: Money[];
  received_by_currency: Money[];
  count: number;
  /** O que saiu/entrou das contas no filtro inteiro (R-TX3), calculado no servidor. `null` sem conversão. */
  list_sum: number | null;
  list_sum_by_currency: Money[];
}

export type TransactionsSummaryWithDebt = TransactionsSummaryResponse & {
  debt_movements?: DebtMovementsSummary | null;
};

/**
 * Cria uma nova transação.
 *
 * `options.idempotencyKey` vai no header `Idempotency-Key` (ver
 * `src/api/idempotency.ts`). É o que torna o reenvio deste POST seguro: com a
 * MESMA chave, o backend devolve a resposta original em vez de criar uma
 * segunda transação. O header é OPCIONAL no contrato — omitir mantém o
 * comportamento antigo, e um backend que ainda não conhece o header
 * simplesmente o ignora.
 */
export const createTransaction = async (
  transaction: CreateTransactionRequest,
  options?: {
    idempotencyKey?: string;
    /**
     * Recebe o VALOR de `Idempotent-Replay` quando o backend o manda. `true`
     * significa "esta é a resposta original de uma chave já vista, nada foi
     * criado agora" — a única forma determinística de saber que um
     * "Registrado!" na tela seria mentira.
     */
    onIdempotentReplay?: (replayed: boolean) => void;
  }
): Promise<Transaction> => {
  const key = options?.idempotencyKey;
  const response = await apiClient.post<Transaction>(
    '/transactions',
    transaction,
    key ? { headers: { [IDEMPOTENCY_KEY_HEADER]: key } } : undefined
  );
  if (key) {
    // A PRESENÇA do header prova que este backend implementa a feature — é
    // essa observação que libera o retry automático da criação.
    noteIdempotencySupportFromHeaders(response.headers);
    const replayed = readIdempotentReplay(response.headers);
    if (replayed != null) options?.onIdempotentReplay?.(replayed);
  }
  return unwrapMoney(response.data);
};

/**
 * Lista transações com filtros opcionais e paginação
 * Retorna resposta paginada com metadata
 */
export const listTransactions = async (
  filters: ListTransactionsQuery,
  options?: { signal?: AbortSignal }
): Promise<PaginatedTransactionsResponse> => {
  const response = await apiClient.get<PaginatedTransactionsResponse>(
    '/transactions',
    { params: filters, paramsSerializer: repeatArrayParams, signal: options?.signal }
  );
  // A moeda de CADA linha é preservada antes do desembrulho: ela é a da conta em
  // que o lançamento caiu, e a lista mostra linhas de moedas diferentes lado a
  // lado. Ver `stampCurrency`.
  const bruto = response.data as PaginatedTransactionsResponse & { data?: unknown[] };
  const comMoeda = Array.isArray(bruto?.data)
    ? { ...bruto, data: bruto.data.map((linha) => stampCurrency(linha as unknown as Record<string, unknown>, 'value')) }
    : bruto;
  return unwrapMoney(comMoeda as PaginatedTransactionsResponse);
};

/**
 * Obtém estatísticas agregadas das transações (KPIs)
 * Útil para calcular métricas sem precisar buscar todas as transações
 */
export const getTransactionsSummary = async (
  filters: TransactionsSummaryQuery,
  options?: { signal?: AbortSignal }
): Promise<TransactionsSummaryWithDebt> => {
  const response = await apiClient.get<TransactionsSummaryWithDebt>(
    '/transactions/summary',
    { params: filters, paramsSerializer: repeatArrayParams, signal: options?.signal }
  );
  const raw = response.data;
  const withBreakdownCurrencies = raw.breakdown ? {
    ...raw,
    breakdown: {
      by_category: raw.breakdown.by_category.map((row) => ({ ...row, amount_currency: toCurrency(row.amount) ?? row.amount_currency ?? null })),
      by_month: raw.breakdown.by_month.map((row) => ({ ...row, amount_currency: toCurrency(row.amount) ?? row.amount_currency ?? null })),
      by_invoice: (raw.breakdown.by_invoice ?? []).map((row) => ({ ...row, amount_currency: toCurrency(row.amount) ?? row.amount_currency ?? null })),
      by_week: (raw.breakdown.by_week ?? []).map((row) => ({ ...row, amount_currency: toCurrency(row.amount) ?? row.amount_currency ?? null })),
      // `undefined`/`null` = a API não calculou (recorte com filtros); `[]` = calculou e nada está previsto.
      projected_by_invoice: raw.breakdown.projected_by_invoice == null ? raw.breakdown.projected_by_invoice : raw.breakdown.projected_by_invoice.map((row) => ({ ...row, amount_currency: toCurrency(row.amount) ?? row.amount_currency ?? null })),
    },
  } : raw;
  // A moeda em que os totais vieram (#268/#446): com o recorte numa conta só, é a
  // moeda DESSA conta; sem conversão o total é `null` e a moeda some junto.
  const summaryCurrency =
    toCurrency(raw.total_income) ?? toCurrency(raw.total_expenses) ?? toCurrency(raw.balance) ?? null;
  return { ...unwrapMoney(withBreakdownCurrencies), currency: summaryCurrency };
};

/**
 * Contagens por opção do painel de filtro — «quantas linhas eu teria se
 * marcasse esta opção», com todos os OUTROS filtros aplicados.
 *
 * Recebe os MESMOS filtros da lista (menos paginação e ordenação): é isso que
 * faz `total` bater com o total da listagem na tela. Ver
 * `fincla-api/docs/FRONTEND_API_GUIDE.md` para a semântica de drill-down e
 * para a ressalva de que uma facet com filtro próprio ativo não particiona.
 */
export const getTransactionsFacets = async (
  filters: TransactionsFacetsQuery
): Promise<TransactionsFacetsResponse> => {
  const response = await apiClient.get<TransactionsFacetsResponse>(
    '/transactions/facets',
    { params: filters, paramsSerializer: repeatArrayParams }
  );
  return unwrapMoney(response.data);
};

/**
 * Busca uma transação específica por ID.
 *
 * @param options.includeRefunds Quando true, popula `refunds: Transaction[]` com
 *   a lista completa dos estornos linkados via refund_of_transaction_id.
 *   `refunds_summary` é sempre populado quando há estornos, independente desta flag.
 */
export const getTransaction = async (
  transactionId: string | number,
  organizationId: string,
  options?: { includeRefunds?: boolean }
): Promise<Transaction> => {
  const params: Record<string, string> = { organization_id: organizationId };
  if (options?.includeRefunds) params.include_refunds = "true";
  const response = await apiClient.get<Transaction>(
    `/transactions/${transactionId}`,
    { params }
  );
  return unwrapMoney(response.data);
};

/**
 * Atualiza uma transação existente
 */
export const updateTransaction = async (
  transactionId: string | number,
  organizationId: string,
  transaction: UpdateTransactionRequest
): Promise<Transaction> => {
  const response = await apiClient.put<Transaction>(
    `/transactions/${transactionId}`,
    transaction,
    {
      params: { organization_id: organizationId },
    }
  );
  return unwrapMoney(response.data);
};

/** Os filtros da listagem, sem paginação nem ordem: o servidor exporta tudo, em data decrescente. */
export type ExportTransactionsQuery = Omit<
  ListTransactionsQuery,
  'page' | 'limit' | 'sort_by' | 'sort_order'
>;

const EXPORT_TIMEOUT_MS = 60_000;

/** Formatos que o exportador do servidor gera (ADR 0010). Novos formatos entram aqui e no painel. */
export type ExportFormat = 'csv' | 'xlsx' | 'pdf';

/**
 * O pedido de exportação: os filtros da listagem (o recorte) mais o que só a tela sabe dizer — o título da tela
 * de origem, os filtros ativos em texto e o começo do nome do arquivo. O fuso do usuário vai junto para o nome do
 * arquivo e a hora de geração saírem no dia dele.
 */
export type ExportTransactionsRequest = ExportTransactionsQuery & {
  format: ExportFormat;
  title?: string;
  filters_text?: string[];
  file_prefix?: string;
  timezone?: string;
  locale?: string;
  content?: 'full' | 'summary';
  /** "Exportar seleção" (#524): só estes lançamentos (até 500); os filtros do recorte são ignorados. */
  ids?: number[];
  /**
   * "Incluir saldo" (fincla-api#541): o arquivo vira extrato — Saldo anterior, coluna Saldo e Saldo final, do saldo
   * da conta. Só quando o resumo do mesmo recorte disse `balance_statement.available`; fora disso, 422
   * `balance_unavailable` com `reason`.
   */
  include_balance?: boolean;
};

export type ExportedFile = { blob: Blob; fileName: string | null };

/** O nome que o servidor deu ao arquivo (`Content-Disposition`), ou `null` se ele não veio legível. */
export function fileNameFromDisposition(header: unknown): string | null {
  if (typeof header !== 'string') return null;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim());
    } catch {
      /* cai para o filename simples */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1].trim() : null;
}

/**
 * O corpo vem em bytes (ver `exportTransactions`), inclusive o de um erro: decodifica e devolve ao app a forma
 * `response.data.detail` (com `code`, `total`, `limit`) que ele já sabe ler. Corpo ilegível vira `undefined`.
 */
function parseBinaryErrorBody(error: unknown): void {
  const response = (error as { response?: { data?: unknown } })?.response;
  const data = response?.data;
  if (!response || !(data instanceof ArrayBuffer || ArrayBuffer.isView(data))) return;
  try {
    response.data = JSON.parse(new TextDecoder('utf-8').decode(data as ArrayBuffer));
  } catch {
    response.data = undefined;
  }
}

/**
 * A única porta para o exportador de lançamentos. Baixa o arquivo do recorte COMPLETO (o servidor lê todas as
 * páginas; limite de 20.000) e devolve o blob com o nome que o servidor escolheu. Recusas chegam como erro do
 * axios com `response.data.detail`: `422 export_too_large` (`total`, `limit`), `409 export_changed`.
 */
export const exportTransactions = async (request: ExportTransactionsRequest): Promise<ExportedFile> => {
  try {
    /* Bytes, não `blob`: o arquivo pode ser binário (XLSX/PDF) e o mesmo pedido serve aos três formatos; o blob é
       montado aqui com o tipo que o servidor declarou. */
    const response = await apiClient.get<ArrayBuffer>('/transactions/export', {
      params: request,
      paramsSerializer: repeatArrayParams,
      responseType: 'arraybuffer',
      timeout: EXPORT_TIMEOUT_MS,
      // Leitura longa: um timeout não deve refazer a exportação inteira no servidor (ver client.ts).
      ...({ __noRetry: true } as Record<string, unknown>),
    });
    const headers = (response.headers ?? {}) as Record<string, unknown>;
    const type = typeof headers['content-type'] === 'string' ? (headers['content-type'] as string) : '';
    return {
      blob: new Blob([response.data], type ? { type } : undefined),
      fileName: fileNameFromDisposition(headers['content-disposition']),
    };
  } catch (error) {
    parseBinaryErrorBody(error);
    throw error;
  }
};

/**
 * Põe vários lançamentos (1 a 200) na mesma categoria, tudo ou nada: se algum for recusado, nada muda
 * e o `422` (`code: 'bulk_rejected'`) traz `failures` com o motivo de cada um.
 */
export const bulkCategorizeTransactions = async (
  organizationId: string,
  ids: number[],
  categoryTagId: string
): Promise<BulkCategorizeResponse> => {
  const response = await apiClient.patch<BulkCategorizeResponse>(
    '/transactions/bulk',
    { ids, category_tag_id: categoryTagId },
    { params: { organization_id: organizationId } }
  );
  return response.data;
};

const ASSISTANT_TIMEOUT_MS = 30_000;

/** Os filtros da listagem, sem paginação nem ordem. */
export type LedgerAssistantQuery = Omit<
  ListTransactionsQuery,
  'page' | 'limit' | 'sort_by' | 'sort_order'
> & { locale?: string };

/**
 * As observações do Assistente sobre o recorte inteiro que os filtros descrevem (mesmos filtros da listagem, sem
 * paginação). Examina todos os lançamentos (~0,5 ms cada): chame sob demanda, com debounce, e cancele a anterior
 * (`signal`). Recusas: `422 slice_too_large` (com `total` e `limit`) e `409 slice_changed` (perguntar de novo).
 */
export const getLedgerAssistant = async (
  filters: LedgerAssistantQuery,
  signal?: AbortSignal
): Promise<LedgerAssistantResponse> => {
  const response = await apiClient.get<LedgerAssistantResponse>('/transactions/assistant', {
    params: filters,
    paramsSerializer: repeatArrayParams,
    signal,
    timeout: ASSISTANT_TIMEOUT_MS,
    // Leitura longa: um timeout não deve refazer a análise inteira no servidor (ver client.ts).
    ...({ __noRetry: true } as Record<string, unknown>),
  });
  return response.data;
};

/** O que a lixeira guardou de uma exclusão (BE-13): o id para restaurar e TODOS os ids que saíram (compra parcelada = as N parcelas). */
export interface TrashedTransaction {
  /** `null` quando o servidor não devolveu corpo (backend antigo): não há como restaurar. */
  trashId: string | null;
  transactionIds: number[];
}

type TrashWire = { trash_id?: string | null; transaction_ids?: number[] | null } | '' | null | undefined;

const fromTrashWire = (data: TrashWire, fallbackIds: number[]): TrashedTransaction => {
  const wire = data && typeof data === 'object' ? data : null;
  // Sem corpo, o id da lixeira fica `null` (nunca inventado) e só a linha pedida é dada como excluída.
  return {
    trashId: typeof wire?.trash_id === 'string' ? wire.trash_id : null,
    transactionIds: Array.isArray(wire?.transaction_ids) ? wire.transaction_ids : fallbackIds,
  };
};

/**
 * Exclui uma transação PARA A LIXEIRA (BE-13): `200 {trash_id, transaction_ids}` (era `204` sem corpo). Parcela de cartão leva a compra
 * inteira. `422` = ainda depende dela (aporte de meta); `404` = não existe nesta organização.
 */
export const deleteTransaction = async (
  transactionId: number,
  organizationId: string
): Promise<TrashedTransaction> => {
  const response = await apiClient.delete<TrashWire>(`/transactions/${transactionId}`, {
    params: { organization_id: organizationId },
  });
  return fromTrashWire(response.data, [transactionId]);
};

/**
 * "Excluir em lote": não existe rota de lote, então é um `DELETE` por compra, em sequência. Um id que a resposta anterior já
 * levou (outra parcela da mesma compra) não faz 2º pedido. Falha no meio: para e relança o erro do servidor com `trashed` = o que
 * já foi para a lixeira, para o Desfazer cobrir essas.
 */
export const deleteTransactions = async (
  ids: number[],
  organizationId: string
): Promise<TrashedTransaction[]> => {
  const trashed: TrashedTransaction[] = [];
  const covered = new Set<number>();
  for (const id of ids) {
    if (covered.has(id)) continue;
    try {
      const item = await deleteTransaction(id, organizationId);
      trashed.push(item);
      item.transactionIds.forEach((done) => covered.add(done));
      covered.add(id);
    } catch (error) {
      throw Object.assign(error ?? new Error('delete'), { trashed });
    }
  }
  return trashed;
};

/**
 * Desfazer da exclusão: devolve as MESMAS linhas, com os mesmos ids, à fatura e à situação que ela tem agora. `422` com o passo
 * (`detail.message`) quando algo não pode voltar — o item continua na lixeira; `404` se já não está nela.
 */
export const restoreTrash = async (
  trashId: string | null | undefined,
  organizationId: string
): Promise<TrashedTransaction> => {
  if (!trashId) throw new Error('restoreTrash: sem id de lixeira');
  const response = await apiClient.post<TrashWire>(
    `/transactions/trash/${trashId}/restore`,
    undefined,
    { params: { organization_id: organizationId } }
  );
  return fromTrashWire(response.data, []);
};

/**
 * Marca uma transação como paga (liquidada).
 *
 * Liquidar é o que faz a transação entrar no saldo da conta: o backend só soma
 * `status='paid'`. `paidOn` = o dia civil do pagamento ("YYYY-MM-DD"; nunca instante). Sem ele o backend usa o hoje da organização.
 */
export const settleTransaction = async (
  transactionId: string | number,
  organizationId: string,
  paidOn?: string
): Promise<Transaction> => {
  const response = await apiClient.patch<Transaction>(
    `/transactions/${transactionId}/settle`,
    paidOn ? { paid_on: paidOn } : {},
    { params: { organization_id: organizationId } }
  );
  return unwrapMoney(response.data);
};

/**
 * Volta uma transação para pendente (`status='confirmed'`, sem dia de pagamento),
 * tirando-a do saldo da conta.
 */
export const unsettleTransaction = async (
  transactionId: string | number,
  organizationId: string
): Promise<Transaction> => {
  const response = await apiClient.patch<Transaction>(
    `/transactions/${transactionId}/unsettle`,
    {},
    { params: { organization_id: organizationId } }
  );
  return unwrapMoney(response.data);
};
