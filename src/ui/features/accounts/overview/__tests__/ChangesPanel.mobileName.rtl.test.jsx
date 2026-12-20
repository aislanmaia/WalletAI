/** @vitest-environment jsdom */

// D9 (QA): no celular a linha do “O que mudou” dava metade da largura ao nome (grade 1fr 1fr) e “Conta Corrente QA” saía
// cortado. O nome é a peça elástica da linha e o selo tem o tamanho que tem; só nome comprido ganha reticências.
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { buildOverview } from "../../../../pages/__tests__/accountsOverviewBuilder.js";
import { ChangesPanel } from "../ChangesPanel.jsx";

afterEach(cleanup);

const overview = buildOverview({
  cash: [{ id: "c1", name: "Conta Corrente QA", balance: "12530.88" }],
  changes: { cash: { month: "2026-12", items: [{ account_id: "c1", name: "Conta Corrente QA", amount: { amount: "-2469.12", currency: "BRL" } }] }, changed_count: 1 },
});

describe("ChangesPanel no celular (D9)", () => {
  it("o nome divide a linha com o selo sem ficar preso à metade da largura", () => {
    render(<ChangesPanel overview={overview} isMobile today="2026-12-18" />);
    const row = screen.getByRole("button", { name: "Conta Corrente QA" });
    const nameEl = [...row.querySelectorAll("span")].filter((s) => s.textContent === "Conta Corrente QA").pop();
    const slot = nameEl.parentElement.parentElement; // wrapper do nome dentro da linha elástica
    expect(slot.style.flex).toBe("1 1 auto");
    expect(slot.style.minWidth).toBe("0px");
    const line = slot.parentElement;
    expect(line.style.display).toBe("flex");
    expect(line.style.gridColumn).toBe("1 / -1");
    expect(line.lastElementChild.style.flex).toMatch(/^none|0 0 auto/);
  });
});
