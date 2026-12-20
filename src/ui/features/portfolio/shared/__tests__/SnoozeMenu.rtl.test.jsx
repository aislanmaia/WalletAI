// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SnoozeMenu } from "../SnoozeMenu.jsx";
import { avenue, cdb, TODAY } from "./alertFixtures.js";

afterEach(cleanup);

function Host({ alert = cdb, ...props }) {
  const ref = React.useRef(null);
  return (
    <div>
      <button ref={ref} type="button">gatilho</button>
      <SnoozeMenu alert={alert} today={TODAY} anchorRef={ref} onPick={() => {}} onClose={() => {}} {...props} />
    </div>
  );
}

describe("SnoozeMenu", () => {
  it("desktop: cabeçalho “Lembrar de novo” e exatamente as opções do servidor, com data dd/mm", () => {
    render(<Host />);
    expect(screen.getByText("Lembrar de novo")).toBeInTheDocument();
    const items = screen.getAllByRole("menuitem").map((i) => i.textContent);
    expect(items).toEqual(["Em 7 dias (22/12)", "7 dias antes de vencer (02/01)", "No dia em que vence (09/01)"]);
  });

  it("não inventa data: o aviso de instituição só mostra as 2 opções que o servidor mandou", () => {
    render(<Host alert={avenue} />);
    expect(screen.getAllByRole("menuitem")).toHaveLength(2);
    expect(screen.queryByText(/vence/)).toBeNull();
  });

  it("escolher uma opção manda o `until` do servidor, não uma data calculada", () => {
    const onPick = vi.fn();
    render(<Host onPick={onPick} />);
    fireEvent.click(screen.getByRole("menuitem", { name: /7 dias antes de vencer/ }));
    expect(onPick).toHaveBeenCalledWith("2027-01-02");
  });

  it("Esc fecha sem escolher", () => {
    const onClose = vi.fn();
    const onPick = vi.fn();
    render(<Host onClose={onClose} onPick={onPick} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
    expect(onPick).not.toHaveBeenCalled();
  });

  it("sem opções do servidor: diz que não há datas e não oferece nada para escolher", () => {
    render(<Host alert={{ ...cdb, snooze_options: [] }} />);
    expect(screen.queryAllByRole("menuitem")).toHaveLength(0);
    expect(screen.getByText("Não há datas para adiar este aviso.")).toBeInTheDocument();
  });

  it("celular: folha “Adiar o aviso do …” (vencimento) ou “… de …” (sem atualizar), com Cancelar", () => {
    const onClose = vi.fn();
    const { rerender } = render(<Host isMobile onClose={onClose} />);
    expect(screen.getByRole("dialog", { name: "Adiar o aviso do CDB XP 110% do CDI" })).toBeInTheDocument();
    rerender(<Host isMobile alert={avenue} onClose={onClose} />);
    expect(screen.getByRole("dialog", { name: "Adiar o aviso de Avenue" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
  });
});
