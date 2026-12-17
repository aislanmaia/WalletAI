import { describe, expect, it } from "vitest";
import { sectionsToRetry } from "../overviewRetry.js";

const entry = (section, code, inputs = []) => ({ section, code, field: null, inputs });

describe("sectionsToRetry (achado 3)", () => {
  it("sem erro nenhum, só o que a pessoa pediu mais o que o servidor deriva por dentro", () => {
    expect(sectionsToRetry(["spending_by_category"], [])).toEqual(["spending_by_category"]);
    expect(sectionsToRetry(["recent_transactions"], null)).toEqual(["recent_transactions"]);
  });

  it("totais: leva o ritmo (pace), a curva que falhou pelos mesmos insumos, a frase e os avisos", () => {
    const errors = [entry("totals", "input_unavailable", ["period_summary"]), entry("spending_curve", "input_unavailable", ["period_summary"])];
    expect(sectionsToRetry(["totals"], errors)).toEqual(["totals", "pace", "spending_curve", "assessment", "alerts"]);
  });

  it("totais que quebram por dentro: pace e curva vêm como piece_failed nomeando `totals`", () => {
    const errors = [entry("totals", "piece_failed"), entry("pace", "piece_failed", ["totals"]), entry("spending_curve", "piece_failed", ["totals"])];
    expect(sectionsToRetry(["totals"], errors)).toEqual(["totals", "pace", "spending_curve", "assessment", "alerts"]);
  });

  it("outra seção que falhou por OUTRO insumo não vai junto", () => {
    const errors = [entry("balance", "input_unavailable", ["balance_summary_today"]), entry("upcoming_recurring", "input_unavailable", ["recurring_projection"])];
    expect(sectionsToRetry(["balance"], errors)).toEqual(["balance", "assessment"]);
  });

  it("faturas: leva a frase e os avisos (e o saldo que o chamador já junta)", () => {
    expect(sectionsToRetry(["invoices_due", "balance"], [entry("invoices_due", "input_unavailable", ["cards"])])).toEqual(["invoices_due", "balance", "assessment", "alerts"]);
  });

  it("campo indisponível não arrasta ninguém e não repete seção", () => {
    const errors = [entry("balance", "field_unavailable", ["opening_summary"]), entry("pace", "field_unavailable", ["opening_summary"])];
    expect(sectionsToRetry(["balance", "balance"], errors)).toEqual(["balance", "assessment"]);
  });
});
