import { describe, expect, it } from "vitest";

import base from "../../../../../api/__fixtures__/investments/investments_portfolio_base.json";
import {
  alertTarget, idleWithShortNames, barTitle, checkedColumn, currencyWord, filterView, homeState, institutionSeals, classTip, institutionSubtitle, inviteCopy, mobileRowMeta,
  monthAbbr, monthBlock, newMoneyBlock, orderBreakdowns, rowGain, sortLabel, yearBlock,
} from "../homeModel.js";

const clone = (value) => JSON.parse(JSON.stringify(value));
const inst = (name) => base.institutions.find((i) => i.short_name === name);
const brl = (amount) => ({ amount, currency: "BRL" });

describe("homeState: erro nunca vira Vazio, carregando nunca vira Vazio (B2 §5, R-V1)", () => {
  it("só `state = empty` de uma leitura bem-sucedida é vazio", () => {
    expect(homeState({ status: "ready", data: { state: "empty" } })).toBe("empty");
    expect(homeState({ status: "ready", data: base })).toBe("active");
  });
  it("erro e carregando vencem qualquer dado antigo; sem dado e sem erro é carregando", () => {
    expect(homeState({ status: "error", data: null })).toBe("error");
    expect(homeState({ status: "error", data: { state: "empty" } })).toBe("error");
    expect(homeState({ status: "loading", data: null })).toBe("loading");
    expect(homeState({ status: "idle", data: null })).toBe("loading");
    expect(homeState({ status: "loading", data: { state: "empty" } })).toBe("loading");
  });
  it("revisita: dado antigo da mesma organização continua na tela enquanto revalida", () => {
    expect(homeState({ status: "ready", data: base, isRefreshing: true })).toBe("active");
  });
});

describe("rótulos e ordem (R-I4, R-I12, Q-B1-11)", () => {
  it("a ordenação diz o texto de “ordem: …”", () => {
    expect(sortLabel("value")).toBe("maior valor primeiro");
    expect(sortLabel("name")).toBe("nome");
    expect(sortLabel("oldest_check")).toBe("conferida há mais tempo");
    expect(sortLabel("zzz")).toBe("maior valor primeiro");
  });
  it("moeda por extenso e mês abreviado", () => {
    expect(currencyWord("BRL")).toBe("reais");
    expect(currencyWord("USD")).toBe("dólar");
    expect(monthAbbr("2026-11")).toBe("nov.");
    expect(monthAbbr("2026-05")).toBe("mai.");
    expect(monthAbbr(null)).toBeNull();
  });
  it("moeda base primeiro, sem trocar a ordem do servidor dentro do resto", () => {
    const usdFirst = [base.classes_by_currency[1], base.classes_by_currency[0]];
    expect(orderBreakdowns(usdFirst, "BRL").map((b) => b.currency)).toEqual(["BRL", "USD"]);
    expect(orderBreakdowns(base.classes_by_currency, "BRL").map((b) => b.currency)).toEqual(["BRL", "USD"]);
    expect(orderBreakdowns(null, "BRL")).toEqual([]);
  });
  it("título da barra: com parado a soma é “na barra”; sem parado é só a soma (I14 × I18)", () => {
    const [reais, dolar] = base.classes_by_currency;
    expect(barTitle(reais)).toBe("Em reais · R$ 98.100,95 na barra, por classe");
    expect(barTitle(dolar)).toBe("Em dólar · US$ 1.741,20");
  });
});

describe("Rendeu no mês (R-I6, I21–I23, I22b)", () => {
  it("Camila: novembro +R$ 1.038,03 · 1,05% e o dólar sem dados com quem falta", () => {
    const view = monthBlock(base);
    expect(view.kind).toBe("known");
    expect(view.label).toBe("Rendeu em novembro");
    expect(view.gain).toEqual(brl("1038.03"));
    expect(view.percent).toBe("1.05");
    expect(view.others).toHaveLength(1);
    expect(view.others[0]).toMatchObject({ currency: "USD", word: "dólar", gain: null });
    expect(view.others[0].missingText).toBe("Sem conferência em novembro:");
    expect(view.others[0].missingNames).toEqual(["Avenue"]);
  });
  it("conferência no meio do mês: “Rendeu em dezembro · até 15/12”", () => {
    const data = clone(base);
    data.last_month.month = "2026-12";
    data.last_month.through = "2026-12-15";
    expect(monthBlock(data).label).toBe("Rendeu em dezembro · até 15/12");
  });
  it("mês em andamento vira “Falta 1 instituição para calcular dezembro” e nunca soma parcial", () => {
    const data = clone(base);
    data.month_in_progress = { month: "2026-12", checked_count: 3, total_count: 4, missing_count: 1, missing: [{ account_id: "a", name: "Mercado Bitcoin", short_name: "Mercado Bitcoin" }] };
    expect(monthBlock(data)).toMatchObject({ kind: "in_progress", text: "Falta 1 instituição para calcular dezembro", button: "Conferir agora" });
    data.month_in_progress.missing_count = 2;
    expect(monthBlock(data).text).toBe("Faltam 2 instituições para calcular dezembro");
    expect(monthBlock(data).gain).toBeUndefined();
  });
  it("ausência não é zero: sem leitura do mês, nenhum número", () => {
    const data = clone(base);
    data.last_month = null;
    expect(monthBlock(data)).toMatchObject({ kind: "unknown", gain: null });
    const noGain = clone(base);
    noGain.last_month.by_currency[0].gain = null;
    noGain.last_month.by_currency[0].percent = null;
    expect(monthBlock(noGain)).toMatchObject({ kind: "unknown", gain: null });
  });
});

describe("Rendeu no ano (R-I7, I24–I29, Q-B1-1)", () => {
  it("Camila sem a resposta de outubro: “—”, a pergunta, o botão e o já calculado na ordem da lista; nunca soma parcial", () => {
    const view = yearBlock(base, base.institutions);
    expect(view.kind).toBe("unknown");
    expect(view.label).toBe("Rendeu desde 31/08");
    expect(view.gain).toBeNull();
    expect(view.question).toEqual({ lead: "Falta uma resposta — ", strong: "Brasilprev, outubro: você colocou ou tirou dinheiro?" });
    expect(view.button).toEqual({ label: "Responder sobre outubro (Brasilprev)", queue: [expect.objectContaining({ check_id: "<id:6>", month: "2026-10" })] });
    expect(view.knownParts.map((p) => p.name)).toEqual(["XP", "Nubank", "Mercado Bitcoin"]);
    expect(view.knownParts.map((p) => p.gain.amount)).toEqual(["2080.00", "98.40", "161.90"]);
    expect(view.foreign).toEqual([expect.objectContaining({ word: "dólar", until: "2026-10-31", percent: "5.53" })]);
  });
  it("duas respostas faltando: uma linha com a contagem e o botão “Responder” (Q-B1-1)", () => {
    const data = clone(base);
    const second = { ...data.year.by_currency[0].missing_answers[0], check_id: "c2", short_name: "XP", name: "XP Investimentos", month: "2026-09" };
    data.year.by_currency[0].missing_answers.push(second);
    const view = yearBlock(data, data.institutions);
    expect(view.question).toEqual({ lead: "", strong: "Faltam 2 respostas sobre dinheiro colocado ou tirado" });
    expect(view.button.label).toBe("Responder");
    expect(view.button.queue).toHaveLength(2);
  });
  it("com o ganho conhecido mostra +R$ 2.780,95 · 3,20% e some a pergunta (I29)", () => {
    const data = clone(base);
    Object.assign(data.year.by_currency[0], { gain: brl("2780.95"), percent: "3.20", reason: null, missing_answers: [] });
    const view = yearBlock(data, data.institutions);
    expect(view).toMatchObject({ kind: "known", gain: brl("2780.95"), percent: "3.20" });
    expect(view.question).toBeNull();
    expect(view.button).toBeNull();
  });
  it("sem `since` o rótulo é “Rendeu no ano”; a ⓘ é uma só nos dois estados (Q-B1-6)", () => {
    const data = clone(base);
    data.year.by_currency[0].since = null;
    expect(yearBlock(data, data.institutions).label).toBe("Rendeu no ano");
    expect(yearBlock(data, data.institutions).tip).toBe(yearBlock(base, base.institutions).tip);
    expect(yearBlock(base, base.institutions).tip).toMatch(/^Ganho = valor de hoje − valor da 1ª conferência − o que você colocou\./);
  });
  it("sem `year` não há bloco de número", () => {
    const data = clone(base);
    data.year = null;
    expect(yearBlock(data, data.institutions)).toMatchObject({ kind: "unknown", gain: null, question: null, button: null });
  });
});

describe("Você colocou no ano (R-I8, I30–I32)", () => {
  it("Camila: “—” + o conhecido, o que entrou desde 05/12, quem falta e o dólar", () => {
    const view = newMoneyBlock(base);
    expect(view.kind).toBe("unknown");
    expect(view.label).toBe("Você colocou desde 31/08");
    expect(view.tip).toBe("Quanto saiu do seu bolso para os investimentos (entradas menos saídas), desde 31/08.");
    expect(view.amount).toBeNull();
    expect(view.known).toEqual(brl("8800.00"));
    expect(view.pending).toEqual({ amount: brl("1000.00"), since: "2026-12-05" });
    expect(view.missing).toEqual([{ month: "outubro", name: "Brasilprev" }]);
    expect(view.foreign).toEqual([expect.objectContaining({ word: "dólar", amount: { amount: "0.00", currency: "USD" }, until: "2026-10-31" })]);
  });
  it("com a resposta: R$ 9.300,00; negativo continua dado (tirou mais que colocou)", () => {
    const data = clone(base);
    data.new_money_year.by_currency[0].amount = brl("9300.00");
    expect(newMoneyBlock(data)).toMatchObject({ kind: "known", amount: brl("9300.00"), negative: false });
    data.new_money_year.by_currency[0].amount = brl("-500.00");
    expect(newMoneyBlock(data)).toMatchObject({ kind: "known", negative: true });
    data.new_money_year.by_currency[0].amount = brl("0.00");
    expect(newMoneyBlock(data)).toMatchObject({ kind: "known", negative: false });
  });
  it("sem o bloco do servidor: nenhum número", () => {
    const data = clone(base);
    data.new_money_year = null;
    expect(newMoneyBlock(data)).toMatchObject({ kind: "unknown", amount: null, known: null });
  });
});

describe("linha da instituição (R-I13, R-I18, R-I21, Q-B1-16)", () => {
  it("subtítulo: tipo de lugar + nomes + quantidade de cripto; só cadastro rápido vira “só o valor total”", () => {
    expect(institutionSubtitle(inst("XP"))).toBe("CDB, Tesouro Direto, ITUB4, HGLG11");
    expect(institutionSubtitle(inst("Brasilprev"))).toBe("previdência");
    expect(institutionSubtitle(inst("Nubank"))).toBe("só o valor total");
    expect(institutionSubtitle(inst("Mercado Bitcoin"))).toBe("cripto · 0,0052 BTC");
    expect(institutionSubtitle(inst("Avenue"))).toBe("IVV");
    const bare = { ...inst("Avenue"), position_names: [], subtitle_hint: { crypto_quantity: null, only_quick_split: false } };
    expect(institutionSubtitle(bare)).toBe("");
    const many = { ...inst("XP"), position_names: ["a", "b", "c", "d", "e"] };
    expect(institutionSubtitle(many)).toBe("a, b, c, d");
    // F33: segmento igual a outro já mostrado (sem caixa nem acento) sai; um nome diferente do tipo fica.
    expect(institutionSubtitle({ ...inst("Brasilprev"), position_names: ["PGBL"] })).toBe("previdência · PGBL");
    expect(institutionSubtitle({ ...inst("Brasilprev"), position_names: ["PREVIDENCIA"] })).toBe("previdência");
  });
  it("ⓘ da legenda (I16): uma linha por classe presente, na ordem da barra", () => {
    const tip = classTip(base.classes_by_currency.find((c) => c.currency === "BRL"));
    expect(tip.split("\n")).toEqual([
      "Renda fixa: CDB, LCI, LCA, Tesouro Direto e debêntures; rende a taxa combinada na aplicação.",
      "Fundos: fundos de investimento e previdência; quem decide onde aplicar é o gestor do fundo.",
      "Renda variável: ações, fundos imobiliários e ETFs; o valor sobe e desce com o mercado.",
      "Cripto: bitcoin e outras moedas digitais; o valor sobe e desce muito.",
      "Sem detalhe: valor que você ainda não contou o que é.",
    ]);
    expect(classTip({ segments: [{ asset_class: "crypto" }] })).toBe("Cripto: bitcoin e outras moedas digitais; o valor sobe e desce muito.");
    expect(classTip(null)).toBe("");
  });
  it("celular (I-M17/I-M18): tipo, selos, idade e dinheiro novo; “conferido” só sem nada antes; sem idade quando falta resposta", () => {
    const meta = (name) => mobileRowMeta(inst(name), base.today);
    expect(meta("XP")).toMatchObject({ kindWord: "", age: "conferido há 15 dias", extra: "+ R$ 1.000,00" });
    expect(meta("XP").idleSeals).toHaveLength(1);
    expect(meta("Brasilprev")).toMatchObject({ kindWord: "previdência", age: "" });
    expect(meta("Brasilprev").seals.map((s) => s.label)).toEqual(["outubro sem resposta"]);
    expect(meta("Nubank")).toMatchObject({ age: "há 15 dias" });
    expect(meta("Nubank").seals.map((s) => s.label)).toEqual(["sem detalhe"]);
    expect(meta("Mercado Bitcoin")).toMatchObject({ kindWord: "cripto", age: "há 15 dias" });
    expect(meta("Avenue").seals.map((s) => s.label)).toEqual(["falta conferir"]);
    expect(meta("Avenue").age).toBe("há 45 dias");
    expect(mobileRowMeta({ ...inst("XP"), last_check: null }, base.today).never).toBe("ainda não conferida");
  });
  it("selos na ordem: parado, sem resposta, sem detalhe, falta conferir; âmbar pede ação", () => {
    expect(institutionSeals(inst("XP"), base.today)).toEqual([{ kind: "idle", label: "R$ 5.000,00 sem detalhe · o que tem aqui?", action: "idle" }]);
    expect(institutionSeals(inst("Brasilprev"), base.today)).toEqual([{ kind: "missing_answer", label: "outubro sem resposta", action: null }]);
    expect(institutionSeals(inst("Nubank"), base.today)).toEqual([{ kind: "unspecified", label: "sem detalhe", action: null }]);
    expect(institutionSeals(inst("Avenue"), base.today)).toEqual([{ kind: "stale", label: "falta conferir", action: null }]);
    expect(institutionSeals(inst("Mercado Bitcoin"), base.today)).toEqual([]);
    const all = { ...inst("XP"), flags: ["stale", "unspecified", "missing_answer", "idle_cash"], missing_answers: inst("Brasilprev").missing_answers, unspecified: brl("10.00") };
    expect(institutionSeals(all, base.today).map((s) => s.kind)).toEqual(["idle", "missing_answer", "unspecified", "stale"]);
  });
  it("parado sem valor conhecido não inventa “R$ 0,00 sem detalhe”", () => {
    const zero = { ...inst("XP"), idle_cash: null };
    expect(institutionSeals(zero, base.today)).toEqual([]);
    const zeroAmount = { ...inst("XP"), idle_cash: brl("0.00") };
    expect(institutionSeals(zeroAmount, base.today)).toEqual([]);
  });
  it("coluna Conferido: data com idade, dinheiro novo depois e “ainda não conferida”", () => {
    expect(checkedColumn(inst("XP"), base.today)).toEqual({ kind: "checked", text: "30/11 · há 15 dias", extra: "+ R$ 1.000,00", extraOn: "05/12" });
    expect(checkedColumn(inst("Nubank"), base.today)).toEqual({ kind: "checked", text: "30/11 · há 15 dias", extra: null, extraOn: null });
    expect(checkedColumn(inst("Avenue"), base.today).text).toBe("31/10 · há 45 dias");
    const never = { ...inst("XP"), last_check: null };
    expect(checkedColumn(never, base.today)).toEqual({ kind: "never", text: "ainda não conferida", extra: "+ R$ 1.000,00", extraOn: "05/12" });
    const out = { ...inst("XP"), pending_new_money: { amount: brl("-500.00"), since: "2026-12-05", items: [] } };
    expect(checkedColumn(out, base.today).extra).toBe("− R$ 500,00");
  });
  it("rendeu da linha: valor e % do servidor; sem dado é “sem dados para calcular”, nunca zero", () => {
    expect(rowGain(inst("XP"), { inProgress: false })).toMatchObject({ known: true, gain: brl("838.78"), percent: "1.30", month: null });
    expect(rowGain(inst("Avenue"), { inProgress: false })).toMatchObject({ known: false, gain: null });
    expect(rowGain({ ...inst("XP"), last_month: null }, { inProgress: false }).known).toBe(false);
  });
  it("com mês em andamento cada linha leva o próprio mês (R-I18)", () => {
    const row = { ...inst("XP"), last_month: { month: "2026-12", gain: brl("384.20"), percent: "0.57", reason: null } };
    expect(rowGain(row, { inProgress: true })).toMatchObject({ known: true, month: "dez." });
    expect(rowGain(inst("Mercado Bitcoin"), { inProgress: true })).toMatchObject({ month: "nov." });
  });
});

describe("parado com o nome curto (O5)", () => {
  it("põe o `short_name` da instituição em cada item do parado e não muda o resto", () => {
    const idle = idleWithShortNames(base.classes_by_currency[0], base.institutions);
    expect(idle.by_institution[0]).toMatchObject({ account_id: "<id:5>", name: "XP Investimentos", short_name: "XP" });
    expect(idle.total).toEqual(brl("5000.00"));
  });
  it("instituição desconhecida cai no nome inteiro; sem parado devolve nulo", () => {
    expect(idleWithShortNames(base.classes_by_currency[0], []).by_institution[0].short_name).toBe("XP Investimentos");
    expect(idleWithShortNames(base.classes_by_currency[1], base.institutions)).toBeNull();
    expect(idleWithShortNames(null, [])).toBeNull();
  });
});

describe("filtro por classe (R-I16, I53, I54, Q-B1-14)", () => {
  const key = { currency: "BRL", assetClass: "fixed_income" };
  it("renda fixa: rótulo, contagem + soma e as linhas com a meta do I54", () => {
    const view = filterView(base, key);
    expect(view.label).toBe("Renda fixa");
    expect(view.summary).toBe("2 investimentos · R$ 56.348,00");
    expect(view.rows).toEqual([
      { id: "<id:8>", name: "CDB XP 110% do CDI", meta: "XP · vence 09/01/2027 · conferido há 15 dias", value: brl("34180.42"), target: "/investments/<id:8>" },
      { id: "<id:9>", name: "Tesouro IPCA+ 2035", meta: "XP · conferido há 15 dias", value: brl("22167.58"), target: "/investments/<id:9>" },
    ]);
  });
  it("sem detalhe lista instituições e abre a conta, não um investimento", () => {
    const view = filterView(base, { currency: "BRL", assetClass: "unspecified" });
    expect(view.label).toBe("Sem detalhe");
    expect(view.summary).toBe("1 instituição · R$ 12.098,40");
    expect(view.rows).toEqual([{ id: "<id:14>", name: "Nubank", meta: "valor sem detalhe · conferido há 15 dias", value: brl("12098.40"), target: "/accounts/<id:4>" }]);
  });
  it("classe que não existe mais (a carteira mudou) não devolve filtro", () => {
    expect(filterView(base, { currency: "BRL", assetClass: "other" })).toBeNull();
    expect(filterView(base, null)).toBeNull();
  });
});

describe("avisos e convite (R-I11, R-I15)", () => {
  it("o alvo do aviso: investimento (B6) ou conta (B4)", () => {
    expect(alertTarget(base.alerts.active[0])).toBe("/investments/<id:8>");
    expect(alertTarget(base.alerts.active[1])).toBe("/accounts/<id:2>");
    expect(alertTarget({ open_target: null })).toBeNull();
  });
  it("texto do convite pela recompensa, sem artigo antes da instituição (O5)", () => {
    expect(inviteCopy(base.detail_invite)).toEqual({
      title: "Receba um aviso 30 dias antes de cada vencimento",
      lead: "É só contar o que são os ",
      amount: "R$ 12.098,40",
      mid: " sem detalhe em ",
      name: "Nubank",
      tail: ".",
      primary: "Contar o que tem em Nubank",
      target: "/investments/idle/<id:4>",
    });
    expect(inviteCopy({ ...base.detail_invite, reward: "return_per_investment" }).title).toBe("Veja quanto rende cada investimento");
    expect(inviteCopy(null)).toBeNull();
  });
});
