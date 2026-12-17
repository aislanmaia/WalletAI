import { describe, expect, it } from "vitest";

import preview from "../../../../../api/__fixtures__/investments/investments_checks_preview_onda3.json";
import {
  asksFlow, batchSummary, defaultLine, isDirty, joinNames, lastCheckText, lineIssues, lineStatus, pendingMonths, previewRow,
  saveButtonLabel, saveRow, savedNoticeText, sealVisible, valueDropWarning,
} from "../checkModel.js";

const money = (amount, currency = "BRL") => ({ amount, currency });
const TRANSFER = { kind: "transfer", id: "t1", on: "2026-12-05", amount: money("1000.00"), direction: "added" };
const xp = { account_id: "a-xp", name: "XP Investimentos", short_name: "XP", currency: "BRL", last_check: { checked_on: "2026-11-30", value: money("67000.00") }, stale: false, stale_alert: null, question_since: "2026-11-30", prefill: { flow_answer: "added", amount: money("1000.00"), items: [TRANSFER] }, pending_answers: [] };
const nubank = { ...xp, account_id: "a-nu", name: "Nubank", short_name: "Nubank", prefill: null, last_check: { checked_on: "2026-11-30", value: money("12098.40") } };
const avenue = { ...xp, account_id: "a-av", name: "Avenue", short_name: "Avenue", currency: "USD", prefill: null, question_since: "2026-10-31", stale: true, stale_alert: "active", last_check: { checked_on: "2026-10-31", value: money("1741.20", "USD") } };
const first = { ...xp, account_id: "a-new", name: "Novo", short_name: "Novo", last_check: null, question_since: null, prefill: null };
const line = (patch = {}) => ({ value: "", answer: null, amount: "", ...patch });
const TODAY = "2026-12-15";

describe("defaultLine (R-CF6, R-G10)", () => {
  it("com transferência conhecida a linha já vem com Coloquei + soma; o campo do valor de hoje vem vazio", () => {
    expect(defaultLine(xp)).toEqual({ value: "", answer: "added", amount: "1.000,00" });
  });
  it("sem pré-preenchimento nada vem marcado: “Não mexi” nunca é presumido", () => {
    expect(defaultLine(nubank)).toEqual({ value: "", answer: null, amount: "" });
  });
});

describe("asksFlow (R-CF2)", () => {
  it("a primeira conferência (question_since null) não tem pergunta", () => {
    expect(asksFlow(first)).toBe(false);
    expect(asksFlow(xp)).toBe(true);
  });
});

describe("lineStatus: o número digitado é lido na moeda da conta", () => {
  it("BRL: “68.384,20” vira 68384.20", () => {
    expect(lineStatus(xp, line({ value: "68.384,20" })).value).toBe("68384.20");
  });
  it("USD: “1,234.56” e “1.234,56” leem 1234.56; “0.005” é inválido, nunca 0.01 nem 0.00", () => {
    expect(lineStatus(avenue, line({ value: "1,234.56" })).value).toBe("1234.56");
    expect(lineStatus(avenue, line({ value: "1.234,56" })).value).toBe("1234.56");
    expect(lineStatus(avenue, line({ value: "0.005" }))).toMatchObject({ value: null, valueIssue: "invalid" });
  });
  it("campo em branco é desconhecido (null); zero digitado é dado (“0.00”)", () => {
    expect(lineStatus(xp, line({ value: "" }))).toMatchObject({ value: null, valueIssue: null });
    expect(lineStatus(xp, line({ value: "0,00" }))).toMatchObject({ value: "0.00", valueIssue: null });
  });
  it("negativo e texto ilegível são problemas distintos", () => {
    expect(lineStatus(xp, line({ value: "-5,00" }))).toMatchObject({ value: null, valueIssue: "negative" });
    expect(lineStatus(xp, line({ value: "abc" }))).toMatchObject({ value: null, valueIssue: "invalid" });
  });
});

describe("previewRow e saveRow (E12/E13, R-CF5, R-CF8)", () => {
  it("linha em branco: value null e nenhuma resposta (nunca 0,00)", () => {
    expect(previewRow(nubank, line(), TODAY)).toEqual({ account_id: "a-nu", value: null, as_of: TODAY, flow_answer: null, flow_amount: null });
    expect(saveRow(nubank, line({ answer: "untouched" }), TODAY)).toBeNull();
  });
  it("Coloquei com quanto: manda a resposta e o decimal do quanto", () => {
    const l = line({ value: "68.384,20", answer: "added", amount: "1.000,00" });
    expect(saveRow(xp, l, TODAY)).toEqual({ account_id: "a-xp", value: "68384.20", as_of: TODAY, flow_answer: "added", flow_amount: "1000.00" });
  });
  it("Não mexi: flow_answer “untouched” e flow_amount null, mesmo com texto guardado no campo", () => {
    const l = line({ value: "12.162,90", answer: "untouched", amount: "999,00" });
    expect(saveRow(nubank, l, TODAY)).toEqual({ account_id: "a-nu", value: "12162.90", as_of: TODAY, flow_answer: "untouched", flow_amount: null });
  });
  it("valor sem resposta vai com flow_answer null (o servidor aceita, R-H7)", () => {
    expect(saveRow(nubank, line({ value: "12.162,90" }), TODAY)).toMatchObject({ value: "12162.90", flow_answer: null, flow_amount: null });
  });
  it("Coloquei sem quanto: a prévia não conta a linha (value null), a gravação a manda com quanto null", () => {
    const l = line({ value: "68.384,20", answer: "added", amount: "" });
    expect(previewRow(xp, l, TODAY)).toMatchObject({ value: null, flow_answer: null, flow_amount: null });
    expect(previewRow(xp, line({ value: "68.384,20", answer: "added", amount: "0,00" }), TODAY).value).toBeNull();
  });
  it("primeira conferência: a resposta nunca vai", () => {
    const l = line({ value: "5.000,00", answer: "added", amount: "100,00" });
    expect(saveRow(first, l, TODAY)).toMatchObject({ value: "5000.00", flow_answer: null, flow_amount: null });
  });
  it("USD usa as casas da moeda no decimal do fio", () => {
    expect(saveRow(avenue, line({ value: "1,741.20", answer: "untouched" }), TODAY).value).toBe("1741.20");
  });
});

describe("lineIssues: o que a pessoa vê ao tentar salvar", () => {
  it("linha em branco não tem problema, mesmo com resposta marcada", () => {
    expect(lineIssues(xp, line({ answer: "added" }))).toEqual({});
  });
  it("Coloquei/Tirei sem quanto (vazio ou zero): “Diga quanto colocou.” / “Diga quanto tirou.”", () => {
    expect(lineIssues(xp, line({ value: "1,00", answer: "added" }))).toEqual({ flow_amount: "Diga quanto colocou." });
    expect(lineIssues(xp, line({ value: "1,00", answer: "withdrew", amount: "0,00" }))).toEqual({ flow_amount: "Diga quanto tirou." });
  });
  it("Não mexi não pede quanto; primeira conferência não pede resposta", () => {
    expect(lineIssues(xp, line({ value: "1,00", answer: "untouched" }))).toEqual({});
    expect(lineIssues(first, line({ value: "1,00", answer: "added" }))).toEqual({});
  });
  it("valor inválido e negativo", () => {
    expect(lineIssues(xp, line({ value: "abc" }))).toEqual({ value: "Valor inválido." });
    expect(lineIssues(xp, line({ value: "-1,00" }))).toEqual({ value: "O valor não pode ser negativo." });
  });
});

describe("isDirty", () => {
  const rows = [xp, nubank];
  it("o pré-preenchido sozinho não é digitação", () => {
    expect(isDirty(rows, {})).toBe(false);
    expect(isDirty(rows, { "a-xp": defaultLine(xp) })).toBe(false);
  });
  it("valor digitado ou resposta trocada é", () => {
    expect(isDirty(rows, { "a-nu": line({ value: "1" }) })).toBe(true);
    expect(isDirty(rows, { "a-xp": { ...defaultLine(xp), answer: "untouched" } })).toBe(true);
    expect(isDirty(rows, { "a-nu": line({ answer: "added" }) })).toBe(true);
  });
});

describe("sealVisible (R-CF12)", () => {
  it("só com aviso aberto ou adiado", () => {
    expect(sealVisible({ stale_alert: "active" })).toBe(true);
    expect(sealVisible({ stale_alert: "snoozed" })).toBe(true);
    expect(sealVisible({ stale_alert: "dismissed" })).toBe(false);
    expect(sealVisible({ stale_alert: null })).toBe(false);
  });
});

describe("joinNames", () => {
  it("1, 2 e 3 nomes", () => {
    expect(joinNames(["Avenue"])).toBe("Avenue");
    expect(joinNames(["Mercado Bitcoin", "Avenue"])).toBe("Mercado Bitcoin e Avenue");
    expect(joinNames(["A", "B", "C"])).toBe("A, B e C");
  });
});

describe("batchSummary (R-CF9; golden E12 da Onda 3: 553,05 · 0,55%)", () => {
  // O fixture do servidor numera as contas por outra ordem que o rascunho: aqui só o resumo e a contagem importam.
  const rows = [{ ...xp, account_id: "<id:2>" }, { ...nubank, account_id: "<id:3>" }, { ...xp, account_id: "<id:4>", name: "Brasilprev", short_name: "Brasilprev" }, { ...nubank, account_id: "<id:5>", name: "Mercado Bitcoin", short_name: "Mercado Bitcoin" }, { ...avenue, account_id: "<id:6>" }];
  it("3 de 5, ganho e % do servidor, e quem continua com o último valor pela ordem da lista", () => {
    const s = batchSummary({ preview, rows, hasValues: true });
    expect(s.countText).toBe("3 de 5 conferidas");
    expect(s.complete).toBe(3);
    expect(s.gains).toEqual([{ currency: "BRL", gain: money("553.05"), percent: "0.55" }]);
    expect(s.skippedNames).toEqual(["Mercado Bitcoin", "Avenue"]);
    expect(s.skippedText).toBe("Mercado Bitcoin e Avenue continuam com o último valor");
  });
  it("uma instituição sem resposta: singular", () => {
    const one = { ...preview, rows: preview.rows.map((r, i) => (i === 4 ? { ...r, complete: true } : r)), complete_count: 4 };
    expect(batchSummary({ preview: one, rows, hasValues: true }).skippedText).toBe("Mercado Bitcoin continua com o último valor");
  });
  it("tudo completo: sem trecho de quem continua", () => {
    const all = { ...preview, rows: preview.rows.map((r) => ({ ...r, complete: true })), complete_count: 5 };
    expect(batchSummary({ preview: all, rows, hasValues: true }).skippedText).toBeNull();
  });
  it("sem nenhum valor: 0 de 5, sem prévia e sem ganho (nunca “R$ 0,00”)", () => {
    expect(batchSummary({ preview: null, rows, hasValues: false })).toMatchObject({ countText: "0 de 5 conferidas", complete: 0, gains: [], skippedText: null });
  });
  it("prévia ainda não chegou: a contagem não inventa número", () => {
    expect(batchSummary({ preview: null, rows, hasValues: true })).toMatchObject({ countText: "— de 5 conferidas", complete: null, gains: [] });
  });
  it("duas moedas ficam separadas, cada uma com o seu ganho", () => {
    const two = { ...preview, gain_by_currency: [...preview.gain_by_currency, { currency: "USD", gain: money("10.00", "USD"), percent: "0.57" }] };
    expect(batchSummary({ preview: two, rows, hasValues: true }).gains.map((g) => g.currency)).toEqual(["BRL", "USD"]);
  });
  it("moeda com ganho desconhecido continua na lista com gain null", () => {
    const unknown = { ...preview, gain_by_currency: [{ currency: "BRL", gain: null, percent: null }] };
    expect(batchSummary({ preview: unknown, rows, hasValues: true }).gains).toEqual([{ currency: "BRL", gain: null, percent: null }]);
  });
});

describe("textos", () => {
  it("botão de salvar no plural certo", () => {
    expect(saveButtonLabel(1)).toBe("Salvar 1 conferência");
    expect(saveButtonLabel(3)).toBe("Salvar 3 conferências");
    expect(saveButtonLabel(null)).toBe("Salvar conferências");
  });
  it("aviso depois de salvar: um texto nas duas larguras; consultora sem a data", () => {
    expect(savedNoticeText({ count: 3, today: TODAY, audience: "self" })).toBe("3 conferências salvas em 15/12.");
    expect(savedNoticeText({ count: 1, today: TODAY, audience: "self" })).toBe("1 conferência salva em 15/12.");
    expect(savedNoticeText({ count: 3, today: TODAY, audience: "consultant", clientName: "Camila" })).toBe("3 conferências salvas na conta de Camila.");
    expect(savedNoticeText({ count: 3, today: TODAY, audience: "consultant", clientName: null })).toBe("3 conferências salvas.");
  });
  it("última conferência: valor e data; sem conferência, “primeira conferência”", () => {
    expect(lastCheckText(xp, TODAY)).toBe("última conferência: R$ 67.000,00 em 30/11");
    expect(lastCheckText(xp, TODAY, { short: true })).toBe("última: R$ 67.000,00 em 30/11");
    expect(lastCheckText(first, TODAY)).toBe("primeira conferência");
    expect(lastCheckText(avenue, TODAY)).toBe("última conferência: US$ 1.741,20 em 31/10");
  });
});

describe("pendingMonths (R-CF10)", () => {
  const p = (month, id) => ({ check_id: id, month, period_start: "x", period_end: "y", start_value: money("1.00"), end_value: money("2.00") });
  it("o mais antigo primeiro, com o texto da SPEC", () => {
    const list = pendingMonths({ pending_answers: [p("2026-10", "c2"), p("2026-09", "c1")] });
    expect(list.map((m) => m.check.check_id)).toEqual(["c1", "c2"]);
    expect(list[1]).toMatchObject({ label: "Outubro ficou sem resposta", link: "Responder sobre outubro" });
  });
  it("sem pendências: lista vazia", () => {
    expect(pendingMonths({ pending_answers: [] })).toEqual([]);
  });
});

describe("valueDropWarning (R-CF11)", () => {
  it("devolve o aviso VALUE_DROP_UNUSUAL da prévia da linha e ignora os outros", () => {
    const w = { code: "VALUE_DROP_UNUSUAL", params: { previous: money("12098.40"), ratio: "0.10" } };
    expect(valueDropWarning({ warnings: [{ code: "OUTRO", params: {} }, w] })).toBe(w);
    expect(valueDropWarning({ warnings: [] })).toBeNull();
    expect(valueDropWarning(null)).toBeNull();
  });
});
