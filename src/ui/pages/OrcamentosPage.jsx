import { ClientAccountStrip } from "../features/clientView/ClientAccountStrip.jsx";
import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { FC, NEW_VALUE } from "../routing/searchContract.js";
import {
  ArrowRight,
  BarChart2,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
} from "lucide-react";
import { T } from "../tokens";
import { SAFE_BOTTOM } from "../layouts/safeArea.js";
import { G, NUM } from "../typography";
import { buildCreateBudgetPayload, parseBudgetAmountInput } from "../data/budgetsAdapter.js";
import { CategoryLucideIcon } from "../components/CategoryLucideIcon.jsx";
import { CollapsibleSection, PageTitle } from "../components/primitives";
import { BudgetFillCard } from "../components/charts/BudgetFillCard.jsx";
import { useBudgetsData } from "../features/budgets/useBudgetsData.js";
import { BudgetHistoryChart } from "../features/budgets/BudgetHistoryChart.jsx";
import { shouldUseRealData as shouldUseRealDataForMode } from "../dataMode.js";
import { useOrganizationToday } from "../time/useOrganizationToday.js";
import { formatMoney, formatMoneyAbs } from "../money/formatMoney.js";
import { MOEDA_PADRAO, currencyInfo } from "../money/currencyRegistry.js";
import { useOrganizationBaseCurrency } from "../money/useOrganizationBaseCurrency.js";
import { moneyInputStatus } from "../money/moneyInput.js";
import { MoneyInput } from "../money/MoneyInput.jsx";
import { BudgetSuggestionPills } from "../features/budgets/BudgetSuggestionPills.jsx";
import { averageFor, suggestedLimitFromAverage } from "../features/budgets/budgetAverageSuggestion.js";
import { useCategoryAverages } from "../features/budgets/useCategoryAverages.js";
import { amountText } from "../features/dashboard/AdjustBudgetDialog.jsx";
import { moneyRound } from "../features/dashboard/overviewAlertsView.js";

/* ─── ORÇAMENTOS DATA ────────────────────────────────────── */
const BUDGET_CONFIG = { total: 6500, modo: "top-down" };

const CATS_ORC_INIT = [
  { id:"alimentacao", nome:"Alimentação",  categoryIconKey:"shopping-cart", limite:1200, gasto:1046, membros:["A","M"], envelopes:[
      { id:"mercado",      nome:"Mercado",       limite:800, gasto:720 },
      { id:"restaurantes", nome:"Restaurantes",  limite:400, gasto:326 }]},
  { id:"moradia",    nome:"Moradia",       categoryIconKey:"home", limite:1500, gasto:1500, membros:["A","M"], envelopes:[] },
  { id:"transporte", nome:"Transporte",    categoryIconKey:"car", limite:600,  gasto:320,  membros:["A"], envelopes:[
      { id:"combustivel", nome:"Combustível", limite:300, gasto:180 },
      { id:"apps",        nome:"Uber / 99",   limite:200, gasto:120 },
      { id:"manutencao",  nome:"Manutenção",  limite:100, gasto:20  }]},
  { id:"saude",      nome:"Saúde",         categoryIconKey:"pill", limite:400,  gasto:180,  membros:["A","M"], envelopes:[] },
  { id:"lazer",      nome:"Lazer",         categoryIconKey:"party-popper", limite:500,  gasto:388,  membros:["A","M"], envelopes:[
      { id:"streaming", nome:"Streaming", limite:200, gasto:188 },
      { id:"saidas",    nome:"Saídas",    limite:300, gasto:200 }]},
  { id:"educacao",   nome:"Educação",      categoryIconKey:"book-open", limite:800,  gasto:487,  membros:["A"],     envelopes:[] },
  { id:"vestuario",  nome:"Vestuário",     categoryIconKey:"shopping-bag", limite:300,  gasto:160,  membros:["M"],     envelopes:[] },
  { id:"outros",     nome:"Outros",        categoryIconKey:null, limite:200,  gasto:300,  membros:["A","M"], envelopes:[] },
];

const HIST_ORC = [
  { m:"Out", spent:5100, budget:6000 },
  { m:"Nov", spent:6300, budget:6000 },
  { m:"Dez", spent:7200, budget:6200 },
  { m:"Jan", spent:5800, budget:6500 },
  { m:"Fev", spent:5400, budget:6500 },
  { m:"Mar", spent:4381, budget:6500, current:true },
];

const CAT_COLORS = ["#2563EB","#059669","#D97706","#7C3AED","#DC2626","#0891B2","#BE185D","#6B7280"];
const AVATAR_COLORS_ORC = { A:"#7C3AED", M:"#2563EB", F:"#059669", J:"#D97706" };

/* ─── ORÇAMENTOS PAGE ────────────────────────────────────── */
export function OrcamentosPage({
  onNav,
  isMobile = false,
  dataMode = "live",
  extraRecs = [],
  orgTipo = "personal",
  organizationId = null,
  /** Sobe a cada transação salva no app (#272): gasto e restante mudam com ela. */
  transactionsRefreshToken = 0,
}) {
  const urlSearch = useSearch({ strict: false });
  const navigate = useNavigate();
  const [month,    setMonth]    = useState(2);
  const [showAdd,  setShowAdd]  = useState(false);
  const [addSelId,   setAddSelId]   = useState(null);
  const [addLimStr,  setAddLimStr]  = useState("");
  // `true` once the person typed in (or picked a shortcut for) the limit field: a late average never overwrites it.
  const [addTouched, setAddTouched] = useState(false);
  const resetAddForm = () => { setAddSelId(null); setAddLimStr(""); setAddTouched(false); };

  const [showEdit, setShowEdit] = useState(false);
  const [editCat, setEditCat] = useState(null);
  const [editLimStr, setEditLimStr] = useState("");
  const resetEditForm = () => { setEditCat(null); setEditLimStr(""); };

  const [expanded, setExpanded] = useState({});
  const [histOpen, setHistOpen] = useState(true);
  const [mockCats, setMockCats] = useState(() => dataMode === "mock" ? CATS_ORC_INIT : []);
  const [mockBudget] = useState(() => dataMode === "mock" ? BUDGET_CONFIG.total : 0);
  const shouldUseRealData = shouldUseRealDataForMode(organizationId, dataMode);
  // Limite lido na moeda do orçamento (#284); um novo nasce na moeda base.
  const orgBase = useOrganizationBaseCurrency(organizationId, { enabled: shouldUseRealData });
  // Enquanto a base não chega, um limite novo seria lido em R$ por engano ("1,500" = 1,5).
  const baseLoading = shouldUseRealData && orgBase.status === "loading";
  /** A moeda base escrita na tela (#310): a da organização; real só no modo demo. */
  const baseCurrency = shouldUseRealData ? orgBase.currency : MOEDA_PADRAO;
  /** O símbolo à esquerda do campo de limite — um limite em dólar não se digita ao lado de "R$". */
  const limitPrefix = (moeda) => (moeda ? currencyInfo(moeda).symbol : "");
  const limitPadding = (moeda) => (limitPrefix(moeda).length > 2 ? "12px 14px 12px 46px" : "12px 14px 12px 36px");
  const budgetsData = useBudgetsData({
    organizationId,
    enabled: shouldUseRealData,
    refreshKey: transactionsRefreshToken,
  });

  // A média de 3 meses por categoria (a do aviso "acima da média") sugere o limite de um orçamento novo.
  // Sem média conhecida, o campo fica vazio: não há número de reserva.
  const categoryAverages = useCategoryAverages({ organizationId, enabled: shouldUseRealData });
  /** A média REAL da categoria na moeda base do orçamento novo (a do aviso); `null` = não se sabe. */
  const averageForTag = (tagId) => (shouldUseRealData && orgBase.currency
    ? averageFor(categoryAverages.averages, tagId, orgBase.currency)
    : null);
  /** O limite que PREENCHE o campo sozinho: a média arredondada para cima (R$ 50); `null` = sem sugestão. */
  const limitSuggestionFor = (tagId) => suggestedLimitFromAverage(averageForTag(tagId), orgBase.currency);
  const suggestedLimitText = (tagId) => {
    const sg = limitSuggestionFor(tagId);
    return sg ? amountText(Number(sg.amount), sg.currency) : "";
  };

  // "Criar orçamento para X" (detalhe do aviso): `?new=budget&fc_category=<id da categoria>`. O modal é controlado pela URL
  // (mesmo padrão de `/cards?new=card`): fechar/salvar tira os parâmetros com replace, o "voltar" do navegador (os parâmetros
  // somem) fecha, e recarregar reabre. A categoria vira a escolhida; se ela já tem orçamento, abre a edição desse orçamento.
  const [preselectTag, setPreselectTag] = useState(null);
  const newBudgetFromUrl = urlSearch[FC.NEW_CARD] === NEW_VALUE.BUDGET;
  const wantedTag = String(urlSearch[FC.CATEGORY] ?? "").trim();
  // false | "opening" (pedido feito, modal ainda não renderizou) | "open" (renderizado: fechar passa a tirar a URL).
  const openedByUrl = useRef(false);
  const dropNewParams = () => navigate({
    replace: true,
    search: (prev) => {
      const next = { ...prev };
      delete next[FC.NEW_CARD];
      delete next[FC.CATEGORY];
      return next;
    },
  });
  // Sem ler os orçamentos não dá para saber se a categoria já tem um (criar × editar): espera a leitura (ou o erro dela).
  const budgetsReady = !shouldUseRealData || Boolean(budgetsData.data) || Boolean(budgetsData.error);
  useEffect(() => {
    if (!newBudgetFromUrl) {
      if (openedByUrl.current) {
        openedByUrl.current = false;
        setShowAdd(false);
        setShowEdit(false);
        resetAddForm();
        resetEditForm();
      }
      return;
    }
    if (!budgetsReady || openedByUrl.current) return;
    openedByUrl.current = "opening";
    const owned = wantedTag ? (budgetsData.data?.cats ?? []).find((c) => c.tagId === wantedTag) : null;
    if (owned) {
      openEditBudget(owned);
      return;
    }
    resetEditForm();
    setShowEdit(false);
    setShowAdd(true);
    if (wantedTag) setPreselectTag(wantedTag);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newBudgetFromUrl, wantedTag, budgetsReady]);
  // Fechou (×, fundo, salvar): se foi a URL que abriu, ela perde os parâmetros.
  useEffect(() => {
    if (openedByUrl.current === "opening" && (showAdd || showEdit)) openedByUrl.current = "open";
    else if (openedByUrl.current === "open" && !showAdd && !showEdit) {
      openedByUrl.current = false;
      dropNewParams();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showAdd, showEdit]);
  useEffect(() => {
    if (!preselectTag || !shouldUseRealData) return;
    const choice = budgetsData.choices.find((c) => c.id === preselectTag);
    if (choice) {
      setAddSelId(choice.id);
      setAddLimStr(suggestedLimitText(choice.id));
      setAddTouched(false);
      setPreselectTag(null);
    } else if (budgetsData.data) {
      // Lido e a categoria não está entre as que aceitam orçamento novo: fica a escolha manual.
      setPreselectTag(null);
    }
  }, [preselectTag, budgetsData.choices, budgetsData.data, shouldUseRealData]);

  // A média chega de outra leitura, depois da categoria já escolhida (pela URL ou à mão): preenche o campo da
  // categoria ESCOLHIDA agora, mas só se a pessoa não mexeu e o campo segue vazio. Nunca sobrescreve o que ela digitou.
  useEffect(() => {
    if (!shouldUseRealData || !categoryAverages.ready || !orgBase.currency) return;
    if (!addSelId || addTouched || addLimStr !== "") return;
    const text = suggestedLimitText(addSelId);
    if (text) setAddLimStr(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldUseRealData, categoryAverages.ready, categoryAverages.averages, orgBase.currency, addSelId, addTouched, addLimStr]);

  const MONTHS_FULL = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
  // O mês do orçamento é o de hoje da ORGANIZAÇÃO (F-H1); sem o dia ainda, "—" (nunca o mês do relógio do aparelho, F-H2).
  const { today: orgToday } = useOrganizationToday();
  const currentMonth = orgToday ? Number(orgToday.slice(5, 7)) - 1 : null;
  const currentYear = orgToday ? Number(orgToday.slice(0, 4)) : null;
  const displayMonth = shouldUseRealData ? currentMonth : month;
  const cats = shouldUseRealData ? (budgetsData.data?.cats || []) : mockCats;
  /**
   * `data ? data.budget : 0` e não `data?.budget ?? 0`.
   *
   * Os dois parecem iguais e não são: `null` é a resposta para "a organização tem
   * orçamentos em mais de uma moeda, não existe UM total", e `?? 0` a esmaga em
   * zero — que na tela vira "R$ 0,00" e afirma que não há orçamento nenhum. A
   * mentira oposta, e a que o épico multi-moeda existe para matar.
   *
   * O `0` que fica é só o de ANTES de carregar, quando `data` é nulo inteiro.
   */
  const temDados = shouldUseRealData && !!budgetsData.data;
  const budget = shouldUseRealData ? (temDados ? budgetsData.data.budget : 0) : mockBudget;
  const moedaDoResumo = shouldUseRealData ? (budgetsData.data?.moeda ?? null) : null;
  const orcadoPorMoeda = shouldUseRealData ? (budgetsData.data?.porMoeda ?? []) : [];
  const gastoPorMoeda = shouldUseRealData ? (budgetsData.data?.gastoPorMoeda ?? []) : [];
  const quebra = (fatias) =>
    fatias.map((f) => formatMoney(f.valor, f.moeda)).filter(Boolean).join(" · ");
  const historyData = shouldUseRealData ? budgetsData.history : (dataMode === "mock" ? HIST_ORC : []);

  const totalGasto  = shouldUseRealData ? (temDados ? budgetsData.data.totalGasto : 0) : cats.reduce((s, c) => s + c.gasto, 0);
  const totalDisp   = shouldUseRealData ? (temDados ? budgetsData.data.totalDisp : 0) : budget - totalGasto;
  const totalPct    = shouldUseRealData ? (temDados ? budgetsData.data.totalPct : 0) : (budget > 0 ? Math.round(totalGasto / budget * 100) : 0);
  const alertCount  = shouldUseRealData ? (budgetsData.data?.alertCount || 0) : cats.filter(c => c.limite > 0 && c.gasto / c.limite >= 0.85).length;
  const healthLabel = shouldUseRealData ? (budgetsData.data?.healthLabel || "Saudável") : (alertCount === 0 ? "Saudável" : alertCount <= 2 ? "Atenção" : "Crítico");
  const healthColor = alertCount === 0 ? T.green : alertCount <= 2 ? T.amber : T.red;

  const pct = (g, l) => (l > 0 ? Math.min(100, Math.round(g / l * 100)) : 0);
  const barColor = (p) => p >= 100 ? T.red : p >= 75 ? T.amber : T.green;
  const barLight  = (p) => p >= 100 ? T.redLight : p >= 75 ? T.amberLight : T.greenLight;
  /**
   * O nome era `fmtBRL` e o "R$" estava colado na string — é por isso que um
   * orçamento em euro saía como real. Agora a moeda é ARGUMENTO, e o padrão segue
   * o real: quem não passa nada escreve o que escrevia.
   *
   * `formatMoneyAbs` e não a montagem à mão porque esta tela sempre usou o espaço
   * INQUEBRÁVEL (o `Intl`), e trocar por espaço comum mudaria todo valor da tela
   * invisivelmente. Uma diferença real: o antigo deixava `maximumFractionDigits`
   * no padrão (3 casas), então um limite de 1.234,5678 saía "1.234,568"; agora sai
   * "1.234,57". Dinheiro tem duas casas (ADR-0003), e o valor com três nunca veio
   * do backend — vinha de divisão feita aqui.
   */
  const fmtBRL = (v, moeda) => formatMoneyAbs(v, moeda || "BRL") ?? "";
  const toggleCat = (id) => setExpanded(e => ({ ...e, [id]: !e[id] }));

  const openEditBudget = (cat) => {
    resetAddForm();
    setShowAdd(false);
    setEditCat(cat);
    const editBase = cat.limiteBase ?? cat.limite;
    const raw =
      typeof editBase === "number" && Number.isFinite(editBase)
        // Casas da moeda do orçamento (JPY/KRW: 0) — senão "150.000,00" num iene vira
        // valor inválido e o Salvar trava sem ninguém ter mexido.
        ? editBase.toLocaleString("pt-BR", {
            minimumFractionDigits: currencyInfo(cat.moeda || "BRL").decimalPlaces,
            maximumFractionDigits: currencyInfo(cat.moeda || "BRL").decimalPlaces,
          })
        : String(editBase ?? "");
    setEditLimStr(raw);
    setShowEdit(true);
  };

  const CatCard = ({ cat, onEditBudget }) => {
    const p      = pct(cat.gasto, cat.limite);
    const bColor = barColor(p);
    const bLight = barLight(p);
    const isExp  = !!expanded[cat.id];
    const hasEnv = cat.envelopes.length > 0;
    const AlertBadge = () => {
      if (p >= 100) return <span style={{ ...G, fontSize: 11, fontWeight:700, background:T.redLight, color:T.red, padding:"3px 8px", borderRadius:99 }}>🔴 +{fmtBRL(cat.gasto - cat.limite, cat.moeda)}</span>;
      if (p >= 85)  return <span style={{ ...G, fontSize: 11, fontWeight:700, background:T.amberLight, color:T.amber, padding:"3px 8px", borderRadius:99 }}>⚠ {p}% usado</span>;
      return <span style={{ ...G, fontSize: 11, fontWeight:600, background:T.greenLight, color:T.green, padding:"3px 8px", borderRadius:99 }}>{p}% usado</span>;
    };
    return (
      <div style={{ background:T.surface, border:`1px solid ${p>=100?T.red+"44":p>=85?T.amber+"44":T.border}`, borderRadius:14, overflow:"hidden", transition:"box-shadow 0.15s" }}
        onMouseEnter={e => e.currentTarget.style.boxShadow = T.md}
        onMouseLeave={e => e.currentTarget.style.boxShadow = "none"}>
        <div onClick={() => hasEnv && toggleCat(cat.id)}
          style={{ padding:isMobile?"12px 14px 10px":"14px 16px 12px", cursor:hasEnv?"pointer":"default", userSelect:"none" }}>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:isMobile?6:10 }}>
            <div style={{ display:"flex", alignItems:"center", gap:isMobile?8:10, minWidth:0 }}>
              <div style={{ width:isMobile?30:38, height:isMobile?30:38, borderRadius:isMobile?8:10, background:bLight, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
                <CategoryLucideIcon iconKey={cat.categoryIconKey} labelPt={cat.nome} size={isMobile?16:18} color={T.ink} />
              </div>
              <div>
                <div style={{ ...G, fontSize:isMobile?12:13, fontWeight:700, color:T.ink, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{cat.nome}</div>
                {isMobile
                  ? <AlertBadge />
                  : <div style={{ ...G, fontSize: 11, color:T.inkLight, marginTop:1 }}>{hasEnv ? `${cat.envelopes.length} envelopes` : "Sem envelopes"}</div>}
              </div>
            </div>
            <div style={{ display:"flex", alignItems:"center", gap:isMobile?4:6, flexShrink:0, marginLeft:6 }}>
              {!isMobile && <AlertBadge />}
              {hasEnv && <ChevronDown size={14} color={T.inkLight} style={{ transform:isExp?"rotate(180deg)":"rotate(0deg)", transition:"transform 0.22s" }} />}
            </div>
          </div>
          <div style={{ height:isMobile?5:6, background:T.grayLight, borderRadius:99, overflow:"hidden", marginBottom:isMobile?6:8 }}>
            <div style={{ height:"100%", width:`${p}%`, background:bColor, borderRadius:99, transition:"width 0.5s cubic-bezier(0.4,0,0.2,1)" }} />
          </div>
          {(cat.foraDoOrcamento ?? []).length > 0 ? (
            /* O gasto da MESMA categoria em OUTRA moeda. Ele não entra na barra nem
               no percentual — somar ali inventaria uma conversão que ninguém pediu.
               Mas sumir da tela é pior que um número errado: a pessoa gastou, não
               vê em lugar nenhum, e nem sabe que existe para procurar. */
            <div style={{ ...G, fontSize: 11, color:T.inkMid, marginBottom:isMobile?6:8, lineHeight:1.45 }}>
              Fora deste orçamento:{" "}
              <strong style={{ ...NUM, color:T.ink }}>
                {cat.foraDoOrcamento.map((f) => formatMoney(f.valor, f.moeda)).filter(Boolean).join(" · ")}
              </strong>{" "}
              — gasto nesta categoria em outra moeda, que o limite não mede.
            </div>
          ) : null}
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between" }}>
            <div style={{ display:"flex", alignItems:"baseline", gap:4 }}>
              <span style={{ ...G, ...NUM, fontSize:isMobile?13:14, fontWeight:800, color:bColor }}>{fmtBRL(cat.gasto, cat.moeda)}</span>
              <span style={{ ...G, ...NUM, fontSize: 11, color:T.inkLight }}>/ {fmtBRL(cat.limite, cat.moeda)}</span>
            </div>
            <div style={{ display:"flex", alignItems:"center", gap:isMobile?6:8, marginLeft:isMobile?0:"auto" }}>
              <div style={{ display:"flex" }}>
                {cat.membros.map((m, i) => (
                  <div key={m} style={{ width:20, height:20, borderRadius:"50%", background:AVATAR_COLORS_ORC[m]||T.inkMid, border:`2px solid ${T.surface}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize: 11, fontWeight:700, color:"#fff", marginLeft:i===0?0:-5 }}>{m}</div>
                ))}
              </div>
              <button type="button" onClick={e => { e.stopPropagation(); onEditBudget(cat); }}
                aria-label={`Editar limite de ${cat.nome}`}
                style={{ ...G, fontSize: 11, fontWeight:600, color:T.inkMid, background:"none", border:"none", cursor:"pointer", padding:0, display:"flex", alignItems:"center", gap:3 }}
                onMouseEnter={e => e.currentTarget.style.textDecoration="underline"}
                onMouseLeave={e => e.currentTarget.style.textDecoration="none"}>
                <Pencil size={11} color={T.inkMid} /> {!isMobile && "Editar"}
              </button>
              <button type="button" onClick={e => { e.stopPropagation(); onNav && onNav("transactions", { filterCat: cat.navFilter || cat.nome }); }}
                aria-label={`Ver transações da categoria ${cat.nome}`}
                title={isMobile ? undefined : "Lista de transações filtrada por esta categoria"}
                style={{ ...G, fontSize: 11, fontWeight:600, color:T.blue, background:"none", border:"none", cursor:"pointer", padding:0, display:"flex", alignItems:"center", gap:3 }}
                onMouseEnter={e => e.currentTarget.style.textDecoration="underline"}
                onMouseLeave={e => e.currentTarget.style.textDecoration="none"}>
                Transações <ArrowRight size={9} color={T.blue} />
              </button>
            </div>
          </div>
        </div>
        {hasEnv && (
          <CollapsibleSection open={isExp}>
            <div style={{ borderTop:`1px solid ${T.border}`, padding:"10px 16px 12px" }}>
              <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkLight, textTransform:"uppercase", letterSpacing:"0.09em", marginBottom:8 }}>Envelopes</div>
              <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                {cat.envelopes.map((env) => {
                  const ep = pct(env.gasto, env.limite);
                  return (
                    <BudgetFillCard
                      key={env.id}
                      name={env.nome}
                      spentLabel={isMobile ? `${currencyInfo(cat.moeda).symbol}${env.gasto}` : fmtBRL(env.gasto, cat.moeda)}
                      goalLabel={isMobile ? `${currencyInfo(cat.moeda).symbol}${env.limite}` : fmtBRL(env.limite, cat.moeda)}
                      percent={env.limite > 0 ? (env.gasto / env.limite) * 100 : 0}
                      color={barColor(ep)}
                      badgeBg={barLight(ep)}
                    />
                  );
                })}
              </div>
            </div>
          </CollapsibleSection>
        )}
      </div>
    );
  };

  const DistBar = () => {
    let offset = 0;
    return (
      <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:14, padding:"16px 20px" }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:12, flexWrap:"wrap", gap:8 }}>
          <div style={{ ...G, fontSize:isMobile?12:13, fontWeight:700, color:T.ink }}>
            Distribuição — <span style={{ ...NUM, color:T.blue }}>{budget === null ? quebra(orcadoPorMoeda) : fmtBRL(budget, moedaDoResumo)}</span>
          </div>
          {shouldUseRealData ? (
            <span style={{ ...G, fontSize: 11, fontWeight:600, color:T.inkLight, background:T.bg, border:`1px solid ${T.border}`, borderRadius:7, padding:"4px 10px" }}
              title="Valor igual à soma dos limites que você definiu em cada categoria.">
              Soma dos orçamentos
            </span>
          ) : (
            <button style={{ ...G, fontSize: 11, fontWeight:600, color:T.blue, background:"none", border:`1px solid ${T.border}`, borderRadius:7, padding:"4px 10px", cursor:"pointer" }}>Editar total</button>
          )}
        </div>
        <div style={{ height:10, background:T.grayLight, borderRadius:99, overflow:"hidden", position:"relative", marginBottom:12 }}>
          {cats.map((c, i) => {
            const w = budget > 0 ? (c.limite / budget * 100).toFixed(2) : "0";
            const seg = <div key={c.id} style={{ position:"absolute", top:0, left:`${offset}%`, width:`${w}%`, height:"100%", background:c.color || CAT_COLORS[i], transition:"width 0.4s" }} title={`${c.nome}: ${fmtBRL(c.limite, c.moeda)}`} />;
            offset += parseFloat(w);
            return seg;
          })}
        </div>
        <div style={{ display:isMobile?"grid":"flex", gridTemplateColumns:isMobile?"1fr 1fr":undefined, gap:isMobile?6:10, flexWrap:"wrap" }}>
          {cats.map((c, i) => (
            <div key={c.id} style={{ display:"flex", alignItems:"center", gap:5 }}>
              <div style={{ width:8, height:8, borderRadius:2, background:c.color || CAT_COLORS[i], flexShrink:0 }} />
              <span style={{ ...G, fontSize: 11, color:T.inkMid }}>{c.nome}</span>
              {!isMobile && <span style={{ ...G, ...NUM, fontSize: 11, fontWeight:700, color:T.ink }}>{fmtBRL(c.limite, c.moeda)}</span>}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const Historico = () => {
    return (
      <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:14, overflow:"hidden" }}>
        <div onClick={() => setHistOpen(o => !o)}
          style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"14px 20px", cursor:"pointer", userSelect:"none" }}
          onMouseEnter={e => e.currentTarget.style.background = T.bg}
          onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
          <div style={{ display:"flex", alignItems:"center", gap:8 }}>
            <BarChart2 size={14} color={T.inkMid} />
            <span style={{ ...G, fontSize:13, fontWeight:700, color:T.ink }}>
              {shouldUseRealData ? "Gasto mensal dos últimos 6 meses" : "Histórico dos últimos 6 meses"}
            </span>
          </div>
          <span style={{ ...G, fontSize:11, fontWeight:600, color:T.blue, display:"flex", alignItems:"center", gap:4 }}>
            {histOpen ? "Recolher" : "Ver histórico"} {histOpen ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
          </span>
        </div>
        <CollapsibleSection open={histOpen}>
          <div style={{ padding:"18px 20px 20px", borderTop:`1px solid ${T.border}` }}>
            <BudgetHistoryChart historyData={historyData} isMobile={isMobile} shouldUseRealData={shouldUseRealData} currency={baseCurrency} />
          </div>
        </CollapsibleSection>
      </div>
    );
  };

  if (shouldUseRealData && budgetsData.isLoading && !budgetsData.hasRealData) {
    return (
      <div style={{ display:"flex", flexDirection:"column", gap:20 }}>
        <PageTitle sans="Meus" serif="Orçamentos" />
        <div style={{ ...G, fontSize:14, color:T.inkMid, background:T.surface, border:`1px solid ${T.border}`, borderRadius:16, padding:"28px 24px" }}>
          Carregando orçamentos...
        </div>
      </div>
    );
  }

  if (shouldUseRealData && budgetsData.error && !budgetsData.hasRealData) {
    return (
      <div style={{ display:"flex", flexDirection:"column", gap:20 }}>
        <PageTitle sans="Meus" serif="Orçamentos" />
        <div style={{ ...G, fontSize:14, color:T.red, background:T.redLight, border:`1px solid ${T.red}22`, borderRadius:16, padding:"28px 24px" }}>
          {budgetsData.error}
        </div>
      </div>
    );
  }



  return (
    <div style={{ display:"flex", flexDirection:"column", gap:20 }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:12 }}>
        <PageTitle sans="Meus" serif="Orçamentos" />
        <div style={{ display:"flex", alignItems:"center", gap:10 }}>
          <div style={{ display:"flex", alignItems:"center", border:`1px solid ${T.border}`, borderRadius:10, overflow:"hidden" }}>
            <button disabled={shouldUseRealData} onClick={() => setMonth(m => (m+11)%12)} style={{ ...G, background:T.surface, border:"none", padding:"7px 12px", cursor:shouldUseRealData?"default":"pointer", color:T.inkMid, fontSize:14, fontWeight:600, opacity:shouldUseRealData?0.45:1 }} onMouseEnter={e => { if (!shouldUseRealData) e.currentTarget.style.background=T.grayLight; }} onMouseLeave={e => e.currentTarget.style.background=T.surface}>‹</button>
            <div style={{ ...G, padding:"7px 14px", fontSize:isMobile?12:13, fontWeight:700, color:T.ink, borderLeft:`1px solid ${T.border}`, borderRight:`1px solid ${T.border}`, whiteSpace:"nowrap" }}>{displayMonth == null || currentYear == null ? "—" : isMobile?MONTHS_FULL[displayMonth].slice(0,3)+`/${String(currentYear).slice(-2)}`:MONTHS_FULL[displayMonth]+` ${currentYear}`}</div>
            <button disabled={shouldUseRealData} onClick={() => setMonth(m => (m+1)%12)} style={{ ...G, background:T.surface, border:"none", padding:"7px 12px", cursor:shouldUseRealData?"default":"pointer", color:T.inkMid, fontSize:14, fontWeight:600, opacity:shouldUseRealData?0.45:1 }} onMouseEnter={e => { if (!shouldUseRealData) e.currentTarget.style.background=T.grayLight; }} onMouseLeave={e => e.currentTarget.style.background=T.surface}>›</button>
          </div>
          <button type="button" onClick={() => { resetEditForm(); setShowEdit(false); setShowAdd(true); }} style={{ ...G, display:"flex", alignItems:"center", gap:6, background:T.ink, border:"none", borderRadius:9, padding:"8px 14px", fontSize:12, fontWeight:700, color:"#fff", cursor:"pointer" }}>
            <Plus size={13} /> {isMobile?"Novo":"Novo Orçamento"}
          </button>
        </div>
      </div>
      {shouldUseRealData && budgetsData.error && (
        <div style={{ ...G, fontSize:13, color:T.red, background:T.redLight, border:`1px solid ${T.red}22`, borderRadius:12, padding:"12px 14px" }}>
          {budgetsData.error}
        </div>
      )}
      {cats.length > 0 && <div style={{ display:"grid", gridTemplateColumns:isMobile?"repeat(2,1fr)":"repeat(4,1fr)", gap:isMobile?10:12 }}>
        {[
          // Com mais de uma moeda não existe UM total, e o cabeçalho vira travessão
          // com a quebra por baixo. Zero afirmaria que não há orçamento nenhum.
          { label:"Total orçado",   val: budget === null ? "—" : fmtBRL(budget, moedaDoResumo),
            sub: budget === null ? quebra(orcadoPorMoeda) : "limite do mês", color:T.ink },
          { label:"Gasto até hoje", val: totalGasto === null ? "—" : fmtBRL(totalGasto, moedaDoResumo),
            sub: totalGasto === null ? quebra(gastoPorMoeda) : `${totalPct}% do orçamento`, color:T.red },
          { label:"Disponível",     val: totalDisp === null ? "—" : fmtBRL(totalDisp, moedaDoResumo),
            sub: totalDisp === null ? "sem total: mais de uma moeda" : "saldo restante do orçamento",
            color: totalDisp === null ? T.inkLight : totalDisp>=0?T.green:T.red },
          { label:"Saúde geral",    val:healthLabel,        sub:`${alertCount} no limite`,    color:healthColor },
        ].map((k, i) => (
          <div key={i} style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:12, padding:isMobile?"12px 14px":"14px 16px" }}>
            <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkMid, textTransform:"uppercase", letterSpacing:"0.07em", marginBottom:5 }}>{k.label}</div>
            <div style={{ ...G, ...NUM, fontSize: isMobile?i===3?13:17:i===3?15:20, fontWeight:800, color:k.color, letterSpacing:"-0.01em", display:"flex", alignItems:"center", gap:6 }}>
              {i===3 && <span style={{ width:8, height:8, borderRadius:"50%", background:k.color, display:"inline-block", flexShrink:0 }} />}
              {k.val}
            </div>
            <div style={{ ...G, fontSize: 11, color:T.inkMid, marginTop:3 }}>{k.sub}</div>
          </div>
        ))}
      </div>}
      {cats.length > 0 && <DistBar />}
      {cats.length === 0 ? (() => {
        const rec0 = extraRecs && extraRecs[0];
        const hasSuggestedIncome = Boolean(rec0) && !shouldUseRealData;
        const recVal = rec0 ? rec0.val : 0;
        const fmtRec = v => "R$ " + Math.abs(v).toLocaleString("pt-BR",{minimumFractionDigits:0});
        const sugs = recVal > 0 && !shouldUseRealData ? [
          { id:"moradia",     categoryIconKey:"home", nome:"Moradia",     pct:0.30, hint:"30% da renda" },
          { id:"alimentacao", categoryIconKey:"shopping-cart", nome:"Alimentação", pct:0.15, hint:"15% da renda" },
          { id:"transporte",  categoryIconKey:"car", nome:"Transporte",  pct:0.10, hint:"10% da renda" },
        ] : [];
        return (
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <div style={{ textAlign:"center", padding:"8px 0 8px" }}>
              <div style={{ width:52, height:52, background:hasSuggestedIncome?T.greenLight:T.grayLight, borderRadius:15, display:"flex", alignItems:"center", justifyContent:"center", fontSize:24, margin:"0 auto 13px" }}>📋</div>
              <div style={{ ...G, fontSize:16, fontWeight:800, color:T.ink, marginBottom:6 }}>{hasSuggestedIncome ? "Sugestões prontas para você" : "Nenhum orçamento ainda"}</div>
              <div style={{ ...G, fontSize:13, color:T.inkLight, lineHeight:1.65, maxWidth:340, margin:"0 auto" }}>
                {hasSuggestedIncome ? <span>Baseado na sua receita de <strong style={{ color:T.green }}>{fmtRec(recVal)}/mês</strong>, calculamos limites para as categorias que você selecionou.</span>
                      : "Defina limites por categoria para controlar quanto pode gastar em cada área."}
              </div>
            </div>
            {!hasSuggestedIncome && (
              <div style={{ display:"flex", alignItems:"flex-start", gap:10, background:T.blueLight, border:`1px solid ${T.blue}22`, borderRadius:10, padding:"11px 13px" }}>
                <span style={{ fontSize:16, flexShrink:0 }}>💡</span>
                <div style={{ flex:1 }}>
                  <div style={{ ...G, fontSize:12, fontWeight:700, color:T.ink, marginBottom:2 }}>
                    {shouldUseRealData ? "Crie seu primeiro orçamento" : "Registre sua receita primeiro"}
                  </div>
                  <div style={{ ...G, fontSize:11, color:T.inkMid, lineHeight:1.55 }}>
                    {shouldUseRealData
                      ? "Selecione uma categoria e defina um limite mensal para começar a acompanhar seus gastos."
                      : "Com o valor da sua renda, sugerimos limites automáticos por categoria (regra 50/30/20)."}
                  </div>
                </div>
                {!shouldUseRealData && (
                  <button onClick={()=>onNav("recurring")} style={{ ...G, fontSize:11, fontWeight:700, color:T.blue, background:"none", border:"none", cursor:"pointer", flexShrink:0 }}>Ir →</button>
                )}
              </div>
            )}
            {sugs.length > 0 && (
              <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                {sugs.map(s=>(
                  <div key={s.id} style={{ display:"flex", alignItems:"center", gap:10, background:T.surface, border:`1px solid ${T.border}`, borderRadius:10, padding:"10px 13px" }}>
                    <CategoryLucideIcon iconKey={s.categoryIconKey} labelPt={s.nome} size={20} color={T.ink} />
                    <div style={{ flex:1 }}><div style={{ ...G, fontSize:12, fontWeight:700, color:T.ink }}>{s.nome}</div><div style={{ ...G, fontSize: 11, color:T.inkLight }}>{s.hint}</div></div>
                    <div style={{ ...G, ...NUM, fontSize:12, fontWeight:700, color:T.inkMid, marginRight:8 }}>{fmtRec(Math.round(recVal*s.pct))}</div>
                    <button onClick={()=>{ const f=CATS_ORC_INIT.find(c=>c.id===s.id); if(f) setMockCats(prev=>[...prev,{...f,gasto:0,limite:Math.round(recVal*s.pct)}]); }} style={{ ...G, background:T.ink, color:"#fff", border:"none", borderRadius:7, padding:"5px 12px", fontSize:11, fontWeight:700, cursor:"pointer" }}>Usar</button>
                  </div>
                ))}
              </div>
            )}
            <div style={{ display:"flex", gap:10 }}>
              {sugs.length > 0 && (
                <button onClick={()=>sugs.forEach(s=>{ const f=CATS_ORC_INIT.find(c=>c.id===s.id); if(f) setMockCats(prev=>prev.find(x=>x.id===s.id)?prev:[...prev,{...f,gasto:0,limite:Math.round(recVal*s.pct)}]); })} style={{ ...G, flex:2, padding:"11px", borderRadius:11, border:"none", background:T.ink, color:"#fff", fontSize:13, fontWeight:700, cursor:"pointer", display:"flex", justifyContent:"center" }}>✓ Aplicar todos</button>
              )}
              <button onClick={()=>setShowAdd(true)} style={{ ...G, flex:sugs.length>0?1:2, padding:"11px", borderRadius:11, border:`1px solid ${T.border}`, background:"none", color:T.inkMid, fontSize:13, fontWeight:600, cursor:"pointer" }}>{sugs.length>0?"Personalizar":"+ Criar primeiro orçamento"}</button>
            </div>
          </div>
        );
      })() : (
        <div style={{ display:"grid", gridTemplateColumns:isMobile?"1fr":"1fr 1fr", gap:12 }}>
          {cats.map((cat) => <CatCard key={cat.id} cat={cat} onEditBudget={openEditBudget} />)}
        </div>
      )}
      <Historico />
      {showAdd && (() => {
        const available = shouldUseRealData
          ? budgetsData.choices
          : CATS_ORC_INIT.filter(c => !cats.find(x => x.id === c.id));
        const selCat    = available.find(c => c.id === addSelId) || null;
        const limVal    = parseBudgetAmountInput(addLimStr, orgBase.currency);
        const canSave   = addSelId !== null && limVal > 0 && !baseLoading;
        const handleSave = async () => {
          if (!canSave) return;
          try {
            if (shouldUseRealData) {
              await budgetsData.createBudget(buildCreateBudgetPayload(addSelId, limVal));
            } else {
              setMockCats(prev => [...prev, { ...selCat, gasto:0, membros:[], envelopes:[], limite:limVal }]);
            }
            resetAddForm();
            setShowAdd(false);
          } catch {}
        };
        return (
          <div style={{ position:"fixed", inset:0, zIndex:400, overflow:"hidden",
            background:"rgba(0,0,0,0.4)",
            display:"flex",
            alignItems: isMobile ? "flex-end" : "center",
            justifyContent:"center",
            padding: isMobile ? 0 : 24 }}
            onClick={() => { if (!budgetsData.isSaving) { setShowAdd(false); resetAddForm(); } }}>
            <div role="dialog" aria-modal="true" aria-label="Novo orçamento" style={{ width:"100%", maxWidth: isMobile ? "100%" : 460,
              maxHeight: isMobile ? "min(88dvh, 720px)" : "min(90dvh, 640px)",
              display:"flex", flexDirection:"column", overflow:"hidden",
              background:T.surface,
              borderRadius: isMobile ? "18px 18px 0 0" : 18,
              padding: isMobile ? "20px 20px 32px" : "26px 26px 22px",
              // Celular: a folha encosta no pé da tela; o respiro soma a barra de início do aparelho.
              ...(isMobile ? { paddingBottom: `calc(32px + ${SAFE_BOTTOM})` } : null),
              boxShadow:"0 -4px 40px rgba(0,0,0,0.15)" }}
              onClick={e => e.stopPropagation()}>
              {isMobile && <div style={{ width:36, height:4, background:T.border, borderRadius:99, margin:"0 auto 18px" }}/>}
              <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:18 }}>
                <div style={{ ...G, fontSize:16, fontWeight:800, color:T.ink }}>Novo Orçamento</div>
                {!isMobile && (
                  <button onClick={() => { if (!budgetsData.isSaving) { setShowAdd(false); resetAddForm(); } }}
                    style={{ background:"none", border:"none", cursor:"pointer", color:T.inkLight, fontSize:22, lineHeight:1 }}>×</button>
                )}
              </div>
              <ClientAccountStrip isMobile={isMobile} style={{ width: "auto", margin: isMobile ? "-4px -20px 14px" : "-4px -26px 14px" }} />
              <div style={{ marginBottom:16, flex:1, minHeight:0, display:"flex", flexDirection:"column" }}>
                <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkLight, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:10, flexShrink:0 }}>
                  Selecione a categoria
                </div>
                {available.length === 0 ? (
                  <div style={{ ...G, fontSize:13, color:T.inkMid, padding:"14px 0", textAlign:"center", lineHeight:1.7 }}>
                    Todas as categorias já têm orçamento. Use <strong>Editar</strong> no card da categoria para ajustar o limite mensal.
                  </div>
                ) : (
                  <div style={{ flex:1, minHeight:0, maxHeight: isMobile ? 320 : 280, overflowY:"auto", overflowX:"hidden", WebkitOverflowScrolling:"touch", paddingRight:4 }}>
                    <div style={{
                      display:"grid",
                      gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : "repeat(3, minmax(0, 1fr))",
                      gap:8,
                    }}>
                      {available.map(c => (
                        <button key={c.id}
                          onClick={() => { setAddSelId(c.id); setAddTouched(false); setAddLimStr(shouldUseRealData ? suggestedLimitText(c.id) : String(c.limite || "")); }}
                          style={{ ...G, display:"flex", alignItems:"center", gap:9,
                            minWidth:0, maxWidth:"100%", boxSizing:"border-box",
                            padding:"11px 10px", borderRadius:11, textAlign:"left",
                            border:`1.5px solid ${addSelId===c.id ? T.ink : T.border}`,
                            background: addSelId===c.id ? T.ink : T.surface,
                            cursor:"pointer", transition:"all 0.12s" }}>
                          <CategoryLucideIcon iconKey={c.categoryIconKey} labelPt={c.nome} size={20} color={addSelId===c.id ? "#fff" : T.ink} />
                          <span style={{ ...G, fontSize:12, fontWeight:700, minWidth:0, flex:1,
                            overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap",
                            color: addSelId===c.id ? "#fff" : T.ink }}>{c.nome}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              {selCat && (
                <div style={{ marginBottom:20, flexShrink:0 }}>
                  <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkLight, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:8 }}>
                    Limite mensal — {selCat.nome}
                  </div>
                  <div style={{ position:"relative", display:"flex", alignItems:"center" }}>
                    <span style={{ ...G, position:"absolute", left:13, fontSize:14, fontWeight:700, color:T.inkLight, pointerEvents:"none" }}>{limitPrefix(baseCurrency)}</span>
                    <MoneyInput value={addLimStr} currency={orgBase.currency} onValueChange={text => { setAddTouched(true); setAddLimStr(text); }} onNormalize={setAddLimStr}
                      placeholder="0,00" autoFocus aria-label="Limite mensal"
                      style={{ ...G, ...NUM, width:"100%", padding:limitPadding(baseCurrency), fontSize:15,
                        color:T.ink, background:T.bg, border:`1.5px solid ${T.ink}`, borderRadius:10, outline:"none" }}
                      onKeyDown={e => { if (e.key==="Enter") void handleSave(); }}/>
                  </div>
                  {moneyInputStatus(addLimStr, orgBase.currency) === "invalid" ? <div role="alert" style={{ ...G, fontSize:11, color:T.red, marginTop:4 }}>Valor inválido</div> : null}
                  {(() => {
                    const avg = averageForTag(selCat.id);
                    const value = avg ? Number(avg.amount) : NaN;
                    if (!avg || !Number.isFinite(value) || value <= 0) return null;
                    return (
                      <div style={{ marginTop:8 }}>
                        <BudgetSuggestionPills
                          isMobile={isMobile}
                          suggestions={[{ key:"average", label:`Sua média: ${moneyRound(avg)}`, amount:value }]}
                          onPick={(amount) => { setAddTouched(true); setAddLimStr(amountText(amount, avg.currency)); }}
                        />
                      </div>
                    );
                  })()}
                </div>
              )}
              <div style={{ display:"flex", gap:10, marginTop: selCat ? 0 : 4, flexShrink:0 }}>
                <button onClick={() => { if (!budgetsData.isSaving) { setShowAdd(false); resetAddForm(); } }}
                  disabled={budgetsData.isSaving}
                  style={{ ...G, flex:1, padding:"11px", borderRadius:11, border:`1px solid ${T.border}`,
                    background:"none", color:T.inkMid, fontSize:13, fontWeight:600, cursor:budgetsData.isSaving?"not-allowed":"pointer", opacity:budgetsData.isSaving?0.5:1 }}>
                  Cancelar
                </button>
                {available.length > 0 && (
                  <button onClick={() => { void handleSave(); }} disabled={!canSave || budgetsData.isSaving}
                    style={{ ...G, flex:2, padding:"11px", borderRadius:11, border:"none",
                      background: canSave ? T.ink : T.inkFaint, color:"#fff",
                      fontSize:13, fontWeight:700, cursor: canSave ? "pointer" : "not-allowed",
                      opacity: canSave ? 1 : 0.5, transition:"all 0.15s" }}>
                    {budgetsData.isSaving ? "Criando..." : "Criar orçamento"}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
      {showEdit && editCat && (() => {
        const limVal = parseBudgetAmountInput(editLimStr, editCat.moeda ?? orgBase.currency);
        const canSaveEdit = limVal > 0 && !(editCat.moeda == null && baseLoading);
        const closeEdit = () => {
          if (!budgetsData.isSaving) {
            setShowEdit(false);
            resetEditForm();
          }
        };
        const handleEditSave = async () => {
          if (!canSaveEdit || !editCat) return;
          try {
            if (shouldUseRealData) {
              const bid = editCat.budgetId ?? editCat.id;
              await budgetsData.updateBudget(bid, { amount: limVal });
            } else {
              setMockCats((prev) =>
                prev.map((c) => (c.id === editCat.id ? { ...c, limite: limVal } : c)),
              );
            }
            setShowEdit(false);
            resetEditForm();
          } catch {
            /* erro exibido em budgetsData.error */
          }
        };
        return (
          <div style={{ position:"fixed", inset:0, zIndex:400, overflow:"hidden",
            background:"rgba(0,0,0,0.4)",
            display:"flex",
            alignItems: isMobile ? "flex-end" : "center",
            justifyContent:"center",
            padding: isMobile ? 0 : 24 }}
            onClick={closeEdit}>
            <div role="dialog" aria-modal="true" aria-label="Editar orçamento" style={{ width:"100%", maxWidth: isMobile ? "100%" : 460,
              maxHeight: isMobile ? "min(88dvh, 720px)" : "min(90dvh, 640px)",
              display:"flex", flexDirection:"column", overflow:"hidden",
              background:T.surface,
              borderRadius: isMobile ? "18px 18px 0 0" : 18,
              padding: isMobile ? "20px 20px 32px" : "26px 26px 22px",
              // Celular: a folha encosta no pé da tela; o respiro soma a barra de início do aparelho.
              ...(isMobile ? { paddingBottom: `calc(32px + ${SAFE_BOTTOM})` } : null),
              boxShadow:"0 -4px 40px rgba(0,0,0,0.15)" }}
              onClick={e => e.stopPropagation()}>
              {isMobile && <div style={{ width:36, height:4, background:T.border, borderRadius:99, margin:"0 auto 18px" }}/>}
              <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:18 }}>
                <div style={{ ...G, fontSize:16, fontWeight:800, color:T.ink }}>Editar orçamento</div>
                {!isMobile && (
                  <button type="button" onClick={closeEdit}
                    style={{ background:"none", border:"none", cursor:"pointer", color:T.inkLight, fontSize:22, lineHeight:1 }}>×</button>
                )}
              </div>
              <ClientAccountStrip isMobile={isMobile} style={{ width: "auto", margin: isMobile ? "-4px -20px 14px" : "-4px -26px 14px" }} />
              <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:16, padding:"12px 14px", background:T.bg, border:`1px solid ${T.border}`, borderRadius:12 }}>
                <div style={{ width:40, height:40, borderRadius:10, background:T.greenLight, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
                  <CategoryLucideIcon iconKey={editCat.categoryIconKey} labelPt={editCat.nome} size={22} color={T.ink} />
                </div>
                <div style={{ minWidth:0 }}>
                  <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkLight, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:4 }}>Categoria</div>
                  <div style={{ ...G, fontSize:14, fontWeight:700, color:T.ink, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{editCat.nome}</div>
                  <div style={{ ...G, fontSize:11, color:T.inkMid, marginTop:4 }}>{shouldUseRealData ? `Gasto até hoje ${fmtBRL(editCat.gasto, editCat.moeda ?? baseCurrency)}` : "Ajuste o limite neste cenário demo."}</div>
                </div>
              </div>
              <div style={{ marginBottom:20, flexShrink:0 }}>
                <div style={{ ...G, fontSize: 11, fontWeight:700, color:T.inkLight, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:8 }}>
                  Limite mensal
                </div>
                <div style={{ position:"relative", display:"flex", alignItems:"center" }}>
                  <span style={{ ...G, position:"absolute", left:13, fontSize:14, fontWeight:700, color:T.inkLight, pointerEvents:"none" }}>{limitPrefix(editCat.moeda ?? baseCurrency)}</span>
                  <MoneyInput value={editLimStr} currency={editCat.moeda ?? orgBase.currency} onValueChange={setEditLimStr}
                    placeholder="0,00" autoFocus aria-label="Limite mensal"
                    style={{ ...G, ...NUM, width:"100%", padding:limitPadding(editCat.moeda ?? baseCurrency), fontSize:15,
                      color:T.ink, background:T.bg, border:`1.5px solid ${T.ink}`, borderRadius:10, outline:"none" }}
                    onKeyDown={e => { if (e.key === "Enter") void handleEditSave(); }}/>
                </div>
                {moneyInputStatus(editLimStr, editCat.moeda ?? orgBase.currency) === "invalid" ? <div role="alert" style={{ ...G, fontSize:11, color:T.red, marginTop:4 }}>Valor inválido</div> : null}
              </div>
              <div style={{ display:"flex", gap:10, flexShrink:0 }}>
                <button type="button" onClick={closeEdit}
                  disabled={budgetsData.isSaving}
                  style={{ ...G, flex:1, padding:"11px", borderRadius:11, border:`1px solid ${T.border}`,
                    background:"none", color:T.inkMid, fontSize:13, fontWeight:600,
                    cursor: budgetsData.isSaving ? "not-allowed" : "pointer", opacity: budgetsData.isSaving ? 0.5 : 1 }}>
                  Cancelar
                </button>
                <button type="button" onClick={() => { void handleEditSave(); }}
                  disabled={!canSaveEdit || budgetsData.isSaving}
                  style={{ ...G, flex:2, padding:"11px", borderRadius:11, border:"none",
                    background: canSaveEdit ? T.ink : T.inkFaint, color:"#fff",
                    fontSize:13, fontWeight:700, cursor: canSaveEdit ? "pointer" : "not-allowed",
                    opacity: canSaveEdit ? 1 : 0.5, transition:"all 0.15s" }}>
                  {budgetsData.isSaving ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
