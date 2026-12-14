import React, { useEffect, useMemo, useState } from "react";
import { Card } from "../../components/primitives";
import { SkelBlock, SkelPhase, SkelText } from "../../components/Skeleton.jsx";
import { SideDrawer } from "../../components/SideDrawer";
import { BottomSheet } from "../../components/BottomSheet";
import { fmtAbs as fmtAbsIn } from "../../formatters.js";
import { ConversionReceipt } from "./MoneyBits.jsx";
import { fmtTotals } from "../consultant/consultantCurrency.js";
import { CardEmptyWithCta } from "../shellExtras.jsx";
import { T } from "../../tokens";
import { G, MONEY } from "../../typography";
import { isCurrentCalendarMonth, useCategoryBudgetsState } from "./useCategoryBudgets.js";
import { SectionError } from "./SectionError.jsx";
import { readShape, writeShape } from "./dashboardShape.js";
import { useSkeletonGate } from "./useSkeletonGate.js";
import { useSectionHeight } from "./useSectionHeight.jsx";
import { touchHeight } from "./touchTarget.js";
import { isPlainClick, transactionsHref, transactionsNavForRange } from "./overviewAlertsView.js";

const MUTED = "#646E7C";

/** Quantas categorias o card mostra; o resto fica em "Detalhes". */
const CARD_ROWS = 5;

/** Folga do alvo da linha-link (hover e toque): a margem negativa devolve o espaço. */
const HIT_Y = 6;
const HIT_X = 8;

const DETAILS_SUBTITLE = "Toque numa categoria para ver os lançamentos";

/** Soma das categorias com número, ou `null` se alguma não tem (ausência nunca vira zero) ou as moedas diferem. */
function sumCategories(categories) {
  const currencies = new Set();
  let sum = 0;
  for (const c of categories) {
    if (c.value == null) return null;
    currencies.add(c.currency ?? "");
    sum += c.value;
  }
  if (currencies.size > 1) return null;
  return { value: sum, currency: categories[0]?.currency ?? null };
}

/**
 * Sem total convertido (alguma categoria sem número honesto), o total do período por moeda: a soma de
 * cada moeda em todas as categorias, sem converter. `null` se alguma categoria não sabe suas partes.
 */
function sumByCurrency(categories) {
  const totals = new Map();
  for (const c of categories) {
    if (!c.parts?.length) return null;
    for (const { currency, amount } of c.parts) {
      if (currency == null || typeof amount !== "number") return null;
      totals.set(currency, (totals.get(currency) ?? 0) + amount);
    }
  }
  return [...totals.entries()].map(([currency, amount]) => ({ currency, amount: Math.round(amount * 100) / 100 }));
}

function isSingleCalendarMonth(range) {
  if (!range?.start || !range?.end) return false;
  return range.start.slice(0, 7) === range.end.slice(0, 7) && range.start.endsWith("-01");
}

/** Mesma linha da categoria (nome, valor, barra de 8 px), cinza. */
function CategoryRowSkeleton() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ ...G, display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14 }}>
        <span><SkelText sample="Alimentação" /></span>
        <span style={{ ...MONEY, textAlign: "right" }}><SkelText sample="000,00 de 000,00" /></span>
      </div>
      <SkelBlock height={8} radius={999} />
    </div>
  );
}

function CategoryRow({ c, share, limit, fmtRowAbs, range, periodPhrase, isMobile, onOpen }) {
  const pct = share != null ? Math.round(share * 100) : null;
  // Limite só para linha com número, na mesma moeda do orçamento.
  const showLimit = Boolean(limit) && c.value != null && (c.currency == null || limit.currency == null || c.currency === limit.currency);
  const valueText = c.value == null && c.byCurrency ? fmtTotals(c.byCurrency, fmtRowAbs) : fmtRowAbs(c.value, c.currency);
  const shareText = showLimit ? `de ${fmtRowAbs(limit.amount, limit.currency ?? c.currency)}` : pct != null ? `${pct}%` : null;
  const linkOpts = c.tagId && onOpen ? transactionsNavForRange(range, c.tagId) : null;
  const content = (
    <>
      <div style={{ ...G, display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14, color: T.ink }}>
        <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span>
        {" "}
        <span style={{ ...MONEY, textAlign: "right", whiteSpace: "nowrap", flex: "none" }}>
          <b style={{ fontWeight: 700 }}>
            {valueText}
          </b>
          {showLimit ? (
            <span style={{ color: MUTED }}> de {fmtRowAbs(limit.amount, limit.currency ?? c.currency)}</span>
          ) : (
            pct != null && <span style={{ color: MUTED }}> · {pct}%</span>
          )}
        </span>
      </div>
      <div style={{ height: 8, borderRadius: 999, background: T.grayLight }}>
        {share != null && (
          <div data-testid="where-bar" style={{ width: `${Math.max(share * 100, 2)}%`, height: 8, borderRadius: 999, background: c.color }} />
        )}
      </div>
    </>
  );
  if (!linkOpts) {
    return <div data-testid="where-row" style={{ display: "flex", flexDirection: "column", gap: 6 }}>{content}</div>;
  }
  // A caixa cresce 6 px por lado (hover e alvo de toque) e a margem negativa devolve o espaço: a medida visual não muda.
  return (
    <a
      data-testid="where-row"
      className="fincla-press"
      href={transactionsHref(linkOpts)}
      aria-label={`${[c.name, valueText, shareText].filter(Boolean).join(", ")}${periodPhrase ? ` — ver lançamentos em ${periodPhrase}` : " — ver lançamentos"}`}
      onClick={(ev) => {
        if (!isPlainClick(ev)) return;
        ev.preventDefault();
        onOpen(linkOpts);
      }}
      style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 6, boxSizing: "border-box", padding: `${HIT_Y}px ${HIT_X}px`, margin: `-${HIT_Y}px -${HIT_X}px`, color: "inherit", textDecoration: "none", cursor: "pointer", ...(isMobile ? { minHeight: 44 } : null) }}
    >
      {content}
    </a>
  );
}

/** Seção "para onde foi": gastos por categoria, com valor, fatia do período e limite quando há orçamento. */
export function WhereItWentSection({ vm }) {
  const { fmtRowAbs, categoryData, labelRange, appliedRange: selectedRange, organizationId, apiDataEnabled, isMobile, onNewTx, refetch } = vm;
  const appliedRange = labelRange ?? selectedRange;
  const [detailsOpen, setDetailsOpen] = useState(false);
  const currentMonth = isCurrentCalendarMonth(appliedRange, vm.todayYmd);
  const { limits, loaded: limitsLoaded } = useCategoryBudgetsState({ organizationId, enabled: Boolean(apiDataEnabled) && currentMonth, today: vm.todayYmd, token: vm.transactionsRefreshToken });
  // Só sai do esqueleto com os limites na mão (ou quando não se aplicam): "de R$ 500,00" não entra depois.
  const baseStatus = vm.sections?.where ?? "ready";
  const status = baseStatus === "ready" && currentMonth && apiDataEnabled && !limitsLoaded ? "loading" : baseStatus;
  const phase = useSkeletonGate(status === "loading", "where");
  const skeleton = status === "loading" || phase === "blank" || phase === "skeleton";
  const { sentinel, minHeight } = useSectionHeight(vm.shapeOrgId ?? organizationId, `where${isMobile ? "-m" : ""}`, { skeleton, hidden: phase === "blank" });
  const shapeRows = useMemo(() => readShape(vm.shapeOrgId ?? organizationId).whereRows, [vm.shapeOrgId, organizationId]);  const visibleCount = Math.min(categoryData.length, CARD_ROWS);
  useEffect(() => {
    if (organizationId && !skeleton && status === "ready") writeShape(organizationId, { whereRows: visibleCount });
  }, [organizationId, skeleton, status, visibleCount]);
  const total = useMemo(() => sumCategories(categoryData), [categoryData]);
  const shareOf = (c) => (total && total.value > 0 && c.value != null ? c.value / total.value : null);
  const limitOf = (c) => (currentMonth && c.tagId ? limits.get(String(c.tagId)) ?? null : null);
  // O link leva o período que a tela mostra (o intervalo dos dados exibidos), nunca o "hoje".
  const periodPhrase = (vm.kpiPeriodPhrase ?? vm.periodBadge ?? "").toLowerCase();
  const openCategory = (opts, closeDetails) => {
    vm.onNav?.("transactions", opts);
    if (closeDetails) setDetailsOpen(false);
  };
  const renderRows = (list, closeDetails = false) =>
    list.map((c) => (
      <CategoryRow
        key={c.tagId || c.name}
        c={c}
        share={shareOf(c)}
        limit={limitOf(c)}
        fmtRowAbs={fmtRowAbs}
        range={appliedRange}
        periodPhrase={periodPhrase}
        isMobile={isMobile}
        onOpen={(opts) => openCategory(opts, closeDetails)}
      />
    ));
  const Details = isMobile ? BottomSheet : SideDrawer;
  // Mesmo padrão da gaveta de Avisos: cartão de 460 px no computador, folha "native" no celular.
  const detailsProps = isMobile
    ? { testIdPrefix: "where-details", trapFocus: true, panel: true, native: true, subtitle: DETAILS_SUBTITLE }
    : { testId: "where-details", width: 460, appearance: "panel", subtitle: DETAILS_SUBTITLE };

  const whenLabel = isSingleCalendarMonth(appliedRange) ? "no mês" : "no período";
  // Sem total único: as moedas lado a lado, nunca a soma só da base nem um zero.
  const totalsByCurrency = useMemo(() => (total ? null : sumByCurrency(categoryData)), [total, categoryData]);
  const totalLabel = total
    ? `${fmtRowAbs(total.value, total.currency)} ${whenLabel}`
    : totalsByCurrency?.length > 1
      ? `${fmtTotals(totalsByCurrency, (v, currency) => fmtAbsIn(v, currency))} ${whenLabel}`
      : null;
  // Qualquer linha que soma moedas pela cotação só aparece com o recibo dela.
  const receipt = categoryData.some((c) => c.converted) ? vm.categoriesReceipt : null;
  const visible = categoryData.slice(0, CARD_ROWS);

  return (
    <Card
      data-testid={skeleton ? "where-it-went-skeleton" : "where-it-went"}
      aria-busy={skeleton ? "true" : undefined}
      style={{ padding: isMobile ? "16px 18px" : "20px 22px", display: "flex", flexDirection: "column", gap: isMobile ? 12 : 14, borderRadius: 16, boxShadow: "none", minWidth: 0, minHeight: skeleton ? minHeight : undefined }}
    >
      {sentinel}
      <div data-testid="where-header" style={{ ...G, display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: "4px 12px" }}>
        <h2 style={{ margin: 0, fontSize: isMobile ? 15 : 16, fontWeight: 600, color: T.ink, whiteSpace: "nowrap" }}>Para onde foi</h2>
        <span style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
          {skeleton && (
            <SkelPhase.Provider value={phase}><span style={{ ...MONEY, fontSize: 13, whiteSpace: "nowrap" }}><SkelText sample="0.000,00 no mês" /></span></SkelPhase.Provider>
          )}
          {!skeleton && totalLabel && (
            <span data-testid="where-total" style={{ ...MONEY, fontSize: 13, color: "#4B5563", whiteSpace: "nowrap" }}>{totalLabel}</span>
          )}
          {!skeleton && categoryData.length > 0 && (
            <button
              type="button"
              onClick={() => setDetailsOpen(true)}
              style={{ ...G, background: "none", border: "none", padding: 0, fontSize: 13, fontWeight: 600, color: T.blue, cursor: "pointer", ...(isMobile ? touchHeight(17) : null) }}
            >
              Detalhes
            </button>
          )}
        </span>
      </div>
      {skeleton ? (
        <SkelPhase.Provider value={phase}>
          {Array.from({ length: Math.max(1, shapeRows) }, (_, i) => <CategoryRowSkeleton key={i} />)}
        </SkelPhase.Provider>
      ) : status === "error" ? (
        <SectionError text="Não foi possível carregar os gastos por categoria." onRetry={vm.retry?.where ?? refetch} minHeight={shapeRows * 40} />
      ) : categoryData.length === 0 ? (
        <CardEmptyWithCta
          icon="📭"
          title="Nenhuma despesa categorizada"
          sub="Assim que você registrar gastos com categoria, elas aparecem aqui."
          primaryLabel="+ Registrar primeiro gasto"
          onPrimary={onNewTx}
          primaryVariant="redLight"
        />
      ) : (
        <div className={phase === "enter" ? "fincla-data-in" : undefined} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {renderRows(visible)}
        </div>
      )}
      <ConversionReceipt testId="where-receipt" text={receipt} />
      {detailsOpen && (
        <Details title="Para onde foi" onClose={() => setDetailsOpen(false)} {...detailsProps}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {totalLabel && (
              <div data-testid="where-details-total" style={{ ...MONEY, fontSize: 13, color: "#4B5563" }}>{totalLabel}</div>
            )}
            {renderRows(categoryData, true)}
            <ConversionReceipt testId="where-details-receipt" text={receipt} />
          </div>
        </Details>
      )}
    </Card>
  );
}
