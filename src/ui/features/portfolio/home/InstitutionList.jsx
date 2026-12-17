import React from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

import { AnchoredMenu } from "../../../components/AnchoredMenu.jsx";
import { MenuItem } from "../../../components/MenuSection.jsx";
import { Card } from "../../../components/primitives.jsx";
import { plural } from "../../../plural.js";
import { CARD_PAD, RADIUS, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { NO_DATA_TEXT, fmtMoney, fmtPercent, monthName } from "../model/portfolioFormat.js";
import { GainText } from "../shared/GainText.jsx";
import { ValueOriginTag } from "../shared/ValueOriginTag.jsx";
import { SORT_OPTIONS, checkedColumn, institutionSeals, institutionSubtitle, mobileRowMeta, monthAbbr, rowGain, sortLabel } from "./homeModel.js";

const GRID = "2.6fr 1.5fr 1.1fr 1.1fr 20px";

const NO_DATA = <ValueOriginTag kind="missing_answer" label={NO_DATA_TEXT} />;
const strong = { fontWeight: TYPE.stateTag.fontWeight, color: T.inkMid };

function Chevron({ hot }) {
  return <ChevronRight size={18} aria-hidden="true" color={hot ? T.ink : T.inkGhost} style={{ flex: "none" }} />;
}

function Seals({ seals, onIdle, institution, interactive }) {
  if (!seals.length) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: SPACE[6], marginTop: SPACE[4] }}>
      {seals.map((seal) => {
        const tag = <ValueOriginTag key={seal.label} kind={seal.kind} label={seal.label} />;
        if (seal.action !== "idle" || !interactive) return <React.Fragment key={seal.label}>{tag}</React.Fragment>;
        return (
          <button
            key={seal.label}
            type="button"
            aria-label={`${seal.label}: ${institution.short_name}`}
            onClick={(event) => { event.stopPropagation(); onIdle(institution.account_id); }}
            style={{ border: 0, background: "transparent", padding: 0, cursor: "pointer", font: "inherit" }}
          >
            {tag}
          </button>
        );
      })}
    </div>
  );
}

function ariaName(inst) {
  return [inst.name, fmtMoney(inst.value), inst.value_status === "estimated" ? "estimado" : null].filter(Boolean).join(", ");
}

function DesktopRow({ inst, today, inProgress, onOpen, onIdle }) {
  const [hover, setHover] = React.useState(false);
  const seals = institutionSeals(inst);
  const checked = checkedColumn(inst, today);
  const gain = rowGain(inst, { inProgress });
  const subtitle = institutionSubtitle(inst);
  // A prancha põe “parado sem detalhe” e “sem detalhe” sob o nome e “mês sem resposta” e “falta conferir” sob o Conferido.
  const nameSeals = seals.filter((seal) => seal.kind === "idle" || seal.kind === "unspecified");
  const checkedSeals = seals.filter((seal) => seal.kind === "missing_answer" || seal.kind === "stale");
  return (
    <div
      data-institution-row={inst.account_id}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={() => onOpen(inst.account_id)}
      style={{ display: "grid", gridTemplateColumns: GRID, gap: SPACE[16], alignItems: "center", padding: `${SPACE[10]}px ${SPACE[12]}px`, borderTop: `1px solid ${T.grayLight}`, borderRadius: RADIUS.control, background: hover ? T.surfaceHov : "transparent", cursor: "pointer", minHeight: 68 /* tokens-ok: altura mínima da linha da prancha */ }}
    >
      <div style={{ minWidth: 0 }}>
        <button type="button" aria-label={ariaName(inst)} onClick={(event) => { event.stopPropagation(); onOpen(inst.account_id); }} style={{ ...TYPE.rowName, display: "block", border: 0, background: "transparent", padding: 0, color: T.ink, textAlign: "left", cursor: "pointer" }}>{inst.name}</button>
        {subtitle ? <div style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{subtitle}</div> : null}
        <Seals seals={nameSeals} institution={inst} onIdle={onIdle} interactive />
      </div>
      <div style={{ ...TYPE.rowText, color: T.ink, minWidth: 0 }}>
        {checked.kind === "never" ? <ValueOriginTag kind="stale" label={checked.text} /> : checked.text}
        {checked.extra ? <div style={{ ...TYPE.rowMeta, color: T.inkGhost }}><span style={strong}>{checked.extra}</span>{` em ${checked.extraOn}`}</div> : null}
        <Seals seals={checkedSeals} institution={inst} onIdle={onIdle} interactive={false} />
      </div>
      <div style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
        {gain.known ? (
          <>
            <GainText amount={gain.gain} size="row" />
            <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{`${fmtPercent(gain.percent)}${gain.month ? ` em ${gain.month}` : ""}`}</span>
          </>
        ) : NO_DATA}
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: SPACE[4] }}>
        <span style={{ ...MONEY_SIZES.row, color: T.ink }}>{fmtMoney(inst.value)}</span>
        {inst.value_status === "estimated" ? <ValueOriginTag kind="estimated" /> : null}
      </div>
      <Chevron hot={hover} />
    </div>
  );
}

function MobileRow({ inst, today, inProgress, monthLabel, onOpen }) {
  const meta = mobileRowMeta(inst, today);
  const gain = rowGain(inst, { inProgress });
  const month = gain.month ?? monthLabel;
  const estimated = inst.value_status === "estimated";
  const gainNode = gain.known ? <span><GainText amount={gain.gain} size="inline" />{` ${month ? `em ${month}` : ""}`}</span> : <span>{NO_DATA_TEXT}</span>;
  const cell = (column, row, extra = null) => ({ gridColumn: column, gridRow: row, minWidth: 0, ...extra });
  return (
    <button
      type="button"
      data-institution-row={inst.account_id}
      aria-label={ariaName(inst)}
      onClick={() => onOpen(inst.account_id)}
      style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto 14px", gap: `${SPACE[2]}px ${SPACE[10]}px`, alignItems: "center", width: "100%", boxSizing: "border-box", padding: `${SPACE[12]}px ${SPACE[14]}px`, borderTop: `1px solid ${T.grayLight}`, borderLeft: 0, borderRight: 0, borderBottom: 0, background: "transparent", textAlign: "left", cursor: "pointer", font: "inherit", color: T.ink, minHeight: TOUCH_TARGET }}
    >
      <span style={cell(1, 1, { ...TYPE.cardTitleMobile, color: T.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" })}>{inst.name}</span>
      <span style={cell(2, 1, { ...MONEY_SIZES.row, color: T.ink, textAlign: "right", whiteSpace: "nowrap" })}>{fmtMoney(inst.value)}</span>
      <span style={cell(3, "1 / -1", { alignSelf: "center" })}><Chevron /></span>
      <span style={cell(1, 2, { ...TYPE.rowMeta, color: T.inkGhost, display: "flex", flexWrap: "wrap", alignItems: "center", gap: `${SPACE[4]}px ${SPACE[6]}px` })}>
        {[
          meta.never ? <ValueOriginTag key="never" kind="stale" label={meta.never} /> : null,
          meta.kindWord ? <span key="kind">{meta.kindWord}</span> : null,
          ...meta.seals.map((seal) => <ValueOriginTag key={seal.label} kind={seal.kind} label={seal.label} />),
          meta.age ? <span key="age">{meta.age}</span> : null,
          meta.extra ? <span key="extra" style={strong}>{meta.extra}</span> : null,
        ].filter(Boolean).flatMap((node, i) => (i === 0 ? [node] : [<span key={`dot-${i}`} aria-hidden="true">·</span>, node]))}
      </span>
      <span style={cell(2, 2, { ...TYPE.rowMeta, color: T.inkGhost, textAlign: "right", whiteSpace: "nowrap", display: "flex", flexDirection: "column", alignItems: "flex-end" })}>
        {estimated ? <ValueOriginTag kind="estimated" /> : gainNode}
      </span>
      {meta.idleSeals.length ? (
        <span style={cell(1, 3, { display: "flex", flexWrap: "wrap", gap: SPACE[6], marginTop: SPACE[4] })}>
          {meta.idleSeals.map((seal) => <ValueOriginTag key={seal.label} kind="idle" label={seal.label.replace(" · o que tem aqui?", "")} />)}
        </span>
      ) : null}
      {estimated ? <span style={cell(2, 3, { ...TYPE.rowMeta, color: T.inkGhost, textAlign: "right", whiteSpace: "nowrap" })}>{gainNode}</span> : null}
    </button>
  );
}

function SortMenu({ sort, onSort }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{ ...TYPE.support, color: T.inkLight, background: "transparent", border: 0, padding: 0, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: SPACE[4] }}
      >
        {`ordem: ${sortLabel(sort)}`}<ChevronDown size={14} aria-hidden="true" />
      </button>
      {open ? (
        <AnchoredMenu anchorRef={ref} onClose={() => setOpen(false)} width={240} align="right" aria-label="Ordenar a lista" style={{ borderRadius: RADIUS.panel, boxShadow: T.panel, padding: SPACE[6], display: "flex", flexDirection: "column", gap: SPACE[2] }}>
          {SORT_OPTIONS.map((option) => (
            <MenuItem key={option.value} label={option.label} badge={option.value === sort ? "✓" : null} onSelect={() => { setOpen(false); onSort(option.value); }} />
          ))}
        </AnchoredMenu>
      ) : null}
    </>
  );
}

/**
 * “Por instituição” (B1 I34–I40, I-M15–I-M18): uma linha por instituição, na ordem que o servidor mandou (`sort`, R-I12); a
 * linha inteira abre a conta (B4). Selo âmbar pede ação; “estimado” é cinza. A coluna do rendeu leva o mês do cartão dos
 * números (com mês em andamento, cada linha leva o próprio mês, R-I18).
 */
export function InstitutionList({ data, sort, onSort, isMobile = false, onOpen, onIdle }) {
  const inProgress = Boolean(data.month_in_progress);
  const monthLabel = inProgress ? null : monthAbbr(data.last_month?.month);
  const headMonth = monthName(data.last_month?.month);
  const rows = data.institutions ?? [];
  const count = plural(data.institution_count ?? rows.length, "conta de investimento", "contas de investimento");
  if (isMobile) {
    return (
      <>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", padding: `${SPACE[4]}px ${SPACE[2]}px 0` }}>
          <span style={{ ...TYPE.kpiLabelMobile, color: T.inkLight }}>Por instituição</span>
          <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{sortLabel(sort)}</span>
        </div>
        <Card data-spec="I-M16" style={{ borderRadius: RADIUS.panel, overflow: "hidden", boxShadow: "none" }}>
          {rows.map((inst) => (
            <div key={inst.account_id}>
              <MobileRow inst={inst} today={data.today} inProgress={inProgress} monthLabel={monthLabel} onOpen={onOpen} />
            </div>
          ))}
        </Card>
      </>
    );
  }
  return (
    <Card data-spec="I34" style={{ padding: CARD_PAD.desktop, borderRadius: RADIUS.card, boxShadow: "none", display: "flex", flexDirection: "column", gap: SPACE[8] }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: SPACE[12] }}>
        <h2 style={{ margin: 0, display: "flex", alignItems: "baseline", gap: SPACE[8] }}>
          <span style={{ ...TYPE.cardTitle, color: T.ink }}>Por instituição</span>
          <span style={{ ...TYPE.support, color: T.inkGhost }}>{count}</span>
        </h2>
        <SortMenu sort={sort} onSort={onSort} />
      </div>
      <div data-spec="I35" style={{ display: "grid", gridTemplateColumns: GRID, gap: SPACE[16], padding: `0 ${SPACE[12]}px`, ...TYPE.tableHead, color: T.inkLight }}>
        <span>Instituição</span>
        <span>Conferido</span>
        <span style={{ textAlign: "right" }}>{inProgress || !headMonth ? "Rendeu" : `Rendeu em ${headMonth}`}</span>
        <span style={{ textAlign: "right" }}>Valor hoje</span>
        <span />
      </div>
      <div>
        {rows.map((inst) => <DesktopRow key={inst.account_id} inst={inst} today={data.today} inProgress={inProgress} onOpen={onOpen} onIdle={onIdle} />)}
      </div>
    </Card>
  );
}

