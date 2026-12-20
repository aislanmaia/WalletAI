import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  ACCOUNT_TYPES, ACTIONS, CARD_BRANDS, CATEGORY_OPTIONS, FACTORY_CATEGORIES, LIFE_OPTIONS, MOTIVES, OPEN_FINANCE_ENABLED, STEPS,
  accountErrors, canAdvance, cardErrors, goalErrors, goalMonthly, initialState as baseInitialState, reducer, selectedCategories, stepCounterLabel, summaryRows, toSubmitData,
} from "../flowModel.js";

// O "hoje" do cadastro vem do estado (16/12/2026, no fuso escolhido). O relógio do aparelho fica em outro ano de
// propósito: se o modelo o lesse, os prazos abaixo sairiam errados (F-H5).
const TODAY = "2026-12-16";
const initialState = (firstName) => baseInitialState(firstName, TODAY);
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2031, 5, 1, 12)); });
afterAll(() => { vi.useRealTimers(); });

const run = (state, ...actions) => actions.reduce(reducer, state);
const A = ACTIONS;

const filledAccount = (s) => run(s, { type: A.PATCH_ACCOUNT, patch: { name: "Conta principal", type: "checking", balance: "2.450,00" } });
const filledCard = (s) =>
  run(s, { type: A.PATCH_CARD, patch: { hasCard: true, nickname: "Nubank", brand: "mastercard", last4: "7728", closingDay: "3", dueDay: "10", limit: "5.000" } });

/** Estado completo, caminho feliz. */
function happy() {
  let s = initialState("Marina");
  s = run(s, { type: A.TOGGLE_MOTIVE, key: "control_card" }, { type: A.TOGGLE_MOTIVE, key: "save_for_goal" });
  s = filledCard(filledAccount(s));
  s = run(
    s,
    { type: A.PATCH_INCOME, patch: { kind: "fixed", amount: "4.800,00", day: "5" } },
    { type: A.PATCH_GOAL, patch: { name: "Reserva de emergência", amount: "18.000", term: "12" } },
    { type: A.SET_WHATSAPP_ACTIVE, active: true },
  );
  return s;
}

describe("constants", () => {
  it("has the 7 steps in order and Open Finance off", () => {
    expect(STEPS).toEqual(["motive", "account", "card", "income", "goal", "life", "categories", "whatsapp", "done"]);
    expect(OPEN_FINANCE_ENABLED).toBe(false);
  });
  it("maps motives to API keys (spec 9.5)", () => {
    expect(Object.fromEntries(MOTIVES.map((m) => [m.label, m.key]))).toEqual({
      "Entender pra onde vai meu dinheiro": "understand_spending",
      "Controlar o cartão de crédito": "control_card",
      "Juntar dinheiro para uma meta": "save_for_goal",
      "Sair do vermelho": "get_out_of_debt",
      "Organizar com a família": "organize_with_family",
    });
  });
  it("maps account types, brands and categories", () => {
    expect(Object.fromEntries(ACCOUNT_TYPES.map((t) => [t.label, t.value]))).toEqual({
      Corrente: "checking", Poupança: "savings", Investimento: "investment", "Dinheiro em espécie": "wallet",
    });
    expect(Object.fromEntries(CARD_BRANDS.map((b) => [b.label, b.value]))).toEqual({
      Mastercard: "mastercard", Visa: "visa", Elo: "elo", Outro: "other",
    });
    expect(Object.fromEntries(CATEGORY_OPTIONS.map((c) => [c.label, c.id]))).toEqual({
      Moradia: "moradia", Alimentação: "alimentacao", Transporte: "transporte", Lazer: "lazer",
      Saúde: "saude", Assinaturas: "assinaturas", Educação: "educacao",
    });
    expect(selectedCategories(initialState()).map((c) => c.key)).toEqual(FACTORY_CATEGORIES);
    expect(LIFE_OPTIONS).toHaveLength(12);
  });
});

describe("R1 motives", () => {
  it("requires at least one and ignores unchecking the last", () => {
    let s = initialState();
    expect(canAdvance(s)).toBe(false);
    s = run(s, { type: A.TOGGLE_MOTIVE, key: "control_card" });
    expect(canAdvance(s)).toBe(true);
    s = run(s, { type: A.TOGGLE_MOTIVE, key: "control_card" });
    expect(s.motives).toEqual(["control_card"]);
  });
  it("unchecks when there is more than one and rejects unknown keys", () => {
    let s = run(initialState(), { type: A.TOGGLE_MOTIVE, key: "control_card" }, { type: A.TOGGLE_MOTIVE, key: "get_out_of_debt" });
    s = run(s, { type: A.TOGGLE_MOTIVE, key: "control_card" }, { type: A.TOGGLE_MOTIVE, key: "bogus" });
    expect(s.motives).toEqual(["get_out_of_debt"]);
  });
});

describe("R2 account", () => {
  const at = (patch) => run(initialState(), { type: A.PATCH_ACCOUNT, patch });
  it("reads BRL balance and blocks empty / invalid (never becomes 0)", () => {
    expect(accountErrors(at({ name: "Itaú", balance: "1.234,56" }))).toEqual({});
    expect(accountErrors(at({ name: "Itaú", balance: "abc" })).balance).toBeTruthy();
    expect(accountErrors(at({ name: "Itaú", balance: "" })).balance).toBeTruthy();
    expect(accountErrors(at({ name: "  ", balance: "10" })).name).toBeTruthy();
    expect(accountErrors(at({ name: "x", type: "crypto", balance: "10" })).type).toBeTruthy();
  });
  it("gates the account step in canAdvance", () => {
    const s = { ...at({ name: "Itaú", balance: "abc" }), step: 1 };
    expect(canAdvance(s)).toBe(false);
    expect(canAdvance({ ...at({ name: "Itaú", balance: "0,00" }), step: 1 })).toBe(true);
  });
});

describe("R3 / R3b card", () => {
  const card = (patch) => run(initialState(), { type: A.PATCH_CARD, patch: { hasCard: true, nickname: "N", brand: "visa", last4: "1234", closingDay: "3", dueDay: "10", ...patch } });
  it("accepts a complete card with optional limit", () => {
    expect(cardErrors(card({}))).toEqual({});
    expect(cardErrors(card({ limit: "5.000" }))).toEqual({});
  });
  it("requires exactly 4 digits", () => {
    for (const bad of ["", "123", "12345", "12a4", " 123"]) expect(cardErrors(card({ last4: bad })).last4).toBeTruthy();
    expect(cardErrors(card({ last4: "0000" })).last4).toBeUndefined();
  });
  it("validates days 1-31", () => {
    for (const bad of ["", "0", "32", "x", "1.5"]) {
      expect(cardErrors(card({ closingDay: bad })).closingDay).toBeTruthy();
      expect(cardErrors(card({ dueDay: bad })).dueDay).toBeTruthy();
    }
    expect(cardErrors(card({ closingDay: "31", dueDay: "1" }))).toEqual({});
  });
  it("requires nickname and brand; invalid limit blocks", () => {
    expect(cardErrors(card({ nickname: " " })).nickname).toBeTruthy();
    expect(cardErrors(card({ brand: "" })).brand).toBeTruthy();
    expect(cardErrors(card({ limit: "abc" })).limit).toBeTruthy();
  });
  it("canAdvance: 'Não uso cartão' passes; unanswered or incomplete does not", () => {
    const at = (c) => ({ ...c, step: 2 });
    expect(canAdvance(at(initialState()))).toBe(false);
    expect(canAdvance(at(run(initialState(), { type: A.PATCH_CARD, patch: { hasCard: false } })))).toBe(true);
    expect(canAdvance(at(run(initialState(), { type: A.PATCH_CARD, patch: { hasCard: true } })))).toBe(false);
    expect(canAdvance(at(card({})))).toBe(true);
  });
});

describe("income and goal (R6, R7)", () => {
  const at = (income, goal = {}) => ({ ...run(initialState(), { type: A.PATCH_INCOME, patch: income }, { type: A.PATCH_GOAL, patch: goal }), step: 3 });
  it("needs an answer; fixed needs amount and day", () => {
    expect(canAdvance(at({}))).toBe(false);
    expect(canAdvance(at({ kind: "varies" }))).toBe(true);
    expect(canAdvance(at({ kind: "skip" }))).toBe(true);
    expect(canAdvance(at({ kind: "fixed", amount: "", day: "5" }))).toBe(false);
    expect(canAdvance(at({ kind: "fixed", amount: "abc", day: "5" }))).toBe(false);
    expect(canAdvance(at({ kind: "fixed", amount: "4.800,00", day: "" }))).toBe(false);
    expect(canAdvance(at({ kind: "fixed", amount: "4.800,00", day: "32" }))).toBe(false);
    expect(canAdvance(at({ kind: "fixed", amount: "4.800,00", day: "5" }))).toBe(true);
  });
});

describe("goal is its own step: optional, but a chosen goal needs amount and deadline", () => {
  const at = (goal) => ({ ...run(initialState(), { type: A.PATCH_GOAL, patch: goal }), step: 4 });
  it("needs an answer: a goal or 'Nenhuma por enquanto'", () => {
    expect(canAdvance(at({}))).toBe(false);
    expect(canAdvance(at({ none: true }))).toBe(true);
    expect(canAdvance(at({ name: "Viagem", amount: "3.000,00", term: "6" }))).toBe(true);
  });
  it("a chosen goal needs a readable amount and a deadline", () => {
    expect(canAdvance(at({ name: "Viagem" }))).toBe(false);
    expect(canAdvance(at({ name: "Viagem", amount: "3.000,00" }))).toBe(false);
    expect(canAdvance(at({ name: "Viagem", term: "12" }))).toBe(false);
    expect(canAdvance(at({ name: "Viagem", amount: "xx", term: "12" }))).toBe(false);
    expect(goalErrors(at({ name: "Viagem", amount: "xx", term: "12" })).amount).toBe("Confira o valor da meta.");
    expect(canAdvance(at({ name: "Viagem", amount: "0,00", term: "12" }))).toBe(false);
    expect(goalErrors(at({ name: "Viagem", amount: "0", term: "12" })).amount).toBe("Informe um valor maior que zero.");
  });
  it("'Outra data' needs a month after the current one", () => {
    const other = (otherMonth, otherYear) => at({ name: "Viagem", amount: "3.000", term: "other", otherMonth, otherYear });
    expect(canAdvance(other("", "2027"))).toBe(false);
    expect(canAdvance(other("12", "2026"))).toBe(false); // mês atual
    expect(goalErrors(other("11", "2026")).deadline).toBe("Escolha um mês depois deste.");
    expect(canAdvance(other("1", "2027"))).toBe(true);
  });
  it("monthly line: amount ÷ months until the deadline, rounded up", () => {
    expect(goalMonthly(at({ name: "Viagem", amount: "10.000", term: "12" }))).toEqual({ perMonth: 834, deadline: { year: 2027, month: 12, months: 12 } });
    expect(goalMonthly(at({ name: "Viagem", amount: "3.000", term: "other", otherMonth: "3", otherYear: "2027" })).perMonth).toBe(1000);
    expect(goalMonthly(at({ name: "Viagem", amount: "", term: "12" }))).toBeNull();
  });
  it("without the sign-up's today the deadline is unknown, so the goal never closes", () => {
    const s = { ...run(baseInitialState(), { type: A.PATCH_GOAL, patch: { name: "Viagem", amount: "3.000", term: "12" } }), step: 4 };
    expect(s.today).toBeNull();
    expect(goalMonthly(s)).toBeNull();
    expect(canAdvance(s)).toBe(false);
  });
  it("can be skipped", () => {
    const s = run({ ...initialState(), step: 4 }, { type: A.SKIP_STEP });
    expect(s.skipped.goal).toBe(true);
    expect(s.step).toBe(5);
  });
  it("is created with amount and the deadline's last day", () => {
    const s = run(initialState(), { type: A.PATCH_GOAL, patch: { name: "Viagem", amount: "5.000", term: "other", otherMonth: "2", otherYear: "2028" } });
    expect(toSubmitData(s).goal).toEqual({ name: "Viagem", amount: "5.000", deadline: "2028-02-29" });
    expect(summaryRows(s).find((r) => r.key === "goal")).toMatchObject({ value: "Viagem: R$ 5.000,00 até fev/2028", done: true });
  });
  it("an incomplete goal is never created nor shown as done", () => {
    const s = run(initialState(), { type: A.PATCH_GOAL, patch: { name: "Viagem", amount: "5.000" } });
    expect(toSubmitData(s).goal).toBeNull();
    expect(summaryRows(s).find((r) => r.key === "goal")).toMatchObject({ value: "Configurar depois", done: false });
  });
  it("'Nenhuma por enquanto' reads as such and is not 'done'", () => {
    const s = run(initialState(), { type: A.PATCH_GOAL, patch: { none: true } });
    expect(summaryRows(s).find((r) => r.key === "goal")).toMatchObject({ value: "Sem meta por enquanto", done: false });
  });
});

describe("life and suggested categories", () => {
  it("factory categories come without any answer", () => {
    expect(selectedCategories(initialState()).map((c) => c.label)).toEqual(["Alimentação", "Moradia", "Saúde", "Lazer"]);
    expect(selectedCategories(initialState()).some((c) => c.fromYou)).toBe(false);
  });
  it("life answers add categories marked 'from you' (existing ones are reused, new ones are custom)", () => {
    const s = run(initialState(), { type: A.TOGGLE_LIFE, id: "streaming" }, { type: A.TOGGLE_LIFE, id: "pet" }, { type: A.TOGGLE_LIFE, id: "rent" });
    const sel = selectedCategories(s);
    expect(sel.map((c) => c.label)).toEqual(["Assinaturas", "Pet", "Moradia", "Alimentação", "Saúde", "Lazer"]);
    expect(sel.filter((c) => c.fromYou).map((c) => c.label)).toEqual(["Assinaturas", "Pet", "Moradia"]);
    expect(sel.find((c) => c.label === "Pet")).toMatchObject({ flowId: null });
    expect(sel.find((c) => c.label === "Assinaturas")).toMatchObject({ flowId: "assinaturas" });
  });
  it("two life answers that map to the same category give one category", () => {
    const s = run(initialState(), { type: A.TOGGLE_LIFE, id: "rent" }, { type: A.TOGGLE_LIFE, id: "financing" });
    expect(selectedCategories(s).filter((c) => c.label === "Moradia")).toHaveLength(1);
  });
  it("requires at least one category; toggling turns suggestions off and back on", () => {
    let s = { ...initialState(), step: 6 };
    expect(canAdvance(s)).toBe(true);
    s = run(s, ...FACTORY_CATEGORIES.map((key) => ({ type: A.TOGGLE_CATEGORY, key })));
    expect(selectedCategories(s)).toEqual([]);
    expect(canAdvance(s)).toBe(false);
    s = run(s, { type: A.TOGGLE_CATEGORY, key: "lazer" }, { type: A.TOGGLE_CATEGORY, key: "nao-existe" });
    expect(selectedCategories(s).map((c) => c.key)).toEqual(["lazer"]);
    expect(canAdvance(s)).toBe(true);
  });
  it("a category the user creates is added once, case-insensitively, and can be re-enabled", () => {
    let s = run(initialState(), { type: A.ADD_CATEGORY, name: " Presentes " }, { type: A.ADD_CATEGORY, name: "presentes" }, { type: A.ADD_CATEGORY, name: "  " });
    expect(selectedCategories(s).filter((c) => c.label === "Presentes")).toHaveLength(1);
    s = run(s, { type: A.TOGGLE_CATEGORY, key: "c:presentes" });
    expect(selectedCategories(s).some((c) => c.label === "Presentes")).toBe(false);
    s = run(s, { type: A.ADD_CATEGORY, name: "Presentes" });
    expect(selectedCategories(s).some((c) => c.label === "Presentes")).toBe(true);
  });
  it("life is skippable (clears the answers) and never blocks", () => {
    let s = run({ ...initialState(), step: 5 }, { type: A.TOGGLE_LIFE, id: "pet" });
    expect(canAdvance(s)).toBe(true);
    s = run(s, { type: A.SKIP_STEP });
    expect(s).toMatchObject({ step: 6, life: [] });
    expect(s.skipped.life).toBe(true);
  });
  it("submit carries key, name and flowId of the selected categories", () => {
    const s = run(initialState(), { type: A.TOGGLE_LIFE, id: "delivery" });
    expect(toSubmitData(s).categories[0]).toEqual({ key: "c:delivery", name: "Delivery", flowId: null });
    expect(toSubmitData(s).categories.map((c) => c.flowId)).toEqual([null, "alimentacao", "moradia", "saude", "lazer"]);
  });
});

describe("navigation", () => {
  it("next/back clamp and keep the filled data (back only undoes the screen)", () => {
    let s = filledAccount(initialState());
    s = run(s, { type: A.NEXT }, { type: A.NEXT }, { type: A.BACK });
    expect(s.step).toBe(1);
    expect(s.account.name).toBe("Conta principal");
    expect(run(initialState(), { type: A.BACK }).step).toBe(0);
    expect(run({ ...initialState(), step: 8 }, { type: A.NEXT }).step).toBe(8);
  });
  it("skip marks the step and advances; motive and done are not skippable", () => {
    const s = run({ ...initialState(), step: 1 }, { type: A.SKIP_STEP });
    expect(s.skipped.account).toBe(true);
    expect(s.step).toBe(2);
    expect(run(initialState(), { type: A.SKIP_STEP }).step).toBe(0);
    expect(run({ ...initialState(), step: 8 }, { type: A.SKIP_STEP }).step).toBe(8);
  });
  it("editing a skipped step un-skips it", () => {
    let s = run({ ...initialState(), step: 1 }, { type: A.SKIP_STEP });
    s = run(s, { type: A.PATCH_ACCOUNT, patch: { name: "x" } });
    expect(s.skipped.account).toBe(false);
  });
  it("R5: skip-all jumps to the last step and marks everything for later", () => {
    const s = run(initialState("Ana"), { type: A.SKIP_ALL });
    expect(s.step).toBe(8);
    expect(s.skipAll).toBe(true);
    expect(summaryRows(s).every((r) => !r.done)).toBe(true);
  });
  it("goTo accepts ids and indexes, rejects bad ones", () => {
    expect(run(initialState(), { type: A.GO_TO, step: "card" }).step).toBe(2);
    expect(run(initialState(), { type: A.GO_TO, step: 99 }).step).toBe(0);
  });
  it("counter label", () => {
    expect(stepCounterLabel(1)).toBe("1/9");
    expect(stepCounterLabel(8)).toBe("8/9");
    expect(stepCounterLabel(9)).toBe("Pronto");
  });
});

describe("summaryRows (R9)", () => {
  const byKey = (s) => Object.fromEntries(summaryRows(s).map((r) => [r.key, r]));
  it("shows everything configured", () => {
    const rows = byKey(happy());
    expect(summaryRows(happy()).map((r) => r.label)).toEqual(["Conta", "Cartão", "Renda", "Meta", "Categorias", "WhatsApp"]);
    expect(rows.account.value).toBe("Conta principal · Corrente");
    expect(rows.card.value).toBe("Nubank · final 7728");
    expect(rows.income.value).toBe("R$ 4.800,00 por mês, dia 5");
    expect(rows.goal.value).toBe("Reserva de emergência: R$ 18.000,00 até dez/2027");
    expect(rows.categories.value).toBe("Alimentação, Moradia, Saúde, Lazer");
    expect(rows.whatsapp.value).toBe("Conectado");
    expect(Object.values(rows).every((r) => r.done)).toBe(true);
  });
  it("skipped items read 'Configurar depois' (categories: Padrão) and never 'done'", () => {
    let s = initialState();
    s = run({ ...s, step: 1 }, ...Array.from({ length: 7 }, () => ({ type: A.SKIP_STEP })));
    const rows = byKey(s);
    expect(rows.account).toMatchObject({ value: "Configurar depois", done: false });
    expect(rows.card).toMatchObject({ value: "Configurar depois", done: false });
    expect(rows.income).toMatchObject({ value: "Configurar depois", done: false });
    expect(rows.goal).toMatchObject({ value: "Configurar depois", done: false });
    expect(rows.categories).toMatchObject({ value: "Padrão (ajustar depois)", done: false });
    expect(rows.whatsapp).toMatchObject({ value: "Configurar depois", done: false });
  });
  it("a card without an account is never shown as created", () => {
    const s = filledCard(initialState());
    expect(byKey(s).card.done).toBe(false);
  });
  it("varying income reads 'Renda variável'; 'Não uso cartão' is later", () => {
    const s = run(filledAccount(initialState()), { type: A.PATCH_CARD, patch: { hasCard: false } }, { type: A.PATCH_INCOME, patch: { kind: "varies" } });
    expect(byKey(s).income.value).toBe("Renda variável");
    expect(byKey(s).card.value).toBe("Configurar depois");
  });
  it("income 'Prefiro não informar' is later", () => {
    const s = run(initialState(), { type: A.PATCH_INCOME, patch: { kind: "skip" } });
    expect(byKey(s).income).toMatchObject({ value: "Configurar depois", done: false });
  });
});

describe("toSubmitData: timezone (F-K1)", () => {
  it("carries the chosen IANA zone when given, in the happy path and in skipAll", () => {
    expect(toSubmitData(happy(), { timezone: "America/New_York" }).timezone).toBe("America/New_York");
    const skipped = run(initialState("Marina"), { type: A.SKIP_ALL });
    expect(toSubmitData(skipped, { timezone: "Asia/Tokyo" })).toMatchObject({ skipAll: true, timezone: "Asia/Tokyo" });
  });
  it("has no timezone key when none is given (the submit then applies the device or default)", () => {
    expect(toSubmitData(happy())).not.toHaveProperty("timezone");
  });
});

describe("toSubmitData (contract 00-contract.md)", () => {
  it("full journey", () => {
    expect(toSubmitData(happy())).toEqual({
      firstName: "Marina",
      skipAll: false,
      motives: ["control_card", "save_for_goal"],
      account: { name: "Conta principal", type: "checking", balance: "2.450,00" },
      card: { nickname: "Nubank", brand: "mastercard", last4: "7728", closingDay: 3, dueDay: 10, limit: "5.000" },
      income: { kind: "fixed", amount: "4.800,00", day: 5 },
      goal: { name: "Reserva de emergência", amount: "18.000", deadline: "2027-12-31" },
      categories: [
        { key: "alimentacao", name: "Alimentação", flowId: "alimentacao" },
        { key: "moradia", name: "Moradia", flowId: "moradia" },
        { key: "saude", name: "Saúde", flowId: "saude" },
        { key: "lazer", name: "Lazer", flowId: "lazer" },
      ],
    });
  });
  it("card limit may be empty and numbers are numbers", () => {
    const s = run(happy(), { type: A.PATCH_CARD, patch: { limit: "" } });
    expect(toSubmitData(s).card).toMatchObject({ limit: "", closingDay: 3, dueDay: 10 });
  });
  it("skipped steps become null / skip / [] (categories: default)", () => {
    const s = run({ ...happy(), step: 1 }, ...Array.from({ length: 7 }, () => ({ type: A.SKIP_STEP })));
    expect(toSubmitData(s)).toMatchObject({ account: null, card: null, income: { kind: "skip" }, goal: null, categories: [], motives: ["control_card", "save_for_goal"] });
  });
  it("card only exists with an account", () => {
    expect(toSubmitData(filledCard(initialState())).card).toBeNull();
    const noAccount = run(happy(), { type: A.PATCH_ACCOUNT, patch: { balance: "abc" } });
    expect(toSubmitData(noAccount).card).toBeNull();
  });
  it("'Não uso cartão' and varying income", () => {
    const s = run(happy(), { type: A.PATCH_CARD, patch: { hasCard: false } }, { type: A.PATCH_INCOME, patch: { kind: "varies" } });
    expect(toSubmitData(s)).toMatchObject({ card: null, income: { kind: "varies" } });
  });
  it("skip-all sends only org-level data", () => {
    const s = run(happy(), { type: A.SKIP_ALL });
    expect(toSubmitData(s)).toEqual({
      firstName: "Marina", skipAll: true, motives: ["control_card", "save_for_goal"],
      account: null, card: null, income: { kind: "skip" }, goal: null, categories: [],
    });
  });
  it("empty first name and unanswered income", () => {
    const d = toSubmitData(initialState());
    expect(d.firstName).toBe("");
    expect(d.income).toEqual({ kind: "skip" });
    expect(d.motives).toEqual([]);
  });
  it("never leaks an invalid goal amount as a goal", () => {
    const s = run(initialState(), { type: A.PATCH_GOAL, patch: { name: "Viagem", amount: "xx", term: "12" } });
    expect(toSubmitData(s).goal).toBeNull();
  });
});
