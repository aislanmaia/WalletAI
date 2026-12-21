import React, { useEffect, useId, useRef, useState } from "react";

import { Card } from "../../../components/primitives.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { CARD_PAD, RADIUS, SPACE, T } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { NO_DATA_TEXT } from "../model/portfolioFormat.js";
import { lastMonthView, maturityCardView, reasonExplain, sinceAppliedView } from "./investmentDetailModel.js";

const CIRCLE = 16; // tokens-ok: ⓘ círculo 16 (DI13)
const TIP_WIDTH = 240; // tokens-ok: largura da dica do ⓘ

/**
 * O ⓘ (DI13): botão com nome “Por que sem dados?”. Computador: dica (`role="tooltip"`) que abre no passar do mouse, no
 * foco e no clique, e fecha com Esc. Celular: `onToggle` entrega o quadro DI-M12 à tela (o botão só diz se está aberto).
 */
export function InfoButton({ text, label = "Por que sem dados?", open = null, onToggle = null }) {
  const [shown, setShown] = useState(false);
  const [pinned, setPinned] = useState(false);
  // Fechou com o clique estando o mouse em cima: o hover não reabre a dica até o mouse sair.
  const [dismissed, setDismissed] = useState(false);
  const tipId = useId();
  const ref = useRef(null);
  const controlled = onToggle != null;
  useEffect(() => {
    if (!shown && !pinned) return undefined;
    const onKey = (event) => { if (event.key === "Escape") { setShown(false); setPinned(false); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [shown, pinned]);
  const visible = !controlled && (shown || pinned);
  return (
    <span style={{ position: "relative", display: "inline-flex", alignItems: "center" }} onMouseEnter={() => !controlled && !dismissed && setShown(true)} onMouseLeave={() => { setShown(false); setDismissed(false); }}>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        aria-expanded={controlled ? Boolean(open) : visible}
        aria-describedby={visible ? tipId : undefined}
        onClick={() => {
          if (controlled) return onToggle();
          if (pinned) { setShown(false); setPinned(false); setDismissed(true); return undefined; }
          return setPinned(true);
        }}
        onFocus={() => !controlled && !dismissed && setShown(true)}
        onBlur={() => { setShown(false); setPinned(false); setDismissed(false); }}
        style={{ width: CIRCLE, height: CIRCLE, padding: 0, flex: "none", borderRadius: RADIUS.pill, border: `1px solid ${T.inkFaint}`, background: "transparent", color: T.inkLight, ...TYPE.axisLabelActive, display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
      >
        ⓘ
      </button>
      {visible ? (
        <span id={tipId} role="tooltip" style={{ ...TYPE.note, position: "absolute", bottom: `calc(100% + ${SPACE[6]}px)`, right: 0, width: TIP_WIDTH, background: T.ink, color: T.surface, borderRadius: RADIUS.control, padding: `${SPACE[8]}px ${SPACE[12]}px`, zIndex: 20, textAlign: "left", whiteSpace: "normal" }}>
          {text}
        </span>
      ) : null}
    </span>
  );
}

/** Quadro cinza do ⓘ no celular (DI-M12, Q-B6-4 a): `role="note"`, `T.grayLight` + `T.inkMid`. */
function ExplainBox({ title, body }) {
  return (
    <div role="note" data-explain-box style={{ ...TYPE.support, background: T.grayLight, color: T.inkMid, borderRadius: RADIUS.panel, padding: `${SPACE[12]}px ${SPACE[14]}px`, display: "flex", flexDirection: "column", gap: SPACE[6] }}>
      <span style={{ ...TYPE.supportStrong, color: T.ink }}>{title}</span>
      <span>{body}</span>
    </div>
  );
}

const strong = { ...TYPE.note, fontWeight: TYPE.supportStrong.fontWeight, color: T.ink };

function Support({ children }) {
  return <span style={{ ...TYPE.note, color: T.inkGhost }}>{children}</span>;
}

/** Cartão de número do computador (DI6–DI8): rótulo (+ ⓘ), número grande, apoio. Não é clicável. */
function KpiCard({ label, info = null, children }) {
  return (
    <Card data-kpi style={{ position: "relative", padding: CARD_PAD.desktop, display: "flex", flexDirection: "column", gap: SPACE[4], minWidth: 0 }}>
      <span style={{ ...TYPE.kpiLabel, color: T.inkLight }}>{label}</span>
      {/* O ⓘ fica no canto, fora do fluxo: o rótulo longo usa a largura toda e nunca empurra o ⓘ para a linha de baixo. */}
      {info ? <span style={{ position: "absolute", top: SPACE[8], right: SPACE[6] }}>{info}</span> : null}
      {children}
    </Card>
  );
}

function BigNumber({ text, tone = "ink", size = MONEY_SIZES.kpi }) {
  return <span data-kpi-number style={{ ...size, color: T[tone] }}>{text}</span>;
}

/** R-G1: sem dados, a frase (nunca “0,00%”) com o ⓘ no lugar do número. */
function NoData({ size, info }) {
  return (
    <span data-gain="missing" style={{ display: "inline-flex", alignItems: "center", gap: SPACE[6] }}>
      <span style={{ ...size, color: T.inkGhost }}>{NO_DATA_TEXT}</span>
      {info}
    </span>
  );
}

function SinceSupport({ view, compact }) {
  return (
    <Support>
      ganho <span style={strong}>{view.gainText}</span>
      {view.dividendsText ? `, ${view.dividendsText}` : null}
      {!compact && view.appliedText ? <> · aplicado <span style={strong}>{view.appliedText}</span></> : null}
    </Support>
  );
}

/** B6 DI6–DI8 (computador) e DI-M6/DI-M11/DI-M12 (celular). Cada cartão lê o que o servidor entregou (R-DI1, R-DI3). */
export function InvestmentKpis({ position, today, isMobile = false, onNavigate = null, hideNotifyLink = false }) {
  const [openBox, setOpenBox] = useState(null);
  const since = sinceAppliedView(position, today);
  const month = lastMonthView(position, today);
  const card = maturityCardView(position, today);
  const sinceExplain = since.known ? null : reasonExplain(position, since.reason, today);
  const monthExplain = month.known ? null : reasonExplain(position, month.reason, today);

  if (isMobile) {
    const toggle = (key) => () => setOpenBox((current) => (current === key ? null : key));
    const box = openBox === "since" ? sinceExplain : openBox === "month" ? monthExplain : null;
    const mobileCard = (key, label, content) => (
      <Card data-kpi={key} style={{ padding: SPACE[12], display: "flex", flexDirection: "column", gap: SPACE[2], minWidth: 0 }}>
        <span style={{ ...TYPE.kpiLabelMobile, color: T.inkLight }}>{label}</span>
        {content}
      </Card>
    );
    return (
      <div data-block="kpis" style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: SPACE[8] }}>
          {mobileCard("since", since.labelMobile, since.known ? (
            <>
              <BigNumber text={since.percentText} tone={since.tone} size={MONEY_SIZES.figure} />
              <SinceSupport view={since} compact />
            </>
          ) : <NoData size={TYPE.support} info={<InfoButton text={sinceExplain.tip} open={openBox === "since"} onToggle={toggle("since")} />} />)}
          {mobileCard("month", month.labelMobile, month.known ? (
            <>
              <BigNumber text={month.percentText} tone={month.tone} size={MONEY_SIZES.figure} />
              <Support>{month.gainText}</Support>
            </>
          ) : <NoData size={TYPE.support} info={<InfoButton text={monthExplain.tip} open={openBox === "month"} onToggle={toggle("month")} />} />)}
        </div>
        {box ? <ExplainBox title={box.boxTitle} body={box.boxBody} /> : null}
      </div>
    );
  }

  return (
    <div data-block="kpis" style={{ display: "grid", gridTemplateColumns: card ? "repeat(3, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))", gap: SPACE[16] }}>
      <KpiCard label={since.label} info={since.tip ? <InfoButton label="Sobre este número" text={since.tip} /> : null}>
        {since.known ? (
          <>
            <BigNumber text={since.percentText} tone={since.tone} />
            <SinceSupport view={since} />
          </>
        ) : <NoData size={TYPE.note} info={<InfoButton text={sinceExplain.tip} />} />}
      </KpiCard>
      <KpiCard label={month.label}>
        {month.known ? (
          <>
            <BigNumber text={month.percentText} tone={month.tone} />
            <Support>{month.gainText}{month.note ? ` · ${month.note}` : ""}</Support>
          </>
        ) : <NoData size={TYPE.note} info={<InfoButton text={monthExplain.tip} />} />}
      </KpiCard>
      {card ? (
        <KpiCard label={card.label}>
          <BigNumber text={card.number} />
          {card.support ? <MaturitySupport text={card.support} onNavigate={onNavigate} hideNotifyLink={hideNotifyLink} /> : null}
        </KpiCard>
      ) : null}
    </div>
  );
}

/** DI8 apoio: “aviso enviado em 10/12 · o que avisar ›”; o link vai para Perfil → Notificações (B11). */
function MaturitySupport({ text, onNavigate, hideNotifyLink = false }) {
  if (hideNotifyLink) return <Support>{text}</Support>;
  return (
    <Support>
      {text}
      {" · "}
      <button type="button" data-link="notify" onClick={() => onNavigate?.("/profile/account")} style={{ ...TYPE.link, color: T.blue, background: "transparent", border: 0, padding: 0, cursor: "pointer" }}>
        o que avisar ›
      </button>
    </Support>
  );
}

/** Erro do bloco de números (B6 §5): “—” nos três cartões e a linha com “Tentar de novo”. */
export function KpisError({ onRetry, isMobile = false }) {
  const dash = (key) => (
    <Card key={key} data-kpi={key} style={{ padding: isMobile ? SPACE[12] : CARD_PAD.desktop, display: "flex", flexDirection: "column", gap: SPACE[6] }}>
      <BigNumber text="—" size={isMobile ? MONEY_SIZES.figure : MONEY_SIZES.kpi} />
    </Card>
  );
  const keys = isMobile ? ["a", "b"] : ["a", "b", "c"];
  return (
    <div data-block="kpis" style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${keys.length}, minmax(0, 1fr))`, gap: isMobile ? SPACE[8] : SPACE[16] }}>{keys.map(dash)}</div>
      <span role="status" style={{ ...TYPE.support, color: T.inkMid }}>
        Não foi possível carregar os números.{" "}
        <button type="button" onClick={onRetry} style={{ ...TYPE.link, color: T.blue, background: "transparent", border: 0, padding: 0, cursor: "pointer" }}>Tentar de novo</button>
      </span>
    </div>
  );
}

export function KpisSkeleton({ isMobile = false }) {
  const keys = isMobile ? [0, 1] : [0, 1, 2];
  return (
    <div data-block="kpis-loading" style={{ display: "grid", gridTemplateColumns: `repeat(${keys.length}, minmax(0, 1fr))`, gap: isMobile ? SPACE[8] : SPACE[16] }}>
      {keys.map((k) => <SkelBlock key={k} height={150 /* tokens-ok: SkelBlock 150 (B6 §5) */} radius={RADIUS.card} />)}
    </div>
  );
}
