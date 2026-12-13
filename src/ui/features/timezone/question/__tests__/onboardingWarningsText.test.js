import { describe, expect, it } from "vitest";

import { ONBOARDING_TIMEZONE_NOTICE } from "../../onboarding/onboardingTimezone.js";
import { onboardingWarningsText } from "../../../../App.jsx";

const SUFFIX = "Você pode cadastrar isso agora pelo menu lateral.";
const INVITE = "Não foi possível enviar o convite para a@b.com. Tente de novo em Perfil › Membros.";

// Orquestrador (13/12, de T-1): o aviso do fuso não leva o "cadastre pelo menu lateral" (a linha do fuso não se cadastra pelo menu).
describe("onboardingWarningsText", () => {
  it("keeps the 'register from the side menu' suffix for ordinary warnings", () => {
    expect(onboardingWarningsText([INVITE])).toBe(`${INVITE} ${SUFFIX}`);
  });
  it("shows the timezone notice alone, without the suffix", () => {
    expect(onboardingWarningsText([ONBOARDING_TIMEZONE_NOTICE])).toBe(ONBOARDING_TIMEZONE_NOTICE);
  });
  it("with both: the suffix follows only the ordinary warnings, the timezone notice stays last and clean", () => {
    expect(onboardingWarningsText([ONBOARDING_TIMEZONE_NOTICE, INVITE])).toBe(`${INVITE} ${SUFFIX} ${ONBOARDING_TIMEZONE_NOTICE}`);
    expect(onboardingWarningsText([INVITE, ONBOARDING_TIMEZONE_NOTICE])).toBe(`${INVITE} ${SUFFIX} ${ONBOARDING_TIMEZONE_NOTICE}`);
  });
});
