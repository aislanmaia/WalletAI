// F-H5: nada em `src/` calcula "hoje" com o relógio/fuso do aparelho nem lê `paid_at`, fora de `src/ui/time/` e das
// quatro listas de exceção (uma por dono). A lista só encolhe.
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { PENDING_NEW_TRANSACTION } from "../lock/pendingNewTransaction.js";
import { PENDING_ONBOARDING } from "../lock/pendingOnboarding.js";
import { PENDING_SWEEP } from "../lock/pendingSweep.js";
import { PERMANENT_EXCEPTIONS } from "../lock/permanentExceptions.js";
import { checkLock, isScanned, scanText } from "../lock/scan.js";

const ROOT = path.resolve(import.meta.dirname, "../../../..");
const LISTS = [PERMANENT_EXCEPTIONS, PENDING_SWEEP, PENDING_ONBOARDING, PENDING_NEW_TRANSACTION];

/** Junta as listas: o permitido de um arquivo é a soma do que cada dono lista para ele. */
function mergeLists(lists) {
  const merged = {};
  for (const list of lists) {
    for (const [file, counts] of Object.entries(list)) {
      merged[file] ??= {};
      for (const [name, n] of Object.entries(counts)) merged[file][name] = (merged[file][name] ?? 0) + n;
    }
  }
  return merged;
}

function readSources() {
  const files = {};
  (function walk(dir) {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else {
        const rel = path.relative(ROOT, full).split(path.sep).join("/");
        if (isScanned(rel)) files[rel] = readFileSync(full, "utf8");
      }
    }
  })(path.join(ROOT, "src"));
  return files;
}

describe("the real tree", () => {
  it("has no device-today / paid_at read outside the foundation and the four exception lists", () => {
    expect(checkLock({ files: readSources(), exceptions: mergeLists(LISTS) })).toEqual([]);
  });
  it("has exactly the four exception lists, each with the owner's note", () => {
    expect(LISTS).toHaveLength(4);
    for (const file of ["permanentExceptions", "pendingSweep", "pendingOnboarding", "pendingNewTransaction"]) {
      expect(readFileSync(path.join(ROOT, `src/ui/time/lock/${file}.js`), "utf8")).toMatch(/^\/\//);
    }
  });
  it("lists only the permanent exceptions of UTC calendar arithmetic (the demo API is F-2's, pending)", () => {
    expect(Object.keys(PERMANENT_EXCEPTIONS).sort()).toEqual([
      "src/ui/App.jsx",
      "src/ui/components/LocaleDatePicker.jsx",
      "src/ui/features/accounts/AdjustBalanceModal.jsx",
      "src/ui/features/accounts/TransferModal.jsx",
      "src/ui/features/aiApps/catalog.js", // dias civis do aparelho: "Hoje 14:32" / "Ontem" (não é dinheiro)
      "src/ui/features/cardTransactions/ledgerHistory.js",
      "src/ui/features/cards/demo/demoCardsApi.js",
      "src/ui/features/consultant/HealthScoreControl.jsx", // instante: "pontuação calculada há N horas"
      "src/ui/features/consultant/PortfolioExpenseDistribution.jsx",
      "src/ui/features/export/ExportPanel.jsx",
      "src/ui/features/goals/ContributionModal.jsx",
      "src/ui/features/novaTransacao/NovaTransacaoModal.jsx", // F-H3: data sugerida do lançamento
      "src/ui/features/onboarding/onboardingApi.js",
      "src/ui/features/onboarding/submitConversationalOnboarding.js",
      "src/ui/features/timezone/newTransaction/OrgDayHint.jsx", // F-H3: dia do usuário comparado com o da organização
      "src/ui/pages/consultant/ConsultantClientsPage.jsx",
      "src/ui/pages/consultant/ConsultantInsightsPage.jsx",
      "src/ui/pages/consultant/ConsultantPainelPage.jsx",
    ]);
    // O F-2 esvaziou a lista dele (a demonstração e o calendário trocaram o "hoje" do aparelho pela fundação).
    expect(PENDING_SWEEP).toEqual({});
    // O T-1 (cadastro) esvaziou a dele: a prévia da recorrência e a data do cadastro recebem o dia do fuso escolhido.
    expect(PENDING_ONBOARDING).toEqual({});
  });
});

describe("the lock itself fails when it should", () => {
  const FILE = "src/ui/features/foo/Foo.jsx";
  const lock = (text, exceptions = {}) => checkLock({ files: { [FILE]: text }, exceptions });

  it("fails on a new `todayLocalYmd(`", () => {
    const problems = lock("const t = todayLocalYmd();");
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("todayLocalYmd(");
  });
  it("fails on a new `paid_at` or `paidAt` read", () => {
    expect(lock("const d = tx.paid_at;")[0]).toContain("paid_at");
    expect(lock("const d = tx.paidAt;")[0]).toContain("paid_at");
  });
  it("fails on the other patterns, including a default parameter and the onboarding helper", () => {
    for (const code of [
      "function f(today = localToday()) {}",
      "const x = useToday();",
      "new Date().toISOString().slice(0, 10)",
      "new Date().toISOString().slice(0,10)",
      "Intl.DateTimeFormat().resolvedOptions().timeZone",
      "formatLocalIsoDate(new Date())",
    ]) expect(lock(code), code).toHaveLength(1);
  });
  it("fails on an ISO-locale toLocaleDateString / DateTimeFormat (en-CA, sv)", () => {
    for (const code of [
      'new Date().toLocaleDateString("en-CA")',
      "d.toLocaleDateString('sv-SE')",
      'x.toLocaleDateString("sv", { timeZone })',
      'new Intl.DateTimeFormat("en-CA").format(now)',
      'x.toLocaleDateString("fr-CA")',
    ]) expect(lock(code).length, code).toBeGreaterThan(0); // `new Date().toLocale…` conta nos dois padrões
  });
  it("fails on a local-day builder even with blank lines or a comment between `new Date();` and `.getFullYear()`", () => {
    for (const code of [
      "const today = new Date();\n\n  const y = today.getFullYear();",
      "const today = new Date();\n  // o ano\n  const y = today.getFullYear();",
      "const today = new Date();\n\n\n  // o ano\n\n  const y = today.getFullYear();",
    ]) expect(lock(code), code).toHaveLength(1);
    expect(lock("const today = new Date();\n  const x = 1;\n  const y = other.getFullYear();")).toEqual([]);
  });
  it("fails on `new Date()` as the default value of a parameter", () => {
    for (const code of ["function f(x, now = new Date()) {}", "export const g = (today = new Date()) => today;", "function h(a, hoje = new Date(), b) {}"]) {
      const problems = lock(code);
      expect(problems, code).toHaveLength(1);
      expect(problems[0]).toContain("default parameter");
    }
    expect(lock("const stamp = new Date();")).toEqual([]);
  });
  it("fails on the device day by other roads: fr-CA, a clock-derived toLocaleDateString, Date.now() as a date, toJSON().slice, getDay on the clock", () => {
    for (const code of [
      'new Date(Date.now()).toLocaleDateString("fr-CA")',
      'new Date().toLocaleDateString("pt-BR", { weekday: "long" })',
      'new Date(Date.now()).toLocaleDateString()',
      "const m = new Date(Date.now()).getMonth();",
      "new Date().toJSON().slice(0, 10)",
      "const wd = new Date().getDay();",
      "const wd = new Date(Date.now()).getDay();",
    ]) expect(lock(code).length, code).toBeGreaterThan(0);
  });
  it("fails on `new Date()` as a default inside a destructured parameter (the `}` after it)", () => {
    expect(lock("export function f({ a, now = new Date() }) {}")).toHaveLength(1);
    expect(lock("export function f({ now = new Date() } = {}) {}")).toHaveLength(1);
  });
  it("does not flag formatting a date the caller supplies", () => {
    for (const code of ['d.toLocaleDateString("pt-BR")', "const wd = new Date(y, m, 1).getDay();", 'new Date(value).toLocaleDateString("pt-BR")']) {
      expect(lock(code), code).toEqual([]);
    }
  });
  it("fails on the user's today in a file outside the closed allowlist (money screens never use it)", () => {
    for (const code of ["const d = useUserToday();", "const d = userTodayYmd({ now, userTimezone });", "today={userDay || block.today} /* useUserToday() */"]) {
      expect(lock(code).length, code).toBeGreaterThan(0);
    }
    expect(lock("const d = useUserToday();", { [FILE]: { "useUserToday(": 1 } })).toEqual([]);
  });
  it("does not flag a human-readable locale", () => {
    expect(lock('d.toLocaleDateString("pt-BR")')).toEqual([]);
  });
  it("fails on `new Date().getFullYear/getMonth/getDate(` today reads", () => {
    for (const code of ["const y = new Date().getFullYear();", "const m = new Date().getMonth() + 1;", "const d = new Date().getDate();"]) {
      expect(lock(code), code).toHaveLength(1);
    }
  });
  it("fails on a local-day builder: `new Date()` followed by its getFullYear (the todayParts / todayIsoDate shape)", () => {
    expect(lock("export function todayParts() {\n  const n = new Date();\n  return { year: n.getFullYear() };\n}")).not.toEqual([]);
    expect(lock("function f() {\n  const d = new Date();\n  return `${d.getFullYear()}-${d.getMonth()}`;\n}")).not.toEqual([]);
  });
  it("fails on a caller of `todayParts(`", () => {
    expect(lock("const { year } = todayParts();")).toHaveLength(1);
  });
  it("passes when the exception list allows exactly that many", () => {
    expect(lock("todayLocalYmd(); todayLocalYmd();", { [FILE]: { "todayLocalYmd(": 2 } })).toEqual([]);
  });
  it("fails on one MORE than the list allows", () => {
    expect(lock("todayLocalYmd(); todayLocalYmd();", { [FILE]: { "todayLocalYmd(": 1 } })).toHaveLength(1);
  });
  it("fails when the list is stale (the list only shrinks)", () => {
    expect(lock("const a = 1;", { [FILE]: { "todayLocalYmd(": 1 } })[0]).toContain("Lower it");
    expect(checkLock({ files: {}, exceptions: { [FILE]: { "todayLocalYmd(": 1 } } })[0]).toContain("Remove it from the list");
  });
  it("does not count the definition of an old helper, only its callers", () => {
    expect(lock("export function localToday(now = new Date()) {}\nexport const useToday = () => 1;")).toEqual([]);
    expect(scanText("export function localToday(now) {}\nconst a = localToday();")).toEqual({ "localToday(": 1 });
  });
  it("skips tests, fixtures and the foundation folder", () => {
    for (const file of ["src/ui/features/foo/__tests__/Foo.test.js", "src/ui/Foo.rtl.test.jsx", "src/api/__fixtures__/x.json", "src/ui/time/zonedFormat.js", "src/test/helper.js"]) {
      expect(checkLock({ files: { [file]: "todayLocalYmd(); paid_at" }, exceptions: {} })).toEqual([]);
    }
  });
});
