// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { clearPortfolioNotice } from "../../shared/portfolioNotice.jsx";
import { hold } from "../../model/__tests__/portfolioHttpDouble.js";
import { IdleDeclarationFlow } from "../IdleDeclarationFlow.jsx";
import { bucketPosition, fail, installCreateHttp, institution, money, ok } from "./harness.js";

let http;
beforeEach(() => clearRequestMemory());
afterEach(() => { cleanup(); clearPortfolioNotice(); http?.uninstall(); http = null; clearRequestMemory(); });

const XP = (over = {}) => ({
  method: "GET", match: /^\/investments\/institutions\/acc-xp$/,
  reply: () => ok(institution({ positions: [bucketPosition()], pending_new_money: { amount: money("1000.00"), since: "2026-12-05", items: [{ kind: "transfer", id: "t1", on: "2026-12-05", amount: money("1000.00") }] }, ...over })),
});

/** O servidor, nos casos do golden: 5.000 − 3.000 = 2.000; 5.500 passa 500. */
const previewReply = (c) => {
  const items = c.data.items ?? [];
  const total = items.length === 0 ? "0.00" : items.some((i) => i.value === "5500.00") ? "5500.00" : "3000.00";
  const exceeds = total === "5500.00";
  const bucketAfter = items.length === 0 ? "5000.00" : exceeds ? "0.00" : "2000.00";
  return ok({ available: money("5000.00"), items_total: money(total), bucket_after: money(bucketAfter), new_money_declared: exceeds ? money("500.00") : null, exceeds, excess: exceeds ? money("500.00") : null });
};
const PREVIEW = { method: "POST", match: /bucket-declarations\/preview$/, reply: previewReply };
const declared = (over = {}) => ({
  batch_id: "batch-1", positions: [{ position_id: "p1", name: "Tesouro Selic 2029", value: money("3000.00") }], institution: institution({ value: money("68000.00") }),
  bucket_after: money("2000.00"), new_money_declared: null, check_requested: false, undo: { method: "POST", path: "/investments/bucket-declarations/batch-1/undo", body: null }, ...over,
});

const mount = (props = {}) => {
  const navigate = vi.fn();
  render(<IdleDeclarationFlow organizationId="org-1" accountId="acc-xp" isMobile={false} navigate={navigate} {...props} />);
  return { navigate };
};
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const date = (label, value) => { type(label, value); fireEvent.blur(screen.getByLabelText(label)); };

async function addTesouro({ quanto = null } = {}) {
  click("+ Informar outro investimento");
  await screen.findByRole("heading", { name: "Informar outro investimento" });
  await waitFor(() => expect(screen.getByLabelText("Quanto")).toHaveValue("5.000,00"));
  fireEvent.change(screen.getByLabelText("O que é?"), { target: { value: "treasury" } });
  type("Quanto", quanto ?? "3.000,00");
  type("Nome", "Tesouro Selic 2029");
  click("Continuar");
  await screen.findByRole("heading", { name: "Conte sobre o Tesouro Direto" });
  type("Quanto você aplicou", "3.000,00");
  date("Quando aplicou", "01/12/2026");
  click("Incluir");
  await screen.findByText("Tesouro Selic 2029");
}

describe("janela (OT1–OT5, OT8–OT11)", () => {
  it("pergunta, cabeçalho, apoio, origem do parado e “Continua sem detalhe” do servidor; Salvar começa desabilitado", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    const dialog = await screen.findByRole("dialog", { name: "O que tem nos R$ 5.000,00 sem detalhe?" });
    expect(within(dialog).getByText("XP Investimentos · sem detalhe")).toBeInTheDocument();
    expect(within(dialog).getByText(/Conte o que você fez com esse dinheiro no app\. Total de XP continua/)).toBeInTheDocument();
    expect(within(dialog).getByText("De onde vem: R$ 4.000,00 que você declarou + R$ 1.000,00 que entrou em 05/12.")).toBeInTheDocument();
    expect(within(dialog).getByText("Continua sem detalhe")).toBeInTheDocument();
    expect(within(dialog).getAllByText("R$ 5.000,00").length).toBeGreaterThan(0);
    expect(within(dialog).getByRole("button", { name: "Salvar" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Agora não" })).toBeInTheDocument();
  });

  it("variante do balde `unspecified` (cadastro rápido): “O que são os R$ 12.098,40 em Nubank?”", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /institutions\/acc-xp$/, reply: () => ok(institution({ name: "Nubank", short_name: "Nubank", positions: [bucketPosition({ asset_class: "unspecified", value: money("12098.40") })] })) }, PREVIEW] });
    mount();
    expect(await screen.findByRole("dialog", { name: "O que são os R$ 12.098,40 em Nubank?" })).toBeInTheDocument();
  });

  it("erro ao abrir: “Não foi possível carregar o dinheiro parado.” + Tentar de novo; nunca vira vazio", async () => {
    let n = 0;
    http = installCreateHttp({ over: [{ method: "GET", match: /institutions\/acc-xp$/, reply: () => (++n === 1 ? fail(500) : XP().reply()) }, PREVIEW] });
    mount();
    expect(await screen.findByText("Não foi possível carregar o dinheiro parado.")).toBeInTheDocument();
    click("Tentar de novo");
    expect(await screen.findByRole("dialog", { name: /sem detalhe\?$/ })).toBeInTheDocument();
  });

  it("instituição sem nada sem detalhe segue para o cadastro completo", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /institutions\/acc-xp$/, reply: () => ok(institution()) }] });
    const { navigate } = mount();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments/new/complete?account=acc-xp"));
  });
});

describe("incluir investimentos (OT6, OT7, OT12–OT17)", () => {
  it("o item novo nasce com o que falta (E6b-p), entra na lista e o resto vem do servidor (5.000 → 2.000)", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro();
    const dialog = screen.getByRole("dialog", { name: /sem detalhe\?$/ });
    expect(within(dialog).getByText("renda fixa · informado agora")).toBeInTheDocument();
    expect(await within(dialog).findByText("Já informado · R$ 3.000,00 de R$ 5.000,00")).toBeInTheDocument();
    const rest = (await within(dialog).findByText("Continua sem detalhe")).parentElement.parentElement;
    await waitFor(() => expect(rest).toHaveTextContent("R$ 2.000,00"));
    expect(within(dialog).getByRole("button", { name: "Salvar" })).toBeEnabled();
  });

  it("Salvar grava itens + resposta de uma vez, um Desfazer só", async () => {
    let body;
    http = installCreateHttp({ over: [XP(), PREVIEW,
      { method: "POST", match: /bucket-declarations$/, reply: (c) => { body = c.data; return { status: 201, data: declared() }; } },
      { method: "POST", match: /bucket-declarations\/batch-1\/undo$/, reply: () => ok({ batch_id: "batch-1", undone_count: 1 }) },
    ] });
    const { navigate } = mount();
    await screen.findByRole("dialog");
    await addTesouro();
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    click("Salvar");
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments"));
    expect(body.source_bucket).toBe("idle_cash");
    expect(body.acknowledge_rest).toBe(false);
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({ product_type: "treasury", name: "Tesouro Selic 2029", value: "3000.00", applied_amount: "3000.00", applied_on: "2026-12-01" });
    expect(body.items[0].account_id).toBeUndefined();
    expect(body.excess_answer).toBeUndefined();
    expect(await screen.findByText(/entrou em Meus Investimentos: R\$ 3\.000,00/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(http.calls.some((c) => /bucket-declarations\/batch-1\/undo$/.test(c.path))).toBe(true));
  });

  it("“Quanto” em branco: “Informe quanto.” e o item não entra (≠ zero)", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    await screen.findByRole("dialog");
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
    type("Quanto", "");
    click("Continuar");
    expect(screen.getByText("Informe quanto.")).toBeInTheDocument();
  });

  it("Editar reabre o item com os dados; Voltar volta à lista sem incluir", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro();
    click("Editar Tesouro Selic 2029");
    expect(await screen.findByLabelText("Nome")).toHaveValue("Tesouro Selic 2029");
    click("‹ Voltar");
    expect(screen.getAllByTestId("idle-item")).toHaveLength(1);
    await waitFor(() => expect(screen.getByRole("button", { name: "+ Informar outro investimento" })).toBeEnabled()); // espera a prévia dos itens
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
    click("‹ Voltar");
    expect(screen.getAllByTestId("idle-item")).toHaveLength(1);
  });
});

describe("“O resto está parado mesmo” (OT9, R-OT5)", () => {
  it("só aparece com sobra; marcar permite salvar sem itens e manda acknowledge_rest", async () => {
    let body;
    http = installCreateHttp({ over: [XP(), PREVIEW, { method: "POST", match: /bucket-declarations$/, reply: (c) => { body = c.data; return { status: 201, data: declared({ positions: [] }) }; } }] });
    const { navigate } = mount();
    await screen.findByRole("dialog");
    fireEvent.click(await screen.findByRole("radio", { name: /O resto está parado mesmo/ }));
    expect(screen.getByRole("radio", { name: /O resto está parado mesmo/ })).toHaveAttribute("aria-checked", "true");
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    click("Salvar");
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments"));
    expect(body).toMatchObject({ items: [], acknowledge_rest: true, source_bucket: "idle_cash" });
    expect(await screen.findByText("Dinheiro parado confirmado em XP.")).toBeInTheDocument();
  });
});

describe("“De onde veio o resto?” (R-OT3, P5)", () => {
  async function overBucket(record, next = {}) {
    http = installCreateHttp({ over: [XP(), PREVIEW, { method: "POST", match: /bucket-declarations$/, reply: (c) => { record.push(c.data); return { status: 201, data: declared(next) }; } }] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro({ quanto: "5.500,00" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    await screen.findByText("Já informado · R$ 5.500,00 de R$ 5.000,00");
  }

  it("no “Quanto” o apoio neutro diz quanto passou (do servidor)", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    await screen.findByRole("dialog");
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
    await waitFor(() => expect(screen.getByLabelText("Quanto")).toHaveValue("5.000,00"));
    // Fundo: o corpo mínimo é só o “Quanto”. Renda fixa só prevê com aplicado e data (N3), então o apoio dela vem depois.
    fireEvent.change(screen.getByLabelText("O que é?"), { target: { value: "fund" } });
    type("Quanto", "5.500,00");
    expect(await screen.findByText("R$ 500,00 a mais que o valor sem detalhe. Ao salvar, perguntamos de onde veio.")).toBeInTheDocument();
  });

  it("Salvar com excesso pergunta antes de enviar; Cancelar não grava", async () => {
    const record = [];
    await overBucket(record);
    click("Salvar");
    const dialog = await screen.findByRole("dialog", { name: "De onde veio o resto?" });
    expect(within(dialog).getByText("Em XP havia R$ 5.000,00 sem detalhe, e este investimento é de R$ 5.500,00. De onde vieram os outros R$ 500,00?")).toBeInTheDocument();
    expect(record).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "De onde veio o resto?" })).toBeNull());
    expect(record).toHaveLength(0);
  });

  it("“Coloquei mais dinheiro em XP” manda new_money no lote e o aviso mostra o novo total", async () => {
    const record = [];
    await overBucket(record, { new_money_declared: money("500.00"), institution: institution({ value: money("68500.00") }) });
    click("Salvar");
    const dialog = await screen.findByRole("dialog", { name: "De onde veio o resto?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Coloquei mais dinheiro em XP" }));
    await waitFor(() => expect(record).toHaveLength(1));
    expect(record[0].excess_answer).toBe("new_money");
    expect(await screen.findByText("Tesouro Selic 2029 informado. XP agora soma R$ 68.500,00, com R$ 500,00 que você colocou. Fica estimado até você conferir.")).toBeInTheDocument();
  });

  it("“Já estava em XP. Conferir o total” manda already_in_total e abre Conferir valor", async () => {
    const record = [];
    await overBucket(record, { check_requested: true });
    click("Salvar");
    const dialog = await screen.findByRole("dialog", { name: "De onde veio o resto?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Já estava em XP. Conferir o total" }));
    await waitFor(() => expect(record).toHaveLength(1));
    expect(record[0].excess_answer).toBe("already_in_total");
    await waitFor(() => expect(http.calls.some((c) => /checks\/draft$/.test(c.path))).toBe(true));
  });

  it("422 EXCESS_ANSWER_REQUIRED sem a prévia abre a mesma pergunta", async () => {
    http = installCreateHttp({ over: [XP(), { method: "POST", match: /bucket-declarations\/preview$/, reply: () => ok({ available: money("5000.00"), items_total: money("3000.00"), bucket_after: money("2000.00"), new_money_declared: null, exceeds: false, excess: null }) },
      { method: "POST", match: /bucket-declarations$/, reply: () => fail(422, { error: "EXCESS_ANSWER_REQUIRED", params: { source_bucket: "idle_cash", available: "5000.00", value: "5500.00", excess: "500.00" } }) }] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro();
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    click("Salvar");
    expect(await screen.findByRole("dialog", { name: "De onde veio o resto?" })).toBeInTheDocument();
  });
});

describe("fechar e erros", () => {
  it("com itens, “Agora não” confirma o descarte; sem itens fecha direto", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    const { navigate } = mount();
    await screen.findByRole("dialog");
    click("Agora não");
    expect(navigate).toHaveBeenCalledWith("/investments");
    navigate.mockClear();
    await addTesouro();
    click("Agora não");
    expect(await screen.findByText("Sair sem salvar?")).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("erro 5xx ao salvar: linha de erro e dados mantidos", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW, { method: "POST", match: /bucket-declarations$/, reply: () => fail(500) }] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro();
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    click("Salvar");
    expect(await screen.findByText("Não foi possível salvar. Seus dados continuam aqui; tente de novo.")).toBeInTheDocument();
    expect(screen.getAllByTestId("idle-item")).toHaveLength(1);
  });

  it("a organização muda: fecha sem gravar", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    const navigate = vi.fn();
    const { rerender } = render(<IdleDeclarationFlow organizationId="org-1" accountId="acc-xp" navigate={navigate} />);
    await screen.findByRole("dialog");
    rerender(<IdleDeclarationFlow organizationId="org-2" accountId="acc-xp" navigate={navigate} />);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments"));
    expect(http.calls.filter((c) => c.method === "POST" && !/preview/.test(c.path))).toHaveLength(0);
  });
});

describe("review #3 · Incluir duas vezes (ação, esperando a prévia do servidor)", () => {
  it("o item entra uma vez só e o botão fica desabilitado enquanto espera", async () => {
    const gate = hold();
    http = installCreateHttp({ over: [XP(), PREVIEW, { method: "POST", match: /\/positions\/preview$/, reply: gate.reply }] });
    mount();
    await screen.findByRole("dialog");
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
    fireEvent.change(screen.getByLabelText("O que é?"), { target: { value: "stock" } });
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre a ação" });
    type("Código na bolsa", "ITUB4"); type("Quantidade", "100"); type("Preço médio", "30,00"); type("Preço de hoje", "35,00");
    const incluir = screen.getByRole("button", { name: "Incluir" });
    fireEvent.click(incluir);
    fireEvent.click(incluir);
    await waitFor(() => expect(screen.getByRole("button", { name: "Incluir" })).toBeDisabled());
    gate.release(ok({ value: money("3500.00") }));
    await waitFor(() => expect(screen.getAllByTestId("idle-item")).toHaveLength(1));
    expect(http.count(/\/positions\/preview$/)).toBe(1);
  });
});

describe("review #4 · prévia velha nunca vale (Salvar espera a prévia do que está na lista)", () => {
  it("depois de editar um item que passava, Salvar fica desabilitado até a prévia nova e nunca abre “De onde veio?” com o excesso velho", async () => {
    const gate = hold();
    http = installCreateHttp({ over: [XP(), {
      method: "POST", match: /bucket-declarations\/preview$/,
      reply: (c) => ((c.data.items ?? []).some((i) => i.value === "3000.00") ? gate.reply() : previewReply(c)),
    }] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro({ quanto: "5.500,00" });
    await screen.findByText("Já informado · R$ 5.500,00 de R$ 5.000,00");
    click("Editar Tesouro Selic 2029");
    type("Quanto", "3.000,00");
    click("Continuar");
    click("Incluir");
    await waitFor(() => expect(screen.getAllByTestId("idle-item")).toHaveLength(1));
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(screen.queryByRole("dialog", { name: "De onde veio o resto?" })).toBeNull();
    gate.release(previewReply({ data: { items: [{ value: "3000.00" }] } }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
  });
});

describe("review #5 · origem nos dois sentidos", () => {
  it("sem detalhe nenhum, vai ao cadastro completo levando `from=account` só se a origem foi a conta", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /institutions\/acc-xp$/, reply: () => ok(institution()) }] });
    const { navigate } = mount({ from: "account" });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments/new/complete?account=acc-xp&from=account"));
  });
});

describe("review #6 · o “Quanto” nasce com as casas da moeda", () => {
  it("conta em US$: “5,000.00”; conta em BRL segue “5.000,00”", async () => {
    http = installCreateHttp({ over: [{ method: "GET", match: /institutions\/acc-xp$/, reply: () => ok(institution({ currency: "USD", positions: [bucketPosition({ currency: "USD", value: money("5000.00", "USD") })] })) },
      { method: "POST", match: /preview$/, reply: () => ok({ available: money("5000.00", "USD"), items_total: money("0.00", "USD"), bucket_after: money("5000.00", "USD"), new_money_declared: null, exceeds: false, excess: null }) }] });
    mount();
    await screen.findByRole("dialog");
    click("+ Informar outro investimento");
    await waitFor(() => expect(screen.getByLabelText("Quanto")).toHaveValue("5,000.00"));
  });
});

describe("review #7 · “O resto está parado mesmo” some junto com a sobra", () => {
  it("marcou, depois usou o resto todo: o corpo não leva acknowledge_rest", async () => {
    let body;
    http = installCreateHttp({ over: [XP(), {
      method: "POST", match: /bucket-declarations\/preview$/,
      reply: (c) => { const total = (c.data.items ?? []).reduce((a, i) => a + Number(i.value), 0); return ok({ available: money("5000.00"), items_total: money(total.toFixed(2)), bucket_after: money(Math.max(0, 5000 - total).toFixed(2)), new_money_declared: null, exceeds: total > 5000, excess: null }); },
    }, { method: "POST", match: /bucket-declarations$/, reply: (c) => { body = c.data; return { status: 201, data: declared() }; } }] });
    mount();
    await screen.findByRole("dialog");
    fireEvent.click(await screen.findByRole("radio", { name: /O resto está parado mesmo/ }));
    await addTesouro({ quanto: "5.000,00" });
    await waitFor(() => expect(screen.queryByRole("radio", { name: /O resto está parado mesmo/ })).toBeNull());
    // Salvar espera a prévia nova; clicar de novo é inofensivo enquanto estiver desabilitado.
    await waitFor(() => { fireEvent.click(screen.getByRole("button", { name: "Salvar" })); expect(body).toBeDefined(); });
    expect(body.acknowledge_rest).toBe(false);
  });
});

describe("F36 · ?amount= preenche o “Quanto” do item novo", () => {
  const openNew = async (props) => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount(props);
    await screen.findByRole("dialog");
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
  };
  it("valor válido vira o “Quanto”, nas casas da moeda", async () => {
    await openNew({ amount: "1500.5" });
    expect(screen.getByLabelText("Quanto")).toHaveValue("1.500,50");
  });
  it("#4 só o primeiro item novo usa ?amount=; o seguinte nasce com o que falta (bucket_after)", async () => {
    await openNew({ amount: "1500.5" });
    expect(screen.getByLabelText("Quanto")).toHaveValue("1.500,50");
    type("Quanto", "3.000,00");
    type("Nome", "Tesouro Selic 2029");
    fireEvent.change(screen.getByLabelText("O que é?"), { target: { value: "treasury" } });
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre o Tesouro Direto" });
    type("Quanto você aplicou", "3.000,00");
    date("Quando aplicou", "01/12/2026");
    click("Incluir");
    await screen.findByText("Tesouro Selic 2029");
    await screen.findByText("Já informado · R$ 3.000,00 de R$ 5.000,00");
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
    await waitFor(() => expect(screen.getByLabelText("Quanto")).toHaveValue("2.000,00"));
  });

  it.each([["-5"], ["abc"], ["0"]])("%s é ignorado: o “Quanto” nasce com o que falta", async (amount) => {
    await openNew({ amount });
    expect(screen.getByLabelText("Quanto")).toHaveValue("5.000,00");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("review T3 #5 · marcar “O resto está parado mesmo” não recarrega a prévia", () => {
  it("a opção continua montada, a prévia não leva acknowledge_rest e o resto não vira “—”", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    await screen.findByRole("dialog");
    const option = await screen.findByRole("radio", { name: /O resto está parado mesmo/ });
    fireEvent.click(option);
    expect(screen.getByRole("radio", { name: /O resto está parado mesmo/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByText("R$ 5.000,00").length).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 450));
    const previews = http.calls.filter((c) => /bucket-declarations\/preview$/.test(c.path));
    expect(previews.every((c) => c.data.acknowledge_rest === undefined)).toBe(true);
    expect(previews).toHaveLength(0); // sem itens não há o que prever (D5)
  });
});

describe("D5 · a prévia só é pedida com pelo menos um item", () => {
  it("abrir a janela não manda prévia com `items: []`; ao incluir o primeiro item, manda", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    await screen.findByRole("dialog");
    await new Promise((r) => setTimeout(r, 450));
    expect(http.calls.filter((c) => /bucket-declarations\/preview$/.test(c.path))).toHaveLength(0);
    await addTesouro();
    await waitFor(() => expect(http.calls.filter((c) => /bucket-declarations\/preview$/.test(c.path) && (c.data.items ?? []).length > 0).length).toBeGreaterThan(0));
    expect(http.calls.filter((c) => /bucket-declarations\/preview$/.test(c.path) && (c.data.items ?? []).length === 0)).toHaveLength(0);
  });
});

describe("D7 · o dinheiro do apoio não quebra no meio", () => {
  it("o total da instituição fica numa peça só (nowrap), símbolo e número juntos", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    await screen.findByRole("dialog");
    const total = screen.getByText("R$ 68.000,00");
    expect(total).toHaveStyle({ whiteSpace: "nowrap" });
  });
});

describe("round 3 · depois de salvar, a tela não some nem redireciona", () => {
  it("#1 check_requested: a recarga da instituição (o balde sumiu) não fecha o “Conferir valor” nem manda ao cadastro completo", async () => {
    let saved = false;
    const emptied = institution({ positions: [] });
    http = installCreateHttp({ over: [
      { method: "GET", match: /^\/investments\/institutions\/acc-xp$/, reply: () => (saved ? ok(emptied) : ok(institution({ positions: [bucketPosition()] }))) },
      PREVIEW,
      { method: "POST", match: /bucket-declarations$/, reply: () => { saved = true; return { status: 201, data: declared({ check_requested: true }) }; } },
    ] });
    const { navigate } = mount();
    await screen.findByRole("dialog");
    await addTesouro({ quanto: "5.500,00" });
    await screen.findByText("Já informado · R$ 5.500,00 de R$ 5.000,00");
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    click("Salvar");
    const ask = await screen.findByRole("dialog", { name: "De onde veio o resto?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Já estava em XP. Conferir o total" }));
    await screen.findByRole("dialog", { name: "Conferir valor" });
    await waitFor(() => expect(http.calls.filter((c) => c.method === "GET" && /institutions\/acc-xp$/.test(c.path)).length).toBeGreaterThan(1));
    await new Promise((r) => setTimeout(r, 200));
    expect(screen.getByRole("dialog", { name: "Conferir valor" })).toBeInTheDocument();
    expect(navigate.mock.calls.filter(([p]) => /investments\/new\/complete/.test(p))).toHaveLength(0);
  });
});

describe("round 3 #4 · erro de campo do servidor aparece com o texto dele", () => {
  const rejected = (error, params) => ({ method: "POST", match: /bucket-declarations$/, reply: () => fail(422, { error, params }) });
  it.each([
    ["INVESTMENT_FIELD_INVALID", { field: "applied_amount" }, "Confira este campo."],
    ["INVESTMENT_FIELD_REQUIRED", { field: "name" }, "Informe o nome."],
    ["INVESTMENT_DATE_IN_FUTURE", { field: "applied_on" }, "A data não pode ser depois de hoje."],
  ])("%s (%j) mostra “%s”, nunca só o texto genérico", async (error, params, text) => {
    http = installCreateHttp({ over: [XP(), PREVIEW, rejected(error, params)] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro();
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    click("Salvar");
    expect(await screen.findAllByText(text)).not.toHaveLength(0);
    expect(screen.queryByText("Não foi possível salvar. Seus dados continuam aqui; tente de novo.")).toBeNull();
  });

  it("com um só item, abre o editor dele no campo com erro (dados mantidos)", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW, rejected("INVESTMENT_FIELD_INVALID", { field: "applied_amount" })] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro();
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    click("Salvar");
    await screen.findByRole("heading", { name: "Conte sobre o Tesouro Direto" });
    expect(screen.getByLabelText("Quanto você aplicou")).toHaveValue("3.000,00");
    expect(screen.getByText("Confira este campo.")).toBeInTheDocument();
  });
});

describe("round 3 #6 · balde coberto", () => {
  const covered = { method: "POST", match: /bucket-declarations\/preview$/, reply: () => ok({ available: money("5000.00"), items_total: money("5000.00"), bucket_after: money("0.00"), new_money_declared: null, exceeds: false, excess: null }) };
  it("novo item com bucket_after 0 nasce com o Quanto vazio, e 0 não passa do passo", async () => {
    http = installCreateHttp({ over: [XP(), covered] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro({ quanto: "5.000,00" });
    await waitFor(() => expect(screen.getByRole("button", { name: "+ Informar outro investimento" })).toBeEnabled());
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
    expect(screen.getByLabelText("Quanto")).toHaveValue("");
    type("Quanto", "0,00");
    type("Nome", "X");
    click("Continuar");
    expect(screen.getByText("Confira este campo.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Informar outro investimento" })).toBeInTheDocument();
  });
});

describe("round 3 #8 · fechar o editor com rascunho", () => {
  it("Escape com rascunho alterado pergunta antes de descartar; sem alteração fecha direto", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    await screen.findByRole("dialog");
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Informar outro investimento" })).toBeNull());
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
    type("Nome", "Meu CDB");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(await screen.findByText("Descartar este investimento?")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Informar outro investimento" })).toBeInTheDocument();
    click("Continuar editando");
    expect(screen.getByLabelText("Nome")).toHaveValue("Meu CDB");
    fireEvent.keyDown(document, { key: "Escape" });
    click("Descartar");
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Informar outro investimento" })).toBeNull());
  });

  it("o foco da janela não volta para ela a cada mudança de “ocupado”", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW, { method: "POST", match: /bucket-declarations$/, reply: () => ({ status: 201, data: declared() }) }] });
    mount();
    const dialog = await screen.findByRole("dialog");
    await addTesouro();
    await screen.findByRole("dialog", { name: /sem detalhe/ });
    const flow = screen.getAllByTestId("idle-flow")[0];
    const other = document.createElement("button");
    document.body.appendChild(other);
    other.focus();
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    click("Salvar");
    await waitFor(() => expect(http.calls.some((c) => c.method === "POST" && /bucket-declarations$/.test(c.path))).toBe(true));
    expect(document.activeElement).not.toBe(flow);
    other.remove();
    void dialog;
  });
});

describe("round 4 · idle", () => {
  const withItems = (reply) => ({ method: "POST", match: /bucket-declarations\/preview$/, reply: (c) => ((c.data.items ?? []).length ? reply(c) : previewReply(c)) });

  it("#1 com itens e a prévia ainda carregando, “+ Informar outro” espera; pronta, o Quanto nasce com o que falta (nunca o balde inteiro)", async () => {
    const gate = hold();
    http = installCreateHttp({ over: [XP(), withItems(gate.reply)] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro();
    expect(screen.getByRole("button", { name: "+ Informar outro investimento" })).toBeDisabled();
    gate.release(previewReply({ data: { items: [{ value: "3000.00" }] } }));
    await waitFor(() => expect(screen.getByRole("button", { name: "+ Informar outro investimento" })).toBeEnabled());
    click("+ Informar outro investimento");
    await waitFor(() => expect(screen.getByLabelText("Quanto")).toHaveValue("2.000,00"));
  });

  it("#1 prévia que falhou com itens: o Quanto nasce vazio, nunca com o balde inteiro", async () => {
    http = installCreateHttp({ over: [XP(), withItems(() => fail(500))] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro();
    await new Promise((r) => setTimeout(r, 500));
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
    expect(screen.getByLabelText("Quanto")).toHaveValue("");
  });

  it("#5 data no futuro em `as_of` (a janela não tem o campo): o texto vai na linha geral, nunca no genérico", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW, { method: "POST", match: /bucket-declarations$/, reply: () => fail(422, { error: "INVESTMENT_DATE_IN_FUTURE", params: { field: "as_of" } }) }] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro();
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    click("Salvar");
    expect(await screen.findByText("A data não pode ser depois de hoje.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Conte sobre o Tesouro Direto" })).toBeNull();
    expect(screen.queryByText("Não foi possível salvar. Seus dados continuam aqui; tente de novo.")).toBeNull();
  });

  it("#7 com a pergunta do excesso aberta, Esc não abre “Sair sem salvar?” por baixo", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro({ quanto: "5.500,00" });
    await screen.findByText("Já informado · R$ 5.500,00 de R$ 5.000,00");
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    click("Salvar");
    await screen.findByRole("dialog", { name: "De onde veio o resto?" });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Sair sem salvar?")).toBeNull();
  });

  it("#8 “‹ Voltar” do editor com rascunho alterado também pergunta antes de descartar", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    await screen.findByRole("dialog");
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
    type("Nome", "Meu CDB");
    click("‹ Voltar");
    expect(await screen.findByText("Descartar este investimento?")).toBeInTheDocument();
  });

  it("#9 a resposta do excesso falha com erro de campo: a pergunta fecha e o campo aparece", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW, { method: "POST", match: /bucket-declarations$/, reply: () => fail(422, { error: "INVESTMENT_FIELD_INVALID", params: { field: "applied_amount" } }) }] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro({ quanto: "5.500,00" });
    await screen.findByText("Já informado · R$ 5.500,00 de R$ 5.000,00");
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    click("Salvar");
    const ask = await screen.findByRole("dialog", { name: "De onde veio o resto?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Coloquei mais dinheiro em XP" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "De onde veio o resto?" })).toBeNull());
    expect(await screen.findByText("Confira este campo.")).toBeInTheDocument();
  });
});

describe("round 5 #4 · o idle nunca diz “Conferir valor”", () => {
  it("`value` inválido do servidor mostra “Confira este campo.” (no campo e na linha geral)", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW, { method: "POST", match: /bucket-declarations$/, reply: () => fail(422, { error: "INVESTMENT_FIELD_INVALID", params: { field: "value" } }) }] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro();
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled());
    click("Salvar");
    expect(await screen.findByText("Confira este campo.")).toBeInTheDocument();
    expect(screen.queryByText("Para mudar o valor, use Conferir valor.")).toBeNull();
  });
});

describe("round 6 · idle", () => {
  const previewDown = { method: "POST", match: /bucket-declarations\/preview$/, reply: (c) => ((c.data.items ?? []).length ? fail(500) : previewReply(c)) };
  it("#2 prévia falhou com itens: “O resto está parado mesmo” continua e a escolha vai no corpo", async () => {
    let body;
    http = installCreateHttp({ over: [XP(), previewDown, { method: "POST", match: /bucket-declarations$/, reply: (c) => { body = c.data; return { status: 201, data: declared() }; } }] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro();
    await new Promise((r) => setTimeout(r, 500));
    fireEvent.click(await screen.findByRole("radio", { name: /O resto está parado mesmo/ }));
    click("Salvar");
    await waitFor(() => expect(body).toBeDefined());
    expect(body.acknowledge_rest).toBe(true);
  });
  it("#5 total do aviso vem das posições gravadas, mesmo com a prévia fora", async () => {
    const two = declared({ positions: [{ position_id: "p1", name: "A", value: money("3000.00") }, { position_id: "p2", name: "B", value: money("1000.00") }] });
    http = installCreateHttp({ over: [XP(), previewDown, { method: "POST", match: /bucket-declarations$/, reply: () => ({ status: 201, data: two }) }] });
    mount();
    await screen.findByRole("dialog");
    await addTesouro();
    await new Promise((r) => setTimeout(r, 500));
    click("Salvar");
    expect(await screen.findByText("2 investimentos entraram em Meus Investimentos: R$ 4.000,00")).toBeInTheDocument();
  });
  it("#6 ação sem código na bolsa não dispara prévia do rascunho", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    await screen.findByRole("dialog");
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
    fireEvent.change(screen.getByLabelText("O que é?"), { target: { value: "stock" } });
    await new Promise((r) => setTimeout(r, 500));
    expect(http.calls.filter((c) => /bucket-declarations\/preview$/.test(c.path))).toHaveLength(0);
  });
  it("#7 ao trocar lista ↔ editor o foco fica dentro da janela", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    const dialog = await screen.findByRole("dialog");
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
    void dialog;
  });
});

const pasteInto = (label, text) => fireEvent.paste(screen.getByLabelText(label), { clipboardData: { getData: () => text } });

describe("N2 · vírgula ambígua nos campos de dinheiro do item (colada: a máscara recusa, o campo fica vazio)", () => {
  it("“1,234,56” colado em “Quanto” é recusado e o passo não avança", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    await screen.findByRole("dialog");
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
    fireEvent.change(screen.getByLabelText("O que é?"), { target: { value: "treasury" } });
    type("Quanto", ""); // vem preenchido com o que falta (5.000,00)
    pasteInto("Quanto", "1,234,56");
    expect(screen.getByLabelText("Quanto")).toHaveValue("");
    type("Nome", "Tesouro Selic 2029");
    click("Continuar");
    expect(screen.queryByRole("heading", { name: "Conte sobre o Tesouro Direto" })).toBeNull();
    expect(http.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("“1,234,56” colado em “Quanto você aplicou” é recusado e o item não entra", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    await screen.findByRole("dialog");
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
    fireEvent.change(screen.getByLabelText("O que é?"), { target: { value: "treasury" } });
    type("Quanto", "3.000,00");
    type("Nome", "Tesouro Selic 2029");
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre o Tesouro Direto" });
    pasteInto("Quanto você aplicou", "1,234,56");
    expect(screen.getByLabelText("Quanto você aplicou")).toHaveValue("");
    date("Quando aplicou", "01/12/2026");
    click("Incluir");
    expect(screen.queryByText("Tesouro Selic 2029")).toBeNull();
    expect(http.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });
});

describe("N3 · a prévia não é chamada com renda fixa incompleta", () => {
  it("CDB com “Quanto” mas sem aplicado/data não dispara prévia; completo, dispara", async () => {
    http = installCreateHttp({ over: [XP(), PREVIEW] });
    mount();
    await screen.findByRole("dialog");
    click("+ Informar outro investimento");
    await screen.findByRole("heading", { name: "Informar outro investimento" });
    fireEvent.change(screen.getByLabelText("O que é?"), { target: { value: "cdb" } });
    type("Quanto", "3.000,00");
    type("Nome", "CDB QA");
    await new Promise((r) => setTimeout(r, 450));
    click("Continuar");
    await screen.findByRole("heading", { name: "Conte sobre o CDB" });
    await new Promise((r) => setTimeout(r, 450));
    expect(http.calls.filter((c) => /bucket-declarations\/preview$/.test(c.path))).toHaveLength(0);
    type("Quanto você aplicou", "3.000,00");
    await new Promise((r) => setTimeout(r, 450));
    expect(http.calls.filter((c) => /bucket-declarations\/preview$/.test(c.path))).toHaveLength(0);
    date("Quando aplicou", "01/12/2026");
    await waitFor(() => expect(http.calls.filter((c) => /bucket-declarations\/preview$/.test(c.path)).length).toBeGreaterThan(0));
  });
});
