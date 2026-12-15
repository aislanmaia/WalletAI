// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";

import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { TODAY_DATE, routesFor } from "./commitmentsFixture.js";
import { mountMobile, text } from "./mobileMount.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let view;
beforeEach(() => { clearRequestMemory(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); view?.http.uninstall(); vi.useRealTimers(); });
const mount = () => { view = mountMobile({ routes: routesFor() }); return view; };
const headings = () => screen.getAllByRole("heading").map((h) => text(h));

describe("Filtros no celular (CC.49–CC.59)", () => {
  it("Parcelas: números 764,07 e 5.622,62, a lista e Quando alivia; sem gráfico, resumo, avisos nem assinaturas", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Parcelas · 2" }));
    const numbers = await screen.findByTestId("installment-numbers");
    expect(text(numbers)).toBe("Por mêsR$ 764,07Falta pagarR$ 5.622,62");
    expect(headings()).toEqual(["Parcelas neste cartão · 2", "Quando alivia"]);
    const relief = screen.getByRole("region", { name: "Quando alivia" });
    expect([...relief.querySelectorAll("[data-row]")].map((r) => text(r).replace("›", "").trim())).toEqual([
      "Fatura de julho/27termina Notebook Dell (10/10)−R$ 489,90",
      "Fatura de agosto/27termina Geladeira Brastemp Frost Free Inverse 462 litros (12/12)−R$ 274,13",
    ]);
    for (const row of relief.querySelectorAll("[data-row]")) { expect(row.tagName).toBe("DIV"); expect(row.textContent).not.toContain("›"); }
    expect(within(relief).queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByTestId("commitments-chart")).toBeNull();
    expect(screen.getByRole("button", { name: "Parcelas · 2" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("Assinaturas: avisos, a lista e o rodapé; sem números, gráfico, resumo nem parcelas", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Assinaturas · 5" }));
    await screen.findByRole("region", { name: "Assinaturas neste cartão · 5" });
    expect(headings()).toEqual(["Merece atenção · 5", "Assinaturas neste cartão · 5"]);
    expect(screen.queryByTestId("installment-numbers")).toBeNull();
    expect(screen.getByTestId("subscriptions-footer")).toBeTruthy();
  });

  it("voltar para Tudo traz a ordem completa de novo", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Assinaturas · 5" }));
    fireEvent.click(screen.getByRole("button", { name: "Tudo" }));
    expect(await screen.findByRole("region", { name: "Resumo" })).toBeTruthy();
    expect(within(screen.getByTestId("commitments-tab")).getAllByRole("heading")).toHaveLength(6);
  });
});
