/**
 * R11 table rows (`clientAccountStrip.writeSurfaces.rtl.test.jsx`) for the "Carteira de Investimentos" area.
 *
 * Every portfolio write window is a `DialogFrame` (`features/portfolio/shared/CheckValueDialog.jsx`): it draws the strip
 * on the desktop window and on the phone full screen, and the phone sheet gets it from `BottomSheet writes="change"`.
 * Ids: `portfolio-dialog-desktop`, `portfolio-dialog-mobile-screen`, `portfolio-dialog-mobile-sheet`.
 */

export const WRITERS = {
  // Check today's value (E13/E14): desktop window or phone full screen.
  "features/portfolio/shared/CheckValueDialog.jsx": { strip: ["portfolio-dialog-desktop", "portfolio-dialog-mobile-screen"] },
  // Answer a past month / declare money in or out (E15/E16): desktop window or phone sheet.
  "features/portfolio/shared/PastFlowAnswerDialog.jsx": { strip: ["portfolio-dialog-desktop", "portfolio-dialog-mobile-sheet"] },
};
