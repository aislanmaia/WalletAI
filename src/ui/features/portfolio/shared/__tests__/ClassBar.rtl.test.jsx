// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { INVESTMENT_CLASS_COLOR } from "../../../../tokens";
import { ClassBar, classBarParts } from "../ClassBar.jsx";
import { money, rgb } from "./testKit.jsx";

afterEach(cleanup);
const text = (el) => el.textContent.replace(/\s+/g, " ").trim();

const seg = (asset_class, amount, position_count, institution_names = [], currency = "BRL") => ({ asset_class, value: money(amount, currency), share_percent: "0.00", position_count, institution_names, positions: [] });
const BRL = {
  currency: "BRL",
  bar_total: money("98100.95"),
  composition_status: "exact",
  segments: [seg("fixed_income", "56348.00", 2), seg("fund", "20140.65", 1), seg("equity", "6652.00", 2), seg("crypto", "2861.90", 1), seg("unspecified", "12098.40", 0, ["Nubank"])],
  idle_cash: { total: money("5000.00"), by_institution: [{ account_id: "a-xp", name: "XP Investimentos", amount: money("5000.00"), declared: money("4000.00"), pending: money("1000.00"), pending_since: "2026-12-05" }] },
};
const USD = { currency: "USD", bar_total: money("1741.20", "USD"), composition_status: "exact", segments: [seg("equity", "1741.20", 1, [], "USD")], idle_cash: null };

describe("classBarParts (R-I4, R-G13)", () => {
  it("uma parte por classe, na ordem do servidor, com a cor da classe e o valor da classe", () => {
    const parts = classBarParts(BRL);
    expect(parts.map((p) => p.key)).toEqual(["fixed_income", "fund", "equity", "crypto", "unspecified"]);
    expect(parts[0]).toMatchObject({ label: expect.stringContaining("Renda fixa"), amount: "56348.00", currency: "BRL", color: INVESTMENT_CLASS_COLOR.fixed_income });
    expect(parts[4].color).toBe(INVESTMENT_CLASS_COLOR.unspecified);
  });

  it("o dinheiro parado NUNCA é parte da barra (entra no total, fica fora da barra)", () => {
    const parts = classBarParts(BRL);
    expect(parts.some((p) => /idle|parado/i.test(p.key))).toBe(false);
    const total = parts.reduce((sum, p) => sum + Number(p.amount), 0);
    expect(total).toBeCloseTo(98100.95, 2);
  });

  it("contagem: “· n investimento(s)”; “Sem detalhe” cita a instituição", () => {
    const labels = classBarParts(BRL).map((p) => p.label);
    expect(labels).toEqual(["Renda fixa · 2 investimentos", "Fundos · 1 investimento", "Renda variável · 2 investimentos", "Cripto · 1 investimento", "Sem detalhe · Nubank"]);
  });

  it("classe com valor ausente não vira zero: o valor segue null (a legenda mostra “—”)", () => {
    const parts = classBarParts({ ...BRL, segments: [{ ...seg("equity", "1.00", 1), value: null }] });
    expect(parts[0].amount).toBeNull();
  });
});

describe("ClassBar", () => {
  it("barra com 5 fatias (12 de altura), legenda com valor e sem a fatia do parado", () => {
    const { container } = render(<ClassBar breakdown={BRL} title="Em reais · R$ 98.100,95 na barra, por classe" />);
    const bar = container.querySelector("[data-bar]");
    expect(bar.children).toHaveLength(5);
    expect(bar.style.height).toBe("12px");
    expect(bar.querySelector('[data-segment="fixed_income"]').style.background).toBe(rgb(INVESTMENT_CLASS_COLOR.fixed_income));
    expect(container.querySelector('[data-segment="idle_cash"]')).toBeNull();
    expect(screen.getByText("Em reais · R$ 98.100,95 na barra, por classe")).toBeInTheDocument();
    expect(text(container)).toContain("Renda fixa · 2 R$ 56.348,00");
  });

  it("legenda clicável: devolve a classe (R-I16); item é botão, sem sublinhado", () => {
    const onClassPress = vi.fn();
    const { container } = render(<ClassBar breakdown={BRL} onClassPress={onClassPress} />);
    const item = within(container.querySelector("ul")).getByRole("button", { name: /Fundos · 1 investimento, R\$\s20\.140,65/ });
    fireEvent.click(item);
    expect(onClassPress).toHaveBeenCalledWith("fund");
    expect(item.style.textDecoration).not.toBe("underline");
  });

  it("parado: uma linha por instituição, valor, selo estimado e a entrada depois da conferência", () => {
    const onIdlePress = vi.fn();
    const { container } = render(<ClassBar breakdown={BRL} onIdlePress={onIdlePress} today="2026-12-15" />);
    const line = container.querySelector("[data-idle-line]");
    expect(text(line)).toBe("R$ 5.000,00 em XP Investimentos ainda sem detalhe · O que tem aqui? pode estar parado ou aplicado; conte quando quiser · soma no total, fora da barra · R$ 1.000,00 entraram em 05/12 estimado");
    fireEvent.click(within(line).getByRole("button", { name: /O que tem aqui\?/ }));
    expect(onIdlePress).toHaveBeenCalledWith("a-xp");
  });

  it("parado reconhecido (“O resto está parado mesmo”): “Dinheiro parado em …”, sem link e sem selo", () => {
    const { container } = render(<ClassBar breakdown={BRL} acknowledgedIds={["a-xp"]} today="2026-12-15" />);
    const line = container.querySelector("[data-idle-line]");
    expect(text(line)).toBe("Dinheiro parado em XP Investimentos R$ 5.000,00");
    expect(within(line).queryByRole("button")).toBeNull();
    expect(line.textContent).not.toContain("estimado");
  });

  it("parado zero ou ausente: a linha some (nunca “R$ 0,00 sem detalhe”)", () => {
    const zero = { ...BRL, idle_cash: { total: money("0.00"), by_institution: [{ ...BRL.idle_cash.by_institution[0], amount: money("0.00"), pending: null }] } };
    const { container, rerender } = render(<ClassBar breakdown={zero} />);
    expect(container.querySelector("[data-idle-line]")).toBeNull();
    rerender(<ClassBar breakdown={{ ...BRL, idle_cash: null }} />);
    expect(container.querySelector("[data-idle-line]")).toBeNull();
  });

  it("duas instituições com parado: duas linhas, cada uma com o seu “O que tem aqui?” (Q-B1-5)", () => {
    const two = { ...BRL, idle_cash: { total: money("7000.00"), by_institution: [BRL.idle_cash.by_institution[0], { account_id: "a-nu", name: "Nubank", amount: money("2000.00"), declared: money("2000.00"), pending: null, pending_since: null }] } };
    const onIdlePress = vi.fn();
    const { container } = render(<ClassBar breakdown={two} onIdlePress={onIdlePress} />);
    expect(container.querySelectorAll("[data-idle-line]")).toHaveLength(2);
    fireEvent.click(within(container.querySelectorAll("[data-idle-line]")[1]).getByRole("button"));
    expect(onIdlePress).toHaveBeenCalledWith("a-nu");
  });

  it("uma moeda por barra: dólar tem a própria barra, em US$, sem somar com reais", () => {
    const { container } = render(<ClassBar breakdown={USD} title="Em dólar · US$ 1.741,20" />);
    expect(container.querySelector("[data-bar]").dataset.barCurrency).toBe("USD");
    expect(text(container)).toContain("Renda variável · 1 US$ 1.741,20");
    expect(container.textContent).not.toContain("R$");
  });

  it("composição estimada marca a barra com o selo “estimado”", () => {
    render(<ClassBar breakdown={{ ...BRL, composition_status: "estimated", idle_cash: null }} />);
    expect(screen.getByText("estimado")).toBeInTheDocument();
  });

  it("moeda sem fatias: sem barra e sem legenda", () => {
    const { container } = render(<ClassBar breakdown={{ ...USD, segments: [] }} />);
    expect(container.querySelector("[data-bar]")).toBeNull();
  });

  it("celular: alvos de 44 na legenda e a barra nomeada “Divisão por classe, em reais”", () => {
    const { container } = render(<ClassBar breakdown={BRL} isMobile onClassPress={() => {}} />);
    expect(screen.getByRole("button", { name: /Fundos/ }).style.minHeight).toBe("44px");
    expect(container.querySelector("[data-bar]").getAttribute("aria-label")).toBe("Divisão por classe, em reais");
  });

  it("legenda do computador: contagem curta (“· 2”) e inteira com o mouse em cima; celular sempre inteira (I16, I-M7)", () => {
    const { container, unmount } = render(<ClassBar breakdown={BRL} onClassPress={() => {}} />);
    const item = within(container.querySelector("ul")).getByRole("button", { name: /Renda fixa/ });
    expect(item.textContent).toContain("Renda fixa · 2");
    expect(item.textContent).not.toContain("investimentos");
    fireEvent.mouseEnter(item);
    expect(item.textContent).toContain("Renda fixa · 2 investimentos");
    unmount();
    const mobile = render(<ClassBar breakdown={BRL} isMobile onClassPress={() => {}} />);
    expect(within(mobile.container.querySelector("ul")).getByRole("button", { name: /Renda fixa/ }).textContent).toContain("2 investimentos");
  });

  it("legenda do computador em duas colunas e a do celular em uma (I16, I-M7)", () => {
    const desktop = render(<ClassBar breakdown={BRL} />);
    expect(desktop.container.querySelector("ul").style.gridTemplateColumns).toContain("repeat(2");
    desktop.unmount();
    const mobile = render(<ClassBar breakdown={BRL} isMobile />);
    expect(mobile.container.querySelector("ul").style.gridTemplateColumns).not.toContain("repeat(2");
  });
});
