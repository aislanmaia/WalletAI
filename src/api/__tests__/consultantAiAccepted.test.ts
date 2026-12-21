import { beforeEach, describe, expect, it, vi } from 'vitest';

import apiClient from '../client';
import {
  askCopiloto,
  detectPortfolioTrendsWithAi,
  evaluateClientWithAi,
  isAiRunAccepted,
  summarizePortfolioWithAi,
} from '../consultant';

/**
 * IA do consultor em segundo plano: o POST passa a responder `202` com o número do
 * pedido, e o resultado vem pelo GET da run. Até o backend virar, o POST segue `200`
 * com a resposta completa. As duas formas precisam funcionar ao mesmo tempo.
 */
vi.mock('../client', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));

const ORG = '11111111-1111-4111-8111-111111111111';
const RUN = '33333333-3333-4333-8333-333333333333';
const REQ = '22222222-2222-4222-8222-222222222222';

const accepted = { status: 'queued', run_id: RUN, correlation_id: REQ };
const posts = [
  ['avaliação', () => evaluateClientWithAi(ORG, REQ)],
  ['resumo da carteira', () => summarizePortfolioWithAi(REQ)],
  ['tendências', () => detectPortfolioTrendsWithAi(REQ)],
  ['copiloto', () => askCopiloto(REQ, 'oi', 'thread')],
] as const;

beforeEach(() => vi.mocked(apiClient.post).mockReset());

describe('POST de IA do consultor: 202 (aceito) e 200 (resposta completa)', () => {
  it.each(posts)('%s: 202 vira "pedido aceito" com o número para acompanhar', async (_name, call) => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ status: 202, data: accepted } as never);
    const r = await call();
    expect(isAiRunAccepted(r)).toBe(true);
    expect(r).toEqual({ accepted: true, run_id: RUN, correlation_id: REQ });
  });

  it.each(posts)('%s: 200 continua sendo a resposta completa', async (_name, call) => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({
      status: 200,
      data: { correlation_id: REQ, run_id: RUN, output: { summary: 'ok' } },
    } as never);
    const r = await call();
    expect(isAiRunAccepted(r)).toBe(false);
    expect(r).toMatchObject({ output: { summary: 'ok' } });
  });

  it.each(posts)('%s: 202 sem número do pedido é falha, não espera eterna', async (_name, call) => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ status: 202, data: { status: 'queued' } } as never);
    await expect(call()).rejects.toThrow(/acompanhar a análise/);
  });

  it('202 sem correlation_id usa o número do pedido', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ status: 202, data: { run_id: RUN } } as never);
    expect(await evaluateClientWithAi(ORG, REQ)).toEqual({ accepted: true, run_id: RUN, correlation_id: RUN });
  });
});
