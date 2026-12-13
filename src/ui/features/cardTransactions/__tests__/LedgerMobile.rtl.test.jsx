// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { smallTouchTargets } from "../../../../test/touchTargets.js";
import { clearRequestMemory } from "../../cards/model/hooks/requestKey.js";
import { fail, ok } from "../../cards/model/hooks/__tests__/httpDouble.js";
import { TODAY_DATE, ledgerRoutes, summaryOf } from "./ledgerFixture.js";
import { mountLedger } from "./ledgerHarness.jsx";
import { MobileShell } from "./mobileShell.jsx";
import { LedgerSummarySheet } from "../LedgerMobileBars.jsx";
vi.mock("../../../time/useOrganizationToday.js", async () => (await import("../../cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

let ctx;
const text = (el) => el.textContent.replace(/\s+/g, " ");
beforeEach(() => { clearRequestMemory(); localStorage.clear(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(TODAY_DATE); });
afterEach(() => { cleanup(); ctx?.http.uninstall(); vi.useRealTimers(); window.history.replaceState({}, "", "/"); });

const mount = (opts = {}) => mountLedger({ ...opts, props: { isMobile: true, ...(opts.props ?? {}) }, wrap: (node) => <MobileShell>{node}</MobileShell> });
const waitRows = (n = 10) => waitFor(() => expect(screen.getAllByTestId("ledger-row-m")).toHaveLength(n));
const row = (name) => screen.getAllByTestId("ledger-row-m").find((r) => text(r).includes(name));
const bar = () => screen.getByTestId("selection-actions");

describe("EC.03–EC.06: busca, resumo e chips", () => {
  it("ordem: busca 44 (16 px), linha do resumo, chips Fatura · Filtros · Selecionar; nada do computador (tabela, cabeçalho de colunas)", async () => {
    ctx = mount();
    await waitRows();
    const search = screen.getByPlaceholderText("Buscar no extrato…");
    expect(search.style.fontSize).toBe("16px");
    expect(search.closest("label").style.height).toBe("44px");
    const summary = screen.getByRole("button", { name: /Resumo do recorte/ });
    expect(text(summary)).toBe("Resumo do recorte · R$ 1.638,25 · 10 lançamentosabrir ›");
    const chips = ["Fatura de novembro ▾", "Filtros", "Selecionar"].map((name) => screen.getByRole("button", { name: new RegExp(`^${name}`) }));
    const order = [search, summary, ...chips];
    for (let i = 1; i < order.length; i += 1) expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId("ledger-row")).toBeNull();
    expect(screen.queryByText("Fim previsto")).toBeNull();
  });

  it("'✕' limpa a busca e volta ao recorte", async () => {
    ctx = mount();
    await waitRows();
    const search = screen.getByPlaceholderText("Buscar no extrato…");
    expect(screen.queryByRole("button", { name: "Limpar busca" })).toBeNull();
    fireEvent.change(search, { target: { value: "Drogasil" } });
    fireEvent.click(await screen.findByRole("button", { name: "Limpar busca" }));
    expect(search.value).toBe("");
    await waitRows(10);
  });

  it("'Selecionar' fica na mesma linha dos outros chips a 360: o espaço do alvo de 44 além do chip (6) é devolvido à margem da linha", async () => {
    ctx = mount();
    await waitRows();
    const slot = screen.getByTestId("select-chip-slot");
    expect(slot.style.marginLeft).toBe("auto");
    expect(slot.style.marginRight).toBe("-6px");
    expect(slot.parentElement.style.flexWrap).toBe("wrap"); // quebra só se os chips de filtro ativos não couberem
  });

  it("todos os controles têm alvo de 44", async () => {
    ctx = mount();
    await waitRows();
    // "Editar"/"Excluir" do deslizar ocupam a altura da linha (64) por esticar, sem altura declarada: não são o alvo medido aqui.
    expect(smallTouchTargets(screen.getByTestId("card-ledger-tab")).filter((t) => !/^(Editar|Excluir) \(/.test(t))).toEqual([]);
  });
});

describe("EC.08–EC.09: grupos e linhas", () => {
  it("parcelas primeiro ('Parcelas desta fatura · 2' R$ 764,07), depois os dias do mais recente ao mais antigo; cada linha com a meta do EC.09", async () => {
    ctx = mount();
    await waitRows();
    const groups = screen.getAllByTestId("day-group-m").map(text);
    expect(screen.getByTestId("parcels-group-m").textContent).toBe("Parcelas desta fatura · 2R$ 764,07");
    expect(groups[0]).toBe("27 nov. · 1 itemR$ 71,82");
    expect(groups.at(-1)).toBe("03 nov. · 1 itemR$ 100,00");
    expect(text(row("Notebook"))).toContain("3/10 · faltam 7");
    expect(text(row("Notebook"))).toContain("−R$ 489,90");
    expect(text(row("iFood"))).toContain("Crédito à vista · 27 nov.");
    expect(text(row("iFood"))).toContain("Alimentação");
    expect(within(row("iFood")).queryByText("A pagar")).toBeNull();
  });

  it("a coluna de texto da linha tem respiro vertical, para a meta que quebra (3 linhas) não encostar na borda; vale também no modo Selecionar", async () => {
    ctx = mount();
    await waitRows();
    const column = () => within(row("Notebook")).getByText(/^Notebook/).parentElement;
    expect(parseFloat(column().style.paddingTop)).toBeGreaterThanOrEqual(6);
    expect(parseFloat(column().style.paddingBottom)).toBeGreaterThanOrEqual(6);
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    expect(parseFloat(column().style.paddingTop)).toBeGreaterThanOrEqual(6);
  });

  it("toque na linha abre o painel da compra", async () => {
    ctx = mount();
    await waitRows();
    fireEvent.click(within(row("iFood")).getByRole("button", { name: "Abrir iFood" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("estados: erro da lista com 'Tentar de novo' (≠ vazio) e recorte sem lançamentos", async () => {
    let broken = true;
    ctx = mount({ routes: { list: (call, rows) => (broken ? fail(500) : ok({ data: [], pagination: { total: 0, page: 1, limit: 30, pages: 1 } })) } });
    expect(await screen.findByText("Não foi possível carregar os lançamentos.")).toBeTruthy();
    expect(screen.queryByText("Nenhum lançamento neste recorte.")).toBeNull();
    broken = false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Nenhum lançamento neste recorte.")).toBeTruthy();
  });
});

describe("EC.10: deslizar, e as mesmas ações sem gesto (teclado)", () => {
  it("'Editar' e 'Excluir' são botões de verdade na linha (Tab chega, sem gesto); Editar abre o painel e Excluir exclui como no computador, com Desfazer", async () => {
    ctx = mount();
    await waitRows();
    const r = row("iFood");
    const edit = within(r.closest("[data-testid='swipe-row']")).getByRole("button", { name: "Editar" });
    const del = within(r.closest("[data-testid='swipe-row']")).getByRole("button", { name: "Excluir" });
    expect(edit.tabIndex).not.toBe(-1);
    fireEvent.click(del);
    await waitFor(() => expect(ctx.deleted()).toEqual([901]));
    expect(await screen.findByText("Lançamento excluído")).toBeTruthy();
    fireEvent.click(edit);
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });
});

describe("EC.10: o foco de teclado revela as ações da linha; Esc recolhe", () => {
  it("foco por teclado na linha mostra 'Editar' e 'Excluir'; Esc fecha", async () => {
    ctx = mount();
    await waitRows();
    const swipe = row("iFood").closest("[data-testid='swipe-row']");
    expect(swipe.getAttribute("data-open")).toBe("false");
    // O jsdom não decide `:focus-visible`: o teste fixa a resposta do navegador (teclado = true), como o teste do SwipeRow.
    const realMatches = Element.prototype.matches;
    Element.prototype.matches = function matches(selector) { return selector === ":focus-visible" ? true : realMatches.call(this, selector); };
    try {
      act(() => within(swipe).getByRole("button", { name: "Abrir iFood" }).focus());
      expect(swipe.getAttribute("data-open")).toBe("true");
      fireEvent.keyDown(swipe, { key: "Escape" });
      expect(swipe.getAttribute("data-open")).toBe("false");
    } finally { Element.prototype.matches = realMatches; }
  });
});

describe("EC.11–EC.16: folha do resumo e filtros por toque", () => {
  const open = async () => { fireEvent.click(screen.getByRole("button", { name: /Resumo do recorte/ })); return screen.findByRole("dialog", { name: "Resumo do recorte" }); };

  it("a folha traz a frase, 'Por categoria' (nome · % · valor, maior primeiro) e 'Saídas por semana' (botões dd/mm)", async () => {
    ctx = mount();
    await waitRows();
    const sheet = await open();
    expect(text(sheet)).toContain("Fatura de novembro · R$ 1.638,25 · 10 lançamentos. Toque numa categoria ou semana para ver os lançamentos.");
    const rows = within(within(sheet).getByRole("region", { name: "Por categoria" })).getAllByRole("button");
    expect(rows.map((b) => text(b))).toEqual([
      "Alimentação31%R$ 509,15 ›", "Compras pessoais30%R$ 489,90 ›", "Moradia17%R$ 274,17 ›", "Saúde8%R$ 133,94 ›", "Transporte8%R$ 131,09 ›", "Lazer6%R$ 100,00 ›",
    ]);
    const weeks = within(within(sheet).getByRole("region", { name: "Saídas por semana" })).getAllByRole("button");
    expect(weeks.length).toBeGreaterThan(0);
    expect(weeks.every((b) => /^\d{2}\/\d{2}/.test(text(b)) || /\d{2}\/\d{2}/.test(b.getAttribute("aria-label")))).toBe(true);
  });

  it("a frase não fica cortada: o contêiner rolável da folha não tem filho com margem superior negativa (o primeiro filho vazaria para fora e seria recortado)", async () => {
    ctx = mount();
    await waitRows();
    const sheet = await open();
    const phrase = within(sheet).getByText(/Toque numa categoria ou semana/);
    expect(phrase.parentElement.style.flex).toMatch(/none|0 0 auto/);
    expect(parseFloat(phrase.style.marginTop || "0")).toBeGreaterThanOrEqual(0);
  });

  it("resumo sem a contagem do servidor: '—' na linha e na folha, nunca 0", async () => {
    ctx = mount({ routes: { summary: (call, rows) => { const { total_transactions, ...rest } = summaryOf(call.params, rows); return ok(rest); } } });
    await waitFor(() => expect(text(screen.getByRole("button", { name: /Resumo do recorte/ }))).toMatch(/· —abrir ›$/));
    expect(text(screen.getByRole("button", { name: /Resumo do recorte/ }))).not.toMatch(/\b0 lançamentos/);
    const sheet = await open();
    expect(text(sheet)).toMatch(/· —\. Toque numa categoria/);
  });

  it("folha: com 10 categorias todas estão na folha e nenhum bloco encolhe (a folha rola; a 6ª não sai pela metade)", () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ name: `Cat ${i + 1}`, color: "#7C3AED", cents: 1000 - i * 10, valueText: `R$ ${10 - i},00`, state: "default" }));
    render(<LedgerSummarySheet status="ready" retry={() => {}} recorte="Fatura de novembro" total="R$ 90,00" count={10} rows={rows} weeks={null} weeksStatus="off" withCategory={false} onToggleCategory={() => {}} onPickWeek={() => {}} onClose={() => {}} />);
    const group = screen.getByRole("region", { name: "Por categoria" });
    expect(within(group).getAllByRole("button")).toHaveLength(10);
    const column = screen.getByTestId("summary-sheet-column");
    expect(column.style.flex).toMatch(/none|0 0 auto/);
    for (const child of column.children) expect(child.style.flex).toMatch(/none|0 0 auto/);
  });

  it("folha: mostra a rosca com o total no miolo e tocar numa fatia filtra como a linha", () => {
    const rows = [
      { name: "Mercado", color: "#059669", cents: 3000, valueText: "R$ 30,00", state: "default" },
      { name: "Lazer", color: "#7C3AED", cents: 1000, valueText: "R$ 10,00", state: "default" },
    ];
    const onToggleCategory = vi.fn();
    render(<LedgerSummarySheet status="ready" retry={() => {}} recorte="Fatura" total="R$ 40,00" count={2} rows={rows} weeks={null} weeksStatus="off" withCategory={false} onToggleCategory={onToggleCategory} onPickWeek={() => {}} onClose={() => {}} />);
    expect(within(screen.getByTestId("donut-center")).getByText("R$ 40,00")).toBeTruthy();
    expect(screen.getAllByTestId(/^donut-slice-/)).toHaveLength(2);
    fireEvent.click(screen.getByTestId("donut-slice-Lazer"));
    expect(onToggleCategory).toHaveBeenCalledWith(rows[1]);
  });

  it("folha do resumo vazia: 'Nenhum lançamento neste recorte.'", () => {
    render(<LedgerSummarySheet status="ready" retry={() => {}} recorte="Fatura de novembro" total="R$ 0,00" count={0} rows={[]} weeks={null} weeksStatus="off" withCategory={false} onToggleCategory={() => {}} onPickWeek={() => {}} onClose={() => {}} />);
    expect(screen.getByText("Nenhum lançamento neste recorte.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Por categoria" })).toBeNull();
  });

  it("as folhas (resumo e filtros) prendem o foco dentro e o devolvem ao botão que as abriu", async () => {
    ctx = mount();
    await waitRows();
    for (const name of [/Resumo do recorte/, /^Filtros/]) {
      const opener = screen.getByRole("button", { name });
      opener.focus();
      fireEvent.click(opener);
      const dialog = await screen.findByRole("dialog");
      await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
      fireEvent.click(within(dialog).getByRole("button", { name: "Fechar" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(opener));
    }
  });

  it("tocar numa categoria fecha a folha, filtra a lista, mostra o chip e o aviso 'Mostrando só …'; Desfazer volta", async () => {
    ctx = mount();
    await waitRows();
    const sheet = await open();
    fireEvent.click(within(sheet).getByRole("button", { name: /Alimentação/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Resumo do recorte" })).toBeNull(), { timeout: 2000 });
    await waitFor(() => expect(screen.getAllByTestId("ledger-row-m")).toHaveLength(4));
    expect(screen.getByRole("button", { name: "Remover filtro Alimentação" })).toBeTruthy();
    expect(text(screen.getByRole("button", { name: /Resumo do recorte/ }))).toContain("R$ 509,15 · 4 lançamentos");
    expect(await screen.findByText("Mostrando só Alimentação")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    await waitRows(10);
    expect(screen.queryByRole("button", { name: "Remover filtro Alimentação" })).toBeNull();
  });

  it("o chip ✕ tira o filtro; tocar de novo na categoria escolhida também", async () => {
    ctx = mount({ url: "fc_lcat=cat-food" });
    await waitFor(() => expect(screen.getAllByTestId("ledger-row-m")).toHaveLength(4));
    fireEvent.click(screen.getByRole("button", { name: "Remover filtro Alimentação" }));
    await waitRows(10);
  });
});

describe("EC.04a: chip 'Filtros'", () => {
  it("abre a folha com o tipo (Tudo escolhido) e vira 'Filtros · 1' com tipo escolhido; 'Limpar 1' tira", async () => {
    ctx = mount();
    await waitRows();
    fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    const sheet = await screen.findByRole("dialog", { name: "Filtros" });
    expect(within(sheet).getAllByRole("radio").map(text)).toEqual(["Tudo", "Compras avulsas e estornos", "Parcelas", "Recorrências", "Estornos"]);
    fireEvent.click(within(sheet).getByRole("radio", { name: "Parcelas" }));
    await waitFor(() => expect(screen.getAllByTestId("ledger-row-m")).toHaveLength(2));
    expect(screen.getByRole("button", { name: "Filtros · 1" })).toBeTruthy();
  });
});

describe("EC.17–EC.20: Selecionar, topo e barra de ações", () => {
  const select = (...names) => names.forEach((n) => fireEvent.click(screen.getByRole("checkbox", { name: `Selecionar ${n}` })));

  it("'Selecionar' liga as caixas (sem '›'); marcar leva o topo a 'Cancelar · N selecionados · Concluir' e a barra de baixo às 4 ações, na ordem do computador", async () => {
    ctx = mount();
    await waitRows();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    expect(screen.getAllByRole("checkbox")).toHaveLength(10);
    expect(within(row("iFood")).queryByText("›")).toBeNull();
    select("iFood", "Notebook");
    expect(await screen.findByText("2 selecionados")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeTruthy();
    expect(within(bar()).getAllByRole("button").map(text)).toEqual(["Trocar categoria", "Mover para outra fatura", "Exportar", "Excluir 2"]);
    expect(row("iFood").style.background).toBe("rgb(239, 246, 255)");
  });

  it("EC.20: a barra é uma grade 2×2 de botões de 48 (raio chip, texto 15/600), Excluir com borda e texto de perigo; EC.17: 'Concluir' em negrito 700", async () => {
    ctx = mount();
    await waitRows();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    select("iFood", "Notebook");
    await screen.findByText("2 selecionados");
    expect(bar().getAttribute("data-layout")).toBe("grid");
    expect(bar().style.gridTemplateColumns).toBe("1fr 1fr");
    const buttons = within(bar()).getAllByRole("button");
    expect(buttons.map((b) => b.style.height)).toEqual(["48px", "48px", "48px", "48px"]);
    expect(buttons.map((b) => b.style.fontSize)).toEqual(["15px", "15px", "15px", "15px"]);
    expect(buttons[3].style.borderColor).toBe("rgb(254, 202, 202)");
    expect(buttons[3].style.color).toBe("rgb(185, 28, 28)");
    expect(screen.getByRole("button", { name: "Concluir" }).style.fontWeight).toBe("700");
  });

  it("EC.17/item 6: ao tocar 'Selecionar' o topo e a barra de baixo já são os do modo seleção (0 selecionados, ações apagadas); sem 'Cancelar' solto na tela nem a barra normal com '+'", async () => {
    ctx = mount();
    await waitRows();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    expect(await screen.findByText("0 selecionados")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Cancelar" })).toHaveLength(1); // o do topo; a tela não desenha outro
    expect(screen.getByRole("button", { name: "Concluir" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Nova transação" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Navegação principal" })).toBeNull();
    expect(within(bar()).getAllByRole("button").map((b) => [text(b), b.disabled])).toEqual([["Trocar categoria", true], ["Mover para outra fatura", true], ["Exportar", true], ["Excluir", true]]);
    select("iFood");
    expect(await screen.findByText("1 selecionado")).toBeTruthy();
    expect(within(bar()).getByRole("button", { name: "Excluir 1" }).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByTestId("selection-actions")).toBeNull();
  });

  it("EC.17: no modo seleção o segmentado das abas some; ao sair volta", async () => {
    ctx = mount();
    await waitRows();
    expect(screen.getByRole("tablist", { name: "Abas do cartão" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    await waitFor(() => expect(screen.queryByRole("tablist", { name: "Abas do cartão" })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Concluir" }));
    expect(await screen.findByRole("tablist", { name: "Abas do cartão" })).toBeTruthy();
  });

  it("Excluir de uma compra parcelada passa pela janela de confirmação: nada é excluído antes de confirmar; confirmar exclui e o Desfazer restaura", async () => {
    ctx = mount();
    await waitRows();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    select("Notebook");
    fireEvent.click(within(bar()).getByRole("button", { name: "Excluir 1" }));
    const dialog = await screen.findByRole("dialog", { name: "Excluir 1 lançamento?" });
    expect(ctx.deleted()).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Excluir 1" }));
    await waitFor(() => expect(ctx.deleted()).toEqual([909]));
    expect(await screen.findByRole("button", { name: "Desfazer" })).toBeTruthy();
  });

  it("Excluir da barra = o mesmo do computador: lixeira pelo HTTP, aviso '2 lançamentos excluídos' e Desfazer restaura (série pergunta antes)", async () => {
    ctx = mount();
    await waitRows();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    select("iFood", "Cinema");
    fireEvent.click(within(bar()).getByRole("button", { name: "Excluir 2" }));
    await waitFor(() => expect(ctx.deleted()).toEqual([901, 908]));
    expect(document.body.textContent).toContain("2 lançamentos excluídos");
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(ctx.restored()).toEqual(["trash-908", "trash-901"]));
  });

  it("Mover para outra fatura abre a janela de mover com as parcelas marcadas; sem parcela marcada a ação não faz nada", async () => {
    ctx = mount();
    await waitRows();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    select("iFood");
    expect(within(bar()).getByRole("button", { name: "Mover para outra fatura" }).disabled).toBe(true);
    fireEvent.click(within(bar()).getByRole("button", { name: "Mover para outra fatura" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    select("Notebook");
    expect(within(bar()).getByRole("button", { name: "Mover para outra fatura" }).disabled).toBe(false);
    fireEvent.click(within(bar()).getByRole("button", { name: "Mover para outra fatura" }));
    expect(await screen.findByRole("dialog", { name: /Mover/ })).toBeTruthy();
  });

  it("Trocar categoria e Exportar abrem os mesmos diálogos do computador", async () => {
    ctx = mount();
    await waitRows();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    select("iFood");
    fireEvent.click(within(bar()).getByRole("button", { name: "Trocar categoria" }));
    expect(await screen.findByRole("dialog", { name: "Categorizar lançamentos" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog", { name: "Categorizar lançamentos" })).getByRole("button", { name: "Cancelar" }));
    fireEvent.click(within(bar()).getByRole("button", { name: "Exportar" }));
    expect(await screen.findByRole("dialog", { name: /Exportar|Lançamentos/ })).toBeTruthy();
  });

  it("Cancelar e Concluir saem do modo e limpam a seleção; as caixas somem", async () => {
    ctx = mount();
    await waitRows();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    select("iFood");
    fireEvent.click(await screen.findByRole("button", { name: "Concluir" }));
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByTestId("selection-actions")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    select("iFood");
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("tocar a linha inteira marca (a caixa de 22 é só o desenho); no modo, a linha não abre o painel", async () => {
    ctx = mount();
    await waitRows();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }));
    fireEvent.click(row("iFood"));
    expect(await screen.findByText("1 selecionado")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("MN.02 no celular", () => {
  it("o '⋯' leva 'Selecionar lançamentos' (liga o modo), 'Exibição' (folha) e 'Assistente'", async () => {
    ctx = mount();
    await waitRows();
    fireEvent.click(await screen.findByRole("button", { name: /Mais ações/ }));
    const items = (await screen.findAllByRole("menuitem")).map(text);
    expect(items).toEqual(expect.arrayContaining(["Lançar compra", "Selecionar lançamentos", "Exportar lançamentos", "Exibição", "Assistente"]));
    fireEvent.click(screen.getByRole("menuitem", { name: "Selecionar lançamentos" }));
    expect(screen.getAllByRole("checkbox").length).toBe(10);
  });

  it("'Assistente' do '⋯' abre a folha do Assistente sobre o recorte", async () => {
    ctx = mount();
    await waitRows();
    fireEvent.click(await screen.findByRole("button", { name: /Mais ações/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Assistente" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("'Exibição' abre a folha com Ordenar por · Densidade · Agrupamento; a escolha vale na hora", async () => {
    ctx = mount();
    await waitRows();
    fireEvent.click(await screen.findByRole("button", { name: /Mais ações/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Exibição" }));
    const sheet = await screen.findByRole("dialog", { name: "Exibição" });
    fireEvent.click(within(sheet).getByRole("radio", { name: "Maior valor" }));
    await waitFor(() => {
      const last = ctx.http.calls.filter((c) => c.method === "GET" && c.path === "/transactions").at(-1);
      expect(last.params).toMatchObject({ sort_by: "value", sort_order: "desc" });
    });
  });

  it("escolher só a densidade grava só a densidade (a tela Transações lê o mesmo registro): `grouped` não é gravado; o padrão agrupado do celular continua valendo", async () => {
    ctx = mount();
    await waitRows();
    fireEvent.click(await screen.findByRole("button", { name: /Mais ações/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Exibição" }));
    const sheet = await screen.findByRole("dialog", { name: "Exibição" });
    fireEvent.click(within(sheet).getByRole("radio", { name: "Compacto" }));
    const record = JSON.parse(localStorage.getItem("fincla:transactions:list-prefs"));
    expect(record).toEqual({ density: "compacto" });
    expect(screen.getAllByTestId("day-group-m").length).toBeGreaterThan(0); // segue agrupado por dia
  });
});
