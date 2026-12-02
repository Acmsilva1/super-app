import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { renderDietFoodCard } from '../../features/saude/dietNutritionView.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const source = fs.readFileSync(path.join(root, 'features/saude/index.js'), 'utf8');
const waterDropSource = fs.readFileSync(path.join(root, 'features/saude/waterDropVisual.js'), 'utf8');

describe('UI mobile do módulo Saúde', () => {
  it('isola a paginação do menu nav global no mobile', () => {
    expect(source).toContain('<div class="saude-pagination" role="navigation"');
    expect(source).not.toContain('<nav class="saude-pagination"');
    expect(source).toContain('data-saude-page="${page}"');
  });

  it('mantém lista mobile sem rolagem horizontal', () => {
    expect(source).toContain('@media (max-width: 760px)');
    expect(source).toContain('.saude-table-wrap { width: 100%; overflow: hidden;');
    expect(source).toContain('.saude-table tr { display: grid;');
  });

  it('usa refeições estruturadas, modal de item e cards expansíveis em Dietas', () => {
    expect(source).toContain('DIET_MEALS');
    expect(source).toContain('data-saude-action="add-diet-item"');
    expect(source).toContain('data-diet-item-form');
    expect(source).toContain('label for="diet-item-name">Alimento');
    expect(source).toContain('Quantidade');
    expect(source).toContain('Observação (opcional)');
    expect(source).not.toContain('id="diet-objetivo"');
    expect(source).not.toContain('id="diet-descricao"');
    expect(source).toContain('class="saude-diet-card" data-saude-action="view-diet"');
    expect(source).toContain('state.dietModal = \'detail\'');
    expect(source).toContain('data-saude-action="edit-diet"');
    expect(source).toContain('data-saude-action="delete-diet"');
    expect(source).toContain('renderDietFoodCard(');
    expect(source).not.toContain("action === 'preview-diet-food'");
    expect(source).not.toContain('data-diet-food-preview-backdrop');
    expect(source).toContain("portal.id = 'saude-modal-portal'");
    expect(source).toContain('place-items: center');
    expect(source).not.toContain('name="dia_${number}_conteudo"');
  });

  it('expande os detalhes nutricionais no próprio cartão de alimento', () => {
    const html = renderDietFoodCard({ nome: 'Ovo inteiro', quantidade: '2 unidades', observacao: 'Cozido' });
    expect(html).toContain('<details class="diet-food-card">');
    expect(html).toContain('<summary>');
    expect(html).toContain('class="diet-food-details__body"');
    expect(html).toContain('Cozido');
    expect(html).not.toContain('data-saude-action="preview-diet-food"');
  });

  it('substitui confirmações nativas por um alertdialog visual em todo o módulo', () => {
    expect(source).toContain('function requestSaudeConfirmation(');
    expect(source).toContain('role="alertdialog"');
    expect(source).toContain('data-saude-confirm="cancel"');
    expect(source).toContain('data-saude-confirm="accept"');
    expect(source).toContain("event.key === 'Escape'");
    expect(source).toContain("title: 'Excluir acompanhamento de água?'");
    expect(source).toContain("title: 'Excluir medição?'");
    expect(source).toContain("title: 'Remover alimento?'");
    expect(source).toContain("title: 'Excluir dieta?'");
    expect(source).toContain("title: 'Excluir alimento?'");
    expect(source).not.toMatch(/(?:globalThis\.)?confirm\s*\(/);
  });

  it('mostra uma confirmação visual de sucesso após concluir exclusões', () => {
    expect(source).toContain('function showSaudeSuccess(');
    expect(source).toContain('showAppConfirmation(message)');
    expect(source).toContain("if (value?.type === 'success') showAppConfirmation(value.text)");
    expect(source).toContain('Acompanhamento de água excluído com sucesso.');
    expect(source).toContain('Medição excluída com sucesso.');
    expect(source).toContain('Alimento removido da refeição.');
    expect(source).toContain('Dieta excluída com sucesso.');
    expect(source).toContain('Item excluído com sucesso.');
    expect(source).toContain("state.notice.type !== 'success'");
  });

  it('oferece perfis familiares com formulario, IMC e linha do tempo responsiva', () => {
    expect(source).toContain('data-saude-action="open-profiles"');
    expect(source).toContain('data-saude-profile-form');
    expect(source).toContain('name="data_medicao"');
    expect(source).toContain('Data da medição');
    expect(source).toContain("data_medicao: String(values.get('data_medicao') || '')");
    expect(source).toContain('state.profileDraft = { ...blankProfileDraft(), ...profile }');
    expect(source).toContain('data-saude-action="edit-measurement"');
    expect(source).toContain('data-saude-action="delete-measurement"');
    expect(source).toContain('Esta ação não poderá ser desfeita.');
    expect(source).toContain('Linha do tempo · Peso e IMC ·');
    expect(source).not.toContain('Linha do tempo · Água ·');
    expect(source).toContain('calcularImc(profile.peso_kg, profile.altura_cm)');
    expect(source).toContain('saude-profile-detail');
    expect(source).toContain('.saude-profile-form__grid { grid-template-columns: 1fr; }');
  });

  it('segue o padrão bancário do Financeiro com subtelas, voltar, rodapé fixo e FAB', () => {
    expect(source).toContain("const PROFILE_SCREENS = ['hub', 'peso', 'dietas', 'alertas', 'treinos']");
    expect(source).toContain('<main class="saude-root fin-bank');
    expect(source).toContain('class="fin-topbar"');
    expect(source).toContain('class="fin-back" data-saude-action="${action}"');
    expect(source).toContain('<div class="fin-footer"><div class="fin-footer__inner">');
    expect(source).toContain('--fin-footer-h');
    expect(source).toContain('data-saude-action="profile-screen" data-screen="${screen}"');
    expect(source).toContain("renderBackButton('profile-screen', 'Voltar ao perfil', ' data-screen=\"hub\"')");
    expect(source).toContain('class="fin-topbar__add" data-saude-action="${action}"');
    expect(source).toContain("addButton: renderAddButton('add-profile', 'Novo perfil')");
    expect(source).toContain("renderAddButton('adjust-weight', 'Registrar peso'");
    expect(source).toContain("renderAddButton('add-diet', 'Nova dieta')");
    expect(source).not.toContain('class="fin-fab"');
    expect(source).toContain('profileScreen: state.profileScreen');
    expect(source).not.toContain('state.profileScreen = normalizeProfileScreen(checkpoint?.profileScreen)');
    expect(source).not.toContain('class="saude-hero"');
  });

  it('oferece um card de consumo de agua com checks em modal e historico diario', () => {
    expect(source).toContain('data-saude-action="open-water-tracker"');
    expect(source).toContain('data-saude-action="add-water-ml"');
    expect(source).toMatch(/from '\.\/waterDropVisual\.js(\?v=[^']+)?'/);
    expect(source).toContain('renderWaterDropHtml(state.waterToday)');
    expect(waterDropSource).toContain('data-water-drop-fill');
    expect(waterDropSource).toContain('saude-water-drop__bubble');
    expect(waterDropSource).toContain('saude-water-drop__shell');
    expect(waterDropSource).toContain('saude-water-drop__pool');
    expect(waterDropSource).toContain('animateFillFrom');
    expect(source).toContain('data-water-goal-form');
    expect(source).toContain('Histórico diário');
    expect(source).toContain('role="dialog" aria-modal="true"');
    expect(source).toContain('syncWaterWithHealthProfile(state, healthProfile)');
    expect(source).toContain('if (isLocalWaterStorageMode())');
    expect(source).toContain("if (method === 'POST') return saveLocalWaterGoal(payload)");
    expect(source).toContain('data-water-modal-backdrop');
    expect(source).toContain("event.target.matches('[data-water-modal-backdrop]')");
    expect(source).toContain('is-splash');
    expect(source).toContain('@keyframes saude-water-droplets');
    expect(source).toContain('@media (prefers-reduced-motion: reduce)');
    expect(source).toContain('const motion = globalThis.motion || globalThis.Motion');
    expect(source).toMatch(/syncWaterTrackerDom\(container,\s*state/);
    expect(source).toContain('motion.animate(button');
    expect(source).toContain('function showWaterCelebration(container, state)');
    expect(source).toContain('if (fillBefore<100 && waterIntakePercent(state.waterToday)>=100)');
    expect(source).toContain('showWaterCelebration(container, state)');
    expect(source).toContain('refreshWaterVictoryPresentation');
    expect(waterDropSource).toContain('saude-water-drop__success-flag');
    expect(waterDropSource).toContain('data-water-drop-success');
    expect(source).toContain('removeWaterCelebration');
    expect(source).toContain('profile_id: state.waterProfileId');
    expect(source).toContain("payload && method !== 'GET' && method !== 'HEAD'");
    expect(source).not.toContain('data-water-profile-form');
    expect(source).not.toContain('data-saude-action="open-water-profile"');
    expect(source).not.toContain("action: 'delete-profile'");
  });

  it('mantém checks e histórico no modal de água ligado ao perfil de saúde', () => {
    const modalStart = source.indexOf('function renderWaterModal(state)');
    const modalEnd = source.indexOf('function syncWaterTrackerDom(', modalStart);
    const modalSource = source.slice(modalStart, modalEnd);

    expect(modalSource).toContain('saude-water-amounts');
    expect(modalSource).toContain('Histórico diário');
    expect(modalSource).toContain('renderDailyWaterHistory(state.waterHistory)');
    expect(modalSource.indexOf('saude-water-amounts')).toBeLessThan(modalSource.indexOf('Histórico diário'));
    expect(source).toContain('.saude-table-wrap.saude-water-history-list { max-height: calc(10 * (var(--saude-water-log-font) * var(--saude-water-log-leading) + var(--saude-water-log-pad-y)) + 9px); overflow-x: hidden; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; }');
    expect(source).toContain('.saude-table-wrap.saude-water-history-list { max-height: calc(10 * (var(--saude-water-log-font) * var(--saude-water-log-leading) * 2 + .75rem + var(--saude-water-log-pad-y)) + 9px); overflow-x: hidden; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; }');
    expect(source).toContain('class="saude-bank-water__open" data-saude-action="open-water-tracker"');
    expect(source).not.toContain('function renderWater(container, state)');
  });

  it('atualiza o check de agua sem reconstruir o modal antes de persistir', () => {
    const start = source.indexOf("if (action === 'add-water-ml'");
    const persisted = source.indexOf("const data=await requestWater('PATCH'", start);
    const beforePersist = source.slice(start, persisted);
    expect(start).toBeGreaterThan(-1);
    expect(persisted).toBeGreaterThan(start);
    expect(beforePersist).not.toContain('renderWater(container, state)');
    expect(beforePersist).toContain('state.waterDoseSyncing=true;');
    expect(beforePersist).toMatch(/syncWaterTrackerDom\(container,\s*state/);
    expect(source.slice(persisted, source.indexOf("if (action === 'delete-measurement'", persisted))).toMatch(/syncWaterTrackerDom\(container,\s*state/);
  });

  it('sincroniza água pelo id do perfil de saúde sem página separada de perfis de água', () => {
    expect(source).toContain("params.set('include_profiles', '0')");
    expect(source).toContain('preserve_profiles: true');
    expect(source).toContain("state.waterModal = state.waterConfig && state.waterToday ? 'tracker' : 'config'");
    expect(source).toContain("action === 'open-water' || (action === 'retry' && state.view === 'water')");
    expect(source).toContain("state.view = 'profiles'");
  });

  it('renderiza Minha Saúde na tela inicial e embute o card de Consumo de Água no painel do perfil', () => {
    expect(source).toContain("title: 'Minha Saúde',");
    expect(source).toContain("titleId: 'profiles-title'");
    expect(source).toContain('data-saude-action="open-profile-detail"');
    expect(source).toContain('function renderProfileDetail(container, state)');
    expect(source).toContain('<p class="fin-section-label">Hábitos & Cuidados</p>');
    expect(source).toContain('data-saude-action="open-water-tracker"');
    expect(source).toContain('saude-profile-modules');
    expect(source).toContain('function renderProfileDietSection(profile, state)');
    expect(source).toContain('class="saude-diet-item"');
    expect(source).toContain('function imcTagClass(classification)');
    expect(source).toContain('function imcTagLabel(classification)');
    expect(source).toContain("text: 'Por idade'");
    expect(source).toContain('class="saude-alert-diet-list"');
    expect(source).toContain('function renderAlertToggle(');
    expect(source).toContain('saude-alert-toggle__box');
    expect(source).toContain('saude-alert-footer');
    expect(source).not.toContain('<legend><label><input type="checkbox" name="agua_ativo"');
    expect(source).toContain('syncDietsForHealthProfile(state, healthProfile)');
    expect(source).toContain('data-saude-action="view-diet"');
    expect(source).toContain('renderDietForm(state)');
    expect(source).toContain('renderDietOverlay(state)');
    expect(source).toContain('formatarNumeroSaude(profile.peso_kg)');
    expect(source).toContain('formatarNumeroSaude(profile.altura_cm)');
    expect(source).toContain('formatarNumeroSaude(imc, 2)');
    expect(source).toContain('data-saude-action="delete-water-goal"');
    expect(source).toContain("action: 'delete-goal'");
    expect(source).not.toContain('> Editar meta</button>');
  });

  it('mantem o modal e o salvamento da meta de agua dentro do perfil ativo', () => {
    const actionStart = source.indexOf("if (action === 'create-water-goal' || action === 'edit-water-goal')");
    const actionEnd = source.indexOf("if (action === 'delete-water-goal'", actionStart);
    const submitStart = source.indexOf("const waterGoalForm = event.target.closest('[data-water-goal-form]')");
    const submitEnd = source.indexOf("const measurementForm =", submitStart);
    expect(source.slice(actionStart, actionEnd)).toContain('renderActiveSaudeView(container, state)');
    expect(source.slice(submitStart, submitEnd).match(/renderActiveSaudeView\(container, state\)/g)).toHaveLength(2);
  });

  it('ajusta o peso no cabecalho e exibe o grafico sem pedir a data', () => {
    expect(source).toContain('data-saude-action="adjust-weight"');
    expect(source).toContain('data-saude-weight-form');
    expect(source).toContain('function renderWeightTrend(profile, { availableWidth = 0, animate = false } = {})');
    expect(source).toContain('saude-weight-trend__chart');
    expect(source).toContain('saude-weight-trend__chart--mobile');
    expect(source).toContain('<section class="saude-weight-trend${animate ? \' is-animated\' : \'\'}"');
    expect(source).toContain('class="saude-weight-trend__viewport"');
    expect(source).toContain('calcularLarguraGraficoPeso(historyLength, { mobile: mobileChart })');
    expect(source).toContain('const curve = criarCurvaSuave(trend.pontos)');
    expect(source).toContain('saude-weight-trend__pill');
    expect(source).toContain('availableWidth: weightChartAvailableWidth(container)');
    expect(source).toContain('viewport.scrollLeft = viewport.scrollWidth');
    expect(source).not.toContain('showAllWeightLabels');
    expect(source).toContain('.saude-weight-trend__chart { width: 100%; height: auto;');
    expect(source).toContain('style="min-width:${chartWidth}px"');
    expect(source).not.toContain('id="profile-data-medicao"');
    expect(source).not.toContain('id="weight-data"');
    expect(source).toContain('data_medicao: state.profileDraft?.data_medicao || todayIsoDate()');
    expect(source).toContain("data_medicao: String(values.get('data_medicao') || '')");
  });

});
