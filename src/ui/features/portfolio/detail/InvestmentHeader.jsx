import React, { useRef, useState } from "react";

import { AnchoredMenu } from "../../../components/AnchoredMenu.jsx";
import { MenuItem, MenuSection } from "../../../components/MenuSection.jsx";
import { Btn } from "../../../components/primitives.jsx";
import { SkelText } from "../../../components/Skeleton.jsx";
import { CONTROL_H, INVESTMENT_CLASS_COLOR, PILL_PAD, RADIUS, SIZE, SPACE, T, TOUCH_TARGET } from "../../../tokens";
import { MONEY_SIZES, TYPE } from "../../../typography";
import { AuthorMeta } from "../shared/AuthorMeta.jsx";
import { ValueOriginTag } from "../shared/ValueOriginTag.jsx";
import { fmtMoney } from "../model/portfolioFormat.js";
import { backTarget, maturityBadge, originView, productTypeLabel } from "./investmentDetailModel.js";

const MENU_WIDTH = 220; // tokens-ok: largura do menu ⋯

const swatchColor = (position) => INVESTMENT_CLASS_COLOR[position?.asset_class] ?? INVESTMENT_CLASS_COLOR.unspecified;

function Swatch({ position }) {
  return <span data-swatch aria-hidden="true" style={{ width: SIZE.swatchLg, height: SIZE.swatchLg, borderRadius: RADIUS.swatch, background: swatchColor(position), flex: "none" }} />;
}

/** Selo de vencimento (DI3, R-DI4): bolinha `T.amber`, `T.amberInk` sobre `T.amberLight`. */
function MaturityTag({ text }) {
  return (
    <span data-maturity-tag style={{ ...TYPE.stateTag, display: "inline-flex", alignItems: "center", gap: SPACE[6], padding: PILL_PAD, borderRadius: RADIUS.pill, whiteSpace: "nowrap", color: T.amberInk, background: T.amberLight }}>
      <span aria-hidden="true" style={{ width: SPACE[6], height: SPACE[6], borderRadius: RADIUS.pill, background: T.amber, flex: "none" }} />
      {text}
    </span>
  );
}

function TypeTag({ position, plain = false }) {
  const label = productTypeLabel(position.conditions?.product_type ?? position.product_type);
  if (!label) return null;
  if (plain) return <span data-type-tag style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{label}</span>;
  return <span data-type-tag style={{ ...TYPE.stateTag, color: T.inkMid, background: T.grayLight, padding: PILL_PAD, borderRadius: RADIUS.pill, whiteSpace: "nowrap" }}>{label}</span>;
}

/** “conferido em 30/11 · XP Investimentos” (+ autoria); estimado troca o texto pelo selo (DI4, R-DI2). */
function OriginLine({ position, today, withInstitution }) {
  const origin = originView(position, today);
  const institution = withInstitution && position.institution_name ? ` · ${position.institution_name}` : "";
  return (
    <div data-origin style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: SPACE[6], ...TYPE.note, color: T.inkGhost }}>
      {origin.estimated ? <ValueOriginTag kind="estimated" /> : <span>{origin.text}</span>}
      {institution ? <span>{institution.trim()}</span> : null}
      <AuthorMeta recordedBy={position.author_label} variant="after" />
    </div>
  );
}

/** ⋯ do computador (DI5): `aria-label` “Mais ações: excluir”, um item “Excluir”. */
function MoreMenu({ onDelete }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  return (
    <>
      <Btn ref={ref} variant="outGray" aria-label="Mais ações: excluir" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ width: CONTROL_H.md, height: CONTROL_H.md, padding: 0, color: T.ink }}>⋯</Btn>
      {open ? (
        <AnchoredMenu anchorRef={ref} onClose={() => setOpen(false)} width={MENU_WIDTH} scrim>
          <MenuSection title="Mais ações">
            <MenuItem label="Excluir" tone="danger" onSelect={() => { setOpen(false); onDelete(); }} />
          </MenuSection>
        </AnchoredMenu>
      ) : null}
    </>
  );
}

/** B6 DI1–DI5 (computador) e DI-M2–DI-M5 (celular). O voltar do celular é da barra de cima (`useMobileTop`). */
export function InvestmentHeader({ position, today, isMobile = false, onBack, onEdit, onCheck, onDelete }) {
  const badge = maturityBadge(position, today);
  const value = fmtMoney(position.value);

  if (isMobile) {
    return (
      <header data-block="header" style={{ display: "flex", flexDirection: "column", gap: SPACE[8], minWidth: 0 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: SPACE[8] }}>
          <Swatch position={position} />
          <TypeTag position={position} plain />
          {badge ? <MaturityTag text={badge} /> : null}
        </div>
        <h1 style={{ ...TYPE.largeTitle, margin: 0, color: T.ink, overflowWrap: "anywhere" }}>{position.name}</h1>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[2] }}>
          <span data-value style={{ ...MONEY_SIZES.metric, color: T.ink }}>{value}</span>
          <OriginLine position={position} today={today} withInstitution={false} />
        </div>
        <Btn variant="dark" size="lg" full onClick={onCheck}>Conferir valor</Btn>
      </header>
    );
  }

  const back = backTarget(position);
  return (
    <header data-block="header" style={{ display: "flex", flexDirection: "column", gap: SPACE[12], minWidth: 0 }}>
      <button type="button" data-back onClick={onBack} style={{ ...TYPE.link, color: T.inkMid, background: "transparent", border: 0, padding: 0, height: CONTROL_H.xs, alignSelf: "flex-start", cursor: "pointer", display: "inline-flex", alignItems: "center" }}>
        {`‹ ${back.label}`}
      </button>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: SPACE[16] }}>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6], minWidth: 0 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: SPACE[10] }}>
            <Swatch position={position} />
            <h1 style={{ ...TYPE.emptyTitleMobile, margin: 0, color: T.ink }}>{position.name}</h1>
            <TypeTag position={position} />
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: SPACE[10] }}>
            <span data-value style={{ ...MONEY_SIZES.display, color: T.ink }}>{value}</span>
            {badge ? <MaturityTag text={badge} /> : null}
          </div>
          <OriginLine position={position} today={today} withInstitution />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: SPACE[8], flex: "none" }}>
          <Btn variant="outGray" size="md" onClick={onEdit}>Editar</Btn>
          <Btn variant="dark" size="md" onClick={onCheck}>Conferir valor</Btn>
          <MoreMenu onDelete={onDelete} />
        </div>
      </div>
    </header>
  );
}

/** Cabeçalho do carregando (B6 §5): nome (24) e valor (36) em `SkelText`. */
export function HeaderSkeleton({ isMobile = false, back = null, onBack = null }) {
  return (
    <header data-block="header-loading" style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
      {!isMobile && back ? (
        <button type="button" onClick={onBack} style={{ ...TYPE.link, color: T.inkMid, background: "transparent", border: 0, padding: 0, height: CONTROL_H.xs, alignSelf: "flex-start", cursor: "pointer" }}>{`‹ ${back}`}</button>
      ) : null}
      <SkelText sample="CDB XP 110% do CDI" as="div" style={isMobile ? TYPE.largeTitle : TYPE.emptyTitleMobile} />
      <SkelText sample="R$ 34.180,42" as="div" style={isMobile ? MONEY_SIZES.metric : MONEY_SIZES.display} />
    </header>
  );
}

export { TOUCH_TARGET };
