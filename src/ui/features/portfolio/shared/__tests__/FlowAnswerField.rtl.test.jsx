// @vitest-environment jsdom
import React, { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { T } from "../../../../tokens";
import { FlowAnswerField, prefillText } from "../FlowAnswerField.jsx";
import { money, rgb } from "./testKit.jsx";

afterEach(cleanup);

const TRANSFER = { kind: "transfer", id: "t1", on: "2026-12-05", amount: money("1000.00"), direction: "added" };
const PREFILL = { flow_answer: "added", amount: money("1000.00"), items: [TRANSFER] };

function Harness({ initial = { answer: null, amount: "" }, onChange = () => {}, ...props }) {
  const [state, setState] = useState(initial);
  return (
    <FlowAnswerField
      audience="self" since="2026-11-30" today="2026-12-15" currency="BRL" institutionShortName="XP"
      {...props} answer={state.answer} amount={state.amount}
      onChange={(next) => { setState(next); onChange(next); }}
    />
  );
}

describe("FlowAnswerField · textos por voz e largura (R-G9, R-CF4)", () => {
  it.each([
    ["self", false, undefined, "Você colocou ou tirou dinheiro daqui desde 30/11?"],
    ["self", true, undefined, "Colocou ou tirou dinheiro desde 30/11?"],
    ["consultant", false, "Camila", "Camila colocou ou tirou dinheiro daqui desde 30/11?"],
    ["consultant", true, "Camila", "Camila colocou ou tirou desde 30/11?"],
    ["consultant", false, null, "Seu cliente colocou ou tirou dinheiro daqui desde 30/11?"],
    ["consultant", true, null, "Seu cliente colocou ou tirou desde 30/11?"],
  ])("%s · celular=%s · %s → %s", (audience, compact, clientName, expected) => {
    render(<Harness audience={audience} compact={compact} isMobile={compact} clientName={clientName} />);
    expect(screen.getByRole("group", { name: expected })).toBeInTheDocument();
  });

  it("janela de mês passado: “entre 30/09 e 31/10” nas duas vozes", () => {
    render(<Harness since="2026-09-30" until="2026-10-31" />);
    expect(screen.getByRole("group", { name: "Você colocou ou tirou dinheiro daqui entre 30/09 e 31/10?" })).toBeInTheDocument();
    cleanup();
    render(<Harness audience="consultant" clientName="Camila" since="2026-09-30" until="2026-10-31" />);
    expect(screen.getByRole("group", { name: "Camila colocou ou tirou dinheiro daqui entre 30/09 e 31/10?" })).toBeInTheDocument();
  });

  it("rótulos das respostas: self “Coloquei / Tirei / Não mexi”; consultora “Colocou / Tirou / Não mexeu”", () => {
    render(<Harness />);
    for (const label of ["Coloquei", "Tirei", "Não mexi"]) expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    cleanup();
    render(<Harness audience="consultant" clientName="Camila" />);
    for (const label of ["Colocou", "Tirou", "Não mexeu"]) expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
  });
});

describe("FlowAnswerField · estados e teclado", () => {
  it("nada vem marcado sem resposta nem pré-preenchimento (R-G10: nunca presume “Não mexi”)", () => {
    render(<Harness />);
    for (const button of screen.getAllByRole("button")) expect(button).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByLabelText(/Quanto/)).toBeNull();
  });

  it("as 3 respostas são botões com aria-pressed; a escolhida vira fundo `ink` com ✓ no computador, sem ✓ no celular", () => {
    render(<Harness initial={{ answer: "added", amount: "" }} />);
    const picked = screen.getByRole("button", { name: /Coloquei/ });
    expect(picked).toHaveAttribute("aria-pressed", "true");
    expect(picked.style.background).toBe(rgb(T.ink));
    expect(picked.style.color).toBe(rgb(T.surface));
    expect(picked.textContent).toBe("✓ Coloquei");
    expect(screen.getByRole("button", { name: "Tirei" }).style.background).toBe(rgb(T.surface));
    cleanup();
    render(<Harness initial={{ answer: "added", amount: "" }} isMobile compact />);
    expect(screen.getByRole("button", { name: "Coloquei" }).textContent).toBe("Coloquei");
  });

  it("Coloquei/Tirei abrem o campo “Quanto colocou/Quanto tirou”; “Não mexi” o esconde e manda `untouched` sem valor", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Coloquei" }));
    expect(screen.getByLabelText("Quanto colocou")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tirei" }));
    expect(screen.getByLabelText("Quanto tirou")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Não mexi" }));
    expect(screen.queryByLabelText(/Quanto/)).toBeNull();
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ answer: "untouched" }));
  });

  it("trocar para “Não mexi” guarda o texto digitado; voltar para “Coloquei” devolve o valor", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Coloquei" }));
    fireEvent.change(screen.getByLabelText("Quanto colocou"), { target: { value: "500,00" } });
    fireEvent.click(screen.getByRole("button", { name: "Não mexi" }));
    fireEvent.click(screen.getByRole("button", { name: "Coloquei" }));
    expect(screen.getByLabelText("Quanto colocou")).toHaveValue("500,00");
  });

  it("o campo tem o marcador “R$ —” (nunca “R$ 0,00”) e “US$ —” em dólar", () => {
    render(<Harness initial={{ answer: "added", amount: "" }} />);
    expect(screen.getByLabelText("Quanto colocou")).toHaveAttribute("placeholder", "R$ —");
    cleanup();
    render(<Harness initial={{ answer: "added", amount: "" }} currency="USD" />);
    expect(screen.getByLabelText("Quanto colocou")).toHaveAttribute("placeholder", "US$ —");
  });

  it("valor inválido pinta a borda de erro e mostra a mensagem do campo", () => {
    render(<Harness initial={{ answer: "added", amount: "" }} invalidAmount amountError="Informe quanto colocou." />);
    expect(screen.getByLabelText("Quanto colocou")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Informe quanto colocou.");
  });

  it("`options` restringe as respostas (E16 não tem “Não mexi”)", () => {
    render(<Harness options={["added", "withdrew"]} />);
    expect(screen.queryByRole("button", { name: "Não mexi" })).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it("desabilitado trava as respostas e o campo", () => {
    render(<Harness initial={{ answer: "added", amount: "5" }} disabled />);
    for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
    expect(screen.getByLabelText("Quanto colocou")).toBeDisabled();
  });

  it("idPrefix liga o rótulo ao campo (duas linhas na mesma tela não colidem)", () => {
    render(<Harness initial={{ answer: "added", amount: "" }} idPrefix="xp" />);
    expect(screen.getByLabelText("Quanto colocou").id).toBe("xp-amount");
  });
});

describe("FlowAnswerField · pré-preenchido (R-CF6, CF15)", () => {
  it("uma transferência: “Preenchido: você transferiu R$ 1.000,00 para XP em 05/12.”", () => {
    render(<Harness prefill={PREFILL} initial={{ answer: "added", amount: "1.000,00" }} />);
    expect(screen.getByText("Preenchido: você transferiu R$ 1.000,00 para XP em 05/12.")).toBeInTheDocument();
  });

  it("some quando a pessoa troca a resposta (a frase falaria de outra coisa)", () => {
    render(<Harness prefill={PREFILL} initial={{ answer: "added", amount: "1.000,00" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Tirei" }));
    expect(screen.queryByText(/Preenchido/)).toBeNull();
  });

  it("textos por tipo de item, nas duas vozes (sem artigo antes do nome, O5)", () => {
    const base = { institutionShortName: "XP", since: "2026-11-30", today: "2026-12-15" };
    expect(prefillText({ prefill: PREFILL, audience: "self", ...base })).toBe("Preenchido: você transferiu R$ 1.000,00 para XP em 05/12.");
    expect(prefillText({ prefill: PREFILL, audience: "consultant", clientName: "Camila", ...base })).toBe("Preenchido: Camila transferiu R$ 1.000,00 para XP em 05/12.");
    expect(prefillText({ prefill: PREFILL, audience: "consultant", clientName: null, ...base })).toBe("Preenchido: Seu cliente transferiu R$ 1.000,00 para XP em 05/12.");
    const out = { ...PREFILL, flow_answer: "withdrew", items: [{ ...TRANSFER, direction: "withdrew" }] };
    expect(prefillText({ prefill: out, audience: "self", ...base })).toBe("Preenchido: R$ 1.000,00 saíram de XP para suas contas em 05/12.");
    const decl = { ...PREFILL, items: [{ kind: "declaration", id: "d1", on: "2026-12-05", amount: money("500.00"), direction: "withdrew" }], flow_answer: "withdrew", amount: money("500.00") };
    expect(prefillText({ prefill: decl, audience: "self", ...base })).toBe("Preenchido: você contou que tirou R$ 500,00 em 05/12.");
  });

  it("dois ou mais movimentos: “n movimentos desde {data}, total {valor}” (o total é `prefill.amount`)", () => {
    const two = { flow_answer: "added", amount: money("1500.00"), items: [TRANSFER, { ...TRANSFER, id: "t2", on: "2026-12-07", amount: money("500.00") }] };
    expect(prefillText({ prefill: two, audience: "self", institutionShortName: "XP", since: "2026-11-30", today: "2026-12-15" })).toBe("Preenchido: 2 movimentos desde 30/11, total R$ 1.500,00.");
  });

  it("sem pré-preenchimento não há frase", () => {
    expect(prefillText({ prefill: null, audience: "self" })).toBeNull();
    render(<Harness />);
    expect(screen.queryByText(/Preenchido/)).toBeNull();
  });

  it("a frase “Preenchido: …” some quando o valor deixa de ser o pré-preenchido", () => {
    render(<Harness prefill={PREFILL} initial={{ answer: "added", amount: "1.000,00" }} />);
    expect(screen.getByText(/^Preenchido:/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Quanto colocou"), { target: { value: "1.500,00" } });
    expect(screen.queryByText(/^Preenchido:/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Quanto colocou"), { target: { value: "1.000,00" } });
    expect(screen.getByText(/^Preenchido:/)).toBeInTheDocument();
  });
});
