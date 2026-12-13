import { ONBOARDING_TIMEZONE_NOTICE } from "./onboardingTimezone.js";

const ONBOARDING_WARNINGS_SUFFIX = "Você pode cadastrar isso agora pelo menu lateral.";
/** O texto do aviso do cadastro: os avisos juntos mais o convite a cadastrar pelo menu. */
export function onboardingWarningsText(warnings) {
  // O aviso do fuso aponta para Perfil › Organização: o convite do menu lateral não vale para ele.
  const ordinary = (warnings ?? []).filter((warning) => warning !== ONBOARDING_TIMEZONE_NOTICE);
  const timezone = (warnings ?? []).includes(ONBOARDING_TIMEZONE_NOTICE) ? [ONBOARDING_TIMEZONE_NOTICE] : [];
  return [...(ordinary.length > 0 ? [`${ordinary.join(" ")} ${ONBOARDING_WARNINGS_SUFFIX}`] : []), ...timezone].join(" ");
}
