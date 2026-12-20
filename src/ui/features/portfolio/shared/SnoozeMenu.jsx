import React from "react";

import { AnchoredMenu } from "../../../components/AnchoredMenu.jsx";
import { BottomSheet } from "../../../components/BottomSheet.jsx";
import { MenuItem, MenuSection } from "../../../components/MenuSection.jsx";
import { SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { snoozeOptionList, snoozeSheetTitle } from "./alertModel.js";

const EMPTY = "Não há datas para adiar este aviso.";

/**
 * Menu de adiar (R-AV5, AV-M4): só as datas que o servidor mandou em `snooze_options`, com rótulo e dd/mm. A tela não
 * calcula data nenhuma: escolher manda o `until` pronto (`onPick(until)`). Desktop: menu ancorado no botão, cabeçalho
 * “Lembrar de novo”, Esc fecha. Celular: folha “Adiar o aviso do/de …” com “Cancelar”.
 */
export function SnoozeMenu({ alert, today, anchorRef, isMobile = false, onPick, onClose }) {
  const options = snoozeOptionList(alert, today);
  const items = options.map((option) => (
    <MenuItem key={option.key} label={option.label} mobile={isMobile} onSelect={() => onPick(option.until)} />
  ));
  const empty = <p style={{ ...TYPE.support, color: T.inkMid, margin: 0, padding: `${SPACE[8]}px ${SPACE[14]}px` }}>{EMPTY}</p>;

  if (isMobile) {
    return (
      <BottomSheet native title={snoozeSheetTitle(alert)} closeLabel="Cancelar" onClose={onClose}>
        <div role="menu" aria-label={snoozeSheetTitle(alert)}>{options.length ? items : empty}</div>
      </BottomSheet>
    );
  }
  return (
    <AnchoredMenu anchorRef={anchorRef} onClose={onClose} width={300} role="menu" aria-label="Lembrar de novo">
      <MenuSection title="Lembrar de novo">{options.length ? items : empty}</MenuSection>
    </AnchoredMenu>
  );
}
