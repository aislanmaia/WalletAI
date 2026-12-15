/**
 * Linhas da tabela R11 (`clientAccountStrip.writeSurfaces.rtl.test.jsx`) das telas da PESSOA (sessão, aparelho, conectores de IA)
 * e das que só leem. Nenhuma delas grava na conta de um cliente: ou ficam fora da visão do cliente, ou não escrevem.
 */
const PERSONAL = "belongs to the signed-in person (device / connector), not the client's account";

export const WRITERS = {
  "App.jsx": { exempt: "app shell: its saves are session and onboarding of the signed-in person; client screens carry their own strips" },
  "features/auth/LoginPage.jsx": { exempt: "login happens before any client is chosen" },
  "features/passkeys/PasskeySettings.jsx": { exempt: "renders nothing with a client chosen (isClientView -> null)" },
  "features/settings/PushNotificationsSettings.jsx": { exempt: "device subscription of the person; off with a client chosen (isClientView)" },
  "features/passkeys/PasskeyOffer.jsx": { exempt: PERSONAL },
  "features/passkeys/PasskeyPasswordPrompt.jsx": { exempt: PERSONAL },
  "features/aiApps/AiAppsSection.jsx": { exempt: "AI app connections live in Perfil, which the client view hides (SPEC section 3)" },
  "features/aiApps/AppGuides.jsx": { exempt: "AI app connections live in Perfil, which the client view hides (SPEC section 3)" },
  "features/aiApps/WritesPanel.jsx": { exempt: "AI app connections live in Perfil, which the client view hides (SPEC section 3)" },
  "pages/OAuthConsentPage.jsx": { exempt: "consent page of the signed-in person, outside the shell (no client view)" },
  "pages/RelatoriosPage.jsx": { readonly: "reports only read and export; its budget and recurrence hooks are read here" },
};
