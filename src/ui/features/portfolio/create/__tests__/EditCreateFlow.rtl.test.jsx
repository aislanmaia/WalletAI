// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { clearPortfolioNotice } from "../../shared/portfolioNotice.jsx";
import { EditCreateFlow } from "../EditCreateFlow.jsx";
import { TODAY, equityDetail, fail, installCreateHttp, ok, positionDetail } from "./harness.js";

let http;
beforeEach(() => clearRequestMemory());
afterEach(() => { cleanup(); clearPortfolioNotice(); http?.uninstall(); http = null; clearRequestMemory(); });

const UNDO = { method: "PATCH", path: "/investments/positions/pos-cdb", body: { name: "CDB XP 110% do CDI" } };
const GET = (detail = positionDetail()) => ({ method: "GET", match: /^\/investments\/positions\/[^/]+$/, reply: () => ok(detail) });
const PATCH = (reply) => ({ method: "PATCH", match: /^\/investments\/positions\/[^/]+$/, reply });

const mount = (props = {}) => {
  const navigate = vi.fn();
  render(<EditCreateFlow organizationId="org-1" isMobile={false} navigate={navigate} today={TODAY} positionId="pos-cdb" {...props} />);
  return { navigate };
};
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));

describe("carregar e pré-preencher (E3)", () => {
  it("renda fixa: atributos do E3 nos campos; aplicado, data e valor de hoje não existem aqui", async () => {
    http = installCreateHttp({ over: [GET()] });
    mount();
    expect(await screen.findByDisplayValue("CDB XP 110% do CDI")).toBeInTheDocument();
    expect(screen.getByLabelText("Nome")).toHaveValue("CDB XP 110% do CDI");
    expect(screen.getByLabelText("Quanto rende")).toBeInTheDocument();
    expect(screen.getByDisplayValue("110,00")).toBeInTheDocument();
    expect(screen.getByDisplayValue("09/01/2027")).toBeInTheDocument();
    expect(screen.getByRole("dialog").textContent).toContain("Editar investimento");
    expect(screen.queryByLabelText("Valor de hoje")).toBeNull();
    expect(screen.queryByLabelText(/Quanto você aplicou/)).toBeNull();
    expect(screen.queryByLabelText("Em que data?")).toBeNull();
  });

  it("ação: código, quantidade, preço médio e dividendos; sem preço de hoje", async () => {
    http = installCreateHttp({ over: [GET(equityDetail())] });
    mount({ positionId: "pos-itub" });
    expect(await screen.findByDisplayValue("ITUB4")).toBeInTheDocument();
    expect(screen.getByLabelText("Quantidade")).toHaveValue("100");
    expect(screen.getByLabelText("Preço médio")).toHaveValue("30,00");
    expect(screen.getByLabelText(/Dividendos recebidos/)).toHaveValue("200,00");
    expect(screen.queryByLabelText("Preço de hoje")).toBeNull();
  });

  it("carregando mostra esqueleto; falha mostra o erro com “Tentar de novo”, nunca um formulário vazio", async () => {
    let n = 0;
    http = installCreateHttp({ over: [{ ...GET(), reply: () => (++n === 1 ? fail(500) : ok(positionDetail())) }] });
    mount();
    expect(await screen.findByText("Não foi possível carregar o investimento.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Nome")).toBeNull();
    click("Tentar de novo");
    expect(await screen.findByDisplayValue("CDB XP 110% do CDI")).toBeInTheDocument();
  });
});

describe("gravar por E8 (PATCH)", () => {
  it("só vai o que mudou, nunca o valor; aviso com Desfazer (o undo do E8) e volta ao detalhe", async () => {
    let body;
    http = installCreateHttp({ over: [GET(), PATCH((c) => { body = c.data; return ok({ position: positionDetail({ name: "CDB novo" }), undo: UNDO }); })] });
    const { navigate } = mount();
    await screen.findByDisplayValue("CDB XP 110% do CDI");
    type("Nome", "CDB novo");
    click("Salvar");
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments/pos-cdb"));
    expect(body).toEqual({ name: "CDB novo" });
    expect(body.value).toBeUndefined();
    expect(http.calls.filter((c) => c.method === "PATCH")).toHaveLength(1);
    expect(await screen.findByText(/CDB novo/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(http.calls.filter((c) => c.method === "PATCH")).toHaveLength(2));
    expect(http.calls.filter((c) => c.method === "PATCH")[1].data).toEqual(UNDO.body);
  });

  it("apagar um opcional manda null (limpa); ação: ticker em maiúsculas, quantidade com ponto decimal", async () => {
    let body;
    http = installCreateHttp({ over: [GET(equityDetail()), PATCH((c) => { body = c.data; return ok({ position: equityDetail(), undo: null }); })] });
    mount({ positionId: "pos-itub" });
    await screen.findByDisplayValue("ITUB4");
    type("Código na bolsa", "vale3");
    type("Quantidade", "0.5");
    type(/Dividendos recebidos/, "");
    click("Salvar");
    await waitFor(() => expect(body).toBeDefined());
    expect(body).toEqual({ ticker: "VALE3", quantity: "0.5", dividends_received: null });
  });

  it("posição sem product_type: mostra “Outro”, mas trocar só o nome manda só o nome (sem product_type)", async () => {
    let body;
    const quick = positionDetail({ product_type: null, name: "Registro rápido", conditions: { ...positionDetail().conditions, product_type: null, yield_kind: null, yield_value: null, maturity_on: null, liquidity: null } });
    http = installCreateHttp({ over: [GET(quick), PATCH((c) => { body = c.data; return ok({ position: quick, undo: null }); })] });
    mount();
    await screen.findByDisplayValue("Registro rápido");
    type("Nome", "Renomeado");
    click("Salvar");
    await waitFor(() => expect(body).toBeDefined());
    expect(body).toEqual({ name: "Renomeado" });
    expect("product_type" in body).toBe(false);
  });

  it("sem mudança não chama o servidor: volta ao detalhe", async () => {
    http = installCreateHttp({ over: [GET(), PATCH(() => ok({ position: positionDetail(), undo: null }))] });
    const { navigate } = mount();
    await screen.findByDisplayValue("CDB XP 110% do CDI");
    click("Salvar");
    expect(navigate).toHaveBeenCalledWith("/investments/pos-cdb");
    expect(http.calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
  });

  it("campo obrigatório em branco usa o texto de A8 e não envia", async () => {
    http = installCreateHttp({ over: [GET(equityDetail()), PATCH(() => ok({ position: equityDetail(), undo: null }))] });
    mount({ positionId: "pos-itub" });
    await screen.findByDisplayValue("ITUB4");
    type("Código na bolsa", "");
    type("Quantidade", "");
    click("Salvar");
    expect(screen.getByText("Informe o código.")).toBeInTheDocument();
    expect(screen.getByText("Informe a quantidade.")).toBeInTheDocument();
    expect(http.calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
  });

  it("422 INVESTMENT_FIELD_INVALID cai no campo certo e os dados ficam", async () => {
    http = installCreateHttp({ over: [GET(equityDetail()), PATCH(() => fail(422, { error: "INVESTMENT_FIELD_INVALID", params: { field: "quantity" } }))] });
    mount({ positionId: "pos-itub" });
    await screen.findByDisplayValue("ITUB4");
    type("Quantidade", "99999999999");
    click("Salvar");
    expect(await screen.findByText("Confira este campo.")).toBeInTheDocument();
    expect(screen.getByLabelText("Quantidade")).toHaveValue("99999999999");
    expect(screen.queryByText("Não foi possível salvar. Seus dados continuam aqui; tente de novo.")).toBeNull();
  });

  it.each(["value", "applied_amount", "product_type"])("#3 erro em `%s` (a edição não tem esse campo) vira a linha geral", async (field) => {
    http = installCreateHttp({ over: [GET(), PATCH(() => fail(422, { error: "INVESTMENT_FIELD_INVALID", params: { field } }))] });
    mount();
    await screen.findByDisplayValue("CDB XP 110% do CDI");
    type("Nome", "Outro nome");
    click("Salvar");
    expect(await screen.findByText("Não foi possível salvar. Seus dados continuam aqui; tente de novo.")).toBeInTheDocument();
  });

  it("round 3 #2 · taxa 6.125 do servidor: trocar só o tipo de taxa manda yield_value “6.125”, nunca “6125”", async () => {
    let body;
    const detail = positionDetail({ conditions: { ...positionDetail().conditions, yield_kind: "ipca_plus", yield_value: "6.125" } });
    http = installCreateHttp({ over: [GET(detail), PATCH((c) => { body = c.data; return ok({ position: detail, undo: null }); })] });
    mount();
    await screen.findByDisplayValue("CDB XP 110% do CDI");
    expect(screen.getByLabelText("Quanto rende")).toHaveValue("6,125");
    fireEvent.change(screen.getByLabelText("Como rende"), { target: { value: "prefixed_annual" } });
    click("Salvar");
    await waitFor(() => expect(body).toBeDefined());
    expect(body.yield_value).toBe("6.125");
  });

  it("#9 nome em branco na renda fixa pede o nome e não envia", async () => {
    http = installCreateHttp({ over: [GET(), PATCH(() => ok({ position: positionDetail(), undo: null }))] });
    mount();
    await screen.findByDisplayValue("CDB XP 110% do CDI");
    type("Nome", "   ");
    click("Salvar");
    expect(screen.getByText("Informe o nome.")).toBeInTheDocument();
    expect(http.calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
  });

  it("409 BUCKET_NOT_EDITABLE e rede caem na linha geral", async () => {
    http = installCreateHttp({ over: [GET(), PATCH(() => fail(409, { error: "BUCKET_NOT_EDITABLE", params: {} }))] });
    const { navigate } = mount();
    await screen.findByDisplayValue("CDB XP 110% do CDI");
    type("Nome", "Outro");
    click("Salvar");
    expect(await screen.findByText("Não foi possível salvar. Seus dados continuam aqui; tente de novo.")).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe("sair", () => {
  it("com mudança pede confirmação e “Sair” volta ao detalhe do investimento; sem mudança fecha direto", async () => {
    http = installCreateHttp({ over: [GET()] });
    const { navigate } = mount();
    await screen.findByDisplayValue("CDB XP 110% do CDI");
    fireEvent.click(screen.getAllByRole("button", { name: "Fechar" })[0]);
    expect(navigate).toHaveBeenCalledWith("/investments/pos-cdb");
    navigate.mockClear();
    type("Nome", "Mudou");
    fireEvent.click(screen.getAllByRole("button", { name: "Fechar" })[0]);
    expect(await screen.findByText("Sair sem salvar?")).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
    click("Sair");
    expect(navigate).toHaveBeenCalledWith("/investments/pos-cdb");
  });

  it("a organização muda: fecha sem gravar", async () => {
    http = installCreateHttp({ over: [GET()] });
    const navigate = vi.fn();
    const { rerender } = render(<EditCreateFlow organizationId="org-1" navigate={navigate} today={TODAY} positionId="pos-cdb" />);
    await screen.findByDisplayValue("CDB XP 110% do CDI");
    rerender(<EditCreateFlow organizationId="org-2" navigate={navigate} today={TODAY} positionId="pos-cdb" />);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments"));
    expect(http.calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
  });
});
