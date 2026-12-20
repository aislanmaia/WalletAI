import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Card } from "../../components/primitives";
import { SkelPhase, SkelText } from "../../components/Skeleton.jsx";
import { fmtAbs as fmtAbsIn, fmtSgn as fmtSgnIn } from "../../formatters.js";
import { UNKNOWN_MONEY } from "../../money/useBaseCurrencyMoney.js";
import { GoalReserveBreakdown } from "../goals/GoalReserveBreakdown.jsx";
import { SPACE, T, cardGradient } from "../../tokens";
import { G, MONEY, TYPE } from "../../typography";
import { VERDICT_LABEL } from "./overviewRules.js";
import { closedBalanceCaptionDate } from "./closedPeriod.js";
import { wholeText } from "./wholeMoney.js";
import { BALANCE_TONES, RHYTHM_COLORS } from "./overviewTones.js";
import { AlertsBlock } from "./AlertsCard.jsx";
import { actionLineId } from "./overviewAlertsView.js";
import { StatementAction } from "./OverviewHeader.jsx";
import { ConversionReceipt, SideBySide } from "./MoneyBits.jsx";
import { useOverviewAction } from "./useOverviewAction.js";
import { readHeight, readShape, widthBucket, writeHeight, writeShape } from "./dashboardShape.js";
import { SectionError } from "./SectionError.jsx";
import { useSectionHeight } from "./useSectionHeight.jsx";
import { useSkeletonGate } from "./useSkeletonGate.js";
import { touchBox } from "./touchTarget.js";
import { moneyWidthEm } from "./moneyWidth.js";
import { useHeadStyle } from "./HeadStyle.jsx";

export { moneyWidthEm };

/** Fase de uma parte do card: o esqueleto fica até o dado chegar (e ao menos 300 ms depois de visível). */
function useLoadingPhase(vm, key) {
  const status = vm.sections?.[key] ?? "ready";
  const phase = useSkeletonGate(status === "loading", `main-${key}`);
  const skeleton = status === "loading" || phase === "blank" || phase === "skeleton";
  return { skeleton, phase, enter: phase === "enter", error: status === "error" && !skeleton };
}

const LABEL_MOBILE_SIZE = 11;
const LABEL = { ...G, fontSize: 12, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: T.inkLight };

/** Saldo com o sinal visível quando negativo (`fmtAbs` esconderia o menos). */
const signed = (amount, currency) => (amount < 0 ? fmtSgnIn(amount, currency) : fmtAbsIn(amount, currency));

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Etiqueta do veredito (Bom / Atenção / Urgente). Veredito neutro não tem etiqueta. Período encerrado (`closedLabel`): "Mês encerrado" / "Período encerrado". */
function VerdictChip({ verdict, tone, skeleton = false, closedLabel = null }) {
  if (skeleton) {
    return (
      <SkelText sample={"\u25CF Atenção"} style={{ ...G, display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 999, fontSize: 12, fontWeight: 700 }} />
    );
  }
  const label = closedLabel ?? VERDICT_LABEL[verdict];
  if (!label) return null;
  const colors = BALANCE_TONES[tone];
  return (
    <span
      data-testid="overview-verdict"
      style={{ ...G, display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 999, background: colors.chipBg, color: colors.chipFg, fontSize: 12, fontWeight: 700 }}
    >
      <span aria-hidden style={{ width: 7, height: 7, borderRadius: "50%", background: colors.dot }} />
      {label}
    </span>
  );
}

/** O "?" da barra: explica a marca de hoje. Abre ao passar o mouse, focar ou tocar. */
function IncomeTip({ text, size = 20, touch = false, label = "O que é a marca na barra", tipId = "overview-income-tip" }) {
  const [open, setOpen] = useState(false);
  return (
    <span style={{ position: "relative", display: "inline-flex" }}>
      <button
        type="button"
        aria-label={label}
        aria-describedby={open ? tipId : undefined}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        // No toque o "passar o mouse" que o navegador emula antes do clique abriria e o clique fecharia: só o toque (clique) alterna.
        onMouseEnter={touch ? undefined : () => setOpen(true)}
        onMouseLeave={touch ? undefined : () => setOpen(false)}
        onFocus={touch ? undefined : () => setOpen(true)}
        onBlur={() => setOpen(false)}
        style={{ ...G, width: size, height: size, padding: 0, border: `1px solid ${T.borderHov}`, borderRadius: "50%", background: "none", color: T.inkLight, fontSize: 11, fontWeight: 700, cursor: "help", ...(touch ? { position: "relative", ...touchBox(size), border: "none" } : null) }}
      >
        {/* tokens-ok: círculo do "?" (24 px da prancha) desenhado dentro da caixa de toque de 44 px */}
        {touch ? <span aria-hidden="true" style={{ position: "absolute", left: "50%", top: "50%", width: size, height: size, marginLeft: -size / 2, marginTop: -size / 2, boxSizing: "border-box", border: `1px solid ${T.borderHov}`, borderRadius: "50%", display: "grid", placeItems: "center" }}>?</span> : "?"}
      </button>
      {open ? (
        <span
          id={tipId}
          role="tooltip"
          style={{ ...G, position: "absolute", ...(touch ? { right: 0 } : { left: "50%", transform: "translateX(-50%)" }), bottom: touch ? 40 : 28, width: 260, padding: "10px 12px", borderRadius: 10, background: T.ink, color: T.darkText, fontSize: 12, lineHeight: 1.5, boxShadow: T.lg, zIndex: 5 }}
        >
          {text}
        </span>
      ) : null}
    </span>
  );
}

const BALANCE_CSS = ".vg-balance-row{font-size:var(--vg-balance-px)}@supports (container-type:inline-size){.vg-balance-row{font-size:var(--vg-balance-fit)}}";

/** Saldo total: um número, ou um saldo por moeda (nunca uma soma entre moedas). */
function BalanceTotal({ vm, skeleton = false }) {
  useHeadStyle("vg-balance", BALANCE_CSS);
  const { accountBalances, isMobile } = vm;
  const list = accountBalances.list;
  const size = isMobile ? "40px" : "52px";
  if (skeleton) {
    return (
      <div style={{ ...MONEY, fontWeight: 600, fontSize: size, lineHeight: 1, letterSpacing: "-0.03em" }}>
        <SkelText sample="00.000,00" />
      </div>
    );
  }
  if (!list || list.length === 0) {
    return <div style={{ ...MONEY, fontWeight: 600, fontSize: size, lineHeight: 1, letterSpacing: "-0.03em", color: T.ink }}>{UNKNOWN_MONEY}</div>;
  }
  const rowSizePx = list.length > 1 ? (isMobile ? 28.8 : 33.6) : isMobile ? 40 : 52;
  // Celular e computador: o número encolhe (até 20 px) só o que o maior valor pede, em vez de quebrar "R$" ou vazar do card.
  // cqw = largura do contêiner abaixo; moneyWidthEm estima a largura sem medir o DOM.
  const widestEm = Math.max(...list.map(({ currency, amount }) => moneyWidthEm(signed(amount, currency))));
  const balanceFit = `clamp(20px, calc(100cqw / ${widestEm.toFixed(3)}), ${rowSizePx}px)`;
  return (
    <div data-testid="overview-balance-fit" style={{ display: "flex", flexDirection: "column", gap: 4, containerType: "inline-size", "--vg-balance-px": `${rowSizePx}px`, "--vg-balance-fit": balanceFit }}>
      {list.map(({ currency, amount }) => (
        <div
          key={currency}
          data-testid={`overview-balance-${currency}`}
          className="vg-balance-row"
          // tokens-ok: valor herói, line-height 1 da prancha (52 / 40 px); não há papel em TYPE
          style={{ ...MONEY, fontWeight: 600, lineHeight: 1, letterSpacing: "-0.03em", color: amount < 0 ? T.red : T.ink }}
        >
          {signed(amount, currency)}
        </div>
      ))}
    </div>
  );
}

/** Dinheiro redondo ("R$ 7.748"), com o sinal só quando negativo. */
const wholeSigned = (amount, currency) => wholeText((v) => signed(v, currency), amount);

/** "Projeção após pagar o cartão: R$ 7.748" logo abaixo do Saldo total, com o "?" que explica de onde vem. */
function ProjectionLine({ projection, isMobile, placeholder = false }) {
  const { amount, payTotal, currency } = projection ?? { amount: 0, payTotal: 0, currency: "BRL" };
  if (placeholder) {
    // Mesma caixa da linha de verdade (texto e "?"), invisível: nada sobe nem desce quando as faturas chegam.
    return (
      <div data-testid="overview-card-projection-placeholder" aria-hidden="true" style={{ ...G, ...(isMobile ? TYPE.support : TYPE.rowText), display: "flex", alignItems: "center", gap: SPACE[6], flexWrap: "wrap", visibility: "hidden" }}>
        <span>Projeção após pagar o cartão: <b style={MONEY}>R$ 0</b></span>
        {/* tokens-ok: espaço do "?" (24 px no celular, 20 no computador), o mesmo do IncomeTip */}
        <span style={{ width: isMobile ? 24 : 20, height: isMobile ? 24 : 20 }} />
      </div>
    );
  }
  const tip = `O saldo é o dinheiro que está nas suas contas agora. A projeção desconta as compras no cartão que ainda vão sair da conta quando a fatura for paga (${wholeSigned(payTotal, currency)}).`;
  return (
    <div data-testid="overview-card-projection" style={{ ...G, ...(isMobile ? TYPE.support : TYPE.rowText), display: "flex", alignItems: "center", gap: SPACE[6], flexWrap: "wrap", color: T.inkMid }}>
      <span>Projeção após pagar o cartão: <b data-testid="overview-card-projection-value" style={{ ...MONEY, whiteSpace: "nowrap", color: amount < 0 ? T.red : T.ink }}>{wholeSigned(amount, currency)}</b></span>
      <IncomeTip text={tip} size={isMobile ? 24 : 20} touch={isMobile} label="O que é a projeção após pagar o cartão" tipId="overview-projection-tip" />
    </div>
  );
}

/** Paleta do quadradinho de cada conta (a API ainda não guarda cor da conta): a cor sai do id, estável. */
const ACCOUNT_SWATCHES = [T.purple, T.blue, T.green, T.amber, T.blueBar, T.purpleBar];
const swatchFor = (id) => {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return ACCOUNT_SWATCHES[h % ACCOUNT_SWATCHES.length];
};

function AccountRow({ account, last, skeleton = false }) {
  if (skeleton) {
    return (
      <li style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: `1px solid ${T.grayLight}`, borderBottom: last ? `1px solid ${T.grayLight}` : undefined }}>
        <span aria-hidden style={{ flex: "0 0 8px", width: 8, height: 8 }} />
        <span style={{ ...G, flex: 1, minWidth: 0, fontSize: 14 }}><SkelText sample="Conta corrente · Banco" /></span>
        <span style={{ ...MONEY, fontSize: 14, fontWeight: 600 }}><SkelText sample="0.000,00" /></span>
      </li>
    );
  }
  const negative = typeof account.balance === "number" && account.balance < 0;
  return (
    <li
      data-testid="overview-account-row"
      style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: `1px solid ${T.grayLight}`, borderBottom: last ? `1px solid ${T.grayLight}` : undefined }}
    >
      <span data-testid="overview-account-swatch" aria-hidden style={{ flex: "0 0 8px", width: 8, height: 8, borderRadius: 2, background: swatchFor(account.id) }} />
      <span style={{ ...G, flex: 1, minWidth: 0, fontSize: 14, color: T.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {account.name}
        {account.institution ? <span style={{ color: T.inkGhost }}> · {account.institution}</span> : null}
      </span>
      <span style={{ ...MONEY, fontSize: 14, fontWeight: 600, color: negative ? T.red : T.ink }}>
        {typeof account.balance === "number" ? signed(account.balance, account.currency) : UNKNOWN_MONEY}
      </span>
    </li>
  );
}

/** "Soma de N contas" e a lista das contas que entram no total. */
function AccountsList({ vm, skeleton = false }) {
  const { accountBalances } = vm;
  const shapeRows = useMemo(() => readShape(vm.shapeOrgId ?? vm.organizationId).accounts, [vm.shapeOrgId, vm.organizationId]);
  if (skeleton) {
    return (
      <>
        <div style={{ ...G, fontSize: 13 }}><SkelText sample="Soma de 2 contas" /></div>
        {shapeRows > 0 ? (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, maxWidth: 380 }}>
            {Array.from({ length: shapeRows }, (_, i) => <AccountRow key={i} skeleton last={i === shapeRows - 1} />)}
          </ul>
        ) : null}
      </>
    );
  }
  const { count, rows, list } = accountBalances;
  const currencies = list?.length ?? 0;
  let caption = null;
  if (count > 0) {
    const sum = currencies > 1 ? `${plural(count, "conta", "contas")} em ${currencies} moedas` : `Soma de ${plural(count, "conta", "contas")}`;
    // Período encerrado: a data do saldo vem logo abaixo do número ("em 31/10, último dia do período · soma de 2 contas").
    caption = vm.closedBalanceDate
      ? `em ${closedBalanceCaptionDate(vm.closedBalanceDate, vm.todayYmd)}, último dia do período · ${sum.charAt(0).toLowerCase()}${sum.slice(1)}`
      : sum;
  }
  return (
    <>
      {caption ? <div data-testid="overview-accounts-caption" style={{ ...G, fontSize: 13, color: T.inkLight }}>{caption}</div> : null}
      {rows.length > 0 ? (
        <ul data-testid="overview-accounts" style={{ listStyle: "none", margin: 0, padding: 0, maxWidth: 380 }}>
          {rows.map((a, i) => <AccountRow key={a.id} account={a} last={i === rows.length - 1} />)}
        </ul>
      ) : null}
    </>
  );
}

/**
 * "O período começou com saldo de …": o saldo REAL no dia anterior ao início (`openingBalance`,
 * `GET /balances/summary?at_date=`), no mesmo critério do Saldo total. Só com uma moeda que é a
 * base (o resumo vem na base), totais conhecidos e período que inclui hoje. Enquanto o saldo da
 * nova data não chega, a linha não aparece (nunca mostra o número do período anterior). Num período
 * encerrado ela fecha com "e terminou com" o saldo do último dia (o Saldo total do card).
 */
/** A linha aparece? (o mesmo critério para desenhá-la e para guardar, no formato, que ela existe) */
function openingVisible(vm) {
  const { accountBalances, totalsKnown, periodHasToday, periodClosed, isPeriodWithoutActivity, openingBalance, baseCode } = vm;
  const list = accountBalances.list;
  if (!(periodHasToday || periodClosed) || !totalsKnown || isPeriodWithoutActivity || vm.sections?.stats === "loading") return false;
  if (openingBalance?.status !== "ready" || typeof openingBalance.amount !== "number") return false;
  return Boolean(list && list.length === 1 && baseCode && list[0].currency === baseCode);
}

function OpeningBalance({ vm, skeleton = false }) {
  const { openingBalance, baseCode, periodClosed, accountBalances } = vm;
  const list = accountBalances.list;
  if (skeleton) {
    return (
      <div style={{ ...G, fontSize: 13 }}><SkelText sample="O período começou com saldo de 0.000,00" /></div>
    );
  }
  if (!openingVisible(vm)) return null;
  const opening = openingBalance.amount;
  return (
    <div
      data-testid="overview-opening-balance"
      data-stale={openingBalance.stale ? "true" : undefined}
      style={{ ...G, fontSize: 13, color: T.inkLight, opacity: openingBalance.stale ? 0.5 : 1, transition: "opacity 0.2s" }}
    >
      {vm.cardProjection && !periodClosed ? (
        <>
          O período começou com <b style={{ whiteSpace: "nowrap", color: opening < 0 ? T.red : T.ink }}>{wholeSigned(opening, baseCode)}</b>
          {" · "}resultado <b data-testid="overview-opening-result" style={{ whiteSpace: "nowrap", color: vm.balance < 0 ? T.red : T.ink }}>{wholeText((v) => (v === 0 ? fmtAbsIn(0, baseCode) : fmtSgnIn(v, baseCode)), vm.balance)}</b>
          {" · "}projeção <b data-testid="overview-opening-projection" style={{ whiteSpace: "nowrap", color: vm.cardProjection.amount < 0 ? T.red : T.ink }}>{wholeSigned(vm.cardProjection.amount, baseCode)}</b>
        </>
      ) : <>O período começou com saldo de <b style={{ whiteSpace: "nowrap", color: opening < 0 ? T.red : T.ink }}>{signed(opening, baseCode)}</b></>}
      {periodClosed ? <> e terminou com <b style={{ whiteSpace: "nowrap", color: list[0].amount < 0 ? T.red : T.ink }}>{signed(list[0].amount, baseCode)}</b></> : null}
    </div>
  );
}

const STATS_GAP = 12;
const STATS_FONT_MIN = 13;

/**
 * Entrou · Saiu · Resultado: três colunas iguais (a prancha), com UM tamanho de fonte para os três que
 * encolhe só o que o maior valor pede (do tamanho de sempre, 16 px no celular e 22 no computador, até 13 px).
 * Se nem 13 px cabe, vira três linhas (rótulo à esquerda, valor à direita). Tudo em CSS (container query):
 * a largura do card não é lida em JS.
 */
const statsStacked = (sc, stackedFont) => `
  .${sc}.vg-stats-grid{grid-template-columns:minmax(0,1fr)!important;row-gap:8px!important}
  .${sc} .vg-stat{flex-direction:row!important;align-items:baseline!important;justify-content:space-between!important;gap:${STATS_GAP}px!important}
  .${sc} .vg-stat-value{font-size:${stackedFont}px;text-align:right}`;
// Sem container queries (iOS Safari < 16, Chrome < 105) o clamp com cqw seria inválido: o tamanho fixo vem
// primeiro e só o navegador que entende o contêiner troca pelo ajustado; os demais ficam em linhas.
// `sc` é a classe da grade: cada limite de empilhamento tem a sua, para duas grades não herdarem o limite uma da outra.
const statsCss = (sc, stackBelowPx, fontMax, stackedFont) => `
.${sc} .vg-stat-value{font-size:${fontMax}px}
@supports (container-type:inline-size){.${sc} .vg-stat-value{font-size:var(--vg-stat-fit,${fontMax}px)}}
@supports not (container-type:inline-size){${statsStacked(sc, stackedFont)}}
@container vg-stats (max-width:${stackBelowPx}px){${statsStacked(sc, stackedFont)}}`;

/** Entrou · Saiu · Resultado do período — a única vez que aparecem na tela. */
export function PeriodStats({ vm, skeleton = false, enter = false }) {
  const { isMobile, fmtAbs, fmtSgn, inc, exp, balance, totalsKnown, periodHasToday, periodInOneMonth, statementMonth, kpiPeriodPhrase, isPeriodWithoutActivity } = vm;
  // Sem cotação o total não existe: cada moeda é escrita ao lado da outra, nunca zero nem só a base.
  const split = !totalsKnown ? vm.periodMoney?.split ?? null : null;
  const monthLabel = `${statementMonth.charAt(0).toUpperCase()}${statementMonth.slice(1)}`;
  const heading = vm.periodClosed && vm.closedName && vm.labelClosed ? vm.closedName : periodHasToday && periodInOneMonth ? `${monthLabel} até hoje` : kpiPeriodPhrase;
  const resultLabel = isMobile ? "Resultado" : periodInOneMonth ? "Resultado do mês" : "Resultado do período";
  const SKEL_VALUE = <SkelText sample="0.000,00" />;
  const incText = totalsKnown ? fmtAbs(inc) : UNKNOWN_MONEY;
  const expText = totalsKnown ? fmtAbs(exp) : UNKNOWN_MONEY;
  const resText = !totalsKnown ? UNKNOWN_MONEY : balance === 0 ? fmtAbs(0) : fmtSgn(balance);
  // Duas moedas lado a lado: no celular vão direto para linhas; no computador seguem em três colunas (17 px), com o
  // texto quebrando só no " + " entre moedas, e o ajuste vale para o maior valor ISOLADO (cada valor é indivisível).
  const splitRows = Boolean(split) && isMobile;
  const fontMax = isMobile ? 16 : split ? 17 : 22;
  const stackedFont = isMobile ? 16 : 17;
  const atoms = split ? split.flatMap((r) => [fmtAbsIn(r.income, r.currency), fmtAbsIn(r.expenses, r.currency), signed(r.result, r.currency)]) : [incText, expText, resText];
  const widestEm = Math.max(...atoms.map(moneyWidthEm));
  // cqw = largura do contêiner (a grade). Coluna = (largura - 2 vãos) / 3; fonte = coluna / largura em em.
  const fitFont = `clamp(${STATS_FONT_MIN}px, calc((100cqw - ${2 * STATS_GAP}px) / 3 / ${widestEm.toFixed(3)}), ${fontMax}px)`;
  const stackBelowPx = splitRows ? 100000 : Math.ceil(3 * widestEm * STATS_FONT_MIN + 2 * STATS_GAP);
  const statsScope = `vg-ss-${stackBelowPx}-${fontMax}`;
  useHeadStyle(statsScope, statsCss(statsScope, stackBelowPx, fontMax, stackedFont));
  const stat = (label, value, color = T.ink, testId, wide = false) => (
    <div className="vg-stat" style={{ display: "flex", flexDirection: "column", gap: isMobile ? 2 : 4, minWidth: 0 }}>
      <span style={{ ...G, fontSize: isMobile ? 12 : 13, color: T.inkLight }}>{label}</span>
      {/* Dinheiro nunca parte linha: "R$" numa linha e o número na outra lê como dois valores, e nunca é cortado.
          No celular o tamanho vem da grade (--vg-stat-fit, igual para os três) e, se não couber, vira linhas. */}
      <span
        className="vg-stat-value"
        data-testid={skeleton ? undefined : testId}
        style={{ ...MONEY, fontWeight: 600, color, whiteSpace: wide ? "normal" : "nowrap" }}
      >
        {skeleton ? SKEL_VALUE : value}
      </span>
    </div>
  );
  const grid = (
    <div
      data-testid="dashboard-headline-resultado"
      className={["vg-stats-grid", statsScope, enter ? "fincla-data-in" : ""].filter(Boolean).join(" ")}
      style={{
        display: "grid",
        gridTemplateColumns: splitRows ? "minmax(0, 1fr)" : "repeat(3, minmax(0, 1fr))",
        gap: splitRows ? "8px" : `${STATS_GAP}px`,
        "--vg-stat-fit": splitRows ? `${stackedFont}px` : fitFont,
        ...(isMobile ? { paddingTop: 10, borderTop: `1px solid ${T.grayLight}` } : null),
      }}
    >
      {stat("Entrou", split ? <SideBySide items={split} format={(r) => fmtAbsIn(r.income, r.currency)} /> : incText, T.ink, "overview-entrou", Boolean(split))}
      {stat("Saiu", split ? <SideBySide items={split} format={(r) => fmtAbsIn(r.expenses, r.currency)} /> : expText, T.ink, "overview-saiu", Boolean(split))}
      {stat(
        resultLabel,
        split ? <SideBySide items={split} format={(r) => signed(r.result, r.currency)} /> : resText,
        totalsKnown && balance < 0 ? T.red : T.ink,
        "overview-resultado",
        Boolean(split),
      )}
    </div>
  );
  return (
    <>
      {isMobile ? null : <div className={enter ? "fincla-data-in" : undefined} style={LABEL}>{skeleton ? <SkelText sample="Novembro até hoje" /> : heading}</div>}
      {isPeriodWithoutActivity && !skeleton ? (
        <div data-testid="overview-no-activity" style={{ ...G, fontSize: 14, lineHeight: 1.5, color: T.inkLight }}>
          {vm.periodClosed ? "Nenhum lançamento neste período." : "Ainda sem lançamentos neste período. Entradas e saídas aparecem aqui assim que você registrar."}
        </div>
      ) : (
        <div data-testid="dashboard-headline-fit" style={{ containerType: "inline-size", containerName: "vg-stats" }}>
          {grid}
        </div>
      )}
      {split && !isPeriodWithoutActivity ? (
        <ConversionReceipt
          testId="overview-split-note"
          text="Não deu para converter as moedas agora: cada uma aparece separada, sem somar."
        />
      ) : null}
    </>
  );
}

/**
 * "R$ X de R$ <renda> da sua renda": a barra segue o TOM DO RITMO (verde / âmbar / vermelho),
 * que mede gasto contra previsto — não a cor do card, que mede o saldo. A marca é o previsto
 * até hoje. Sem renda no perfil, a barra não aparece.
 */
function IncomeBar({ vm, skeleton = false, enter = false }) {
  const { fmtAbs, exp, totalsKnown, monthlyIncome, pace, paceTone, periodInOneMonth, onNav, isMobile, isPeriodWithoutActivity } = vm;
  const split = !totalsKnown ? vm.periodMoney?.split ?? null : null;
  // Sessão ainda carregando: a renda declarada não chegou, então nem o convite nem a barra se sabem — esqueleto da barra.
  const skelBar = (
    <div data-testid="overview-income-skeleton" style={{ display: "flex", flexDirection: "column", gap: isMobile ? 10 : 8 }}>
      {isMobile ? null : (
        <div style={{ ...G, display: "flex", alignItems: "center", gap: 6, fontSize: 14, flexWrap: "wrap" }}>
          <span><SkelText sample="0.000,00 de 0.000,00 da sua renda" /></span>
          <span style={{ width: 20, height: 20 }} />
        </div>
      )}
      <div style={{ position: "relative", height: isMobile ? 8 : 10, borderRadius: 999, background: T.grayLight, marginTop: isMobile ? 4 : 0 }} />
      {isMobile ? (
        <div style={{ ...G, display: "flex", alignItems: "center", gap: 6, fontSize: 13, flexWrap: "wrap" }}>
          <span><SkelText sample="0.000,00 de 0.000,00 da sua renda" /></span>
          <span style={{ width: 24, height: 24 }} />
        </div>
      ) : null}
    </div>
  );
  if (skeleton && vm.sessionPending) return skelBar;
  if (monthlyIncome === null || monthlyIncome <= 0) {
    // Renda é uma transação de Receita: não há convite para "informar renda" — sem renda declarada, sem barra.
    return null;
  }
  // A régua é mensal: um período que cruza meses não tem renda definida.
  if (!periodInOneMonth) return null;
  // Sem lançamentos a barra "0 de renda" compararia um gasto que não existe (#383); o convite acima fica.
  if (isPeriodWithoutActivity) return null;
  if (skeleton) return skelBar;
  // O ritmo da renda falhou (os totais vieram): erro e nova tentativa próprios, não uma barra sem marca nem tom.
  if (vm.sections?.pace === "error") return <SectionError text="Não foi possível carregar o ritmo da renda." onRetry={vm.retry?.pace} minHeight={isMobile ? 48 : 40} />;
  const periodIncome = pace?.periodIncome ?? monthlyIncome;
  const fillPct = pace && totalsKnown ? Math.min(100, Math.max(0, (exp / periodIncome) * 100)) : 0;
  const markPct = pace ? Math.min(100, Math.max(0, (pace.expected / pace.periodIncome) * 100)) : null;
  // O "previsto até hoje" da marca só vale para o período em andamento; no encerrado fica a definição da renda.
  const tip = pace && !vm.periodClosed
    ? `Renda é o valor mensal que você informou no perfil. A marca na barra mostra quanto teria saído até hoje se você gastasse por igual todos os dias: ${fmtAbs(pace.expected)}.`
    : "Renda é o valor mensal que você informou no perfil.";
  const text = (
    <div data-testid="overview-income-text" style={{ ...G, display: "flex", alignItems: "center", gap: 6, fontSize: isMobile ? 13 : 14, color: T.inkMid, flexWrap: "wrap" }}>
      <span>
        <b style={{ color: T.ink, ...MONEY, ...(split ? null : { whiteSpace: "nowrap" }) }}>{split ? <SideBySide items={split} format={(r) => fmtAbsIn(r.expenses, r.currency)} /> : totalsKnown ? fmtAbs(exp) : UNKNOWN_MONEY}</b> de <span style={{ ...MONEY, whiteSpace: "nowrap" }}>{fmtAbs(periodIncome)}</span> da sua renda
      </span>
      <IncomeTip text={tip} size={isMobile ? 24 : 20} touch={isMobile} />
    </div>
  );
  return (
    <div data-testid="overview-income-bar" className={enter ? "fincla-data-in" : undefined} style={{ display: "flex", flexDirection: "column", gap: isMobile ? 10 : 8 }}>
      {isMobile ? null : text}
      <div data-testid="overview-income-track" style={{ position: "relative", height: isMobile ? 8 : 10, borderRadius: 999, background: T.grayLight, marginTop: isMobile ? 4 : 0 }}>
        <div
          className="fincla-income-fill"
          data-testid="overview-income-fill"
          data-tone={paceTone ?? "none"}
          style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${fillPct}%`, borderRadius: 999, background: paceTone ? RHYTHM_COLORS[paceTone] : T.inkFaint, transition: "width var(--mo-panel, 300ms) var(--mo-panel-ease, ease), background-color var(--mo-fast, 120ms) var(--mo-fast-ease, ease-out)" }}
        />
        {markPct === null ? null : (
          <div className="fincla-income-mark" data-testid="overview-income-mark" aria-hidden style={{ position: "absolute", left: `${markPct}%`, top: -4, width: 2, height: isMobile ? 16 : 18, background: T.ink, transition: "left var(--mo-panel, 300ms) var(--mo-panel-ease, ease)" }} />
        )}
      </div>
      {isMobile ? text : null}
    </div>
  );
}

/**
 * Seção "card principal": veredito, Saldo total, contas e Entrou · Saiu · Resultado, com o
 * degradê do TOM DO SALDO. Sem botões de ação no computador (a ação vive ao lado da frase do
 * topo); no celular a ação do estado entra aqui, logo abaixo do aviso que ela resolve.
 */
/** Largura mínima de cada coluna do card; abaixo de duas delas (+ vão e margens) o card empilha. */
const STACK_BELOW = 724;

/** Largura do card medida no navegador; 0 enquanto não se sabe (então fica lado a lado). */
function useMeasuredWidth(ref) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => setWidth(el.offsetWidth || 0);
    read();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

export function MainCard({ vm }) {
  const { isMobile, tone, verdict, statement, reserve, onNav, apiFailedNoSummary } = vm;
  const colors = BALANCE_TONES[tone] ?? BALANCE_TONES.neutral;
  const { run, pending, error } = useOverviewAction(vm);
  const overviewGate = useLoadingPhase(vm, "overview");
  const balanceGate = useLoadingPhase(vm, "balance");
  const statsGate = useLoadingPhase(vm, "stats");
  const alertsGate = useLoadingPhase(vm, "alerts");
  // A divisão "disponível × reservado" só existe para quem tem metas: o esqueleto reserva o espaço dela quando
  // na última visita (nesta largura) ela existia, e a medida é guardada a cada leitura.
  const shapeOrg = vm.shapeOrgId ?? vm.organizationId;
  const reserveKey = `reserve:${widthBucket()}`;
  const reserveH = useMemo(() => readHeight(shapeOrg, reserveKey), [shapeOrg, reserveKey]);
  const reserveRef = useRef(null);
  useLayoutEffect(() => {
    const el = reserveRef.current?.querySelector?.("[data-testid=goal-reserve-breakdown]");
    if (balanceGate.skeleton || !shapeOrg) return;
    // marginTop de 10 px faz parte do espaço que ela ocupa
    if (el) writeHeight(shapeOrg, reserveKey, Math.round(el.getBoundingClientRect().height) + 10);
    else if (reserve === null || reserve === undefined) writeHeight(shapeOrg, reserveKey, 0);
  });
  // O formato da próxima visita: o botão de ação do estado (celular) e a linha "O período começou com saldo".
  const orgForShape = vm.organizationId;
  const hasAction = Boolean(isMobile && statement?.action);
  const hasOpening = !isMobile && openingVisible(vm);
  const openingPending = !isMobile && !statsGate.skeleton && Boolean(vm.openingPending) && readShape(shapeOrg).hasOpening;
  useEffect(() => {
    if (orgForShape && isMobile && !overviewGate.skeleton) writeShape(orgForShape, { hasAction });
  }, [orgForShape, isMobile, overviewGate.skeleton, hasAction]);
  useEffect(() => {
    // Sem resposta definitiva do saldo de abertura (nem a leitura pôde ser ligada, ou não voltou), o formato guardado não muda.
    if (orgForShape && !isMobile && !statsGate.skeleton && !vm.openingPending) writeShape(orgForShape, { hasOpening });
  }, [orgForShape, isMobile, statsGate.skeleton, hasOpening, vm.openingPending]);
  // Projeção: depende das faturas, que chegam depois do saldo. O formato da última visita diz se o lugar dela é reservado.
  const projectionPending = vm.invoices?.status === "loading" && !vm.periodClosed;
  const hasProjection = Boolean(vm.cardProjection);
  useEffect(() => {
    // Só com o saldo e as faturas já lidos: antes disso "sem projeção" seria só "ainda não chegou".
    if (shapeOrg && !balanceGate.skeleton && Boolean(vm.accountBalances?.list) && Boolean(vm.baseCode) && !vm.periodClosed && vm.invoices?.status === "ready") writeShape(shapeOrg, { hasProjection });
  }, [shapeOrg, balanceGate.skeleton, vm.accountBalances?.list, vm.baseCode, vm.periodClosed, hasProjection, vm.invoices?.status]);
  const anySkeleton = overviewGate.skeleton || balanceGate.skeleton || statsGate.skeleton || alertsGate.skeleton;
  const { sentinel, minHeight } = useSectionHeight(shapeOrg, `main${isMobile ? "-m" : ""}`, { skeleton: anySkeleton, hidden: [overviewGate, balanceGate, statsGate, alertsGate].every((g) => !g.skeleton || g.phase === "blank") });
  const alertsShown = Boolean(vm.signals?.alertsResponse);
  // O card inteiro é clicável (só informa): tocar fora de um botão abre a gaveta de avisos pela regra do "Ver detalhes".
  // Nada de botão dentro de botão: o clique é do contêiner e os botões internos mantêm a ação própria.
  const openAlertsRef = useRef(null);
  const cardClickable = alertsShown && vm.sections?.alerts !== "loading";
  const onCardClick = (e) => {
    // Clique que veio de um portal (a gaveta) não é do card: o React o repassa pela árvore, o DOM diz que está fora.
    if (!openAlertsRef.current || !e.currentTarget.contains(e.target)) return;
    if (e.target.closest?.("button, a, input, select, textarea, [role=tooltip], [data-testid=alerts-card], [data-testid=alerts-drawer]")) return;
    openAlertsRef.current();
  };
  const frameRef = useRef(null);
  const width = useMeasuredWidth(frameRef);
  const stacked = isMobile || (width > 0 && width < STACK_BELOW);
  const gradient = tone === "neutral" || overviewGate.skeleton ? T.surface : cardGradient(colors.gradient, isMobile);

  // No celular a frase do topo some e a ação do estado vem para cá, logo abaixo das linhas de
  // aviso (o aviso que ela resolve) e antes de "Ver detalhes". Clicar nela não abre a gaveta.
  const mobileAction = isMobile && !overviewGate.skeleton && statement?.action ? (
    <div data-testid="overview-mobile-action" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <StatementAction action={statement.action} tone={tone} onRun={run} pending={pending} fullWidth />
      {error ? <div role="alert" style={{ ...G, fontSize: 12, color: T.red }}>{error}</div> : null}
    </div>
  ) : null;

  const balanceBlock = (
    <div
      data-testid="dashboard-headline-saldo-conta"
      aria-busy={balanceGate.skeleton ? "true" : undefined}
      className={balanceGate.enter ? "fincla-data-in" : undefined}
      style={{ display: "flex", flexDirection: "column", gap: 10 }}
    >
      <div style={isMobile ? { ...LABEL, fontSize: LABEL_MOBILE_SIZE } : LABEL}>Saldo total</div>
      {balanceGate.error ? (
        <SectionError text="Não foi possível carregar o saldo." onRetry={vm.retry?.balance} minHeight={48} />
      ) : (
        <SkelPhase.Provider value={balanceGate.phase}>
          <BalanceTotal vm={vm} skeleton={balanceGate.skeleton} />
          {balanceGate.skeleton ? null : vm.cardProjection ? <ProjectionLine projection={vm.cardProjection} isMobile={isMobile} /> : projectionPending && readShape(shapeOrg).hasProjection ? <ProjectionLine placeholder isMobile={isMobile} /> : null}
          {isMobile ? (
            // Celular sem a lista de contas, mas o saldo de um período encerrado precisa dizer de que dia é.
            vm.closedBalanceDate && !balanceGate.skeleton ? (
              <div data-testid="overview-closed-date" style={{ ...G, fontSize: 12, color: T.inkLight }}>
                em {closedBalanceCaptionDate(vm.closedBalanceDate, vm.todayYmd)}, último dia do período
              </div>
            ) : null
          ) : <AccountsList vm={vm} skeleton={balanceGate.skeleton} />}
        </SkelPhase.Provider>
      )}
    </div>
  );

  return (
    <div ref={frameRef} data-testid="overview-main-card-frame" onClick={onCardClick}>
      <Card
        data-testid="dashboard-main-card"
        data-tone={tone}
        style={{
          cursor: cardClickable ? "pointer" : undefined,
          padding: isMobile ? 18 : "24px 28px",
          borderRadius: 16,
          boxShadow: "none", // a prancha não tem sombra nos cards da Visão Geral
          background: gradient,
          display: "grid",
          gridTemplateColumns: stacked ? "1fr" : "1fr 1fr",
          gap: isMobile ? 10 : 28,
          position: "relative",
          zIndex: 1,
          minHeight: anySkeleton ? minHeight : undefined,
          // A sobra do minHeight fica embaixo: sem isto as linhas da grade esticam (no celular, a coluna de baixo desce ao chegar o dado).
          alignContent: "start",
        }}
      >
        {sentinel}
        <div data-testid="overview-card-left-column" aria-busy={vm.isRefreshing ? "true" : undefined} style={{ ...vm.dimStyle, display: "flex", flexDirection: "column", gap: isMobile ? 10 : 12, minWidth: 0 }}>
          <div>
            <SkelPhase.Provider value={overviewGate.phase}>
              <VerdictChip verdict={verdict} tone={tone} skeleton={overviewGate.skeleton} closedLabel={vm.closedChipLabel} />
            </SkelPhase.Provider>
          </div>
          {balanceBlock}
          <div ref={reserveRef} style={{ display: "contents" }}>
            {balanceGate.skeleton && reserveH > 0 ? (
              <div data-testid="goal-reserve-placeholder" aria-hidden="true" style={{ height: reserveH }} />
            ) : (
              vm.periodClosed ? null : <GoalReserveBreakdown view={reserve} />
            )}
          </div>
          {isMobile ? null : (
            <button
              type="button"
              onClick={() => onNav("rhythm")}
              style={{ ...G, alignSelf: "flex-start", marginTop: 4, padding: 0, border: "none", background: "none", color: T.blue, fontSize: 13, fontWeight: 600, cursor: "pointer" }}
            >
              Projeção do mês →
            </button>
          )}
        </div>

        <div
          data-testid="overview-card-right-column"
          aria-busy={vm.isRefreshing ? "true" : undefined}
          style={{ ...vm.dimStyle, display: "flex", flexDirection: "column", gap: isMobile ? 10 : 14, minWidth: 0, borderLeft: stacked ? "none" : `1px solid ${T.border}`, paddingLeft: stacked ? 0 : 28 }}
        >
          {apiFailedNoSummary ? (
            <div role="status" style={{ ...G, fontSize: 14, lineHeight: 1.55, color: T.inkMid }}>
              <b style={{ color: T.ink }}>Dados do mês indisponíveis</b>
              <div>Não foi possível buscar o resumo na API. Verifique a conexão ou tente de novo em instantes.</div>
            </div>
          ) : (
            <SkelPhase.Provider value={statsGate.phase}>
              <PeriodStats vm={vm} skeleton={statsGate.skeleton} enter={statsGate.enter} />
              {isMobile || (statsGate.skeleton && !readShape(shapeOrg).hasOpening) ? null : openingPending ? (
                // O saldo de abertura vem de outra leitura, depois do resto: o lugar da linha já está reservado.
                <SkelPhase.Provider value="skeleton"><OpeningBalance vm={vm} skeleton /></SkelPhase.Provider>
              ) : <OpeningBalance vm={vm} skeleton={statsGate.skeleton} />}
              <IncomeBar vm={vm} skeleton={statsGate.skeleton} enter={statsGate.enter} />
            {vm.isPeriodWithoutActivity || statsGate.skeleton ? null : <ConversionReceipt text={vm.periodMoney?.receipt} />}
            </SkelPhase.Provider>
          )}
          <AlertsBlock vm={vm} openRef={openAlertsRef} afterLines={mobileAction} afterLineId={isMobile ? actionLineId(statement?.action, { alerts: vm.signals?.alertsResponse?.alerts, dueInvoice: vm.dueInvoice }) : null} />
          {/* Sem o bloco de avisos (lento ou com erro) a ação não some: fica no fim da coluna. */}
          {alertsShown ? null : mobileAction}
        </div>
      </Card>
    </div>
  );
}
