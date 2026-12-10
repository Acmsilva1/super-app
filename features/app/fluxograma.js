/** Métodos do SuperApp: fluxograma. Aplicados ao protótipo em superApp.js. */
export const fluxogramaMethods = {
  async renderFluxogramaContent(el) {
      window.__SUPERAPP_FLUX_EMBED__ = true;
      el.innerHTML = `
                    <div id="fluxograma-root" class="fluxograma-root">
                        <div id="flux-hub-screen" class="flux-hub-screen">
                            <div class="flux-hub-shell">
                                <div class="flux-hub-hero">
                                                                        <div class="flux-hub-copy">
                                        <h1>Fluxograma</h1>
                                    </div>
                                    <div class="flux-hub-hero-actions">
                                        <span id="flux-hub-status" class="flux-hub-status"></span>
                                        <label class="flux-hub-search" for="flux-hub-search">
                                            <i class="fas fa-magnifying-glass" aria-hidden="true"></i>
                                            <input id="flux-hub-search" type="search" placeholder="Buscar projeto" autocomplete="off" spellcheck="false">
                                        </label>
                                    </div>
                                </div>
                                <div id="flux-hub-error" class="flux-hub-error" role="alert"></div>
                                <div id="flux-hub-cards-wrap" class="flux-hub-cards-wrap">
                                    <button type="button" id="flux-hub-new" class="flux-project-card flux-project-card--new">
                                        <span class="flux-card-new-icon" aria-hidden="true">+</span>
                                        <span class="flux-card-title">Novo projeto</span>
                                        <span class="flux-card-meta">Canvas em branco</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                        <div id="flux-editor-screen" class="flux-editor-screen">
                            <div class="flux-editor-topbar">
                                <button type="button" class="flux-toolbar-btn" id="flux-back-hub" aria-label="Sair" title="Sair">
                                    <i class="fas fa-right-from-bracket" aria-hidden="true"></i>
                                </button>
                                <button type="button" class="flux-toolbar-btn" data-ui-command="openColorModal" aria-label="Cores" title="Cores">
                                    <i class="fas fa-palette" aria-hidden="true"></i>
                                </button>
                                <div class="shape-menu-wrap shape-menu-wrap--topbar">
                                    <button type="button" class="flux-toolbar-btn shape-menu-trigger" id="flux-shapeMenuBtn" data-ui-command="toggleShapeMenu" aria-label="Formas" title="Formas" aria-haspopup="menu" aria-expanded="false">
                                        <i class="fas fa-shapes" aria-hidden="true"></i>
                                    </button>
                                    <div id="flux-shapeMenu" class="shape-menu" hidden role="menu" aria-label="Selecionar forma">
                                        <button type="button" class="shape-menu-item" data-flux-shape="rect" data-ui-command="setNodeShape" data-ui-argument="rect"><i class="far fa-square" aria-hidden="true"></i><span>Retangulo</span></button>
                                        <button type="button" class="shape-menu-item" data-flux-shape="ellipse" data-ui-command="setNodeShape" data-ui-argument="ellipse"><i class="far fa-circle" aria-hidden="true"></i><span>Elipse</span></button>
                                        <button type="button" class="shape-menu-item" data-flux-shape="diamond" data-ui-command="setNodeShape" data-ui-argument="diamond"><i class="far fa-gem" aria-hidden="true"></i><span>Losango</span></button>
                                        <button type="button" class="shape-menu-item" data-flux-shape="hexagon" data-ui-command="setNodeShape" data-ui-argument="hexagon"><i class="fas fa-certificate" aria-hidden="true"></i><span>Hexagono</span></button>
                                    </div>
                                </div>
                                <button type="button" class="flux-toolbar-btn" data-ui-command="addNode" aria-label="Novo nó" title="Novo nó">
                                    <i class="fas fa-square-plus" aria-hidden="true"></i>
                                </button>
                                <button type="button" class="flux-toolbar-btn" data-ui-command="centerView" aria-label="Centralizar" title="Centralizar">
                                    <i class="fas fa-bullseye" aria-hidden="true"></i>
                                </button>
                                <button type="button" class="flux-toolbar-btn" data-ui-command="exportToPNG" aria-label="Baixar PNG da tela inteira" title="Baixar PNG da tela inteira">
                                    <i class="fas fa-download" aria-hidden="true"></i>
                                </button>
                            </div>
                            <div id="flux-colorModal" class="modal" aria-hidden="true">
                                <div class="flux-color-modal">
                                    <div class="flux-color-modal-head">
                                        <div>
                                            <h3>Cores</h3>
                                            <p>Escolha uma cor para o fluxo.</p>
                                        </div>
                                        <button type="button" class="flux-toolbar-btn" data-ui-command="closeColorModal" aria-label="Fechar cores" title="Fechar cores">
                                            <i class="fas fa-xmark" aria-hidden="true"></i>
                                        </button>
                                    </div>
                                    <div class="flux-color-preview-item" title="Cor atual do item selecionado">
                                        <span id="flux-currentColorSwatch" class="flux-color-preview-swatch is-empty"></span>
                                        <span id="flux-currentColorText">Sem selecao</span>
                                    </div>
                                    <div class="flux-color-preview-item" title="Última cor usada">
                                        <span id="flux-activeColorSwatch" class="flux-color-preview-swatch"></span>
                                        <span id="flux-activeColorText">#D1D5DB</span>
                                    </div>
                                    <button type="button" class="sec" style="width:100%;margin-top:0.6rem;" data-ui-command="resetActiveColor">
                                        Resetar para cinza original
                                    </button>
                                    <div id="flux-colorPalette" class="flux-color-palette" role="group" aria-label="Paleta de cores"></div>
                                </div>
                            </div>
                        <div class="flux-editor-shell">
                            <div class="flux-fc-editor-top">
                                <button type="button" class="sec mini" id="flux-back-hub">Meus projetos</button>
                                <span id="flux-autosave-status" style="font-size:0.78rem;flex:1;min-width:120px;"></span>
                            </div>
                            <div class="flux-fc-header-wrap">
                                <div>
                                    <h1>Criador de Fluxograma</h1>
                                    <p>Organize suas ideias</p>
                                </div>
                                <div class="menu-tools">
                                    <label>Conexão</label>
                                    <select id="flux-connectionTypeSelect">
                                        <option value="arrow">Seta ida</option>
                                        <option value="both">Seta ida/volta</option>
                                        <option value="line">Fio direto</option>
                                        <option value="curve">Curva suave</option>
                                    </select>
                                    <button type="button" class="sec mini" id="flux-disconnectActionBtn" data-ui-command="toggleDisconnectFromMenu" title="Selecione um no, clique em Desconectar ns e depois toque no no destino">Desconectar ns</button>
                                    <label>Cores</label>
                                    <div id="flux-colorPalette" class="flux-color-palette" role="group" aria-label="Paleta de cores"></div>
                                    <span class="flux-color-preview-item" title="Cor atual do item selecionado">
                                        <span id="flux-currentColorSwatch" class="flux-color-preview-swatch is-empty"></span>
                                        <span id="flux-currentColorText">Sem selecao</span>
                                    </span>
                                    <span class="flux-color-preview-item" title="Última cor usada">
                                        <span id="flux-activeColorSwatch" class="flux-color-preview-swatch"></span>
                                        <span id="flux-activeColorText">#D1D5DB</span>
                                    </span>
                                </div>
                                <div class="flux-fc-stats">
                                    <span>Nos: <b id="flux-totalNodes">0</b></span>
                                    <span>Conexões: <b id="flux-totalConnections">0</b></span>
                                    <span>Conectados: <b id="flux-connectedNodes">0</b></span>
                                </div>
                                <div class="flux-fc-actions">
                                    <button type="button" class="sec" data-ui-command="renameProject">Renomear Projeto</button>
                                    <button type="button" class="sec" id="flux-viewModeBtn" data-ui-command="toggleViewMode">Visualizar</button>
                                </div>
                            </div>
                        <div class="flux-fc-container">
                            <div class="flux-fc-grid">
                                <div class="flux-fc-card">
                                    <h2>Canvas do Fluxograma</h2>
                                    <div id="flux-statusMessage" class="status"></div>
                                    <div class="canvas-scroll" id="flux-canvasScroll">
                                        <div class="canvas-wrap" id="flux-canvasWrap">
                                            <canvas id="flux-canvas"></canvas>
                                            <textarea id="flux-nodeEditText" spellcheck="false"></textarea>
                                            <input id="flux-freeTextEdit" type="text" spellcheck="false" maxlength="80">
                                            <div id="flux-renderView"></div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div class="fab-wrap">
                            <button type="button" class="fab fab-add" data-ui-command="addNode" aria-label="Adicionar no">+</button>
                            <button type="button" class="fab sec" data-ui-command="addTextLabel" aria-label="Adicionar texto curto" title="Adicionar texto curto" style="font-size:1rem;font-weight:700;">T</button>
                            <button type="button" class="fab fab-link" data-ui-command="toggleConnectionFromMenu" aria-label="Conectar nos" title="Conectar nos">&#128279;</button>
                            <button type="button" class="fab fab-center" data-ui-command="centerView" aria-label="Centralizar visao">&#9678;</button>
                            <button type="button" class="fab fab-del" data-ui-command="deleteNode" aria-label="Apagar no selecionado">&#128465;</button>
                            <button type="button" class="fab fab-dl" data-ui-command="exportToPNG" aria-label="Baixar PNG da tela inteira" title="Baixar PNG da tela inteira (divide em 2 páginas se for muito grande)">&#8681;</button>
                        </div>
                        <div id="flux-renameModal" class="modal">
                            <div>
                                <div style="font-size:1.08rem;font-weight:700;margin-bottom:.8rem">Renomear Projeto</div>
                                <input id="flux-projectNameInput" type="text" placeholder="Nome do projeto">
                                <div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem">
                                    <button type="button" class="sec" data-ui-command="closeRenameModal">Cancelar</button>
                                    <button type="button" class="pri" data-ui-command="saveProjectName">Salvar</button>
                                </div>
                            </div>
                        </div>
                        </div>
                    </div>`;
      try {
          const mod = await import('../fluxograma/index.js');
          const shell = await import('../fluxograma/cloudSync.js');
          await shell.initFluxogramaApp(mod);
      } catch (err) {
          console.error(err);
          el.innerHTML = '<div class="app-error"><i class="fas fa-exclamation-triangle"></i> No foi possvel carregar o Fluxograma. Verifique o console.</div>';
      }
  },

  async renderCalendarioContent(el) {
      el.innerHTML = '<div class="app-error"><i class="fas fa-ban"></i> Modulo Agenda removido definitivamente.</div>';
  },
};
