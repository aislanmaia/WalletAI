import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import { VitePWA } from "vite-plugin-pwa";

// Tokens: T.bg em src/ui/tokens.js (este arquivo roda em Node, sem importar o módulo de UI).
const BRAND_BG = "#F8F7F5";

// Kill switch do PWA: VITE_PWA_KILL_SWITCH=1 nas variáveis de build do Cloudflare Pages (ou .env.production) + novo deploy.
// O sw.js publicado passa a se autodestruir (desregistra e limpa caches) e src/main.jsx para de registrar,
// então o desregistro se mantém. Para religar: remover a variável e publicar de novo.
// Lido via loadEnv para valer a mesma fonte que o import.meta.env do src/main.jsx (.env* + ambiente).
function isPwaKillSwitchOn(mode: string) {
  return loadEnv(mode, process.cwd(), "VITE_").VITE_PWA_KILL_SWITCH === "1";
}

// Identificador do build gravado no sw.js. Sem ele o sw.js sairia idêntico a cada deploy (o precache só tem
// offline.html e ícones) e o navegador nunca acharia versão nova — o aviso "Atualizar" não apareceria.
const BUILD_ID = process.env.CF_PAGES_COMMIT_SHA || Date.now().toString(36);

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    {
      name: "fincla-dev-no-store",
      configureServer(server) {
        if (process.env.VITE_DEV_NO_STORE !== "1") return;
        server.middlewares.use((req, res, next) => {
          const url = req.url ?? "";
          if (!url.startsWith("/node_modules/.vite/deps/")) {
            const origSetHeader = res.setHeader.bind(res);
            res.setHeader = ((name: string, value: number | string | readonly string[]) => {
              if (typeof name === "string" && name.toLowerCase() === "cache-control") {
                return origSetHeader(name, "private, no-store");
              }
              return origSetHeader(name, value);
            }) as typeof res.setHeader;
            const origWriteHead = res.writeHead.bind(res);
            res.writeHead = ((statusCode: number, ...rest: unknown[]) => {
              const last = rest[rest.length - 1];
              if (last && typeof last === "object" && !Array.isArray(last)) {
                const hdrs = { ...(last as Record<string, unknown>) };
                for (const k of Object.keys(hdrs)) {
                  if (k.toLowerCase() === "cache-control") delete hdrs[k];
                }
                hdrs["Cache-Control"] = "private, no-store";
                rest[rest.length - 1] = hdrs;
              } else {
                origSetHeader("Cache-Control", "private, no-store");
              }
              return (origWriteHead as (...args: unknown[]) => typeof res)(statusCode, ...rest);
            }) as typeof res.writeHead;
            origSetHeader("Cache-Control", "private, no-store");
          }
          next();
        });
      },
    },
    VitePWA({
      // Registro explícito em src/main.jsx (nunca no admin). Sem script injetado.
      injectRegister: false,
      // "prompt": a versão nova só assume quando a pessoa toca em "Atualizar".
      registerType: "prompt",
      // SW próprio (src/pwa/sw.js): navegação só na rede + offline.html, sem index.html em cache.
      strategies: "injectManifest",
      srcDir: "src/pwa",
      filename: "sw.js",
      // Kill switch: ver PWA_KILL_SWITCH no topo do arquivo.
      selfDestroying: isPwaKillSwitchOn(mode),
      devOptions: { enabled: false },
      injectManifest: {
        // Só o essencial offline entra no precache (poucos KB). Os assets com hash vão por cache em runtime
        // (CacheFirst, ver src/pwa/sw.js) — nada de baixar vários MiB na primeira visita em dados móveis.
        // As imagens dos avisos também: o aviso as leva dentro de si, sem depender de rede (src/pwa/pushPayload.js).
        globPatterns: ["offline.html", "badge-96.png", "icon-192.png", "push-icons/*.png"],
        globIgnores: ["**/index.html"],
        // Amarra a revisão do offline.html ao build: todo deploy muda o sw.js e dispara o aviso de versão nova.
        manifestTransforms: [
          async (entries) => ({
            manifest: entries.map((e) => (e.url === "offline.html" ? { ...e, revision: `${e.revision}-${BUILD_ID}` } : e)),
            warnings: [],
          }),
        ],
      },
      manifest: {
        name: "Fincla",
        short_name: "Fincla",
        description: "Fincla - Assistente Financeiro Inteligente. Controle suas finanças, acompanhe transações, cartões e metas em um só lugar.",
        lang: "pt-BR",
        start_url: "/",
        scope: "/",
        display: "standalone",
        // A link tapped while the app is already open reuses that window instead of opening a second one.
        launch_handler: { client_mode: ["navigate-existing", "auto"] },
        background_color: BRAND_BG,
        theme_color: BRAND_BG,
        icons: [
          { src: "/app-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
        shortcuts: [
          { name: "Transações", short_name: "Transações", url: "/transactions", icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }] },
          { name: "Cartões", short_name: "Cartões", url: "/cards", icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }] },
          { name: "Planejar", short_name: "Planejar", url: "/planning", icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }] },
        ],
      },
    }),
  ],
  test: {
    environment: "node",
    globals: false,
    include: ["src/**/*.{test,spec}.{js,jsx,ts,tsx}"],
    setupFiles: ["./src/test/vitest-setup.js"],
    // O aparelho dos testes fica em UTC (ver o comentário do arquivo): senão o dia dele coincide com o da organização em São Paulo.
    globalSetup: ["./src/test/globalTimezone.js"],
    environmentMatchGlobs: [["**/*.rtl.test.*", "jsdom"]],
    /* 45 s, não os 5 s padrão — e o número vem de MEDIÇÃO, não de estimativa.
       Primeiro escrevi aqui que "isolado, todo arquivo passa em menos de 3 s".
       Era falso, e era a justificativa central da mudança. Medido de verdade,
       rodando `TransacoesPage.rtl.test.jsx` SOZINHO, sem disputa de pool: o
       arquivo leva ~220 s e os testes mais lentos dão 29,8 · 28,8 · 19,4 ·
       17,2 · 10,7 s. Ou seja, não é só saturação de máquina: estes testes são
       lentos de verdade, porque o orçamento do Vitest cobre o corpo inteiro e
       um `render` desta página com 20+ linhas custa segundos.
       O teto acomoda essa realidade em vez de fingir que ela não existe — mas
       acomodar não é resolver: enquanto ele estiver alto, uma regressão de 2 s
       para 25 s passa calada. A dívida real é a lentidão, e ela merece PR
       próprio.
       Um caso é pior que os outros e vale nome: "criar saved view persiste em
       localStorage por org" foi observado em 7,0 · 14,0 · 25,8 e uma vez 184 s.
       Esse não é lento, é errático — provavelmente uma espera que só resolve
       por fallback. Se você veio parar aqui por causa dele, o conserto é o
       teste, não o teto.
       Os oito `{ timeout: 15000 }` por `describe` saíram junto: nasceram do
       mesmo aperto, mas espalhados por arquivo tinham virado o contrário do que
       prometiam — REBAIXAVAM o teto global. */
    testTimeout: 45_000,
    /* Two workers, not Vitest's default of one per CPU minus one (7 here).
       Each worker carries its own jsdom and module graph: two directories of
       this suite peaked at 17 processes and ~1.9 GB. Several agent sessions run
       the suite at the same time on a 13 GB machine, and on 2026-11-29 that
       alone got processes OOM-killed. Raise it on a machine of your own with
       `npx vitest run --maxWorkers=N`. */
    maxWorkers: 2,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 3000,
    host: true,
    // DNS rebinding protection do Vite 5+ rejeita Host headers fora do
    // allowlist por padrão. Liberamos os hostnames do tunnel cloudflared
    // usado em dev (`dev.fincla.com.br`) e mantemos loopback para o
    // fallback offline. Em build de produção este bloco é ignorado.
    allowedHosts: [
      "localhost",
      "127.0.0.1",
      "dev.fincla.com.br",
      ".fincla.com.br",
    ],
  },
  preview: {
    port: 3000,
    host: true,
  },
}));
