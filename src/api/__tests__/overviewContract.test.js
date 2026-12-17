/** @vitest-environment jsdom */
/**
 * O contrato do `GET /v1/overview`, preso ao exemplo do backend.
 *
 * `overview.example.json` é cópia byte a byte de `fincla-api/docs/contracts/overview.example.json` (guardada lá por um
 * teste contra o modelo Pydantic). Aqui se prova que o cliente ACEITA cada cenário do exemplo sem perder campo, e que a
 * cópia não andou: se o backend mudar o contrato e a cópia for atualizada, o conjunto de chaves abaixo quebra e obriga a
 * rever tipos (`overview.ts`) e telas.
 */
import { afterAll, afterEach, beforeAll, describe, it, expect } from "vitest";
import { setupServer } from "msw/node";
import { HttpResponse, http } from "msw";
import exemplo from "../__fixtures__/overview.example.json";
import { getOverview, OVERVIEW_ENUMS, OVERVIEW_SECTIONS } from "../overview";

const CENARIOS = [
  "overview_current_month",
  "overview_closed_month",
  "overview_two_currencies_unquoted",
  "overview_sections_subset",
  "overview_future_period",
];

/** União das chaves de cada seção entre os cinco cenários. */
const CHAVES = {
  period: ["contains_today", "days", "elapsed_days", "end", "is_whole_month", "start", "state", "today", "up_to", "within_one_month"],
  assessment: ["income_today", "situation", "statement_month", "status", "verdict"],
  totals: ["by_currency", "consolidation", "expense_consolidation", "expenses", "from", "gross_expenses", "has_activity", "income", "income_reference", "known", "refunds", "result", "transaction_count", "up_to"],
  pace: ["applies_to_today", "days_in_month", "diff", "elapsed_days", "expected_to_date", "forecast", "full_month", "growth", "level", "monthly_income", "period_days", "period_income", "points", "spent_to_date"],
  balance: ["account_count", "accounts", "after_unpaid_invoices", "at_date", "available", "basis", "by_currency", "consolidation", "converted_total", "known", "negative", "opening", "opening_date", "overdraft", "reserve_as_of", "reserve_consolidation", "reserve_state", "reserved", "reserved_goals", "total_available", "using_goal_money"],
  alerts: ["all_clear", "as_of_date", "budgets_comfortable", "consolidation", "counts", "days_remaining", "highest_budget_usage_percent", "items", "month_result", "month_result_by_currency", "on_track_summary", "period_end", "period_start", "rhythm_row"],
  invoices_due: ["card_count", "failed_card_count", "failed_cards", "items", "state", "total_due_by_currency"],
  upcoming_recurring: ["from", "items", "to", "total_by_currency"],
  spending_by_category: ["budgets_apply", "consolidation", "from", "rows", "to", "total", "total_by_currency"],
  spending_curve: ["currency", "expected", "from", "last_point_date", "spent", "up_to"],
  recent_transactions: ["items", "limit"],
  budgets: ["budgeted_tag_ids", "history_months", "items", "month"],
};

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const PEDIDO = { organizationId: "org-1", dateStart: "2026-12-01", dateEnd: "2026-12-31" };

async function lerCenario(nome) {
  server.use(http.get("*/v1/overview", () => HttpResponse.json(exemplo[nome])));
  return getOverview(PEDIDO);
}

describe("overview — a cópia do exemplo do backend", () => {
  it("tem os cinco cenários documentados, e só eles", () => {
    expect(Object.keys(exemplo)).toEqual(CENARIOS);
  });

  it("o conjunto de chaves de cada seção é o do contrato (cópia que anda quebra aqui)", () => {
    const uniao = {};
    for (const c of CENARIOS) {
      for (const [secao, valor] of Object.entries(exemplo[c])) {
        if (valor && typeof valor === "object" && !Array.isArray(valor)) {
          uniao[secao] = [...new Set([...(uniao[secao] ?? []), ...Object.keys(valor)])].sort();
        }
      }
    }
    expect(uniao).toEqual(CHAVES);
  });

  it("as seções do exemplo são exatamente as que o cliente conhece", () => {
    const secoes = Object.keys(CHAVES).filter((k) => k !== "period");
    expect(secoes.sort()).toEqual([...OVERVIEW_SECTIONS].sort());
  });
});

describe("overview — o cliente aceita cada cenário sem perder campo", () => {
  for (const nome of CENARIOS) {
    it(`${nome}: tudo que o servidor mandou chega, só os lançamentos recentes são normalizados`, async () => {
      const bruto = exemplo[nome];
      const lido = await lerCenario(nome);
      const { recent_transactions: recebidas, ...restoLido } = lido;
      const { recent_transactions: _, ...restoBruto } = bruto;
      // Dinheiro continua `{amount: string, currency}`: o cliente não desembrulha nada fora dos lançamentos.
      expect(restoLido).toEqual(restoBruto);
      expect(Object.keys(lido)).toEqual(Object.keys(bruto));
      if (bruto.recent_transactions) {
        expect(recebidas.limit).toBe(bruto.recent_transactions.limit);
        expect(recebidas.items).toHaveLength(bruto.recent_transactions.items.length);
      } else {
        expect(recebidas).toBe(bruto.recent_transactions);
      }
    });
  }

  it("seção não pedida: a chave não existe (não vira null nem entra em section_errors)", async () => {
    const lido = await lerCenario("overview_sections_subset");
    for (const ausente of ["totals", "pace", "alerts", "spending_curve", "recent_transactions", "budgets"]) {
      expect(Object.hasOwn(lido, ausente)).toBe(false);
    }
    expect(lido.section_errors.map((e) => e.section)).not.toContain("totals");
  });

  it("section_errors do exemplo: campo indisponível carrega o caminho e os insumos", async () => {
    const lido = await lerCenario("overview_closed_month");
    expect(lido.section_errors).toEqual([{ section: "balance", code: "field_unavailable", field: "balance.opening", inputs: ["opening_summary"] }]);
    expect(lido.balance.opening).toBeNull();
  });

  it("ausência não vira zero: nulos do contrato ficam nulos", async () => {
    const lido = await lerCenario("overview_future_period");
    expect(lido.pace).toBeNull();
    expect(lido.balance.opening).toBeNull();
    expect(lido.period.state).toBe("future");
  });
});

/** Todo valor que o exemplo usa para um enum precisa estar na lista tipada de `overview.ts` (de onde saem os tipos). */
describe("overview — enums do contrato (valores do exemplo × uniões do TypeScript)", () => {
  const cenarios = Object.values(exemplo);
  /** Coleta, em todos os cenários, os valores de `campo` nos caminhos dados (listas são percorridas). */
  const valores = (caminho) => {
    const out = new Set();
    const descer = (no, partes) => {
      if (no == null) return;
      if (Array.isArray(no)) return no.forEach((n) => descer(n, partes));
      if (partes.length === 0) return out.add(no);
      if (typeof no === "object") descer(no[partes[0]], partes.slice(1));
    };
    for (const c of cenarios) descer(c, caminho.split("."));
    return [...out];
  };
  const CAMINHOS = {
    periodState: ["period.state"],
    situationLevel: ["assessment.situation.level"],
    situationCode: ["assessment.situation.code"],
    verdict: ["assessment.verdict"],
    status: ["assessment.status"],
    paceLevel: ["pace.level", "alerts.rhythm_row.level"],
    balanceBasis: ["balance.basis"],
    reserveState: ["balance.reserve_state"],
    invoicesState: ["invoices_due.state"],
    invoiceStatus: ["invoices_due.items.status", "alerts.items.invoice.status", "assessment.situation.figures.invoice_status"],
    categoryKind: ["spending_by_category.rows.kind"],
    sectionErrorCode: ["section_errors.code"],
    alertLevel: ["alerts.items.level"],
    alertType: ["alerts.items.type"],
  };

  for (const [enumName, caminhos] of Object.entries(CAMINHOS)) {
    it(`${enumName}: todo valor do exemplo está na união`, () => {
      const presentes = caminhos.flatMap(valores);
      expect(presentes.length).toBeGreaterThan(0);
      for (const v of presentes) expect(OVERVIEW_ENUMS[enumName]).toContain(v);
    });
  }

  it("não sobra enum tipado sem conferência (cada lista de OVERVIEW_ENUMS tem caminho acima)", () => {
    expect(Object.keys(OVERVIEW_ENUMS).sort()).toEqual(Object.keys(CAMINHOS).sort());
  });

  it("os valores que o servidor realmente manda hoje (erro antigo: 'category', 'period_end', 'on_track' no nível da situação)", () => {
    expect(valores("spending_by_category.rows.kind")).not.toContain("category");
    expect(OVERVIEW_ENUMS.categoryKind).toEqual(["tag", "legacy_name", "uncategorized"]);
    expect(OVERVIEW_ENUMS.balanceBasis).toContain("end_of_period");
    expect(OVERVIEW_ENUMS.balanceBasis).not.toContain("period_end");
    expect(OVERVIEW_ENUMS.situationLevel).toEqual(["good", "attention", "urgent"]);
  });
});
