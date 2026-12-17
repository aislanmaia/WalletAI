// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { T } from "../../../../tokens";
import { ValueOriginTag } from "../ValueOriginTag.jsx";
import { rgb } from "./testKit.jsx";

afterEach(cleanup);

describe("ValueOriginTag", () => {
  it.each([
    ["estimated", "estimado"],
    ["unspecified", "sem detalhe"],
    ["stale", "falta conferir"],
    ["missing_answer", "sem resposta"],
    ["idle", "sem detalhe"],
  ])("kind %s escreve “%s” por padrão", (kind, text) => {
    render(<ValueOriginTag kind={kind} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("label substitui o texto padrão (“R$ 5.000,00 sem detalhe · o que tem aqui?”)", () => {
    render(<ValueOriginTag kind="idle" label="R$ 5.000,00 sem detalhe" />);
    expect(screen.getByText("R$ 5.000,00 sem detalhe")).toBeInTheDocument();
  });

  it("estimado é só informação: cinza (`inkMid` sobre `grayLight`), sem bolinha", () => {
    const { container } = render(<ValueOriginTag kind="estimated" />);
    const tag = container.firstChild;
    expect(tag.style.color).toBe(rgb(T.inkMid));
    expect(tag.style.background).toBe(rgb(T.grayLight));
    expect(container.querySelector("[data-dot]")).toBeNull();
  });

  it.each(["unspecified", "stale", "missing_answer", "idle"])("%s pede ação: âmbar com bolinha e o texto escrito (cor não é o único sinal)", (kind) => {
    const { container } = render(<ValueOriginTag kind={kind} />);
    const tag = container.firstChild;
    expect(tag.style.color).toBe(rgb(T.amberInk));
    expect(tag.style.background).toBe(rgb(T.amberLight));
    expect(container.querySelector("[data-dot]").style.background).toBe(rgb(T.amber));
    expect(tag.textContent.length).toBeGreaterThan(0);
  });

  it("kind desconhecido não desenha nada", () => {
    const { container } = render(<ValueOriginTag kind="whatever" />);
    expect(container).toBeEmptyDOMElement();
  });
});
