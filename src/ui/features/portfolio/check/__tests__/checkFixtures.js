/**
 * Dados da prancha “Onda 3 · conferir valores” (16/12): as 5 instituições na ordem da prancha, com os valores de
 * `qa/carteira-boards/numbers`. O servidor de mentira devolve os números do E12 que a SPEC escreve (R-CF7, R-CF9):
 * nada aqui é calculado pelo código sob teste. Usado pelos testes de tela e pela prancha de captura.
 */
export const money = (amount, currency = "BRL") => ({ amount, currency });
export const TODAY = "2026-12-15";

const TRANSFER = { kind: "transfer", id: "t1", on: "2026-12-05", amount: money("1000.00"), direction: "added" };

export const ROW = {
  xp: { account_id: "a-xp", name: "XP Investimentos", short_name: "XP", currency: "BRL", last_check: { checked_on: "2026-11-30", value: money("67000.00") }, stale: false, stale_alert: null, question_since: "2026-11-30", prefill: { flow_answer: "added", amount: money("1000.00"), items: [TRANSFER] }, pending_answers: [] },
  nubank: { account_id: "a-nu", name: "Nubank", short_name: "Nubank", currency: "BRL", last_check: { checked_on: "2026-11-30", value: money("12098.40") }, stale: false, stale_alert: null, question_since: "2026-11-30", prefill: null, pending_answers: [] },
  brasilprev: { account_id: "a-br", name: "Brasilprev", short_name: "Brasilprev", currency: "BRL", last_check: { checked_on: "2026-11-30", value: money("20140.65") }, stale: false, stale_alert: null, question_since: "2026-11-30", prefill: null, pending_answers: [{ check_id: "c-oct", month: "2026-10", period_start: "2026-09-30", period_end: "2026-10-31", start_value: money("18852.10"), end_value: money("19511.40") }] },
  mercado: { account_id: "a-mb", name: "Mercado Bitcoin", short_name: "Mercado Bitcoin", currency: "BRL", last_check: { checked_on: "2026-11-30", value: money("2861.90") }, stale: false, stale_alert: null, question_since: "2026-11-30", prefill: null, pending_answers: [] },
  avenue: { account_id: "a-av", name: "Avenue", short_name: "Avenue", currency: "USD", last_check: { checked_on: "2026-10-31", value: money("1741.20", "USD") }, stale: true, stale_alert: "active", question_since: "2026-10-31", prefill: null, pending_answers: [] },
};
export const ROWS = [ROW.xp, ROW.nubank, ROW.brasilprev, ROW.mercado, ROW.avenue];

export const draftOf = (rows = ROWS, patch = {}) => ({ today: TODAY, client_first_name: null, rows, ...patch });

/** Os três goldens da SPEC (R-CF7), por conta: [valor, resposta, quanto] → ganho e %. */
const GOLDEN = {
  "a-xp": { value: "68384.20", answer: "added", amount: "1000.00", gain: "384.20", percent: "0.57" },
  "a-nu": { value: "12162.90", answer: "untouched", amount: null, gain: "64.50", percent: "0.53" },
  "a-br": { value: "20745.00", answer: "added", amount: "500.00", gain: "104.35", percent: "0.51" },
};

/** Responde ao E12 como o servidor: linha sem valor é incompleta (ganho null); os 3 goldens trazem o ganho da SPEC. */
export function serverPreview(body, rows = ROWS) {
  const out = body.rows.map((r) => {
    const row = rows.find((x) => x.account_id === r.account_id);
    const complete = r.value != null;
    const golden = GOLDEN[r.account_id];
    const hit = golden && golden.value === r.value && golden.answer === r.flow_answer && golden.amount === r.flow_amount;
    const answered = r.flow_answer != null || !row?.question_since;
    return {
      account_id: r.account_id, complete,
      gain: complete && hit ? money(golden.gain, row.currency) : null,
      percent: complete && hit ? golden.percent : null,
      reason: complete && !answered ? { code: "FLOW_ANSWER_MISSING", params: {} } : null,
      warnings: [],
    };
  });
  const done = out.filter((r) => r.complete);
  const all3 = ["a-xp", "a-nu", "a-br"].every((id) => done.find((r) => r.account_id === id)?.gain);
  const brl = done.filter((r) => r.gain && r.gain.currency === "BRL");
  const gain_by_currency = brl.length ? [{ currency: "BRL", gain: money(all3 && brl.length === 3 ? "553.05" : brl.reduce((s, r) => (Number(s) + Number(r.gain.amount)).toFixed(2), "0.00")), percent: all3 && brl.length === 3 ? "0.55" : "0.50" }] : [];
  return { rows: out, complete_count: done.length, total_count: out.length, gain_by_currency, value_of_complete_by_currency: [] };
}

export const savedBatch = (count = 3) => ({ batch_id: "b-1", saved_count: count, checks: [], institutions: [], totals: {}, undo: { method: "POST", path: "/v1/investments/checks/batches/b-1/undo", body: null } });
