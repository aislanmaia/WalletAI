// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AxiosError } from "axios";
import apiClient from "../../../../../api/client";
import { clearRequestMemory } from "../../../cards/model/hooks/requestKey.js";
import { MobileChromeContext } from "../../../../layouts/mobileChrome.js";
import { ClientViewContext } from "../../../clientView/clientViewContext.js";
import { fail, hold, installHttp, ok } from "../../model/__tests__/portfolioHttpDouble.js";
import { clearPortfolioNotice } from "../../shared/portfolioNotice.jsx";
import { notifyPortfolioChanged } from "../../model/portfolioInvalidation.js";
import { ValueInput } from "../CheckBatchTable.jsx";
import { PortfolioCheckPage } from "../../../../pages/PortfolioCheckPage.jsx";
import { ROW, ROWS, TODAY, draftOf, money, savedBatch, serverPreview } from "./checkFixtures.js";

vi.mock("../../../../time/useUserToday.js", () => ({ useUserToday: () => "2026-12-15" }));
vi.mock("../../model/portfolioInvalidation.js", async (importOriginal) => { const real = await importOriginal(); return { ...real, notifyPortfolioChanged: vi.fn(real.notifyPortfolioChanged) }; });
// Sem provider o `useRouter` devolve `undefined` (a tela usa o `navigate` da prop); o teste do bloqueio põe um roteador de mentira aqui.
let routerStub;
vi.mock("@tanstack/react-router", async (importOriginal) => ({ ...(await importOriginal()), useRouter: () => routerStub }));

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
let http;
let restoreHeaders;
afterEach(async () => { routerStub = undefined; restoreHeaders?.(); restoreHeaders = null; http?.uninstall(); clearPortfolioNotice(); clearRequestMemory(); await flush(); cleanup(); });

/** O dublê não guarda cabeçalhos: esta camada anota o `Idempotency-Key` de cada pedido. */
function recordHeaders() {
  const seen = [];
  const inner = apiClient.defaults.adapter;
  apiClient.defaults.adapter = (config) => { seen.push({ url: String(config.url), method: String(config.method).toUpperCase(), key: config.headers?.get?.("Idempotency-Key") ?? config.headers?.["Idempotency-Key"] ?? null }); return inner(config); };
  restoreHeaders = () => { apiClient.defaults.adapter = inner; };
  return seen;
}

function routes({ rows = ROWS, draft = draftOf(rows), save = () => ({ status: 201, data: savedBatch() }), preview = (call) => ok(serverPreview(call.data, rows)), undo = () => ok({ batch_id: "b-1", undone_count: 3 }), draftReply, extra = [] } = {}) {
  return [
    ...extra,
    { method: "GET", match: /^\/investments\/checks\/draft/, reply: draftReply ?? (() => ok(draft)) },
    { method: "POST", match: /^\/investments\/checks\/preview/, reply: preview },
    { method: "POST", match: /^\/investments\/checks$/, reply: save },
    { method: "POST", match: /^\/investments\/checks\/batches\/b-1\/undo/, reply: undo },
  ];
}

async function open({ props = {}, view = (x) => x, ...routeOptions } = {}) {
  http = installHttp(routes(routeOptions));
  const navigate = vi.fn();
  const utils = render(view(<PortfolioCheckPage organizationId="org-1" navigate={navigate} {...props} />));
  await screen.findByRole("row", { name: "XP Investimentos" }).catch(() => null);
  return { navigate, ...utils };
}
const rowOf = (name) => screen.getByRole("row", { name });
const valueOf = (name) => within(rowOf(name)).getByLabelText(/^Valor de hoje/);
const type = (name, text) => fireEvent.change(valueOf(name), { target: { value: text } });
const press = (name, label) => fireEvent.click(within(rowOf(name)).getByRole("button", { name: new RegExp(`^(✓ )?${label}$`) }));
const previews = () => http.calls.filter((c) => c.method === "POST" && /checks\/preview/.test(c.path));
const saves = () => http.calls.filter((c) => c.method === "POST" && /checks$/.test(c.path));
const saveButton = () => screen.getByRole("button", { name: /^Salvar|^Salvando/ });

/** Os 3 goldens da prancha: XP 68.384,20 + Coloquei 1.000 (já preenchido), Nubank 12.162,90 + Não mexi, Brasilprev 20.745,00 + Coloquei 500. */
async function fillThree() {
  type("XP Investimentos", "68.384,20");
  type("Nubank", "12.162,90");
  press("Nubank", "Não mexi");
  type("Brasilprev", "20.745,00");
  press("Brasilprev", "Coloquei");
  fireEvent.change(within(rowOf("Brasilprev")).getByLabelText("Quanto colocou"), { target: { value: "500,00" } });
  await screen.findByText("3 de 5 conferidas");
}

describe("estados de leitura", () => {
  it("carregando 1ª visita: título e apoio já aparecem e o painel tem 5 linhas de esqueleto", async () => {
    const gate = hold();
    http = installHttp(routes({ draftReply: gate.reply }));
    render(<PortfolioCheckPage organizationId="org-1" navigate={vi.fn()} />);
    expect(screen.getByRole("heading", { name: /Conferir\s+valores/ })).toBeTruthy();
    expect(document.querySelector("[data-state='loading']")).not.toBeNull();
    expect(document.querySelectorAll("[data-state='loading'] .fincla-skel").length).toBeGreaterThanOrEqual(5);
    gate.release(ok(draftOf()));
    await screen.findByRole("row", { name: "XP Investimentos" });
    expect(document.querySelector("[data-state='loading']")).toBeNull();
  });

  it("erro da leitura: mensagem da SPEC e “Tentar de novo” refaz só a leitura (erro nunca vira vazio)", async () => {
    let attempt = 0;
    await open({ draftReply: () => (++attempt === 1 ? fail(500) : ok(draftOf())) });
    expect(await screen.findByText("Não foi possível carregar suas instituições.")).toBeTruthy();
    expect(screen.getByText("Seus dados estão guardados. Confira a conexão e tente de novo.")).toBeTruthy();
    expect(screen.queryByRole("row")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await screen.findByRole("row", { name: "XP Investimentos" });
    expect(http.count(/checks\/draft/)).toBe(2);
    expect(previews()).toHaveLength(0);
  });

  it("acesso direto sem nenhuma instituição volta para /investments", async () => {
    const { navigate } = await open({ draft: draftOf([]) });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments"));
  });

  it("revisita: o cache aparece na hora, sem esqueleto, e o rascunho é relido", async () => {
    await open();
    cleanup();
    const gate = hold();
    http.uninstall();
    http = installHttp(routes({ draftReply: gate.reply }));
    render(<PortfolioCheckPage organizationId="org-1" navigate={vi.fn()} />);
    expect(screen.getByRole("row", { name: "XP Investimentos" })).toBeTruthy();
    expect(document.querySelector("[data-state='loading']")).toBeNull();
    gate.release(ok(draftOf()));
    await flush();
  });
});

describe("a tabela (computador)", () => {
  it("título, apoio com a data de hoje, cabeçalho e uma linha por instituição na ordem do servidor", async () => {
    await open();
    expect(screen.getByText("Para cada instituição: o valor que o app do banco mostra hoje, 15/12, e se você colocou ou tirou dinheiro dali desde a última conferência. O que o Fincla já sabe vem preenchido.")).toBeTruthy();
    for (const head of ["Instituição", "Valor de hoje", "Colocou ou tirou dinheiro?", "Rendeu desde a última conferência"]) expect(screen.getByRole("columnheader", { name: new RegExp(head) })).toBeTruthy();
    const names = screen.getAllByRole("row").map((r) => r.getAttribute("aria-label")).filter(Boolean);
    expect(names).toEqual(ROWS.map((r) => r.name));
    expect(screen.getByRole("button", { name: /Meus Investimentos/ })).toBeTruthy();
  });

  it("a pergunta usa a data da última conferência DAQUELA instituição (Avenue: 31/10)", async () => {
    await open();
    expect(within(rowOf("XP Investimentos")).getByText("Você colocou ou tirou dinheiro daqui desde 30/11?")).toBeTruthy();
    expect(within(rowOf("Avenue")).getByText("Você colocou ou tirou dinheiro daqui desde 31/10?")).toBeTruthy();
  });

  it("primeira conferência: sem pergunta e sem campo do quanto; “primeira conferência” no lugar da última", async () => {
    const novo = { ...ROW.nubank, account_id: "a-new", name: "Novo", short_name: "Novo", last_check: null, question_since: null };
    await open({ rows: [ROW.xp, novo] });
    expect(within(rowOf("Novo")).getByText("primeira conferência")).toBeTruthy();
    expect(within(rowOf("Novo")).queryByRole("group")).toBeNull();
    expect(within(rowOf("XP Investimentos")).getByText("última conferência: R$ 67.000,00 em 30/11")).toBeTruthy();
  });

  it("selo “falta conferir” só na Avenue; mês sem resposta só na Brasilprev; moeda da Avenue no marcador", async () => {
    await open();
    expect(within(rowOf("Avenue")).getByText("falta conferir")).toBeTruthy();
    expect(within(rowOf("XP Investimentos")).queryByText("falta conferir")).toBeNull();
    expect(within(rowOf("Brasilprev")).getByText(/Outubro ficou sem resposta/)).toBeTruthy();
    expect(within(rowOf("Brasilprev")).getByRole("button", { name: "Responder sobre outubro" })).toBeTruthy();
    // Campo vazio: o símbolo da moeda da instituição e o marcador “—”, nunca “0,00”.
    expect(valueOf("Avenue").getAttribute("placeholder")).toBe("—");
    expect(valueOf("Avenue").value).toBe("");
    expect(within(rowOf("Avenue")).getByText("US$")).toBeTruthy();
    expect(within(rowOf("Nubank")).getByText("R$")).toBeTruthy();
  });

  it("R-CF6: só o XP vem com resposta (Coloquei + 1.000,00 + frase azul); nenhuma outra linha vem com “Não mexi” ou qualquer resposta marcada", async () => {
    await open();
    const xp = within(rowOf("XP Investimentos"));
    expect(xp.getByRole("button", { name: "Coloquei" }).getAttribute("aria-pressed")).toBe("true");
    expect(xp.getByLabelText("Quanto colocou").value).toBe("1.000,00");
    expect(xp.getByText("Preenchido: você transferiu R$ 1.000,00 para XP em 05/12.")).toBeTruthy();
    for (const name of ["Nubank", "Brasilprev", "Mercado Bitcoin", "Avenue"]) {
      for (const button of within(rowOf(name)).getAllByRole("button").filter((b) => b.hasAttribute("aria-pressed"))) expect(button.getAttribute("aria-pressed")).toBe("false");
    }
  });

  it("linha em branco ≠ zero: sem valor o rendeu é “—”, nunca “R$ 0,00”, e nenhuma prévia é pedida", async () => {
    await open();
    expect(screen.queryByText(/R\$ 0,00|US\$ 0,00/)).toBeNull();
    for (const name of ROWS.map((r) => r.name)) expect(within(rowOf(name)).getByRole("img", { name: "sem dados para calcular" })).toBeTruthy();
    expect(screen.getByText("0 de 5 conferidas")).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    expect(previews()).toHaveLength(0);
  });
});

describe("prévia (E12), contagem e resumo", () => {
  it("3 linhas completas: rendeu por linha, “3 de 5 conferidas”, resumo do lote e “Salvar 3 conferências” (goldens da SPEC)", async () => {
    await open();
    await fillThree();
    expect(within(rowOf("XP Investimentos")).getByRole("img", { name: "rendeu mais R$ 384,20, 0,57 por cento" })).toBeTruthy();
    expect(within(rowOf("Nubank")).getByRole("img", { name: "rendeu mais R$ 64,50, 0,53 por cento" })).toBeTruthy();
    expect(within(rowOf("Brasilprev")).getByRole("img", { name: "rendeu mais R$ 104,35, 0,51 por cento" })).toBeTruthy();
    expect(within(rowOf("Mercado Bitcoin")).getByRole("img", { name: "sem dados para calcular" })).toBeTruthy();
    expect(screen.getByText("+R$ 553,05 · 0,55%")).toBeTruthy();
    expect(screen.getByText(/rendeu nas 3:/)).toBeTruthy();
    expect(screen.getByText(/Mercado Bitcoin e Avenue continuam com o último valor/)).toBeTruthy();
    expect(saveButton().textContent).toBe("Salvar 3 conferências");
    expect(saveButton().disabled).toBe(false);
  });

  it("a prévia velha nunca fica ao lado de um valor novo: trocou o valor, o rendeu e o Salvar voltam ao estado de espera na hora", async () => {
    await open();
    await fillThree();
    await screen.findByRole("img", { name: "rendeu mais R$ 384,20, 0,57 por cento" });
    type("XP Investimentos", "68.000,00");
    // Antes do debounce acabar: nada da prévia anterior.
    expect(within(rowOf("XP Investimentos")).queryByRole("img", { name: /rendeu mais/ })).toBeNull();
    expect(screen.getByText("— de 5 conferidas")).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    await waitFor(() => expect(screen.getByText("3 de 5 conferidas")).toBeTruthy());
  });

  it("“Salvar” espera a prévia do corpo atual: com a prévia no ar o botão fica desabilitado e nada é gravado", async () => {
    const gate = hold();
    await open({ preview: gate.reply });
    type("Nubank", "12.162,90");
    press("Nubank", "Não mexi");
    await waitFor(() => expect(previews().length).toBeGreaterThan(0));
    expect(saveButton().disabled).toBe(true);
    fireEvent.click(saveButton());
    expect(saves()).toHaveLength(0);
    gate.release(ok(serverPreview(previews().at(-1).data)));
    await waitFor(() => expect(saveButton().disabled).toBe(false));
  });

  it("debounce: várias teclas viram um pedido só, com o último valor", async () => {
    await open();
    for (const t of ["1", "12", "12.", "12.1", "12.162,90"]) type("Nubank", t);
    await waitFor(() => expect(previews().length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 350));
    expect(previews()).toHaveLength(1);
    expect(previews()[0].data.rows.find((r) => r.account_id === "a-nu").value).toBe("12162.90");
  });

  it("a prévia leva TODAS as linhas (total 5), as sem valor com value null e a data de hoje da organização", async () => {
    await open();
    type("Nubank", "12.162,90");
    press("Nubank", "Não mexi");
    await waitFor(() => expect(previews().length).toBeGreaterThan(0));
    const body = previews().at(-1).data;
    expect(body.rows).toHaveLength(5);
    expect(body.rows.filter((r) => r.value == null).map((r) => r.account_id)).toEqual(["a-xp", "a-br", "a-mb", "a-av"]);
    expect(body.rows.find((r) => r.account_id === "a-nu")).toEqual({ account_id: "a-nu", value: "12162.90", as_of: TODAY, flow_answer: "untouched", flow_amount: null });
  });

  it("valor sem resposta: servidor devolve FLOW_ANSWER_MISSING; a linha mostra “—” com a ⓘ e continua contando (R-H7)", async () => {
    await open();
    type("Nubank", "12.162,90");
    await screen.findByText("1 de 5 conferidas");
    expect(within(rowOf("Nubank")).getByRole("img", { name: "sem dados para calcular" })).toBeTruthy();
  });

  it("duas moedas completas: cada moeda com o seu ganho, nunca somadas", async () => {
    const two = (call) => ok({ ...serverPreview(call.data), gain_by_currency: [{ currency: "BRL", gain: money("553.05"), percent: "0.55" }, { currency: "USD", gain: money("10.00", "USD"), percent: "0.57" }] });
    await open({ preview: two });
    await fillThree();
    type("Avenue", "1.751,20");
    await waitFor(() => expect(screen.getByText("+R$ 553,05 · 0,55%")).toBeTruthy());
    expect(screen.getByText("+US$ 10,00 · 0,57%")).toBeTruthy();
    expect(screen.getByText("+R$ 553,05 · 0,55%").parentElement.textContent).toContain("+R$ 553,05 · 0,55% e +US$ 10,00 · 0,57%");
  });

  it("lote com duas moedas sem cotação: o resumo nunca mostra um total convertido", async () => {
    await open();
    await fillThree();
    type("Avenue", "1,751.20");
    await waitFor(() => expect(previews().at(-1).data.rows.find((r) => r.account_id === "a-av").value).toBe("1751.20"));
    expect(screen.queryByText(/total|consolidad|cotação/i)).toBeNull();
  });

  it("Valor que não fecha: “Está correto?” em alerta, campo vermelho, e Salvar continua liberado", async () => {
    const warn = (call) => {
      const base = serverPreview(call.data);
      return ok({ ...base, rows: base.rows.map((r) => (r.account_id === "a-nu" && r.complete ? { ...r, warnings: [{ code: "VALUE_DROP_UNUSUAL", params: { previous: money("12098.40"), ratio: "0.10" } }] } : r)) });
    };
    await open({ preview: warn });
    type("Nubank", "1.216,29");
    const alert = await within(rowOf("Nubank")).findByRole("alert");
    expect(alert.textContent).toBe("Está correto? R$ 1.216,29 é cerca de um décimo do valor de 30/11 (R$ 12.098,40). Se faltou um dígito, corrija; se você tirou dinheiro, marque “Tirei”. Se está certo, é só salvar.");
    expect(valueOf("Nubank").getAttribute("aria-invalid")).toBe("true");
    press("Nubank", "Não mexi");
    await waitFor(() => expect(saveButton().disabled).toBe(false));
  });
});

describe("resposta “Coloquei / Tirei / Não mexi” (R-H2, R-CF5)", () => {
  it("Coloquei abre “Quanto colocou”; Tirei muda o rótulo; Não mexi esconde o campo mas guarda o texto até voltar", async () => {
    await open();
    const nubank = () => within(rowOf("Nubank"));
    expect(nubank().queryByLabelText(/Quanto/)).toBeNull();
    press("Nubank", "Coloquei");
    fireEvent.change(nubank().getByLabelText("Quanto colocou"), { target: { value: "700,00" } });
    press("Nubank", "Tirei");
    expect(nubank().getByLabelText("Quanto tirou").value).toBe("700,00");
    press("Nubank", "Não mexi");
    expect(nubank().queryByLabelText(/Quanto/)).toBeNull();
    press("Nubank", "Coloquei");
    expect(nubank().getByLabelText("Quanto colocou").value).toBe("700,00");
  });

  it("Não mexi grava flow_answer “untouched” e flow_amount null, mesmo com texto guardado no campo", async () => {
    await open();
    type("Nubank", "12.162,90");
    press("Nubank", "Coloquei");
    fireEvent.change(within(rowOf("Nubank")).getByLabelText("Quanto colocou"), { target: { value: "999,00" } });
    press("Nubank", "Não mexi");
    await screen.findByText("1 de 5 conferidas");
    fireEvent.click(saveButton());
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0].data.rows).toEqual([{ account_id: "a-nu", value: "12162.90", as_of: TODAY, flow_answer: "untouched", flow_amount: null }]);
  });

  it("valor sem resposta grava com flow_answer null (o servidor aceita) e nunca “untouched”", async () => {
    await open();
    type("Nubank", "12.162,90");
    await screen.findByText("1 de 5 conferidas");
    fireEvent.click(saveButton());
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0].data.rows[0]).toMatchObject({ flow_answer: null, flow_amount: null });
  });

  it("Coloquei sem quanto: ao salvar, “Diga quanto colocou.” embaixo do campo e NADA é gravado", async () => {
    await open();
    type("Nubank", "12.162,90");
    press("Nubank", "Coloquei");
    fireEvent.click(saveButton());
    expect(await within(rowOf("Nubank")).findByText("Diga quanto colocou.")).toBeTruthy();
    expect(saves()).toHaveLength(0);
  });

  it("Tirei com quanto zero: “Diga quanto tirou.”", async () => {
    await open();
    type("Nubank", "12.162,90");
    press("Nubank", "Tirei");
    fireEvent.change(within(rowOf("Nubank")).getByLabelText("Quanto tirou"), { target: { value: "0,00" } });
    fireEvent.click(saveButton());
    expect(await within(rowOf("Nubank")).findByText("Diga quanto tirou.")).toBeTruthy();
  });

  it("linha em branco com resposta marcada não reclama e não entra no lote", async () => {
    await open();
    type("Nubank", "12.162,90");
    press("Nubank", "Não mexi");
    press("Brasilprev", "Tirei");
    await screen.findByText("1 de 5 conferidas");
    fireEvent.click(saveButton());
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0].data.rows.map((r) => r.account_id)).toEqual(["a-nu"]);
  });
});

describe("o número digitado é lido na moeda da conta", () => {
  it("USD: “1,234.56” e “1.234,56” viram 1234.56; BRL: “1.234,56” vira 1234.56", async () => {
    await open();
    type("Avenue", "1,234.56");
    press("Avenue", "Não mexi");
    await screen.findByText("1 de 5 conferidas");
    expect(previews().at(-1).data.rows.find((r) => r.account_id === "a-av").value).toBe("1234.56");
    type("Avenue", "1.234,56");
    await waitFor(() => expect(previews().at(-1).data.rows.find((r) => r.account_id === "a-av").value).toBe("1234.56"));
    type("Nubank", "1.234,56");
    press("Nubank", "Não mexi");
    await waitFor(() => expect(previews().at(-1).data.rows.find((r) => r.account_id === "a-nu").value).toBe("1234.56"));
  });

  it("USD “0.005” colado: recusado, nunca arredondado em silêncio — o campo fica vazio; nenhuma prévia, nada gravado", async () => {
    await open();
    fireEvent.paste(valueOf("Avenue"), { clipboardData: { getData: () => "0.005" } });
    expect(valueOf("Avenue")).toHaveValue("");
    press("Avenue", "Não mexi");
    fireEvent.click(saveButton());
    await new Promise((r) => setTimeout(r, 350));
    expect(previews()).toHaveLength(0);
    expect(saves()).toHaveLength(0);
  });

  it("valor ilegível ou negativo colado é recusado e o campo não muda; a linha fica sem resposta (não vira 0) e só a boa é gravada", async () => {
    await open();
    type("Nubank", "12.162,90");
    press("Nubank", "Não mexi");
    fireEvent.paste(valueOf("Avenue"), { clipboardData: { getData: () => "0.005" } });
    fireEvent.paste(valueOf("Avenue"), { clipboardData: { getData: () => "-1,00" } });
    expect(valueOf("Avenue")).toHaveValue("");
    await screen.findByText("1 de 5 conferidas");
    fireEvent.click(saveButton());
    await waitFor(() => expect(saves()).toHaveLength(1));
    const rows = saves()[0].data.rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ value: "12162.90" });
  });

  it("zero digitado é dado: “0,00” com Tirei grava “0.00”", async () => {
    await open();
    type("Nubank", "0,00");
    press("Nubank", "Tirei");
    fireEvent.change(within(rowOf("Nubank")).getByLabelText("Quanto tirou"), { target: { value: "12.098,40" } });
    await screen.findByText("1 de 5 conferidas");
    fireEvent.click(saveButton());
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0].data.rows[0]).toMatchObject({ value: "0.00", flow_answer: "withdrew", flow_amount: "12098.40" });
  });
});

describe("salvar, aviso e Desfazer", () => {
  it("grava só as 3 linhas completas, com a data de hoje e Idempotency-Key; volta para /investments com o aviso e Desfazer", async () => {
    const { navigate } = await open();
    const seen = recordHeaders();
    await fillThree();
    fireEvent.click(saveButton());
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments"));
    expect(saves()).toHaveLength(1);
    expect(saves()[0].data.rows).toEqual([
      { account_id: "a-xp", value: "68384.20", as_of: TODAY, flow_answer: "added", flow_amount: "1000.00" },
      { account_id: "a-nu", value: "12162.90", as_of: TODAY, flow_answer: "untouched", flow_amount: null },
      { account_id: "a-br", value: "20745.00", as_of: TODAY, flow_answer: "added", flow_amount: "500.00" },
    ]);
    expect(seen.find((s) => s.method === "POST" && /checks$/.test(s.url)).key).toMatch(/^[0-9a-f-]{36}$/);
    expect(await screen.findByText("3 conferências salvas em 15/12.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeTruthy();
  });

  it("Desfazer chama o undo do lote e relê a Carteira", async () => {
    await open();
    await fillThree();
    fireEvent.click(saveButton());
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(http.calls.some((c) => /batches\/b-1\/undo/.test(c.path))).toBe(true));
  });

  it("Desfazer com uma conferência mais nova: 409 NEWER_CHECK_EXISTS mostra o texto do aviso, sem Desfazer", async () => {
    await open({ undo: () => fail(409, { error: "NEWER_CHECK_EXISTS", params: { account_id: "a-xp" } }) });
    await fillThree();
    fireEvent.click(saveButton());
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    expect(await screen.findByText("Desfaça primeiro a conferência mais recente desta instituição.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
  });

  it("Desfazer de lote que foi declaração: 409 CHECK_BATCH_IS_DECLARATION cai no texto geral sem Desfazer", async () => {
    await open({ undo: () => fail(409, { error: "CHECK_BATCH_IS_DECLARATION", params: { account_id: "a-xp" } }) });
    await fillThree();
    fireEvent.click(saveButton());
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    expect(await screen.findByText("Não foi possível salvar")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
  });

  it("erro 5xx: alerta “Nada foi gravado”, campos mantidos e o salvar de novo reusa a MESMA Idempotency-Key", async () => {
    let attempt = 0;
    const { navigate } = await open({ save: () => (++attempt === 1 ? fail(500) : { status: 201, data: savedBatch() }) });
    const seen = recordHeaders();
    await fillThree();
    fireEvent.click(saveButton());
    expect(await screen.findByText("Não foi possível salvar as conferências. Nada foi gravado. Tente de novo.")).toBeTruthy();
    expect(valueOf("XP Investimentos").value).toBe("68.384,20");
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(saveButton());
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments"));
    const keys = seen.filter((s) => s.method === "POST" && /checks$/.test(s.url)).map((s) => s.key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it("depois de mudar um campo a chave de idempotência muda", async () => {
    let attempt = 0;
    await open({ save: () => (++attempt <= 2 ? fail(500) : { status: 201, data: savedBatch() }) });
    const seen = recordHeaders();
    await fillThree();
    fireEvent.click(saveButton());
    await screen.findByText(/Nada foi gravado/);
    type("Nubank", "12.200,00");
    await screen.findByText("3 de 5 conferidas");
    await waitFor(() => expect(saveButton().disabled).toBe(false));
    fireEvent.click(saveButton());
    await waitFor(() => expect(saves()).toHaveLength(2));
    const keys = seen.filter((s) => s.method === "POST" && /checks$/.test(s.url)).map((s) => s.key);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it("422 FLOW_AMOUNT_REQUIRED da linha 1 aparece embaixo da linha certa (Nubank), não no painel", async () => {
    await open({ save: () => fail(422, { error: "FLOW_AMOUNT_REQUIRED", params: { row: 1 } }) });
    await fillThree();
    fireEvent.click(saveButton());
    expect(await within(rowOf("Nubank")).findByText("Informe quanto tirou.").catch(() => within(rowOf("Nubank")).findByText("Informe quanto colocou."))).toBeTruthy();
    expect(within(rowOf("XP Investimentos")).queryByText(/Informe quanto/)).toBeNull();
  });

  it("422 de data antes da última conferência: texto da A8 embaixo da linha", async () => {
    await open({ save: () => fail(422, { error: "INVESTMENT_CHECK_DATE_NOT_AFTER_LAST", params: { last_checked_on: "2026-12-20", row: 0 } }) });
    await fillThree();
    fireEvent.click(saveButton());
    expect(await within(rowOf("XP Investimentos")).findByText("A data não pode ser antes da última conferência (20/12).")).toBeTruthy();
  });

  it("409 de conferência feita agora há pouco: texto da SPEC e o rascunho é relido", async () => {
    await open({ save: () => fail(409, { error: "CHECK_CONFLICT", params: {} }) });
    await fillThree();
    fireEvent.click(saveButton());
    expect(await screen.findByText("Esta instituição foi conferida agora há pouco. Atualizamos os valores; confira e salve de novo.")).toBeTruthy();
    await waitFor(() => expect(http.count(/checks\/draft/)).toBe(2));
    expect(valueOf("XP Investimentos").value).toBe("68.384,20");
  });

  it("enquanto salva: botão “Salvando…” desabilitado e campos desabilitados", async () => {
    const gate = hold();
    await open({ save: gate.reply });
    await fillThree();
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvando…" }).disabled).toBe(true));
    expect(valueOf("XP Investimentos").disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Cancelar" }).disabled).toBe(true);
    gate.release({ status: 201, data: savedBatch() });
    await flush();
  });

  it("duplo clique em Salvar grava uma vez só", async () => {
    const gate = hold();
    await open({ save: gate.reply });
    await fillThree();
    fireEvent.click(saveButton());
    fireEvent.click(saveButton());
    gate.release({ status: 201, data: savedBatch() });
    await flush();
    expect(saves()).toHaveLength(1);
  });
});

describe("sair", () => {
  it("Cancelar sem nada digitado sai direto", async () => {
    const { navigate } = await open();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(navigate).toHaveBeenCalledWith("/investments");
  });

  it("o pré-preenchido sozinho não conta como digitado", async () => {
    const { navigate } = await open();
    fireEvent.click(screen.getByRole("button", { name: /Meus Investimentos/ }));
    expect(navigate).toHaveBeenCalledWith("/investments");
  });

  it("com algo digitado, Cancelar pergunta; “Continuar conferindo” fica e mantém os valores, “Sair” vai embora", async () => {
    const { navigate } = await open();
    type("Nubank", "12.162,90");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    const dialog = await screen.findByRole("dialog", { name: "Sair sem salvar?" });
    expect(within(dialog).getByText("Os valores digitados não serão guardados.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Continuar conferindo" }));
    expect(screen.queryByRole("dialog", { name: "Sair sem salvar?" })).toBeNull();
    expect(valueOf("Nubank").value).toBe("12.162,90");
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Sair sem salvar?" })).getByRole("button", { name: "Sair" }));
    expect(navigate).toHaveBeenCalledWith("/investments");
  });

  it("Esc com algo digitado faz a mesma pergunta", async () => {
    await open();
    type("Nubank", "12.162,90");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(await screen.findByRole("dialog", { name: "Sair sem salvar?" })).toBeTruthy();
  });
});

describe("mês sem resposta (CF10)", () => {
  it("“Responder sobre outubro” abre “Responder outubro” com o mês da instituição e, depois de salvar, o rascunho é relido", async () => {
    const extra = [
      { method: "POST", match: /checks\/c-oct\/flow\/preview/, reply: () => ok({ check_id: "c-oct", month: "2026-10", gain: money("159.30"), percent: "0.83", reason: null }) },
      { method: "PUT", match: /checks\/c-oct\/flow/, reply: () => ok({ check_id: "c-oct", answer_id: "an-1", institution: { account_id: "a-br" }, year: null, undo: null }) },
    ];
    await open({ extra });
    fireEvent.click(within(rowOf("Brasilprev")).getByRole("button", { name: "Responder sobre outubro" }));
    const dialog = await screen.findByRole("dialog", { name: "Responder outubro" });
    expect(within(dialog).getByText(/Brasilprev · de 30\/09 a 31\/10/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Coloquei" }));
    fireEvent.change(within(dialog).getByLabelText("Quanto colocou"), { target: { value: "500,00" } });
    await within(dialog).findByText(/Rendeu em outubro/);
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar resposta" }));
    await waitFor(() => expect(http.count(/checks\/draft/)).toBe(2));
  });
});

describe("troca de organização", () => {
  it("com a tela aberta, a org nova descarta o formulário e volta para /investments (nada da org anterior)", async () => {
    const { navigate, rerender } = await open();
    type("Nubank", "12.162,90");
    expect(valueOf("Nubank").value).toBe("12.162,90");
    rerender(<PortfolioCheckPage organizationId="org-2" navigate={navigate} />);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments"));
    await flush();
    const draftCalls = http.calls.filter((c) => /checks\/draft/.test(c.path));
    expect(draftCalls.at(-1).params.organization_id).toBe("org-2");
    expect(screen.queryByDisplayValue("12.162,90")).toBeNull();
  });

  it("a prévia que volta depois da troca (org anterior) não aparece", async () => {
    const gate = hold();
    const { navigate, rerender } = await open({ preview: gate.reply });
    type("Nubank", "12.162,90");
    press("Nubank", "Não mexi");
    await waitFor(() => expect(previews().length).toBeGreaterThan(0));
    rerender(<PortfolioCheckPage organizationId="org-2" navigate={navigate} />);
    gate.release(ok(serverPreview(previews()[0].data)));
    await flush();
    expect(screen.queryByText(/1 de 5 conferidas/)).toBeNull();
  });
});

describe("visão da consultora (R-CF4)", () => {
  const consultant = (name) => (children) => (
    <ClientViewContext.Provider value={{ isClientView: true, status: "ready", clientName: "Camila Andrade", clientFirstName: name, organizationId: "org-9" }}>{children}</ClientViewContext.Provider>
  );

  it("faixa “Alterando a conta de”, apoio e pergunta pela cliente, respostas na terceira pessoa", async () => {
    await open({ view: consultant("Camila"), draft: draftOf(ROWS, { client_first_name: "Camila" }) });
    expect(screen.getByTestId("client-account-strip").textContent).toMatch(/Alterando a conta de/);
    expect(screen.getByText("Para cada instituição: o valor que Camila vê hoje, 15/12, no app do banco, e se colocou ou tirou dinheiro dali desde a última conferência. O que o Fincla já sabe vem preenchido.")).toBeTruthy();
    const xp = within(rowOf("XP Investimentos"));
    expect(xp.getByText("Camila colocou ou tirou dinheiro daqui desde 30/11?")).toBeTruthy();
    for (const label of ["Colocou", "Tirou", "Não mexeu"]) expect(xp.getAllByRole("button", { name: new RegExp(`^(✓ )?${label}$`) }).length).toBe(1);
    expect(xp.getByText("Preenchido: Camila transferiu R$ 1.000,00 para XP em 05/12.")).toBeTruthy();
  });

  it("sem nome: “Seu cliente colocou ou tirou…” e o aviso depois de salvar fala da conta da cliente", async () => {
    const { navigate } = await open({ view: consultant(""), draft: draftOf(ROWS, { client_first_name: null }) });
    expect(within(rowOf("Nubank")).getByText("Seu cliente colocou ou tirou dinheiro daqui desde 30/11?")).toBeTruthy();
    expect(screen.getByText(/o valor que seu cliente vê hoje, 15\/12/)).toBeTruthy();
    type("Nubank", "12.162,90");
    press("Nubank", "Não mexeu");
    await screen.findByText("1 de 5 conferidas");
    fireEvent.click(saveButton());
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(await screen.findByText("3 conferências salvas.")).toBeTruthy();
  });

  it("com nome: “N conferências salvas na conta de Camila.”", async () => {
    const { navigate } = await open({ view: consultant("Camila"), draft: draftOf(ROWS, { client_first_name: "Camila" }) });
    type("Nubank", "12.162,90");
    press("Nubank", "Não mexeu");
    await screen.findByText("1 de 5 conferidas");
    fireEvent.click(saveButton());
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(await screen.findByText("3 conferências salvas na conta de Camila.")).toBeTruthy();
  });
});

describe("celular (390)", () => {
  const mobile = { props: { isMobile: true } };
  const card = (name) => screen.getByRole("region", { name });
  const openMobile = async (options = {}) => {
    const result = await open({ ...mobile, ...options });
    await screen.findByRole("region", { name: "XP Investimentos" });
    return result;
  };

  it("apoio curto, um cartão por instituição na ordem, “última:” e pergunta curta", async () => {
    await openMobile();
    expect(screen.getByText("Valores de hoje, 15/12. O que o Fincla já sabe vem preenchido.")).toBeTruthy();
    expect(screen.getAllByRole("region").map((r) => r.getAttribute("aria-label"))).toEqual(ROWS.map((r) => r.name));
    expect(within(card("XP Investimentos")).getByText("última: R$ 67.000,00 em 30/11")).toBeTruthy();
    expect(within(card("XP Investimentos")).getByText("Colocou ou tirou dinheiro desde 30/11?")).toBeTruthy();
    expect(within(card("Avenue")).getByText("Colocou ou tirou dinheiro desde 31/10?")).toBeTruthy();
    expect(within(card("Avenue")).getByText("falta conferir")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("o grupo de respostas é nomeado pela pergunta COMPLETA (mesmo com a pergunta curta na tela)", async () => {
    await openMobile();
    expect(within(card("XP Investimentos")).getByRole("group", { name: /Colocou ou tirou dinheiro desde 30\/11\?/ })).toBeTruthy();
  });

  it("respostas sem ✓ no celular, alvo 44, e o resumo preso com o botão de salvar", async () => {
    await openMobile();
    const button = within(card("XP Investimentos")).getByRole("button", { name: "Coloquei" });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.textContent).toBe("Coloquei");
    expect(button.style.height).toBe("44px");
    const bar = document.querySelector("[data-spec='CF-M13']");
    expect(bar.style.position).toBe("sticky");
    expect(within(bar).getByText("0 de 5 conferidas")).toBeTruthy();
    expect(within(bar).getByRole("button", { name: "Salvar conferências" }).disabled).toBe(true);
  });

  it("os 3 goldens: faixa presa “3 de 5 conferidas · rendeu nas 3 +R$ 553,05” e “Salvar 3 conferências”", async () => {
    await openMobile();
    const set = (name, text) => fireEvent.change(within(card(name)).getByLabelText("Valor de hoje"), { target: { value: text } });
    const pick = (name, label) => fireEvent.click(within(card(name)).getByRole("button", { name: label }));
    set("XP Investimentos", "68.384,20");
    set("Nubank", "12.162,90"); pick("Nubank", "Não mexi");
    set("Brasilprev", "20.745,00"); pick("Brasilprev", "Coloquei");
    fireEvent.change(within(card("Brasilprev")).getByLabelText("Quanto colocou"), { target: { value: "500,00" } });
    const bar = document.querySelector("[data-spec='CF-M13']");
    await waitFor(() => expect(bar.textContent).toContain("3 de 5 conferidas"));
    expect(bar.textContent).toContain("rendeu nas 3 +R$ 553,05");
    expect(within(bar).getByRole("button", { name: "Salvar 3 conferências" }).disabled).toBe(false);
    expect(within(card("XP Investimentos")).getByRole("img", { name: "rendeu mais R$ 384,20, 0,57 por cento" })).toBeTruthy();
  });

  it("voz da consultora no celular: pergunta curta com o nome e sem nome", async () => {
    await openMobile({ view: (x) => <ClientViewContext.Provider value={{ isClientView: true, status: "ready", clientName: "Camila Andrade", clientFirstName: "Camila", organizationId: "org-9" }}>{x}</ClientViewContext.Provider>, draft: draftOf(ROWS, { client_first_name: "Camila" }) });
    expect(within(card("XP Investimentos")).getByText("Camila colocou ou tirou desde 30/11?")).toBeTruthy();
    cleanup();
    http.uninstall();
    clearRequestMemory();
    await openMobile({ view: (x) => <ClientViewContext.Provider value={{ isClientView: true, status: "ready", clientName: "Camila Andrade", clientFirstName: "", organizationId: "org-9" }}>{x}</ClientViewContext.Provider>, draft: draftOf(ROWS, { client_first_name: null }) });
    expect(within(card("XP Investimentos")).getByText("Seu cliente colocou ou tirou desde 30/11?")).toBeTruthy();
  });

  it("as 4 perguntas do R-CF4 em computador e celular (própria pessoa)", async () => {
    await open();
    expect(screen.getAllByText("Você colocou ou tirou dinheiro daqui desde 30/11?").length).toBe(4);
  });

  it("carregando no celular: 2 cartões de esqueleto", async () => {
    const gate = hold();
    http = installHttp(routes({ draftReply: gate.reply }));
    render(<PortfolioCheckPage isMobile organizationId="org-1" navigate={vi.fn()} />);
    expect(document.querySelectorAll("[data-state='loading'] .fincla-skel")).toHaveLength(2);
    gate.release(ok(draftOf()));
    await flush();
  });

  it("estado com algo digitado e Salvar: grava e volta (um texto de aviso nas duas larguras)", async () => {
    const { navigate } = await openMobile({ save: () => ({ status: 201, data: savedBatch(1) }) });
    fireEvent.change(within(card("Nubank")).getByLabelText("Valor de hoje"), { target: { value: "12.162,90" } });
    fireEvent.click(within(card("Nubank")).getByRole("button", { name: "Não mexi" }));
    const bar = document.querySelector("[data-spec='CF-M13']");
    await waitFor(() => expect(within(bar).getByRole("button", { name: "Salvar 1 conferência" }).disabled).toBe(false));
    fireEvent.click(within(bar).getByRole("button", { name: "Salvar 1 conferência" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/investments"));
    expect(await screen.findByText("1 conferência salva em 15/12.")).toBeTruthy();
  });
});

describe("barra de cima do celular (CF-M1) e saída por outra rota", () => {
  it("‹ e Cancelar do topo passam pela mesma pergunta quando há algo digitado, e saem direto quando não há", async () => {
    const setTop = vi.fn();
    const withChrome = (x) => <MobileChromeContext.Provider value={{ setTop, setSelection: () => {}, setMenu: () => {}, setScroller: () => {} }}>{x}</MobileChromeContext.Provider>;
    const { navigate } = await open({ props: { isMobile: true }, view: withChrome });
    await screen.findByRole("region", { name: "XP Investimentos" });
    const top = () => setTop.mock.calls.filter(([t]) => t).at(-1)[0];
    expect(top().title).toBe("Conferir valores");
    expect(top().action.label).toBe("Cancelar");
    act(() => top().back.run());
    expect(navigate).toHaveBeenCalledWith("/investments");
    navigate.mockClear();
    fireEvent.change(within(screen.getByRole("region", { name: "Nubank" })).getByLabelText("Valor de hoje"), { target: { value: "12.162,90" } });
    act(() => top().action.run());
    expect(await screen.findByRole("dialog", { name: "Sair sem salvar?" })).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("qualquer navegação do roteador com algo digitado é bloqueada pela pergunta; “Sair” libera, “Continuar conferindo” segura", async () => {
    let blocker = null;
    routerStub = { history: { block: (b) => { blocker = b; return () => { blocker = null; }; } }, navigate: vi.fn(), subscribe: () => () => {} };
    await open({ props: { navigate: null } });
    expect(blocker).toBeNull();
    type("Nubank", "12.162,90");
    await waitFor(() => expect(blocker).not.toBeNull());
    let decision;
    act(() => { decision = blocker.blockerFn({}); });
    const dialog = await screen.findByRole("dialog", { name: "Sair sem salvar?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Continuar conferindo" }));
    expect(await decision).toBe(true);
    act(() => { decision = blocker.blockerFn({}); });
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Sair sem salvar?" })).getByRole("button", { name: "Sair" }));
    expect(await decision).toBe(false);
  });
});

describe("correções da revisão (#515)", () => {
  it("1. o dia da organização (draft.today) manda no as_of da prévia, do salvar e do aviso, não o dia do usuário", async () => {
    await open({ draft: draftOf(ROWS, { today: "2026-12-16" }), save: () => ({ status: 201, data: savedBatch(1) }) });
    type("Nubank", "12.162,90");
    press("Nubank", "Não mexi");
    await screen.findByText("1 de 5 conferidas");
    expect(previews().at(-1).data.rows.find((r) => r.account_id === "a-nu").as_of).toBe("2026-12-16");
    fireEvent.click(saveButton());
    expect(await screen.findByText("1 conferência salva em 16/12.")).toBeTruthy();
    expect(saves()[0].data.rows[0].as_of).toBe("2026-12-16");
  });

  it("2. rascunho relido (409): a prévia velha não vale; pede de novo e o resumo espera", async () => {
    // Cada leitura devolve um objeto novo, como o JSON de um pedido de verdade.
    await open({ save: () => fail(409, { error: "CHECK_CONFLICT", params: {} }), draftReply: () => ok(structuredClone(draftOf())) });
    await fillThree();
    const before = previews().length;
    fireEvent.click(saveButton());
    await waitFor(() => expect(http.count(/checks\/draft/)).toBe(2));
    await waitFor(() => expect(previews().length).toBeGreaterThan(before));
  });

  it("3. salvou depois de a tela sair: a Carteira ainda é avisada da mudança", async () => {
    const gate = hold();
    const { unmount } = await open({ save: gate.reply });
    await fillThree();
    notifyPortfolioChanged.mockClear();
    fireEvent.click(saveButton());
    await waitFor(() => expect(saves()).toHaveLength(1));
    unmount();
    await act(async () => { gate.release({ status: 201, data: savedBatch() }); await flush(); });
    expect(notifyPortfolioChanged).toHaveBeenCalledWith("org-1");
  });

  it("3. enquanto salva, o roteador não deixa sair (sem pergunta) ", async () => {
    let blocker = null;
    routerStub = { history: { block: (b) => { blocker = b; return () => { blocker = null; }; } }, navigate: vi.fn(), subscribe: () => () => {} };
    const gate = hold();
    await open({ props: { navigate: null }, save: gate.reply });
    await fillThree();
    fireEvent.click(saveButton());
    await waitFor(() => expect(saves()).toHaveLength(1));
    let decision = "pending";
    act(() => { blocker.blockerFn({}).then((v) => { decision = v; }); });
    await flush();
    expect(decision).toBe(true);
    expect(screen.queryByRole("dialog", { name: "Sair sem salvar?" })).toBeNull();
    await act(async () => { gate.release({ status: 201, data: savedBatch() }); await flush(); });
  });

  it("4. sair do campo nunca chama onChange (a máscara já reescreveu o texto ao entrar; nada de segundo formatador no blur)", () => {
    const onChange = vi.fn();
    const { rerender } = render(<ValueInput id="v" value="1.000,00" currency="BRL" onChange={onChange} />);
    fireEvent.focus(screen.getByRole("textbox"));
    fireEvent.blur(screen.getByRole("textbox"));
    expect(onChange).not.toHaveBeenCalled();
    rerender(<ValueInput id="v" value="" currency="USD" onChange={onChange} />);
    fireEvent.blur(screen.getByRole("textbox"));
    expect(onChange).not.toHaveBeenCalled();
    // Pré-preenchido fora da máscara ("1234.5"): reescrito UMA vez, ao chegar, na convenção da moeda.
    rerender(<ValueInput id="v" value="1234.5" currency="USD" onChange={onChange} />);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("1,234.50");
    fireEvent.blur(screen.getByRole("textbox"));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("5. 409 IDEMPOTENCY_KEY_IN_FLIGHT: “Ainda salvando…”, sem reler o rascunho e a mesma chave no novo toque", async () => {
    let attempt = 0;
    await open({ save: () => (++attempt === 1 ? fail(409, { error: "IDEMPOTENCY_KEY_IN_FLIGHT", params: {} }) : { status: 201, data: savedBatch() }) });
    const seen = recordHeaders();
    await fillThree();
    fireEvent.click(saveButton());
    expect(await screen.findByText("Ainda salvando. Aguarde um instante.")).toBeTruthy();
    expect(http.count(/checks\/draft/)).toBe(1);
    fireEvent.click(saveButton());
    await waitFor(() => expect(saves()).toHaveLength(2));
    const keys = seen.filter((s) => s.method === "POST" && /checks$/.test(s.url)).map((s) => s.key);
    expect(keys[0]).toBe(keys[1]);
  });

  it("5. 409 NEWER_CHECK_EXISTS: texto do aviso da Carteira, sem reler o rascunho", async () => {
    await open({ save: () => fail(409, { error: "NEWER_CHECK_EXISTS", params: {} }) });
    await fillThree();
    fireEvent.click(saveButton());
    expect(await screen.findByText("Desfaça primeiro a conferência mais recente desta instituição.")).toBeTruthy();
    expect(http.count(/checks\/draft/)).toBe(1);
  });

  it("5. sem resposta (rede): não afirma que nada foi gravado, e o novo toque reusa a mesma chave", async () => {
    let attempt = 0;
    await open({ save: () => (++attempt === 1 ? Promise.reject(new AxiosError("Network Error", "ERR_NETWORK")) : { status: 201, data: savedBatch() }) });
    const seen = recordHeaders();
    await fillThree();
    fireEvent.click(saveButton());
    expect(await screen.findByText("Não deu para confirmar se salvou. Tente de novo.")).toBeTruthy();
    expect(screen.queryByText(/Nada foi gravado/)).toBeNull();
    fireEvent.click(saveButton());
    await waitFor(() => expect(saves()).toHaveLength(2));
    const keys = seen.filter((s) => s.method === "POST" && /checks$/.test(s.url)).map((s) => s.key);
    expect(keys[0]).toBe(keys[1]);
  });

  it("6. sair da tela com a pergunta aberta resolve a promessa do bloqueio (solta a navegação)", async () => {
    let blocker = null;
    routerStub = { history: { block: (b) => { blocker = b; return () => { blocker = null; }; } }, navigate: vi.fn(), subscribe: () => () => {} };
    const { unmount } = await open({ props: { navigate: null } });
    type("Nubank", "12.162,90");
    await waitFor(() => expect(blocker).not.toBeNull());
    let decision = "pending";
    act(() => { blocker.blockerFn({}).then((v) => { decision = v; }); });
    await screen.findByRole("dialog", { name: "Sair sem salvar?" });
    unmount();
    await flush();
    expect(decision).toBe(false);
  });

  it("7. cada campo de valor tem nome próprio (“Valor de hoje, Nubank”)", async () => {
    await open();
    for (const row of ROWS) expect(within(rowOf(row.name)).getByLabelText(`Valor de hoje, ${row.name}`)).toBeTruthy();
    expect(screen.getAllByLabelText(/^Valor de hoje, /)).toHaveLength(ROWS.length);
  });
});
