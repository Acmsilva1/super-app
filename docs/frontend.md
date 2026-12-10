# Super App — Frontend

Documentação do shell PWA, autenticação na UI, carregamento de módulos e comportamento de cada micro-app.

## Visão geral

- **Shell:** `index.html` só com a marcação; CSS em `styles/` (um arquivo por módulo) e lógica em módulos ES em `features/app/`
- **Build:** Vite gera pacotes com hash em `dist/assets/` (`npm run build`); sem build, `SERVE_SOURCE=true` serve o código-fonte direto
- **PWA:** `manifest.json`, `sw.js`, `offline.html`, ícones `icon-*.png`
- **Gráficos:** ECharts 5 (CDN)
- **Animações:** Motion 11 (`components/vendor/motion.js`)
- **Fontes:** Orbitron + Space Grotesk; ícones Font Awesome 6

Produção: `super-app-go.duckdns.org`

## Arquitetura do shell

```text
index.html
  ├── Auth Supabase (login, cadastro, biometria)
  ├── Grid de apps (GET /api/apps)
  ├── Janelas modais por micro-app
  └── import() dinâmico de features/
```

### Classe principal

O shell expõe métodos internos para:
- Renderizar catálogo de apps após login
- Abrir/fechar janela de micro-app (`openAppWindow`)
- Carregar conteúdo via `loadAppContent(appId, container)`
- Injetar Bearer token em todas as chamadas `fetch('/api/*')`

### Service Worker (`sw.js`)

Cache de assets estáticos para uso offline parcial. Headers configurados em `server.js` para `sw.js` e `manifest.json`.

## Autenticação (UI)

Fluxos implementados no shell:
1. **Login** — email/senha via Supabase Auth
2. **Cadastro** — criação de conta
3. **Biometria** — digital/Face ID no aparelho (quando habilitada)

Após login:
- Token armazenado na sessão Supabase
- Todas as requisições API incluem `Authorization: Bearer ...`
- Catálogo filtrado por role (admin vê todos; beta vê só Financeiro)

Config pública: `GET /api/auth-config`

## Carregamento de micro-apps

| App ID | Carregamento | Arquivo |
|---|---|---|
| `financeiro` | Inline no shell | Lógica embutida em `index.html` |
| `lista_compras` | Inline no shell | Lógica embutida em `index.html` |
| `fluxograma` | Dynamic import | `features/fluxograma/index.js` + `cloudSync.js` |

Padrão de cleanup ao fechar janela:
```javascript
if (container._cleanup) container._cleanup();
```

---

## Módulo: Financeiro

Implementado diretamente no `index.html`.

Funcionalidades:
- Dashboard mensal (receitas, despesas fixas/variadas, saldo)
- Gráficos ECharts (pizza, barras, histórico anual)
- CRUD de lançamentos com `tipo_registro`
- Poupança e metas
- Analista financeiro (`GET /api/financeiro-analista`)
- Cache client-side: `lib/financeiroAnualCache.js`

---

## Módulo: Lista de compras

Implementado no `index.html`.

Funcionalidades:
- Lista com checkbox de comprado
- Prioridade e categorias
- Toggle, reset e exclusão em massa via API

Modelo: `features/lista_compras/model/itemLista.js`

---

## Módulo: Fluxograma

Arquivos:
| Arquivo | Papel |
|---|---|
| `features/fluxograma/index.js` | Editor visual (nós, conexões) |
| `features/fluxograma/cloudSync.js` | Sync com Supabase |
| `features/fluxograma/model/flowchartModel.js` | Modelo de dados |
| `features/fluxograma/service/flowchartService.js` | Regras de persistência |
| `features/fluxograma/service/exportPngService.js` | Export PNG server-side |

Comportamento:
- Rascunho em `localStorage` enquanto edita
- Projetos salvos na nuvem via `/api/fluxograma`
- Export PNG via `/api/fluxograma-export`

---

## Estilo e UX

- Tema escuro com gradientes aurora (`--primary`, `--accent`)
- Layout responsivo mobile-first (`viewport-fit=cover`)
- Janelas modais estilo desktop para cada app
- Análise UX automatizada: `npm run test:ux`

## Scripts de desenvolvimento

```bash
npm install
npm run dev          # servidor local com /api/*
npm test             # testes unitários + API
npm run test:ux      # validação de componentes no index.html
```

Variáveis locais (`.env` — não commitar):
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`

## Testes frontend

| Arquivo | Cobertura |
|---|---|
| `scripts/ux-component-analyst.cjs` | Análise estática do shell |

## Estrutura do front (Vite, stores e PWA)

| Parte | Onde |
|---|---|
| Classe `SuperApp` e mixins | `features/app/core.js`, `superApp.js` e um arquivo por área (`financeiro.js`, `listaCompras.js`, `windows.js`…) |
| Estado por módulo | `features/app/store.js` (store genérico), `features/financeiro/store.js`, `features/lista_compras/store.js`; o estado não fica em propriedades de elementos do DOM |
| HTML puro (dados entram, HTML sai) | `features/financeiro/fixasView.js`, `features/lista_compras/view.js` |
| Atualização parcial | `features/financeiro/fixasPatch.js`: o toggle Pago move só a linha e ajusta contadores e totais; se a linha não estiver na tela, a tela inteira é redesenhada |
| Build e servidor | `vite.config.js`; `server.js` serve `dist/` (`/assets` imutável por 1 ano) quando existir; o Dockerfile roda o build |
| Service worker | `sw.js`: shell guardado na instalação, `/assets/` cache primeiro, CSS e imagens stale-while-revalidate, JS sem hash rede primeiro, `/api/` sempre rede |
| Offline | `features/app/offlineData.js` guarda o último estado das leituras do Financeiro e da Lista de compras no aparelho (apagado no logout); `offline.html` mostra esses dados quando não há shell guardado |

Aviso de nova versão: `app-version.json` é consultado a cada 15 s e o `sw.js` novo fica em espera até o usuário tocar em **Atualizar agora**.
