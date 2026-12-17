// @vitest-environment jsdom
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { T } from "../../../../tokens";
import { AuthorMeta, authorText } from "../AuthorMeta.jsx";
import { rgb } from "./testKit.jsx";

afterEach(cleanup);

describe("authorText (R-G15): as quatro variantes", () => {
  it.each([
    [{ kind: "consultant", name: "Ricardo" }, "por Ricardo"],
    [{ kind: "consultant", name: null }, "por quem acompanha suas finanças"],
    [{ kind: "connector", name: null, consultant: false }, "por um assistente de IA conectado"],
    [{ kind: "connector", name: "Ricardo", consultant: true }, "por Ricardo, com um assistente de IA"],
    [{ kind: "connector", name: null, consultant: true }, "por quem acompanha suas finanças, com um assistente de IA"],
  ])("%j → %s", (label, expected) => {
    expect(authorText(label)).toBe(expected);
  });

  it("null (a própria pessoa) e tipo desconhecido: nada", () => {
    expect(authorText(null)).toBeNull();
    expect(authorText(undefined)).toBeNull();
    expect(authorText({ kind: "self" })).toBeNull();
  });

  it("nome em branco conta como sem nome", () => {
    expect(authorText({ kind: "consultant", name: "  " })).toBe("por quem acompanha suas finanças");
  });
});

describe("AuthorMeta", () => {
  it("null não desenha nada (nem o verbo)", () => {
    const { container } = render(<AuthorMeta recordedBy={null} verb="conferido em 30/11" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("inline: “conferido em 30/11 · por Ricardo” em `TYPE.rowMeta` `inkGhost`", () => {
    const { container } = render(<AuthorMeta recordedBy={{ kind: "consultant", name: "Ricardo" }} verb="conferido em 30/11" variant="inline" />);
    expect(container.textContent).toBe("conferido em 30/11 · por Ricardo");
    expect(container.firstChild.style.color).toBe(rgb(T.inkGhost));
    expect(container.firstChild.style.fontSize).toBe("12px");
  });

  it("sem verbo: só “por Ricardo”", () => {
    const { container } = render(<AuthorMeta recordedBy={{ kind: "consultant", name: "Ricardo" }} />);
    expect(container.textContent).toBe("por Ricardo");
  });

  it("variante “after”: continua uma frase da tela (“ · por Ricardo”)", () => {
    const { container } = render(<AuthorMeta recordedBy={{ kind: "connector", name: null, consultant: false }} variant="after" />);
    expect(container.textContent).toBe(" · por um assistente de IA conectado");
  });
});
