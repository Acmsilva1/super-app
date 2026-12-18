/**
 * "História do mês" do Financeiro no mobile (< 1024px): um ícone discreto no card da home abre
 * uma folha em tela cheia. Este módulo (e o ECharts) só é baixado quando o usuário toca no ícone,
 * então o carregamento inicial da home mobile continua leve.
 * Reaproveita dados, HTML e gráfico do painel desktop (homeStoryDesktop.js), sem duplicar lógica.
 * Sem "saldo do mês", "líquido" ou "sobra".
 */
import * as echarts from 'echarts/core';
import {
  DESKTOP_QUERY, storyHtml, aplicarCamada, opcaoCamada, buscarNarrativa,
} from './homeStoryDesktop.js';

const charts = new WeakMap();
let modal = null;
let dados = null;
let camadaModal = 'pix_debito';
let gatilhoAnterior = null;
let overflowAnterior = null;
let resizeObserver = null;
let seq = 0;

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function isMobileHome() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !window.matchMedia(DESKTOP_QUERY).matches;
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function mesRef(mesAno) {
  const s = String(mesAno || '');
  const m = MESES_CURTOS[Number(s.slice(5, 7)) - 1];
  return m ? m + '/' + s.slice(0, 4) : s;
}

/** Opção do desktop adaptada à largura do celular: sem rótulos de fim de linha à direita e com margens menores. */
export function opcaoCamadaMobile(n, id) {
  const opt = opcaoCamada(n, id);
  opt.grid = { left: 2, right: 10, top: 52, bottom: 2, containLabel: true };
  opt.legend = { ...opt.legend, top: 0, left: 0, itemGap: 10, itemWidth: 14, textStyle: { ...opt.legend.textStyle, fontSize: 10 } };
  opt.series = opt.series.map((s) => (s.endLabel ? { ...s, endLabel: { ...s.endLabel, show: false } } : s));
  const atual = opt.series.find((s) => s.id === 'story-atual');
  if (atual?.markPoint?.data) {
    atual.markPoint = {
      ...atual.markPoint,
      data: atual.markPoint.data.map((pt) => ({
        ...pt,
        label: pt.label ? { ...pt.label, fontSize: 10, padding: [3, 5], distance: Math.min(pt.label.distance ?? 10, 10) } : pt.label,
      })),
    };
  }
  if (atual?.markLine?.label) atual.markLine = { ...atual.markLine, label: { ...atual.markLine.label, fontSize: 10, distance: 4 } };
  opt.xAxis = { ...opt.xAxis, axisLabel: { ...opt.xAxis.axisLabel, fontSize: 10 } };
  opt.yAxis = { ...opt.yAxis, axisLabel: { ...opt.yAxis.axisLabel, fontSize: 10 } };
  return opt;
}

function getChart(el) {
  let chart = charts.get(el);
  if (!chart || chart.isDisposed?.()) {
    chart = echarts.getInstanceByDom(el) || echarts.init(el, null, { renderer: 'canvas' });
    charts.set(el, chart);
  }
  return chart;
}

function chartEl() {
  return modal?.querySelector('[data-story-ritmo]') || null;
}

function desenhar() {
  const el = chartEl();
  if (!el || !dados) return;
  const chart = getChart(el);
  chart.setOption(opcaoCamadaMobile(dados, camadaModal));
  chart.resize();
}

function aoRedimensionar() {
  const el = chartEl();
  if (el) charts.get(el)?.resize();
}

function aoTeclar(e) {
  if (!modal) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    closeHomeStoryMobile();
    return;
  }
  if (e.key === 'Tab') {
    const focaveis = [...modal.querySelectorAll('button, [href], [tabindex]:not([tabindex="-1"])')];
    if (!focaveis.length) return;
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
  }
}

function aoMudarMidia(e) {
  if (e.matches) closeHomeStoryMobile();
}

function travarFundo() {
  overflowAnterior = { html: document.documentElement.style.overflow, body: document.body.style.overflow };
  document.documentElement.style.overflow = 'hidden';
  document.body.style.overflow = 'hidden';
  document.documentElement.classList.add('home-fin-story-mobile-open');
}

function destravarFundo() {
  if (overflowAnterior) {
    document.documentElement.style.overflow = overflowAnterior.html;
    document.body.style.overflow = overflowAnterior.body;
    overflowAnterior = null;
  }
  document.documentElement.classList.remove('home-fin-story-mobile-open');
}

function modalHtml(mesAno) {
  return '<div class="home-fin-story-modal" role="dialog" aria-modal="true" aria-labelledby="homeFinStoryModalTitle" data-home-story-modal>'
    + '<div class="home-fin-story-modal__sheet">'
    + '<header class="home-fin-story-modal__bar">'
    + '<h2 class="home-fin-story-modal__title" id="homeFinStoryModalTitle">História do mês<span class="home-fin-story-modal__mes" data-story-modal-mes> · ' + esc(mesRef(mesAno)) + '</span></h2>'
    + '<button type="button" class="home-fin-story-modal__close" data-home-story-close aria-label="Fechar História do mês"><span aria-hidden="true">×</span></button>'
    + '</header>'
    + '<div class="home-fin-story-modal__scroll" data-story-modal-body>'
    + '<p class="home-fin-story-modal__status" role="status">Carregando a história do mês…</p>'
    + '</div></div></div>';
}

function ligarEventos() {
  modal.addEventListener('click', (e) => {
    if (e.target.closest('[data-home-story-close]')) {
      e.stopPropagation();
      closeHomeStoryMobile();
      return;
    }
    const tab = e.target.closest('[data-story-camada]');
    if (!tab || !dados) return;
    e.stopPropagation();
    camadaModal = tab.dataset.storyCamada;
    aplicarCamada(modal.querySelector('.home-fin-story'), dados, camadaModal, { aplicarGrafico: false });
    desenhar();
  });
  document.addEventListener('keydown', aoTeclar, true);
  window.addEventListener('resize', aoRedimensionar);
  window.addEventListener('orientationchange', aoRedimensionar);
  window.matchMedia?.(DESKTOP_QUERY).addEventListener?.('change', aoMudarMidia);
}

function renderizarConteudo() {
  const body = modal?.querySelector('[data-story-modal-body]');
  if (!body || !dados) return;
  const anterior = chartEl();
  body.innerHTML = storyHtml(dados, camadaModal);
  const story = body.querySelector('.home-fin-story');
  if (!story) return;
  story.classList.add('home-fin-story--mobile');
  const el = story.querySelector('[data-story-ritmo]');
  if (anterior && anterior !== el) { echarts.getInstanceByDom(anterior)?.dispose(); charts.delete(anterior); }
  const mes = modal.querySelector('[data-story-modal-mes]');
  if (mes) mes.textContent = ' · ' + mesRef(dados.mes_ano);
  if (!el) return;
  desenhar();
  if (!resizeObserver && typeof ResizeObserver !== 'undefined') resizeObserver = new ResizeObserver(aoRedimensionar);
  resizeObserver?.disconnect();
  resizeObserver?.observe(el);
}

export function isHomeStoryMobileOpen() {
  return !!modal;
}

/** Abre a folha em tela cheia. Só no mobile; no desktop o painel já aparece inline. */
export async function openHomeStoryMobile({ mesAno, trigger } = {}) {
  if (!isMobileHome() || modal) return;
  const meuSeq = ++seq;
  gatilhoAnterior = trigger || document.activeElement;
  const tpl = document.createElement('div');
  tpl.innerHTML = modalHtml(mesAno);
  modal = tpl.firstElementChild;
  document.body.appendChild(modal);
  travarFundo();
  ligarEventos();
  modal.querySelector('[data-home-story-close]')?.focus({ preventScroll: true });
  try {
    const data = await buscarNarrativa(mesAno);
    if (!modal || meuSeq !== seq) return;
    dados = data;
    camadaModal = 'pix_debito';
    renderizarConteudo();
  } catch (error) {
    console.warn('História do mês indisponível:', error);
    const body = modal?.querySelector('[data-story-modal-body]');
    if (body && meuSeq === seq) body.innerHTML = '<p class="home-fin-story-modal__status" role="alert">Não foi possível carregar a história do mês agora.</p>';
  }
}

export function closeHomeStoryMobile() {
  if (!modal) return;
  seq++;
  resizeObserver?.disconnect();
  const el = chartEl();
  if (el) { echarts.getInstanceByDom(el)?.dispose(); charts.delete(el); }
  document.removeEventListener('keydown', aoTeclar, true);
  window.removeEventListener('resize', aoRedimensionar);
  window.removeEventListener('orientationchange', aoRedimensionar);
  window.matchMedia?.(DESKTOP_QUERY).removeEventListener?.('change', aoMudarMidia);
  modal.remove();
  modal = null;
  destravarFundo();
  const volta = gatilhoAnterior?.isConnected ? gatilhoAnterior : document.querySelector('[data-home-story-open]');
  gatilhoAnterior = null;
  volta?.focus?.({ preventScroll: true });
}
