// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SnoozedAlertsLine } from "../SnoozedAlertsLine.jsx";
import { SnoozedAlertsPanel } from "../SnoozedAlertsPanel.jsx";
import { avenue, cdb, snoozedItem, TODAY } from "./alertFixtures.js";

afterEach(cleanup);
const one = { count: 1, next_return_on: "2026-12-22", items: [snoozedItem] };
const two = { count: 2, next_return_on: "2026-12-22", items: [snoozedItem, { action_id: "act-2", alert: avenue, snooze_until: "2026-12-31" }] };

describe("SnoozedAlertsLine (R-AV7)", () => {
  it("1 adiado: a linha cita o aviso e a volta; “Ver” abre o painel", () => {
    const onSee = vi.fn();
    render(<SnoozedAlertsLine snoozed={one} today={TODAY} onSee={onSee} />);
    expect(screen.getByText("1 aviso adiado · o aviso do CDB XP 110% do CDI volta em 22/12")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver" }));
    expect(onSee).toHaveBeenCalled();
  });

  it("vários: “n avisos adiados · o próximo volta em …”", () => {
    render(<SnoozedAlertsLine snoozed={two} today={TODAY} onSee={() => {}} />);
    expect(screen.getByText("2 avisos adiados · o próximo volta em 22/12")).toBeInTheDocument();
  });

  it("nenhum adiado ou dado ausente: não desenha a linha (sem “0 avisos”)", () => {
    const { container, rerender } = render(<SnoozedAlertsLine snoozed={{ count: 0, next_return_on: null, items: [] }} today={TODAY} onSee={() => {}} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<SnoozedAlertsLine snoozed={null} today={TODAY} onSee={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("SnoozedAlertsPanel", () => {
  it("lista os adiados com selo, nome e “volta em dd/mm”; título com a contagem", () => {
    render(<SnoozedAlertsPanel snoozed={two} today={TODAY} onRestore={() => {}} onClose={() => {}} />);
    const dialog = screen.getByRole("dialog", { name: "Avisos adiados · 2" });
    expect(within(dialog).getByText("CDB XP 110% do CDI")).toBeInTheDocument();
    expect(within(dialog).getByText("volta em 22/12")).toBeInTheDocument();
    expect(within(dialog).getByText("Avenue")).toBeInTheDocument();
    expect(within(dialog).getByText("volta em 31/12")).toBeInTheDocument();
    expect(within(dialog).getByText("vence em 25 dias")).toBeInTheDocument();
    expect(within(dialog).getByText("falta conferir")).toBeInTheDocument();
  });

  it("“Trazer de volta” chama onRestore com o item daquela linha", () => {
    const onRestore = vi.fn();
    render(<SnoozedAlertsPanel snoozed={two} today={TODAY} onRestore={onRestore} onClose={() => {}} />);
    fireEvent.click(screen.getAllByRole("button", { name: /Trazer de volta/ })[1]);
    expect(onRestore).toHaveBeenCalledWith(two.items[1]);
  });

  it("linha em andamento fica desabilitada (sem toque duplo)", () => {
    render(<SnoozedAlertsPanel snoozed={one} today={TODAY} busyId="act-1" onRestore={() => {}} onClose={() => {}} />);
    expect(screen.getByRole("button", { name: /Trazer de volta/ })).toBeDisabled();
  });

  it("vazio (trouxe o último de volta): “Nenhum aviso adiado.”", () => {
    render(<SnoozedAlertsPanel snoozed={{ count: 0, next_return_on: null, items: [] }} today={TODAY} onRestore={() => {}} onClose={() => {}} />);
    expect(screen.getByText("Nenhum aviso adiado.")).toBeInTheDocument();
  });

  it("erro de leitura: mensagem e “Tentar de novo”", () => {
    const onRetry = vi.fn();
    render(<SnoozedAlertsPanel snoozed={null} error onRetry={onRetry} today={TODAY} onRestore={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(onRetry).toHaveBeenCalled();
    expect(screen.getByText("Não foi possível carregar os avisos adiados.")).toBeInTheDocument();
  });

  it("carregando: esqueleto, sem “Nenhum aviso adiado.”", () => {
    render(<SnoozedAlertsPanel snoozed={null} loading today={TODAY} onRestore={() => {}} onClose={() => {}} />);
    expect(document.querySelector("[data-state='loading']")).not.toBeNull();
    expect(screen.queryByText("Nenhum aviso adiado.")).toBeNull();
  });

  it("celular: folha com o mesmo conteúdo", () => {
    render(<SnoozedAlertsPanel snoozed={one} today={TODAY} isMobile onRestore={() => {}} onClose={() => {}} />);
    expect(screen.getByRole("dialog", { name: "Avisos adiados · 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Trazer de volta/ })).toBeInTheDocument();
  });
});
