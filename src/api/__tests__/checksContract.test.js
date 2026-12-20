/**
 * Contrato E11/E12 (conferência em lote) preso às fixtures do servidor (`tests/contract_fixtures/investments/e11.json` e
 * `e12.json`, API main 8c5d4029), copiadas como `investments_checks_draft.json` e `investments_checks_preview_onda3.json`.
 * Aqui: as chaves e os enums que a tela lê, e o que as funções puras da tela fazem com os valores das fixtures.
 * Só lê os arquivos copiados (não há BE aqui).
 */
import { describe, expect, it } from "vitest";

import draft from "../__fixtures__/investments/investments_checks_draft.json";
import preview from "../__fixtures__/investments/investments_checks_preview_onda3.json";
import { batchSummary, defaultLine, lastCheckText, pendingMonths, sealVisible } from "../../ui/features/portfolio/check/checkModel.js";
import { fmtPercent, fmtSignedMoney } from "../../ui/features/portfolio/model/portfolioFormat.js";

const sorted = (o) => Object.keys(o).sort();
const byName = (name) => draft.rows.find((r) => r.name === name);

describe("E11 rascunho (investments_checks_draft)", () => {
  it("topo e linha com exatamente as chaves que a tela lê", () => {
    expect(sorted(draft)).toEqual(["client_first_name", "rows", "today"]);
    for (const row of draft.rows) {
      expect(sorted(row)).toEqual(["account_id", "currency", "last_check", "name", "pending_answers", "prefill", "question_since", "short_name", "stale", "stale_alert"]);
    }
    expect(sorted(byName("XP Investimentos").prefill)).toEqual(["amount", "flow_answer", "items"]);
    expect(sorted(byName("XP Investimentos").prefill.items[0])).toEqual(["amount", "direction", "id", "kind", "on"]);
    expect(sorted(byName("Brasilprev").pending_answers[0])).toEqual(["check_id", "end_value", "month", "period_end", "period_start", "start_value"]);
  });
  it("enums: stale_alert e flow_answer do pré-preenchido", () => {
    expect(new Set(draft.rows.map((r) => r.stale_alert))).toEqual(new Set([null, "active"]));
    expect(byName("XP Investimentos").prefill.flow_answer).toBe("added");
  });
  it("própria pessoa: client_first_name null; hoje é o dia da organização", () => {
    expect(draft.client_first_name).toBeNull();
    expect(draft.today).toBe("2026-12-15");
  });
  it("a tela lê o rascunho: XP vem com Coloquei 1.000,00, Avenue com selo, Brasilprev com outubro sem resposta", () => {
    expect(defaultLine(byName("XP Investimentos"))).toEqual({ value: "", answer: "added", amount: "1.000,00" });
    expect(defaultLine(byName("Nubank")).answer).toBeNull();
    expect(sealVisible(byName("Avenue"))).toBe(true);
    expect(sealVisible(byName("XP Investimentos"))).toBe(false);
    expect(pendingMonths(byName("Brasilprev"))[0]).toMatchObject({ label: "Outubro ficou sem resposta", link: "Responder sobre outubro" });
    expect(lastCheckText(byName("XP Investimentos"), draft.today)).toBe("última conferência: R$ 67.000,00 em 30/11");
    expect(lastCheckText(byName("Avenue"), draft.today)).toBe("última conferência: US$ 1.741,20 em 31/10");
  });
});

describe("E12 prévia (investments_checks_preview_onda3)", () => {
  it("topo e linha com exatamente as chaves que a tela lê", () => {
    expect(sorted(preview)).toEqual(["complete_count", "gain_by_currency", "rows", "total_count", "value_of_complete_by_currency"]);
    for (const row of preview.rows) expect(sorted(row)).toEqual(["account_id", "complete", "gain", "percent", "reason", "warnings"]);
    expect(sorted(preview.gain_by_currency[0])).toEqual(["currency", "gain", "percent"]);
  });
  it("goldens da SPEC (R-CF7): 384,20 · 0,57%, 64,50 · 0,53%, 104,35 · 0,51%; lote 553,05 · 0,55%", () => {
    const shown = preview.rows.filter((r) => r.complete).map((r) => `${fmtSignedMoney(r.gain)} · ${fmtPercent(r.percent)}`);
    expect(shown).toEqual(["+R$ 384,20 · 0,57%", "+R$ 64,50 · 0,53%", "+R$ 104,35 · 0,51%"]);
    const [lot] = preview.gain_by_currency;
    expect(`${fmtSignedMoney(lot.gain)} · ${fmtPercent(lot.percent)}`).toBe("+R$ 553,05 · 0,55%");
  });
  it("linha incompleta vem com gain e percent null (nunca zero)", () => {
    const incomplete = preview.rows.filter((r) => !r.complete);
    expect(incomplete).toHaveLength(2);
    for (const r of incomplete) expect([r.gain, r.percent]).toEqual([null, null]);
  });
  it("a tela lê a contagem do servidor: “3 de 5 conferidas”", () => {
    const rows = preview.rows.map((r, i) => ({ account_id: r.account_id, name: `I${i}`, short_name: `I${i}` }));
    expect(batchSummary({ preview, rows, hasValues: true }).countText).toBe("3 de 5 conferidas");
  });
});
