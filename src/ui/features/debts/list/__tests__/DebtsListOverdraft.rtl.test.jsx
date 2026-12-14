// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { clearDebtNotice } from "../../shared/debtNotice.jsx";
import { installHttp, ok } from "../../model/hooks/__tests__/debtHttpDouble.js";
import fixtures from "../../../../../api/__fixtures__/debt_family.example.json";
import { DebtsListPage } from "../DebtsListPage.jsx";
vi.mock("../../../../time/useOrganizationToday.js", async () => (await import("../../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let http;
beforeEach(() => { clearRequestMemory(); window.localStorage.clear(); });
afterEach(() => { cleanup(); clearDebtNotice(); http?.uninstall(); http = null; clearRequestMemory(); });

const clone = (x) => JSON.parse(JSON.stringify(x));
const calculated = clone(fixtures.detail_overdraft_calculated);
const declared = clone(fixtures.detail_overdraft_declared);
const agg = (amount) => ({ total: amount ? { amount, currency: "BRL" } : null, by_currency: amount ? [{ amount, currency: "BRL" }] : [], consolidation: { target_currency: "BRL", rates: [], unavailable: null } });

const withOverdrafts = (ids) => {
  const list = clone(fixtures.list);
  const items = [calculated, declared].filter((i) => ids.includes(i.id));
  list.items.push(...items);
  list.groups.push({ family: "overdraft", count: items.length, remaining_total: agg("2066.24"), this_month: agg(null), debt_ids: items.map((i) => i.id) });
  list.totals.future_interest_excluded = [...list.totals.future_interest_excluded, ...items.map((i) => ({ debt_id: i.id, name: i.name }))];
  list.totals.future_interest_excluded_count = list.totals.future_interest_excluded.length;
  return list;
};
const install = (list) => installHttp([
  { method: "GET", match: /adoption-candidates$/, reply: () => ok({ items: [] }) },
  { method: "GET", match: /^\/debts$/, reply: (c) => (c.params.status === "closed" ? ok({ ...fixtures.list, items: [], groups: [] }) : ok(list)) },
]);
const mount = (props = {}) => render(<DebtsListPage organizationId="org-1" navigate={vi.fn()} today="2026-12-05" {...props} />);
const rowOf = (name) => screen.getByRole("link", { name }).closest("[role=row]");

describe("lista com cheque especial", () => {
  it("a linha mostra o saldo de hoje, “sem parcelas” e a taxa; a parcela fica “—”, nunca R$ 0,00 nem “faltam 0”", async () => {
    http = install(withOverdrafts([calculated.id]));
    mount();
    expect(await screen.findByRole("link", { name: "Cheque especial (calculado)" })).toBeTruthy();
    const row = rowOf("Cheque especial (calculado)");
    const t = row.textContent.replace(/\s/g, " ");
    expect(t).toContain("R$ 1.066,24");
    expect(t).toContain("sem parcelas");
    expect(t).toContain("8,00% a.m.");
    expect(t).not.toMatch(/faltam/);
    expect(t).not.toMatch(/R\$ 0,00/);
    const cells = within(row).getAllByRole("cell").map((c) => c.textContent.replace(/\s/g, " "));
    expect(cells.at(-2)).toBe("—"); // parcela
    expect(cells.at(-3)).toBe("—"); // próximo vencimento
  });

  it("o cheque especial calculado não vira aviso de “sem taxa”; a nota diz que ele fica fora dos juros a correr", async () => {
    http = install(withOverdrafts([calculated.id]));
    mount();
    await screen.findByRole("link", { name: "Cheque especial (calculado)" });
    // O aviso segue só com a dívida que de fato está sem taxa (a do exemplo base): 1 dívida, e não é o cheque especial.
    const warning = document.querySelector('[data-spec="L16"]');
    expect(warning.textContent).toMatch(/^! 1 dívida sem taxa informada não entra nesta conta/);
    expect(warning.textContent).toContain("Empréstimo pessoal");
    expect(warning.textContent).not.toContain("Cheque especial");
    expect(screen.getByText(/O cheque especial não entra: não tem prazo/)).toBeTruthy();
  });

  it("celular: a linha diz “juros todo mês” e “sem parcelas”, com o saldo; nada de parcela zerada", async () => {
    http = install(withOverdrafts([calculated.id]));
    mount({ isMobile: true });
    const name = await screen.findByText("Cheque especial (calculado)");
    const row = name.closest('[data-spec="L-M7"]');
    const t = row.textContent.replace(/\s/g, " ");
    expect(t).toContain("R$ 1.066,24");
    expect(t).toContain("juros todo mês");
    expect(t).toContain("sem parcelas");
    expect(t).not.toMatch(/faltam|R\$ 0,00/);
  });

  it("6. o cabeçalho do grupo do cheque especial não fala em “parcela do mês”; o dos demais grupos continua falando", async () => {
    http = install(withOverdrafts([calculated.id]));
    mount();
    await screen.findByRole("link", { name: "Cheque especial (calculado)" });
    const cards = [...document.querySelectorAll('[data-spec="L19"]')].map((c) => c.firstElementChild.textContent.replace(/\s/g, " "));
    const od = cards.find((t) => t.startsWith("Cheque especial"));
    expect(od).toContain("total a pagar");
    expect(od).not.toContain("parcela do mês");
    expect(cards.filter((t) => !t.startsWith("Cheque especial")).every((t) => t.includes("parcela do mês"))).toBe(true);
  });

  it("o declarado aparece “sem taxa”, com o saldo, e segue no aviso de dívida sem taxa", async () => {
    http = install(withOverdrafts([declared.id]));
    mount();
    expect(await screen.findByRole("link", { name: "Cheque especial" })).toBeTruthy();
    const row = rowOf("Cheque especial");
    expect(row.textContent).toContain("sem taxa");
    expect(row.textContent.replace(/\s/g, " ")).toContain("R$ 1.000,00");
    expect(document.querySelector('[data-spec="L16"]').textContent).toMatch(/^! 2 dívidas sem taxa informada não entram nesta conta/);
    expect(screen.queryByText(/O cheque especial não entra/)).toBeNull();
  });
});

describe("R2. lista: declarado fora do Brasil não oferece “Completar taxa” (a lista traz só a moeda)", () => {
  const build = (currency) => {
    const list = withOverdrafts([declared.id]);
    const item = list.items.find((x) => x.id === declared.id);
    item.currency = currency;
    delete item.terms; // a lista (E1) não traz `terms.jurisdiction`: vale a moeda
    list.totals.future_interest_excluded = [{ debt_id: declared.id, name: declared.name }];
    list.totals.future_interest_excluded_count = 1;
    return list;
  };
  const menu = async () => {
    mount({ isMobile: true });
    await screen.findAllByText("Cheque especial");
    fireEvent.click(screen.getByRole("button", { name: "Mais ações de dívidas" }));
    return screen.getByRole("menu", { name: "Mais ações de dívidas" });
  };
  it("USD declarado: sem o atalho", async () => {
    http = install(build("USD"));
    const m = await menu();
    expect(within(m).queryByRole("menuitem", { name: /Completar taxa/ })).toBeNull();
  });
  it("BRL declarado: o atalho continua", async () => {
    http = install(build("BRL"));
    const m = await menu();
    expect(within(m).getByRole("menuitem", { name: "Completar taxa · Cheque especial" })).toBeTruthy();
  });
});
