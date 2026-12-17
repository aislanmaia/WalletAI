import { describe, expect, it } from "vitest";
import { FLOW_QUESTION_TEMPLATES, flowAmountLabel, flowAnswerLabel, flowQuestion } from "../flowAnswerCopy.js";

const today = "2026-12-15";

describe("R-G9: a pergunta do mês, por voz e largura (textos exatos)", () => {
  it("self, computador", () => {
    expect(flowQuestion({ audience: "self", since: "2026-11-30", today })).toBe("Você colocou ou tirou dinheiro daqui desde 30/11?");
  });
  it("self, celular", () => {
    expect(flowQuestion({ audience: "self", since: "2026-11-30", today, isMobile: true })).toBe("Colocou ou tirou dinheiro desde 30/11?");
  });
  it("consultor, computador e celular, com o primeiro nome que o servidor entrega", () => {
    expect(flowQuestion({ audience: "consultant", clientName: "Camila", since: "2026-11-30", today })).toBe("Camila colocou ou tirou dinheiro daqui desde 30/11?");
    expect(flowQuestion({ audience: "consultant", clientName: "Camila", since: "2026-11-30", today, isMobile: true })).toBe("Camila colocou ou tirou desde 30/11?");
  });
  it("consultor sem nome (null ou vazio): “Seu cliente”", () => {
    expect(flowQuestion({ audience: "consultant", clientName: null, since: "2026-11-30", today })).toBe("Seu cliente colocou ou tirou dinheiro daqui desde 30/11?");
    expect(flowQuestion({ audience: "consultant", clientName: "  ", since: "2026-11-30", today, isMobile: true })).toBe("Seu cliente colocou ou tirou desde 30/11?");
  });
  it("o FE não corta nem altera o nome", () => {
    expect(flowQuestion({ audience: "consultant", clientName: "Ana Maria", since: "2026-11-30", today })).toContain("Ana Maria colocou");
  });
  it("sem data (since null/ausente/inválida): a pergunta sai sem o “desde”, nunca com “—” no meio", () => {
    expect(flowQuestion({ audience: "self", since: null, today })).toBe("Você colocou ou tirou dinheiro daqui?");
    expect(flowQuestion({ audience: "self", since: null, today, isMobile: true })).toBe("Colocou ou tirou dinheiro?");
    expect(flowQuestion({ audience: "consultant", clientName: "Camila", today })).toBe("Camila colocou ou tirou dinheiro daqui?");
    expect(flowQuestion({ audience: "consultant", clientName: "Camila", since: "xx", today, isMobile: true })).toBe("Camila colocou ou tirou?");
    expect(flowQuestion({ audience: "consultant", clientName: null, since: null, today })).toBe("Seu cliente colocou ou tirou dinheiro daqui?");
    for (const text of [flowQuestion({ since: null }), flowQuestion({})]) expect(text).not.toContain("—");
  });
  it("o nome do cliente é ignorado para a própria pessoa", () => {
    expect(flowQuestion({ audience: "self", clientName: "Camila", since: "2026-11-30", today })).not.toContain("Camila");
  });
  it("R-G12: a data é “dd/mm/aaaa” fora do ano corrente", () => {
    expect(flowQuestion({ audience: "self", since: "2025-11-30", today })).toBe("Você colocou ou tirou dinheiro daqui desde 30/11/2025?");
  });
  it("audiência desconhecida cai na voz da própria pessoa", () => {
    expect(flowQuestion({ audience: "xyz", since: "2026-11-30", today })).toContain("Você colocou");
  });
  it("O5: nenhum molde põe artigo nem contração antes de um nome (varredura)", () => {
    const all = Object.values(FLOW_QUESTION_TEMPLATES).flatMap((v) => Object.values(v));
    for (const template of all) expect(template).not.toMatch(/\b(d|n)?[oa]s? \{(inst|nome)/);
  });
});

describe("R-G9: respostas e campos", () => {
  it("self: Coloquei / Tirei / Não mexi", () => {
    expect(["added", "withdrew", "untouched"].map((a) => flowAnswerLabel(a, "self"))).toEqual(["Coloquei", "Tirei", "Não mexi"]);
  });
  it("consultor: Colocou / Tirou / Não mexeu", () => {
    expect(["added", "withdrew", "untouched"].map((a) => flowAnswerLabel(a, "consultant"))).toEqual(["Colocou", "Tirou", "Não mexeu"]);
  });
  it("resposta desconhecida ou null não tem rótulo (R-G10: nunca presumir “Não mexi”)", () => {
    expect(flowAnswerLabel(null, "self")).toBeNull();
    expect(flowAnswerLabel("none", "self")).toBeNull();
  });
  it("campo de valor: Quanto colocou / Quanto tirou; “Não mexi” e sem resposta não têm campo", () => {
    expect(flowAmountLabel("added")).toBe("Quanto colocou");
    expect(flowAmountLabel("withdrew")).toBe("Quanto tirou");
    expect(flowAmountLabel("untouched")).toBeNull();
    expect(flowAmountLabel(null)).toBeNull();
  });
});
