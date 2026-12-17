// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { T } from "../../../../tokens";
import { DetailInvite } from "../DetailInvite.jsx";
import { rgb } from "./testKit.jsx";

afterEach(cleanup);
const props = {
  title: "Receba um aviso 30 dias antes de cada vencimento",
  body: "É só contar o que são os R$ 12.098,40 sem detalhe em Nubank.",
  primaryLabel: "Contar o que tem em Nubank",
};

describe("DetailInvite", () => {
  it("título, texto e os dois botões, sobre `blueLight` com texto `blueDeep`", () => {
    const { container } = render(<DetailInvite {...props} onPrimary={() => {}} onLater={() => {}} />);
    expect(screen.getByText(props.title)).toBeInTheDocument();
    expect(screen.getByText(props.body)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Contar o que tem em Nubank" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Agora não" })).toBeInTheDocument();
    expect(container.firstChild.style.background).toBe(rgb(T.blueLight));
    expect(screen.getByText(props.title).style.color).toBe(rgb(T.blueDeep));
  });

  it("cada botão chama o seu callback", () => {
    const onPrimary = vi.fn();
    const onLater = vi.fn();
    render(<DetailInvite {...props} onPrimary={onPrimary} onLater={onLater} />);
    fireEvent.click(screen.getByRole("button", { name: "Contar o que tem em Nubank" }));
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(onPrimary).toHaveBeenCalledTimes(1);
    expect(onLater).toHaveBeenCalledTimes(1);
  });

  it("sem `onLater` não há “Agora não”; o texto do corpo aceita destaque (nó React)", () => {
    render(<DetailInvite {...props} body={<>É só contar o que são os <strong>R$ 12.098,40</strong> sem detalhe.</>} onPrimary={() => {}} />);
    expect(screen.queryByRole("button", { name: "Agora não" })).toBeNull();
    expect(screen.getByText("R$ 12.098,40").tagName).toBe("STRONG");
  });

  it("celular (I-M14): ícone de 36 ao lado do texto, botões lado a lado, padding de CARD_PAD.mobile", () => {
    const { container } = render(<DetailInvite {...props} isMobile onPrimary={() => {}} onLater={() => {}} />);
    const section = container.querySelector("[data-detail-invite]");
    expect(section.style.flexDirection).toBe("row");
    expect(section.style.padding).toBe("14px 16px");
    const icon = section.querySelector("span[aria-hidden='true']");
    expect(icon.style.width).toBe("36px");
    const buttons = screen.getByRole("button", { name: "Agora não" }).parentElement;
    expect(buttons.style.flexDirection).toBe("row");
    expect(buttons.contains(screen.getByRole("button", { name: props.primaryLabel }))).toBe(true);
  });

  it("celular: o mesmo texto, botões de 44 de altura", () => {
    render(<DetailInvite {...props} isMobile onPrimary={() => {}} onLater={() => {}} />);
    expect(screen.getByRole("button", { name: "Agora não" }).style.minHeight).toBe("44px");
  });

  it("enquanto grava, os botões ficam desabilitados (sem toque duplo)", () => {
    render(<DetailInvite {...props} busy onPrimary={() => {}} onLater={() => {}} />);
    expect(screen.getByRole("button", { name: "Agora não" })).toBeDisabled();
  });
});
