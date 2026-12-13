/** @vitest-environment jsdom */
// Conciliar extrato: lançamentos novos completos, somar e não registrar (fincla-api#513).
// A página é alimentada pela fixture canônica do backend (`statement_import.example.json`):
// dois rendimentos somados em "Rendimentos da conta", três lançamentos novos e um "Não registrar".
// O servidor falso imita as regras do backend (soma, lote, etiquetas da categoria); a gravação de
// verdade é garantida pelos testes de API. Aqui: o que a pessoa vê e o que a tela manda.
import React from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

import contract from "../../../api/__fixtures__/statement_import.example.json";
import { smallTouchTargets } from "../../../test/touchTargets.js";

const navigate = vi.fn();
let params = {};
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate, useParams: () => params }));
import { StatementReconciliationPage } from "../StatementReconciliationPage.jsx";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

const ORG = "org";
const ACCOUNT = contract.draft.account_id;
const IMPORT = contract.draft.id;
const BASE = `*/v1/accounts/${ACCOUNT}/statement-imports`;
const clone = (value) => JSON.parse(JSON.stringify(value));

const FOOD = "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d";
const BREAKFAST = contract.draft.entries[0].detail_tag_ids[0];
const CATEGORIES = [
  { id: FOOD, name: "Food", label: "Alimentação", is_active: true, is_fallback: false, allowed_transaction_types: ["expense"] },
  { id: "cat-home", name: "Home", label: "Casa", is_active: true, is_fallback: false, allowed_transaction_types: ["expense"] },
  { id: "cat-yield", name: "Yield", label: "Rendimentos", is_active: true, is_fallback: false, allowed_transaction_types: ["income"] },
  { id: "cat-unclassified", name: "Unclassified", label: "Não classificado", is_active: true, is_fallback: true, allowed_transaction_types: ["income", "expense"] },
];
const DETAILS = [
  { id: BREAKFAST, name: "Breakfast", label: "Café da manhã", is_active: true, parent_category_tag_id: FOOD },
  { id: "det-snack", name: "Snack", label: "Lanche", is_active: true, parent_category_tag_id: FOOD },
  { id: "det-repair", name: "Repair", label: "Manutenção", is_active: true, parent_category_tag_id: "cat-home" },
];

const E = Object.fromEntries(contract.draft.entries.map((e) => [e.bank_description.split(" ")[0] + e.position, e.id]));
const BAKERY = contract.draft.entries[0].id;
const SALARY = contract.draft.entries[1].id;
const ENERGY = contract.draft.entries[2].id;
const YIELD_A = contract.draft.entries[3].id;
const YIELD_B = contract.draft.entries[4].id;
const FEE = contract.draft.entries[5].id;
const GROUP = contract.draft.groups[0].id;

// --- servidor falso com as regras do backend que a tela depende ---------------------------
let draft;
const calls = [];
const entry = (id) => draft.entries.find((e) => e.id === id);
const entryBefore = (id) => contract.draft.entries.find((e) => e.id === id);
const money = (n) => ({ amount: n.toFixed(2), currency: "BRL" });

function recompute() {
  const live = new Set(draft.entries.filter((e) => e.answer === "group").map((e) => e.group_id));
  draft.groups = draft.groups.filter((g) => live.has(g.id)).map((g) => {
    const members = draft.entries.filter((e) => e.group_id === g.id).sort((a, b) => a.date.localeCompare(b.date));
    return {
      ...g,
      entry_ids: members.map((m) => m.id),
      amount: money(members.reduce((s, m) => s + Number(m.amount.amount), 0)),
      date: members[members.length - 1].date,
    };
  });
  const create = draft.entries.filter((e) => e.answer === "create");
  draft.summary = {
    total: draft.entries.length,
    to_create: create.length,
    missing_description: create.filter((e) => !(e.description || "").trim()).length,
    unanswered: draft.entries.filter((e) => e.answer == null).length,
    to_pair: draft.entries.filter((e) => e.answer === "pair").length,
    ignored: draft.entries.filter((e) => e.answer === "ignore").length,
    grouped: draft.entries.filter((e) => e.answer === "group").length,
    groups: draft.groups.length,
    unclassified: create.filter((e) => !e.category_tag_id).length + draft.groups.filter((g) => !g.category_tag_id).length,
  };
}

function applyEntry(target, body) {
  if (body.answer) {
    target.answer = body.answer;
    target.group_id = null;
    target.confirmed = "confirmed" in body ? body.confirmed : true;
  }
  if ("category_tag_id" in body) {
    target.category_tag_id = body.category_tag_id;
    // Trocar a categoria tira as etiquetas que não são dela (regra do backend).
    target.detail_tag_ids = target.detail_tag_ids.filter((d) => DETAILS.find((x) => x.id === d)?.parent_category_tag_id === body.category_tag_id);
  }
  if (body.detail_tag_ids) target.detail_tag_ids = body.detail_tag_ids;
  for (const k of ["description", "transaction_type", "payment_method"]) if (k in body) target[k] = body[k];
}

const server = setupServer(
  // "Revisar e concluir" mostra a diferença de saldo (fincla-api#514).
  http.get(`${BASE}/${IMPORT}/balance-check`, () => HttpResponse.json(contract.balance_check)),
  http.get("*/v1/users/me/preferences", () => HttpResponse.json({ statement_reconciliation_view: "detailed" })),
  http.get("*/v1/accounts", () =>
    HttpResponse.json([{ id: ACCOUNT, name: "Itaú", type: "checking", currency: "BRL", is_active: true, initial_balance: { amount: "0.00", currency: "BRL" } }]),
  ),
  http.get("*/v1/tags", ({ request }) =>
    HttpResponse.json({ tags: new URL(request.url).searchParams.get("tag_type") === "detalhe" ? DETAILS : CATEGORIES }),
  ),
  http.get(`${BASE}/${IMPORT}`, () => HttpResponse.json(draft)),
  http.patch(`${BASE}/${IMPORT}`, async ({ request }) => {
    Object.assign(draft, await request.json());
    return HttpResponse.json(draft);
  }),
  http.patch(`${BASE}/${IMPORT}/entries`, async ({ request }) => {
    const body = await request.json();
    calls.push({ batch: body.entries });
    for (const { id, ...change } of body.entries) applyEntry(entry(id), change);
    recompute();
    return HttpResponse.json(draft);
  }),
  http.patch(`${BASE}/${IMPORT}/entries/:entryId`, async ({ request, params: p }) => {
    const body = await request.json();
    calls.push({ patch: p.entryId, body });
    applyEntry(entry(p.entryId), body);
    recompute();
    return HttpResponse.json(entry(p.entryId));
  }),
  http.post(`${BASE}/${IMPORT}/groups`, async ({ request }) => {
    const body = await request.json();
    calls.push({ group: body });
    const id = `group-${calls.length}`;
    draft.groups.push({ ...clone(contract.draft.groups[0]), id, description: body.description, category_tag_id: null });
    // Como o backend: cada somado guarda a resposta (e o "confirmado") de antes.
    body.entry_ids.forEach((eid) => {
      const e = entry(eid);
      e._before = { answer: e.answer, confirmed: e.confirmed };
      e.answer = "group";
      e.group_id = id;
    });
    recompute();
    return HttpResponse.json(draft, { status: 201 });
  }),
  http.patch(`${BASE}/${IMPORT}/groups/:groupId`, async ({ request, params: p }) => {
    const body = await request.json();
    calls.push({ patchGroup: p.groupId, body });
    Object.assign(draft.groups.find((g) => g.id === p.groupId), body);
    recompute();
    return HttpResponse.json(draft);
  }),
  http.delete(`${BASE}/${IMPORT}/groups/:groupId`, ({ params: p }) => {
    calls.push({ ungroup: p.groupId });
    // "Desfazer soma" devolve a cada um a resposta de antes (G3-2-03).
    draft.entries.filter((e) => e.group_id === p.groupId).forEach((e) => {
      e.answer = e._before?.answer ?? "create";
      if (e._before) e.confirmed = e._before.confirmed;
      delete e._before;
      e.group_id = null;
    });
    recompute();
    return HttpResponse.json(draft);
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());
afterEach(() => {
  cleanup();
  calls.length = 0;
  server.resetHandlers();
});

const rail = () => screen.getByRole("navigation", { name: "Passos da conciliação" });
const railStep = (title) => within(rail()).getAllByRole("button").find((b) => within(b).getByTestId("step-title").textContent === title);

const openDraft = async ({ step = null, setup = () => {}, props = {} } = {}) => {
  draft = clone(contract.draft);
  setup(draft);
  recompute();
  params = { accountId: ACCOUNT, importId: IMPORT };
  render(<StatementReconciliationPage organizationId={ORG} {...props} />);
  await screen.findByRole("navigation", { name: "Passos da conciliação" });
  const user = userEvent.setup();
  if (step) await user.click(railStep(step));
  return user;
};
/** Os lançamentos livres do passo, abertos (cartão) ou minimizados (linha). */
const freeEntries = () => [...screen.queryAllByTestId("statement-entry"), ...screen.queryAllByTestId("entry-row"), ...screen.queryAllByTestId("ignored-entry")];
/**
 * O cartão do lançamento. Só o atual fica aberto (fincla-api#517): se ele é uma linha, reabre pelo
 * "Alterar" dela (clique síncrono, para os testes seguirem lendo o cartão em seguida).
 */
const card = (bankText) => {
  const has = (el) => el.textContent.includes(bankText);
  const opened = screen.queryAllByTestId("statement-entry").find(has);
  if (opened) return opened;
  const row = [...screen.queryAllByTestId("entry-row"), ...screen.queryAllByTestId("ignored-entry")].find(has);
  if (!row) return undefined;
  fireEvent.click(within(row).getByRole("button", { name: /Alterar/ }));
  return screen.getAllByTestId("statement-entry").find(has);
};
const markBox = (date) => screen.getByRole("checkbox", { name: `Marcar lançamento de ${date}` });

/**
 * BUG-02: o duplo clique de verdade no Confirmar. O 1º clique não tira o foco do campo (o
 * `mousedown` é cancelado) e começa a gravar; o 2º cai no botão já desligado, cujo `mousedown`
 * não chega ao React, então o campo perde o foco (o `blur` que grava a descrição) e o clique não
 * conta. Tudo antes de o PATCH voltar.
 */
const doubleClickConfirm = (input, confirm) => {
  fireEvent.mouseDown(confirm);
  fireEvent.click(confirm);
  act(() => input.blur());
  fireEvent.mouseDown(confirm);
  fireEvent.click(confirm);
};

describe("revisar rendimentos pequenos: somar em um só lançamento", () => {
  it("abre nos rendimentos: a soma mostra os lançamentos somados, a soma exata e a data do último", async () => {
    await openDraft();

    expect(screen.getByRole("heading", { name: "Revisar rendimentos pequenos" })).toBeInTheDocument();
    const group = screen.getByTestId("statement-group");
    expect(within(group).getByLabelText("Descrição")).toHaveValue("Rendimentos da conta");
    expect(within(group).getByTestId("group-amount")).toHaveTextContent("0,03");
    expect(within(group).getAllByTestId("summed-entry").map((r) => r.textContent)).toEqual([
      expect.stringContaining("06/10/2026"),
      expect.stringContaining("15/10/2026"),
    ]);
    expect(within(group).getByTestId("entry-outcome")).toHaveTextContent("será adicionado “Rendimentos da conta” em Não classificado, +R$ 0,03, em 15/10/2026");
    expect(screen.getByText("Todos os rendimentos foram somados.")).toBeInTheDocument();
    // A moldura da lista continua a de antes: a caixa com borda, respiro 8 e o fundo da página.
    const list = within(group).getByRole("list", { name: "Lançamentos do banco nesta soma" });
    expect(list.style.padding).toBe("8px");
    expect(list.style.borderRadius).toBe("12px");
    expect(list.style.border).not.toBe("");
    expect(list.style.background).not.toBe("");
    expect(list.style.background).not.toBe("transparent");
  });

  it("o total dos rendimentos fora da soma concorda com a quantidade: valor de 1, soma das N (BUG-02)", async () => {
    const outside = (d, ids) => ids.forEach((id) => Object.assign(d.entries.find((e) => e.id === id), { answer: "create", group_id: null }));
    const total = () => screen.getByText((_, el) => el?.tagName === "SPAN" && /^(valor|soma das \d+): /.test(el.textContent)).textContent;

    await openDraft({ setup: (d) => outside(d, [YIELD_B]) });
    expect(total()).toMatch(/^valor: \+R\$\s0,0\d$/);
    cleanup();

    await openDraft({ setup: (d) => outside(d, [YIELD_A, YIELD_B]) });
    expect(total()).toMatch(/^soma das 2: \+R\$\s0,0\d$/);
  });

  it("Tirar da soma volta o lançamento a ser adicionado sozinho, e a soma diminui", async () => {
    const user = await openDraft();
    const group = screen.getByTestId("statement-group");

    await user.click(within(group).getAllByRole("button", { name: "Tirar da soma" })[1]);

    await waitFor(() => expect(calls).toContainEqual({ patch: YIELD_B, body: { answer: "create" } }));
    await waitFor(() => expect(within(screen.getByTestId("statement-group")).getAllByTestId("summed-entry")).toHaveLength(1));
    expect(within(screen.getByTestId("statement-group")).getByTestId("group-amount")).toHaveTextContent("0,01");
    expect(freeEntries()).toHaveLength(1);
  });

  it("Desfazer soma devolve todos os lançamentos, um por um", async () => {
    const user = await openDraft();

    await user.click(screen.getByRole("button", { name: "Desfazer soma" }));

    await waitFor(() => expect(calls).toContainEqual({ ungroup: GROUP }));
    await waitFor(() => expect(screen.queryByTestId("statement-group")).toBeNull());
    expect(freeEntries()).toHaveLength(2);
  });

  it("Desfazer soma no cartão tem barra de desfazer que refaz a soma com o que ela tinha (G3-2-04)", async () => {
    const user = await openDraft({ setup: (d) => {
      Object.assign(d.groups[0], { category_tag_id: "cat-yield", payment_method: "pix", detail_tag_ids: [] });
    } });

    await user.click(screen.getByRole("button", { name: "Desfazer soma" }));

    await waitFor(() => expect(screen.queryByTestId("statement-group")).toBeNull());
    const bar = screen.getByTestId("undo-bar");
    expect(bar).toHaveTextContent("Soma “Rendimentos da conta” desfeita");

    await user.click(within(bar).getByRole("button", { name: "Desfazer" }));

    await waitFor(() => expect(calls).toContainEqual({ group: { entry_ids: [YIELD_A, YIELD_B], description: "Rendimentos da conta" } }));
    const recreated = calls.find((c) => c.group);
    const newId = `group-${calls.indexOf(recreated) + 1}`;
    await waitFor(() => expect(calls).toContainEqual({
      patchGroup: newId,
      body: { transaction_type: "income", payment_method: "pix", category_tag_id: "cat-yield", detail_tag_ids: [] },
    }));
    const group = await screen.findByTestId("statement-group");
    expect(within(group).getByLabelText("Descrição")).toHaveValue("Rendimentos da conta");
    expect(within(group).getByLabelText("Categoria")).toHaveValue("cat-yield");
    expect(within(group).getByLabelText("Forma de pagamento")).toHaveValue("pix");
    expect(screen.queryByTestId("undo-bar")).toBeNull();
  });

  it("Desfazer da barra depois de Somar devolve o Não registrar como Não registrar (G3-2-03)", async () => {
    const user = await openDraft({ setup: (d) => {
      d.entries.forEach((e) => { if (e.group_id) { e.answer = "create"; e.group_id = null; } });
      d.entries.find((e) => e.id === YIELD_A).answer = "ignore";
    } });

    await user.click(screen.getByRole("button", { name: "Marcar todas (2)" }));
    await user.click(screen.getByRole("button", { name: /Somar em um só lançamento/ }));
    await user.type(screen.getByLabelText("Descrição da transação (obrigatória)"), "Rendimentos");
    await user.click(screen.getByRole("button", { name: "Somar 2 lançamentos" }));
    await screen.findByTestId("statement-group");

    await user.click(within(screen.getByTestId("undo-bar")).getByRole("button", { name: "Desfazer" }));

    await waitFor(() => expect(screen.queryByTestId("statement-group")).toBeNull());
    expect(screen.getAllByTestId("ignored-entry").map((r) => r.textContent)).toEqual([expect.stringContaining("06/10/2026")]);
    expect(within(card("REND PAGO APLIC AUT MAIS")).getByRole("button", { name: /Não, adicionar agora/ })).toHaveAttribute("aria-pressed", "true");
    expect(entry(YIELD_A).answer).toBe("ignore");
  });

  it("somar pede a descrição, manda os marcados e a barra de desfazer desfaz a soma", async () => {
    const user = await openDraft({ setup: (d) => {
      d.entries.forEach((e) => { if (e.group_id) { e.answer = "create"; e.group_id = null; } });
    } });

    await user.click(screen.getByRole("button", { name: "Marcar todas (2)" }));
    expect(screen.getByRole("region", { name: "Lançamentos marcados" })).toHaveTextContent("2 marcados · soma +R$ 0,03");
    await user.click(screen.getByRole("button", { name: /Somar em um só lançamento/ }));
    const confirm = screen.getByRole("button", { name: "Somar 2 lançamentos" });
    expect(confirm).toBeDisabled();
    expect(screen.getByText(/vira um lançamento só em outubro/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Descrição da transação (obrigatória)"), "Rendimentos de outubro");
    await user.click(confirm);

    await waitFor(() => expect(calls).toContainEqual({ group: { entry_ids: [YIELD_A, YIELD_B], description: "Rendimentos de outubro" } }));
    expect(await screen.findByTestId("statement-group")).toHaveAccessibleName("Lançamento somado Rendimentos de outubro");
    const bar = screen.getByTestId("undo-bar");
    expect(bar).toHaveTextContent("2 lançamentos somados em “Rendimentos de outubro”");

    await user.click(within(bar).getByRole("button", { name: "Desfazer" }));

    await waitFor(() => expect(calls.some((c) => c.ungroup?.startsWith("group-"))).toBe(true));
    await waitFor(() => expect(screen.queryByTestId("statement-group")).toBeNull());
    expect(screen.queryByTestId("undo-bar")).toBeNull();
  });

  it("a soma tem categoria, etiquetas e forma de pagamento próprias", async () => {
    const user = await openDraft();
    const group = screen.getByTestId("statement-group");

    await user.selectOptions(within(group).getByLabelText("Categoria"), "Rendimentos");
    await user.selectOptions(within(group).getByLabelText("Forma de pagamento"), "Pix");

    await waitFor(() => {
      expect(calls).toContainEqual({ patchGroup: GROUP, body: { category_tag_id: "cat-yield" } });
      expect(calls).toContainEqual({ patchGroup: GROUP, body: { payment_method: "pix" } });
    });
    expect(within(screen.getByTestId("statement-group")).getByTestId("entry-outcome")).toHaveTextContent("em Rendimentos");
  });
});

describe("adicionar lançamentos novos", () => {
  it("entradas e saídas misturadas não somam: diz o motivo e não deixa somar", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });

    await user.click(markBox("02/10/2026"));
    await user.click(markBox("05/10/2026"));

    expect(screen.getByRole("note")).toHaveTextContent("Só dá para somar lançamentos do mesmo tipo: todos entradas ou todos saídas.");
    expect(screen.getByRole("button", { name: /Somar em um só lançamento/ })).toBeDisabled();
  });

  it("a categoria do histórico diz de onde veio; escolher outra vira escolha sua", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });
    expect(within(card("REMUNERACAO SALARIO")).getByText("Sem categoria: vai para Não classificado")).toBeInTheDocument();
    const bakery = card("PIX QRS PADARIA 02 10");
    expect(within(bakery).getByText("Sugerida pelo seu histórico")).toBeInTheDocument();

    await user.selectOptions(within(bakery).getByLabelText("Categoria"), "Casa");

    await waitFor(() => expect(within(card("PIX QRS PADARIA 02 10")).getByText("Escolhida por você")).toBeInTheDocument());
  });

  it("etiquetas são só da categoria; trocar a categoria tira as que não são dela", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });
    const tags = () => within(card("PIX QRS PADARIA 02 10")).getByRole("group", { name: "Etiquetas de Alimentação" });

    expect(within(tags()).getAllByRole("button").map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([
      ["Café da manhã", "true"],
      ["Lanche", "false"],
    ]);
    await user.click(within(tags()).getByRole("button", { name: "Lanche" }));
    await waitFor(() => expect(calls).toContainEqual({ patch: BAKERY, body: { detail_tag_ids: [BREAKFAST, "det-snack"] } }));
    expect(within(card("PIX QRS PADARIA 02 10")).getByTestId("entry-outcome")).toHaveTextContent("com Café da manhã, Lanche");

    await user.selectOptions(within(card("PIX QRS PADARIA 02 10")).getByLabelText("Categoria"), "Casa");

    await waitFor(() => expect(calls).toContainEqual({ patch: BAKERY, body: { category_tag_id: "cat-home" } }));
    const home = await within(card("PIX QRS PADARIA 02 10")).findByRole("group", { name: "Etiquetas de Casa" });
    expect(within(home).getAllByRole("button").map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([["Manutenção", "false"]]);
    expect(within(card("REMUNERACAO SALARIO")).getByText("Escolha uma categoria para ver as etiquetas dela.")).toBeInTheDocument();
  });

  it("Não registrar tem selo e fundo próprios, fica minimizado e visível, com Alterar, Conferido e Desfazer escolha (BUG-07)", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });

    const fee = screen.getByTestId("ignored-entry");
    expect(fee).toHaveTextContent("TARIFA PACOTE");
    expect(fee).toHaveTextContent("Não registrar");
    expect(fee.style.background).toContain("repeating-linear-gradient");

    await user.click(within(fee).getByRole("button", { name: "Alterar" }));
    const opened = card("TARIFA PACOTE");
    // O formulário continua à vista, sem poder editar, listrado e com "Fica de fora".
    const skipped = within(opened).getByTestId("new-side-skipped");
    expect(skipped).toHaveTextContent("Este lançamento não entra no Fincla");
    expect(skipped).toHaveTextContent("Fica de fora");
    expect(skipped.style.background).toContain("repeating-linear-gradient");
    expect(within(skipped).getByLabelText("Descrição")).toBeDisabled();
    await user.click(within(opened).getByRole("button", { name: "Minimizar" }));
    expect(screen.getByTestId("ignored-entry")).toHaveTextContent("TARIFA PACOTE");

    await user.click(within(screen.getByTestId("ignored-entry")).getByRole("button", { name: "Desfazer escolha" }));

    await waitFor(() => expect(calls).toContainEqual({ patch: FEE, body: { answer: "create" } }));
    await waitFor(() => expect(screen.queryByTestId("ignored-entry")).toBeNull());
    // Voltou aberto, como "Não, adicionar agora" (e não "Não registrar").
    const back = within(card("TARIFA PACOTE"));
    expect(back.getByRole("button", { name: /Não, adicionar agora/ })).toHaveAttribute("aria-pressed", "true");
    expect(back.getByRole("button", { name: /Não registrar/ })).toHaveAttribute("aria-pressed", "false");
    expect(back.getByTestId("entry-outcome")).toHaveTextContent("Ao concluir");
  });

  it("clicar em qualquer ponto da linha Não registrar a reabre; a caixa de marcar e o Desfazer só fazem a ação deles (G3-2-11, #517)", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });
    const fee = () => screen.getAllByTestId("ignored-entry").find((r) => r.textContent.includes("TARIFA PACOTE"));

    // A caixa de marcar só marca: a linha não reabre junto.
    await user.click(markBox("20/10/2026"));
    expect(markBox("20/10/2026")).toBeChecked();
    expect(fee()).toBeTruthy();
    expect(screen.getAllByTestId("statement-entry").some((c) => c.textContent.includes("TARIFA PACOTE"))).toBe(false);

    // Um clique solto na linha a reabre como o cartão atual.
    await user.click(within(fee()).getByText("fica fora do Fincla"));
    const opened = screen.getAllByTestId("statement-entry").find((c) => c.textContent.includes("TARIFA PACOTE"));
    expect(within(opened).getByTestId("new-side-skipped")).toBeInTheDocument();
    expect(screen.getAllByTestId("statement-entry")).toHaveLength(1);
    expect(calls.filter((c) => c.patch)).toEqual([]);

    // O Desfazer escolha da linha desfaz e não reabre (uma ação por clique).
    await user.click(within(opened).getByRole("button", { name: "Minimizar" }));
    await user.click(within(fee()).getByRole("button", { name: "Desfazer escolha" }));
    await waitFor(() => expect(calls).toContainEqual({ patch: FEE, body: { answer: "create" } }));
    expect(calls.filter((c) => c.patch)).toHaveLength(1);
    await waitFor(() => expect(screen.getAllByTestId("entry-row").some((r) => r.textContent.includes("TARIFA PACOTE"))).toBe(true));
    expect(screen.queryAllByTestId("statement-entry")).toHaveLength(0);
  });

  it("Não registrar no cartão leva o foco ao Alterar da linha que fica no lugar (G3-2-10)", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });

    await user.click(within(card("PAG BOLETO ENERGIA")).getByRole("button", { name: "Não registrar" }));

    const row = await waitFor(() => {
      const found = screen.getAllByTestId("ignored-entry").find((r) => within(r).queryByText("PAG BOLETO ENERGIA"));
      expect(found).toBeTruthy();
      return found;
    });
    await waitFor(() => expect(within(row).getByRole("button", { name: "Alterar" })).toHaveFocus());
  });

  it("responder Não registrar no cartão minimiza o lançamento, sem sumir", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });

    await user.click(within(card("PAG BOLETO ENERGIA")).getByRole("button", { name: "Não registrar" }));

    await waitFor(() => expect(calls).toContainEqual({ patch: ENERGY, body: { answer: "ignore" } }));
    await waitFor(() => expect(screen.getAllByTestId("ignored-entry").map((r) => r.textContent)).toEqual([
      expect.stringContaining("PAG BOLETO ENERGIA"),
      expect.stringContaining("TARIFA PACOTE"),
    ]));
  });

  it("aplica uma categoria aos marcados de uma vez, e Desfazer devolve o que cada um tinha", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });

    await user.click(markBox("02/10/2026"));
    await user.click(markBox("07/10/2026"));
    await user.selectOptions(screen.getByLabelText("Categoria", { selector: "#bulk-category" }), "Casa");
    await user.click(screen.getByRole("button", { name: "Aplicar aos 2 marcados" }));

    await waitFor(() => expect(calls).toContainEqual({ batch: [
      { id: BAKERY, category_tag_id: "cat-home" },
      { id: ENERGY, category_tag_id: "cat-home" },
    ] }));
    const bar = await screen.findByTestId("undo-bar");
    expect(bar).toHaveTextContent("Categoria Casa aplicada a 2 lançamentos");

    await user.click(within(bar).getByRole("button", { name: "Desfazer" }));

    await waitFor(() => expect(calls).toContainEqual({ batch: [
      { id: BAKERY, category_tag_id: FOOD, detail_tag_ids: [BREAKFAST] },
      { id: ENERGY, category_tag_id: null, detail_tag_ids: [] },
    ] }));
    await waitFor(() => expect(within(card("PIX QRS PADARIA 02 10")).getByLabelText("Categoria")).toHaveValue(FOOD));
    expect(within(card("PIX QRS PADARIA 02 10")).getByText("Sugerida pelo seu histórico")).toBeInTheDocument();
  });

  it("com só Não registrar marcados, a categoria em lote fica desligada e diz por quê (G3-2-07)", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });

    await user.click(markBox("20/10/2026"));

    expect(screen.getByLabelText("Categoria", { selector: "#bulk-category" })).toBeDisabled();
    // BUG-03: nenhum "Aplicar aos 0"; o botão fica desligado e a nota diz por quê.
    expect(screen.getByRole("button", { name: "Aplicar categoria" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /\b0\b/ })).toBeNull();
    expect(screen.getByTestId("bulk-category-note")).toHaveTextContent("Os marcados estão como “Não registrar”: a categoria só vale para lançamentos que vão ser adicionados.");
    expect(calls.some((c) => c.batch)).toBe(false);
  });

  it("marcados mistos: a categoria vai só para os que vão ser adicionados", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });

    await user.click(markBox("07/10/2026"));
    await user.click(markBox("20/10/2026"));
    await user.selectOptions(screen.getByLabelText("Categoria", { selector: "#bulk-category" }), "Casa");
    await user.click(screen.getByRole("button", { name: "Aplicar ao 1 a adicionar" }));

    await waitFor(() => expect(calls).toContainEqual({ batch: [{ id: ENERGY, category_tag_id: "cat-home" }] }));
  });

  it("com um marcado só, o botão de categoria fala no singular (BUG-02)", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });

    await user.click(markBox("07/10/2026"));
    await user.selectOptions(screen.getByLabelText("Categoria", { selector: "#bulk-category" }), "Casa");
    await user.click(screen.getByRole("button", { name: "Aplicar ao 1 marcado" }));

    await waitFor(() => expect(calls).toContainEqual({ batch: [{ id: ENERGY, category_tag_id: "cat-home" }] }));
    expect(await screen.findByTestId("undo-bar")).toHaveTextContent("Categoria Casa aplicada a 1 lançamento");
  });

  it("só oferece em lote as categorias que aceitam todos os marcados", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });

    await user.click(markBox("02/10/2026"));
    const expenseOnly = within(screen.getByLabelText("Categoria", { selector: "#bulk-category" })).getAllByRole("option").map((o) => o.textContent);
    expect(expenseOnly).toEqual(["Escolha…", "Alimentação", "Casa"]);
  });

  it("Marcar as N sem categoria marca exatamente os que vão para Não classificado", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });

    expect(screen.getByText("2 lançamentos vão para Não classificado")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Marcar as 2 sem categoria" }));

    expect(markBox("05/10/2026")).toBeChecked();
    expect(markBox("07/10/2026")).toBeChecked();
    expect(markBox("02/10/2026")).not.toBeChecked();
    expect(markBox("20/10/2026")).not.toBeChecked();
  });

  it("com um lançamento só sem categoria, o atalho fala no singular e marca só ele (BUG-02)", async () => {
    const user = await openDraft({
      step: "Adicionar lançamentos novos",
      setup: (d) => { d.entries.find((e) => e.id === SALARY).category_tag_id = "cat-yield"; },
    });

    expect(screen.getByText("1 lançamento vai para Não classificado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Marcar as \d+ sem categoria/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Marcar a que está sem categoria" }));

    expect(markBox("07/10/2026")).toBeChecked();
    expect(markBox("05/10/2026")).not.toBeChecked();
    expect(markBox("02/10/2026")).not.toBeChecked();
  });

  it("não registrar as marcadas, com desfazer", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });

    await user.click(markBox("05/10/2026"));
    await user.click(markBox("07/10/2026"));
    await user.click(screen.getByRole("button", { name: "Não registrar as marcadas" }));

    await waitFor(() => expect(calls).toContainEqual({ batch: [{ id: SALARY, answer: "ignore" }, { id: ENERGY, answer: "ignore" }] }));
    // A energia é o lançamento aberto (estava sem descrição): continua cartão, agora "Não registrar".
    await waitFor(() => expect(screen.getAllByTestId("ignored-entry")).toHaveLength(2));
    expect(within(card("PAG BOLETO ENERGIA")).getByTestId("new-side-skipped")).toBeInTheDocument();
    const bar = screen.getByTestId("undo-bar");
    expect(bar).toHaveTextContent("2 lançamentos marcados como não registrar");

    await user.click(within(bar).getByRole("button", { name: "Desfazer" }));

    // Volta a resposta E o "confirmado" que cada um tinha (G3-2-08).
    await waitFor(() => expect(calls).toContainEqual({ batch: [
      { id: SALARY, answer: "create", confirmed: entryBefore(SALARY).confirmed },
      { id: ENERGY, answer: "create", confirmed: entryBefore(ENERGY).confirmed },
    ] }));
    expect([entry(SALARY).confirmed, entry(ENERGY).confirmed]).toEqual([entryBefore(SALARY).confirmed, entryBefore(ENERGY).confirmed]);
    await waitFor(() => expect(screen.getAllByTestId("ignored-entry")).toHaveLength(1));
  });
});

describe("sugestão respondida Não, adicionar agora (fincla-api#510)", () => {
  it("a transação nova embutida no cartão tem categoria pelo histórico e etiquetas da categoria", async () => {
    const user = await openDraft({ setup: (d) => {
      const suggested = clone(contract.suggested_draft);
      d.entries = suggested.entries;
      d.groups = [];
      // O histórico sugeriu Alimentação para o primeiro lançamento sugerido.
      const first = d.entries.find((e) => e.classification === "suggested" && !e.confirmed);
      first.category_tag_id = FOOD;
      first.suggested_category_tag_id = FOOD;
    } });
    const first = draft.entries.find((e) => e.classification === "suggested" && !e.confirmed);
    const pairCard = () => screen.getAllByRole("article").find((a) => within(a).queryByText(first.bank_description) && within(a).queryByRole("button", { name: "Não, adicionar agora" }));

    await user.click(within(pairCard()).getByRole("button", { name: "Não, adicionar agora" }));

    const side = await screen.findByTestId("statement-entry-new-side");
    expect(within(side).getByText("Sugerida pelo seu histórico")).toBeInTheDocument();
    const tags = within(side).getByRole("group", { name: "Etiquetas de Alimentação" });
    await user.click(within(tags).getByRole("button", { name: "Lanche" }));
    await waitFor(() => expect(calls).toContainEqual({ patch: first.id, body: { detail_tag_ids: ["det-snack"] } }));
  });
});

describe("revisar e concluir", () => {
  it("o resumo avisa quantas transações vão para Não classificado e conta as somas", async () => {
    const user = await openDraft({ step: "Revisar e concluir" });

    expect(screen.getByTestId("unclassified-warning")).toHaveTextContent("3 transações vão para Não classificado.");
    expect(screen.getByTestId("summary-grouped")).toHaveTextContent("2");
    expect(screen.getByText(/em 1 transação/)).toBeInTheDocument();
    expect(screen.getByTestId("summary-ignored")).toHaveTextContent("1");

    await user.click(screen.getByRole("button", { name: "Classificar agora" }));
    expect(screen.getByRole("heading", { name: "Adicionar lançamentos novos" })).toBeInTheDocument();
  });

  it("sem nada para Não classificado, não avisa", async () => {
    await openDraft({ step: "Revisar e concluir", setup: (d) => {
      d.entries.forEach((e) => { if (e.answer === "create") e.category_tag_id = FOOD; });
      d.groups.forEach((g) => { g.category_tag_id = "cat-yield"; });
    } });

    expect(screen.queryByTestId("unclassified-warning")).toBeNull();
  });

  it("lançamentos novos sem confirmar seguram o concluir: o motivo com o passo e Confirmar os N de uma vez (decisão do Owner 2026-11-26)", async () => {
    const creates = contract.draft.entries.filter((e) => e.answer === "create" && !e.confirmed && e.classification === "new" && e.amount.amount !== "0.00");
    server.use(http.post(`${BASE}/${IMPORT}/suggestions/confirm`, async ({ request }) => {
      const body = await request.json();
      calls.push({ confirm: body });
      body.entry_ids.forEach((id) => { entry(id).confirmed = body.confirmed; });
      draft.blockers = draft.blockers.filter((b) => b.code !== "unconfirmed_creates");
      return HttpResponse.json(draft);
    }));
    const user = await openDraft({ step: "Revisar e concluir" });

    const blocked = screen.getByTestId("conclude-blocked");
    expect(blocked).toHaveTextContent("Falta confirmar 3 lançamentos novos em Adicionar lançamentos novos.");
    expect(screen.getByRole("button", { name: "Concluir conciliação" })).toBeDisabled();
    const confirm = within(blocked).getByTestId("confirm-creates");
    expect(confirm).toHaveTextContent(`Confirmar os ${creates.length} de uma vez`);
    await user.click(confirm);

    await waitFor(() => expect(calls).toContainEqual({ confirm: { entry_ids: creates.map((e) => e.id), confirmed: true } }));
    await waitFor(() => expect(screen.getByTestId("conclude-blocked")).not.toHaveTextContent("Falta confirmar"));
  });
});

// Evita aviso de variável não usada quando a fixture muda de ordem: a ordem é presa aqui.
it("a fixture tem os lançamentos na ordem que estes testes usam", () => {
  expect(Object.keys(E)).toEqual(["PIX0", "REMUNERACAO1", "PAG2", "REND3", "REND4", "TARIFA5"]);
});

// Decisão do Owner (fincla-api#507, 2026-11-23): no formulário do item novo o Confirmar fica ao
// lado das respostas, desligado sem descrição; "Não registrar" (de novo, já marcado) minimiza no clique.
describe("Confirmar ao lado das respostas nos lançamentos novos (fincla-api#507)", () => {
  const question = (el) => within(el).getByRole("group", { name: "Este lançamento do banco já está no Fincla?" });

  it("o Confirmar fica ao lado das respostas, desligado sem descrição; confirmar grava a descrição e minimiza", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });
    const energy = () => card("PAG BOLETO ENERGIA");

    const confirm = () => within(energy()).getByRole("button", { name: "Confirmar" });
    expect(confirm().parentElement.parentElement).toBe(question(energy()).parentElement);
    expect(confirm()).toBeDisabled();
    expect(energy()).toHaveTextContent("Escreva a descrição para confirmar.");

    await user.type(within(energy()).getByLabelText("Descrição"), "Conta de luz");
    expect(confirm()).toBeEnabled();
    await user.click(confirm());

    await waitFor(() => expect(calls).toContainEqual({ patch: ENERGY, body: { description: "Conta de luz" } }));
    await waitFor(() => expect(screen.getAllByTestId("entry-row").find((r) => r.textContent.includes("PAG BOLETO ENERGIA"))).toHaveTextContent("Conta de luz"));
    expect(screen.queryAllByTestId("statement-entry").some((c) => c.textContent.includes("PAG BOLETO ENERGIA"))).toBe(false);
    expect(calls.filter((c) => c.patch && c.patch === ENERGY)).toHaveLength(1);
  });

  it("Não registrar não tem Confirmar; clicar de novo nele, já marcado, minimiza sem gravar", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });
    const fee = card("TARIFA PACOTE");
    expect(within(fee).queryByRole("button", { name: "Confirmar" })).toBeNull();

    await user.click(within(question(fee)).getByRole("button", { name: /Não registrar/ }));

    await waitFor(() => expect(screen.queryAllByTestId("statement-entry").some((c) => c.textContent.includes("TARIFA PACOTE"))).toBe(false));
    expect(screen.getAllByTestId("ignored-entry").some((r) => r.textContent.includes("TARIFA PACOTE"))).toBe(true);
    expect(calls.filter((c) => c.patch)).toEqual([]);
  });

  it("a nota Escreva a descrição para confirmar descreve o Confirmar desligado (aria-describedby)", async () => {
    await openDraft({ step: "Adicionar lançamentos novos" });
    const confirm = within(card("PAG BOLETO ENERGIA")).getByRole("button", { name: "Confirmar" });
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAccessibleDescription("Escreva a descrição para confirmar.");
  });

  it("duplo clique no Confirmar manda um PATCH só, e o botão fica desligado enquanto ele está no ar", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });
    await user.type(within(card("PAG BOLETO ENERGIA")).getByLabelText("Descrição"), "Conta de luz");
    const confirm = within(card("PAG BOLETO ENERGIA")).getByRole("button", { name: "Confirmar" });

    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(confirm).toBeDisabled();

    await waitFor(() => expect(screen.getAllByTestId("entry-row").find((r) => r.textContent.includes("PAG BOLETO ENERGIA"))).toHaveTextContent("Conta de luz"));
    expect(calls.filter((c) => c.patch === ENERGY)).toEqual([{ patch: ENERGY, body: { description: "Conta de luz" } }]);
  });

  it("BUG-02: duplo clique no Confirmar com a descrição mudada manda UM PATCH (o blur do 2º clique não grava de novo)", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });
    const input = within(card("PAG BOLETO ENERGIA")).getByLabelText("Descrição");
    await user.type(input, "Conta de luz");
    expect(input).toHaveFocus();

    doubleClickConfirm(input, within(card("PAG BOLETO ENERGIA")).getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(screen.getAllByTestId("entry-row").find((r) => r.textContent.includes("PAG BOLETO ENERGIA"))).toHaveTextContent("Conta de luz"));
    expect(calls.filter((c) => c.patch === ENERGY)).toEqual([{ patch: ENERGY, body: { description: "Conta de luz" } }]);
  });

  it("Não registrar minimiza assim que o backend aceita, sem esperar a releitura; enquanto grava, as respostas ficam desligadas", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });
    let releasePatch;
    let releaseGet;
    const patchGate = new Promise((resolve) => { releasePatch = resolve; });
    const getGate = new Promise((resolve) => { releaseGet = resolve; });
    server.use(
      http.patch(`${BASE}/${IMPORT}/entries/:entryId`, async ({ request, params: p }) => {
        const body = await request.json();
        calls.push({ patch: p.entryId, body });
        await patchGate;
        applyEntry(entry(p.entryId), body);
        recompute();
        return HttpResponse.json(entry(p.entryId));
      }),
      http.get(`${BASE}/${IMPORT}`, async () => {
        await getGate;
        return HttpResponse.json(draft);
      }),
    );
    const energy = card("PAG BOLETO ENERGIA");

    await user.click(within(energy).getByRole("button", { name: /Não registrar/ }));
    await waitFor(() => expect(calls).toContainEqual({ patch: ENERGY, body: { answer: "ignore" } }));
    expect(within(energy).getByRole("button", { name: /Não registrar/ })).toBeDisabled();
    expect(within(energy).getByRole("button", { name: /Não, adicionar agora/ })).toBeDisabled();

    releasePatch();
    // A releitura ainda não voltou e o lançamento já é uma linha "Não registrar", com o selo Conferido.
    const row = await waitFor(() => {
      const found = screen.getAllByTestId("ignored-entry").find((r) => r.textContent.includes("PAG BOLETO ENERGIA"));
      expect(found).toBeTruthy();
      return found;
    });
    expect(within(row).getByTestId("conferido-badge")).toHaveTextContent("Conferido");
    expect(screen.queryAllByTestId("statement-entry").some((c) => c.textContent.includes("PAG BOLETO ENERGIA"))).toBe(false);
    releaseGet();
    await waitFor(() => expect(screen.getAllByTestId("ignored-entry")).toHaveLength(2));
    expect(calls.filter((c) => c.patch)).toHaveLength(1);
  });

  it("o próximo cartão recebe o foco sem rolar a tela (preventScroll)", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    try {
      await user.click(within(card("PAG BOLETO ENERGIA")).getByRole("button", { name: /Não registrar/ }));
      await waitFor(() => expect(screen.getAllByTestId("ignored-entry").some((r) => r.textContent.includes("PAG BOLETO ENERGIA"))).toBe(true));
      const programmatic = focus.mock.contexts
        .map((el, i) => ({ el, args: focus.mock.calls[i] }))
        .filter(({ el }) => el.dataset?.testid === "current-entry" || el.textContent?.includes("Alterar"));
      expect(programmatic.length).toBeGreaterThan(0);
      for (const { args } of programmatic) expect(args[0]).toEqual({ preventScroll: true });
    } finally {
      focus.mockRestore();
    }
  });

  it("a linha de um lançamento a adicionar já descrito mostra o selo Conferido", async () => {
    await openDraft({ step: "Adicionar lançamentos novos" });
    const rows = screen.getAllByTestId("entry-row");
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      const described = !r.textContent.includes("(sem descrição)");
      expect(Boolean(within(r).queryByTestId("conferido-badge"))).toBe(described);
    }
  });
});

// BUG-07 (fincla-api#507, regra 5): nos lançamentos novos, a linha minimizada tem "Conferido",
// "Alterar" e "Desfazer escolha", como nos outros passos; desfazer devolve a resposta de antes.
describe("Desfazer escolha nos lançamentos novos (BUG-07)", () => {
  const rowOf = (text) => [...screen.queryAllByTestId("entry-row"), ...screen.queryAllByTestId("ignored-entry")].find((r) => r.textContent.includes(text));
  const buttonsOf = (row) => within(row).getAllByRole("button").map((b) => b.textContent.trim());

  it("Confirmar (Adicionar agora): a linha tem Conferido, Alterar e Desfazer escolha; desfazer devolve a descrição de antes e reabre o cartão", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });
    await user.type(within(card("PAG BOLETO ENERGIA")).getByLabelText("Descrição"), "Conta de luz");
    await user.click(within(card("PAG BOLETO ENERGIA")).getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(rowOf("PAG BOLETO ENERGIA")).toHaveTextContent("Conta de luz"));
    const row = rowOf("PAG BOLETO ENERGIA");
    expect(within(row).getByTestId("conferido-badge")).toHaveTextContent("Conferido");
    expect(buttonsOf(row)).toEqual(expect.arrayContaining([expect.stringContaining("Alterar"), "Desfazer escolha"]));

    await user.click(within(row).getByRole("button", { name: "Desfazer escolha" }));

    await waitFor(() => expect(calls).toContainEqual({ patch: ENERGY, body: { description: "" } }));
    // Uma ação só: a resposta (adicionar agora) não muda, e o cartão volta aberto como estava.
    expect(calls.filter((c) => c.patch === ENERGY)).toHaveLength(2);
    const back = await waitFor(() => {
      const opened = screen.getAllByTestId("statement-entry").find((c) => c.textContent.includes("PAG BOLETO ENERGIA"));
      expect(opened).toBeTruthy();
      return opened;
    });
    expect(within(back).getByLabelText("Descrição")).toHaveValue("");
    expect(within(back).getByRole("button", { name: /Não, adicionar agora/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("Não registrar no cartão: a linha tem Conferido, Alterar e Desfazer escolha; desfazer devolve a resposta e o confirmado de antes", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos" });

    await user.click(within(card("PAG BOLETO ENERGIA")).getByRole("button", { name: /Não registrar/ }));

    await waitFor(() => expect(screen.getAllByTestId("ignored-entry").some((r) => r.textContent.includes("PAG BOLETO ENERGIA"))).toBe(true));
    const row = screen.getAllByTestId("ignored-entry").find((r) => r.textContent.includes("PAG BOLETO ENERGIA"));
    expect(within(row).getByTestId("conferido-badge")).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Alterar" })).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: "Desfazer" })).toBeNull();

    await user.click(within(row).getByRole("button", { name: "Desfazer escolha" }));

    await waitFor(() => expect(calls).toContainEqual({ patch: ENERGY, body: { answer: "create", confirmed: false } }));
    await waitFor(() => expect(screen.getAllByTestId("ignored-entry").some((r) => r.textContent.includes("PAG BOLETO ENERGIA"))).toBe(false));
    expect(entry(ENERGY)).toMatchObject({ answer: "create", confirmed: false });
  });

  it("sem resposta desta visita para voltar, a linha de adicionar não oferece Desfazer escolha", async () => {
    await openDraft({ step: "Adicionar lançamentos novos" });
    for (const r of screen.getAllByTestId("entry-row")) expect(within(r).queryByRole("button", { name: "Desfazer escolha" })).toBeNull();
  });
});

describe("varredura de alvos de toque no celular (QA F2 BUG-01)", () => {
  it("nenhum controle de Adicionar lançamentos novos fica abaixo de 44 px, nem com lançamentos marcados", async () => {
    const user = await openDraft({ step: "Adicionar lançamentos novos", props: { isMobile: true } });
    expect(smallTouchTargets(document.body)).toEqual([]);

    await user.click(markBox("02/10/2026"));
    await user.click(markBox("05/10/2026"));
    expect(smallTouchTargets(document.body)).toEqual([]);
  });

  it("no computador, a caixa de marcar não ganha rótulo de toque", async () => {
    await openDraft({ step: "Adicionar lançamentos novos" });
    expect(markBox("02/10/2026").closest("label")).toBeNull();
  });
});
