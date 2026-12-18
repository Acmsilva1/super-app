/**
 * Painel "História do mês" do Financeiro na home, só no desktop (>= 1024px).
 * Carregado sob demanda por features/app/apps.js; o mobile continua só com o banner.
 * ECharts entra apenas aqui (echarts/core) e só é baixado no desktop.
 * Sem categorias e sem "saldo do mês".
 */
import * as echarts from 'echarts/core';
import { LineChart } from 'echarts/charts';
import {
  GridComponent, TooltipComponent, MarkPointComponent, MarkLineComponent, LegendComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([LineChart, GridComponent, TooltipComponent, MarkPointComponent, MarkLineComponent, LegendComponent, CanvasRenderer]);

export const DESKTOP_QUERY = '(min-width: 1024px)';
const charts = new WeakMap(); // container -> instância ECharts (reaproveitada no refresh)

export function isDesktopHome() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(DESKTOP_QUERY).matches;
}

const money = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\u00a0/g, ' ');
const compact = (v) => {
  const n = Number(v || 0);
  return Math.abs(n) >= 1000 ? (n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : n.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
};
const pctTxt = (v) => Math.abs(Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (mesAno) => MESES[Number(String(mesAno || '').slice(5, 7)) - 1] || String(mesAno || '');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dd = (n) => String(n).padStart(2, '0');

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const STATUS_LABEL = { normal: 'Normal', atencao: 'Atenção', critico: 'Crítico' };

function reducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function palette() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  return dark
    ? { ink: '#eceef1', muted: '#9aa1ab', grid: 'rgba(255,255,255,0.08)', surface: '#171a1f', atual: '#60a5fa', area0: 'rgba(96,165,250,0.34)', area1: 'rgba(96,165,250,0.02)', anterior: '#a78bfa', anteriorArea: 'rgba(167,139,250,0.08)', projecao: '#fbbf24', pico: '#f59e0b', hoje: '#94a3b8', halo: '#171a1f', fixas: '#0284c7', fixasArea0: 'rgba(56,189,248,0.30)', fixasArea1: 'rgba(56,189,248,0.02)', receita: '#34d399', receitaArea0: 'rgba(52,211,153,0.30)', receitaArea1: 'rgba(52,211,153,0.02)' }
    : { ink: '#1b1d21', muted: '#6b7079', grid: 'rgba(15,23,42,0.08)', surface: '#ffffff', atual: '#2563eb', area0: 'rgba(37,99,235,0.26)', area1: 'rgba(37,99,235,0.02)', anterior: '#7c3aed', anteriorArea: 'rgba(124,58,237,0.06)', projecao: '#d97706', pico: '#d97706', hoje: '#64748b', halo: '#ffffff', fixas: '#0284c7', fixasArea0: 'rgba(2,132,199,0.24)', fixasArea1: 'rgba(2,132,199,0.02)', receita: '#059669', receitaArea0: 'rgba(5,150,105,0.24)', receitaArea1: 'rgba(5,150,105,0.02)' };
}

const MES_CURTO = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const mesCurto = (mesAno) => MES_CURTO[Number(String(mesAno || '').slice(5, 7)) - 1] || '';
const moneyCurto = (v) => 'R$ ' + Math.round(Number(v) || 0).toLocaleString('pt-BR');

function getChart(el) {
  let chart = charts.get(el);
  if (!chart || chart.isDisposed?.()) {
    chart = echarts.getInstanceByDom(el) || echarts.init(el, null, { renderer: 'canvas' });
    charts.set(el, chart);
  }
  return chart;
}

export function ritmoOption(n) {
  return camadaOption(n, 'pix_debito');
}

/**
 * Gramática única das 3 camadas: linha acumulada dia a dia, mês atual sólido até hoje,
 * mês anterior roxo tracejado, linha vertical de Hoje e selo de Hoje sempre à direita.
 */
export function camadaOption(n, id = 'pix_debito') {
  const p = palette();
  const camada = id === 'pix_debito' ? null : dadosCamada(n, id);
  const ritmo = id === 'pix_debito' ? (n.ritmo || {}) : (camada?.ritmo || n.ritmo || {});
  const dias = ritmo.dias || n.ritmo?.dias || [];
  const atual = ritmo.atual_acumulado || [];
  const anterior = ritmo.anterior_acumulado || [];
  const projecao = id === 'pix_debito' ? (ritmo.projecao_acumulado || []) : [];
  const pico = id === 'pix_debito' ? n.picos?.[0] : null;
  const cor = id === 'receitas' ? p.receita : (id === 'fixas' ? p.fixas : p.atual);
  const area0 = id === 'receitas' ? p.receitaArea0 : (id === 'fixas' ? p.fixasArea0 : p.area0);
  const area1 = id === 'receitas' ? p.receitaArea1 : (id === 'fixas' ? p.fixasArea1 : p.area1);
  const mesAtual = cap(nomeMes(n.mes_ano));
  const mesAnt = cap(nomeMes(n.mes_anterior));
  const mostrarHoje = n.parcial && n.dia_atual > 0;
  const temProjecao = mostrarHoje && projecao.some((v) => v != null);
  const picoValor = pico ? atual[pico.dia - 1] : null;
  const hojeValor = n.dia_atual > 0 ? atual[n.dia_atual - 1] : null;
  const nomeProjecao = 'Projeção até o fim do mês';
  const legend = [mesAtual + ' (acumulado)', mesAnt + ' (acumulado)'];
  if (temProjecao) legend.push(nomeProjecao);
  const ultimo = dias.length;
  const marcos = new Set([1, 5, 10, 15, 20, 25, ultimo]);
  if (ultimo - 25 < 3) marcos.delete(25);

  // Ponto luminoso de hoje + etiqueta direta com o valor atual; pico com callout limpo.
  const pontos = [];
  if (hojeValor != null && n.dia_atual > 0) {
    pontos.push({
      coord: [String(n.dia_atual), hojeValor],
      symbol: 'circle', symbolSize: 11,
      itemStyle: { color: cor, borderColor: p.halo, borderWidth: 3, shadowBlur: 10, shadowColor: cor },
      label: {
        show: true,
        formatter: (mostrarHoje ? 'Hoje' : 'Fechamento') + ' · ' + money(hojeValor),
        // À direita do ponto: à esquerda ele encavalava no callout do pico (que fica acima).
        position: mostrarHoje ? (n.dia_atual >= dias.length - 2 ? 'bottom' : 'right') : 'top', distance: 12,
        color: '#ffffff', backgroundColor: cor, padding: [4, 7], borderRadius: 6, fontSize: 11, fontWeight: 700,
      },
    });
  }
  if (pico && picoValor != null && pico.dia !== n.dia_atual) {
    pontos.push({
      coord: [String(pico.dia), picoValor],
      symbol: 'circle', symbolSize: 9,
      itemStyle: { color: p.pico, borderColor: p.halo, borderWidth: 2 },
      label: {
        show: true,
        formatter: 'Pico ' + dd(pico.dia) + '/' + String(n.mes_ano || '').slice(5, 7) + ' · ' + money(pico.valor),
        position: 'top', distance: 14, color: p.ink, backgroundColor: p.surface, borderColor: p.pico, borderWidth: 1,
        padding: [3, 6], borderRadius: 6, fontSize: 11, fontWeight: 600,
      },
    });
  }

  return {
    animation: !reducedMotion(),
    animationDuration: 600,
    grid: { left: 6, right: 118, top: 40, bottom: 4, containLabel: true },
    legend: {
      top: 0, left: 0, icon: 'roundRect', itemWidth: 16, itemHeight: 4, itemGap: 16,
      textStyle: { color: p.muted, fontSize: 11 },
      data: legend,
    },
    tooltip: {
      trigger: 'axis',
      renderMode: 'richText',
      confine: true,
      formatter: (params) => {
        const lista = Array.isArray(params) ? params : [params];
        const dia = Number(lista[0]?.axisValue ?? lista[0]?.name);
        const linhas = ['Dia ' + dia];
        const vAtual = dia <= n.dia_atual ? (atual[dia - 1] ?? null) : null;
        const vAnt = anterior[dia - 1] ?? null;
        const vProj = temProjecao && dia > n.dia_atual ? (projecao[dia - 1] ?? null) : null;
        if (vAtual != null) linhas.push(mesAtual + ': ' + money(vAtual));
        if (vAnt != null) linhas.push(mesAnt + ': ' + money(vAnt));
        if (vAtual != null && vAnt != null) {
          const d = Math.round((vAtual - vAnt) * 100) / 100;
          linhas.push('Diferença: ' + (d > 0 ? '+' : d < 0 ? '−' : '') + money(Math.abs(d)));
        }
        if (vProj != null) linhas.push('Projeção: ~' + money(vProj));
        return linhas.join('\n');
      },
    },
    xAxis: {
      type: 'category', boundaryGap: false, data: dias.map(String),
      axisLine: { lineStyle: { color: p.grid } }, axisTick: { show: false },
      axisLabel: { color: p.muted, fontSize: 11, interval: (i) => marcos.has(i + 1), showMaxLabel: true },
    },
    yAxis: {
      type: 'value', splitNumber: 4,
      axisLabel: { color: p.muted, fontSize: 11, formatter: compact },
      splitLine: { lineStyle: { color: p.grid } },
    },
    series: [
      {
        id: 'story-anterior',
        name: mesAnt + ' (acumulado)', type: 'line', data: anterior, smooth: 0.2, symbol: 'none',
        lineStyle: { color: p.anterior, width: 2.2, type: [6, 4] }, itemStyle: { color: p.anterior },
        areaStyle: { color: p.anteriorArea },
        endLabel: {
          show: anterior.length > 0, formatter: mesCurto(n.mes_anterior) + ' · ' + moneyCurto(anterior[anterior.length - 1]),
          color: p.anterior, fontSize: 11, fontWeight: 700, distance: 8,
        },
        labelLayout: { moveOverlap: 'shiftY' },
        z: 2,
      },
      {
        id: 'story-projecao',
        name: nomeProjecao, type: 'line', data: temProjecao ? projecao : dias.map(() => null), symbol: 'none', connectNulls: false,
        lineStyle: { color: p.projecao, width: 2.2, type: [3, 4] }, itemStyle: { color: p.projecao }, z: 2,
        endLabel: {
          show: temProjecao, formatter: 'Projeção · ~' + moneyCurto(n.projecao?.fechamento),
          color: p.projecao, fontSize: 11, fontWeight: 700, distance: 8,
        },
        labelLayout: { moveOverlap: 'shiftY' },
      },
      {
        id: 'story-atual',
        name: mesAtual + ' (acumulado)', type: 'line', data: atual, smooth: 0.2, symbol: 'none',
        lineStyle: { color: cor, width: 3 }, itemStyle: { color: cor },
        areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: area0 }, { offset: 1, color: area1 }]) },
        z: 3,
        markPoint: pontos.length ? { data: pontos, silent: true } : undefined,
        markLine: mostrarHoje ? {
          symbol: 'none', silent: true,
          lineStyle: { color: p.hoje, type: 'dashed', width: 1.2 },
          label: { formatter: 'Hoje', color: p.muted, fontSize: 11, position: 'end', rotate: 0, distance: 6 },
          data: [{ xAxis: String(n.dia_atual) }],
        } : undefined,
      },
    ],
  };
}

function deltaPill(n) {
  const c = n.comparativo || {};
  if (c.delta_pct == null) return '';
  const tone = c.delta_pct > 0 ? ' is-acima' : (c.delta_pct < 0 ? ' is-abaixo' : '');
  return '<span class="home-fin-story__pill' + tone + '">' + (c.delta_pct > 0 ? '+' : c.delta_pct < 0 ? '−' : '') + pctTxt(c.delta_pct) + '</span>';
}

function deltaLinha(n) {
  const ant = nomeMes(n.mes_anterior);
  const atual = n.dia_atual > 0 ? (n.ritmo?.atual_acumulado?.[n.dia_atual - 1] ?? 0) : 0;
  const base = n.totais?.anterior?.variadas_ate_mesmo_dia ?? 0;
  return money(atual) + ' vs. ' + money(base) + ' em ' + ant + (n.parcial ? ' até o mesmo dia' : '');
}

function projecaoContexto(n) {
  const pr = n.projecao || {};
  const ant = nomeMes(n.mes_anterior);
  if (!n.dia_atual) return 'Mês ainda não começou';
  const total = pr.anterior_total || 0;
  if (!n.parcial) return 'Mês fechado · ' + ant + ' fechou em ' + money(total);
  if (!total) return ant + ' não teve gastos PIX/débito';
  const dif = Math.round(((pr.fechamento - total) / total) * 1000) / 10;
  const rel = Math.abs(dif) < 0.05 ? 'igual a ' + ant : pctTxt(dif) + (dif > 0 ? ' acima' : ' abaixo') + ' de ' + ant;
  return 'vs. ' + money(total) + ' em ' + ant + ' (' + rel + ')';
}

function cardsHtml(n) {
  const mm = String(n.mes_ano || '').slice(5, 7);
  const atual = n.dia_atual > 0 ? (n.ritmo?.atual_acumulado?.[n.dia_atual - 1] ?? 0) : 0;
  const ritmoTone = n.comparativo?.ritmo === 'acima' ? ' is-acima' : (n.comparativo?.ritmo === 'abaixo' ? ' is-abaixo' : '');
  const pr = n.projecao || {};
  const pico = n.picos?.[0];
  const fx = n.fixas || {};
  const pend = fx.pendentes_quantidade || 0;
  const card = (cls, rotulo, valor, contexto, pill = '') => '<div class="home-fin-story__card' + cls + '">'
    + '<span class="home-fin-story__card-label">' + esc(rotulo) + '</span>'
    + '<span class="home-fin-story__card-main"><strong class="home-fin-story__card-value">' + esc(valor) + '</strong>' + pill + '</span>'
    + '<span class="home-fin-story__card-context">' + esc(contexto) + '</span></div>';
  return '<div class="home-fin-story__cards">'
    + card(ritmoTone, n.parcial ? 'Acumulado até hoje' : 'Acumulado no mês', money(atual), deltaLinha(n), deltaPill(n))
    + card('', n.parcial ? 'Ritmo e projeção' : 'Ritmo do mês', money(pr.media_diaria) + '/dia',
      (n.parcial ? 'Projeção de fechamento ~' + money(pr.fechamento) + ' · ' : '') + projecaoContexto(n))
    + card('', 'Maior pico do mês', pico ? money(pico.valor) : '—',
      pico ? dd(pico.dia) + '/' + mm + (pico.descricao ? ' · ' + pico.descricao : '') : 'Nenhum gasto PIX/débito até agora')
    + card(pend ? ' is-pendente' : '', 'Fixas pendentes', pend ? pend + (pend === 1 ? ' conta · ' : ' contas · ') + money(fx.pendentes_valor) : 'Nenhuma',
      fx.total_quantidade ? (fx.pagas_quantidade || 0) + ' de ' + fx.total_quantidade + ' fixas já pagas' : 'Sem fixas neste mês')
    + '</div>';
}

function saidasHtml(n) {
  const lista = n.maiores_saidas || [];
  const mm = String(n.mes_ano || '').slice(5, 7);
  if (!lista.length) return '<p class="home-fin-story__empty">Nenhuma saída PIX/débito até agora.</p>';
  const max = Math.max(...lista.map((s) => s.valor), 1);
  return '<ol class="home-fin-story__saidas">' + lista.map((s, i) => {
    const w = Math.max(4, Math.round((s.valor / max) * 100));
    return '<li class="home-fin-story__saida">'
      + '<span class="home-fin-story__saida-rank">' + (i + 1) + '</span>'
      + '<span class="home-fin-story__saida-desc" title="' + esc(s.descricao) + '">' + esc(s.descricao) + '</span>'
      + '<span class="home-fin-story__saida-dia">' + dd(s.dia) + '/' + mm + '</span>'
      + '<strong class="home-fin-story__saida-valor">' + esc(money(s.valor)) + '</strong>'
      + '<span class="home-fin-story__saida-bar" aria-hidden="true"><i style="width:' + w + '%"></i></span>'
      + '</li>';
  }).join('') + '</ol>';
}

function fixasHtml(n) {
  const fx = n.fixas || {};
  const pctPago = Math.max(0, Math.min(100, Number(fx.percentual_pago) || 0));
  const pend = fx.pendentes_quantidade || 0;
  if (!fx.total_quantidade) return '<p class="home-fin-story__empty">Sem despesas fixas neste mês.</p>';
  return '<div class="home-fin-story__fixas-resumo">'
    + '<span><i class="is-paga" aria-hidden="true"></i>' + (fx.pagas_quantidade || 0) + ' pagas · ' + esc(money(fx.pagas_valor)) + '</span>'
    + '<span><i class="is-pendente" aria-hidden="true"></i>' + pend + (pend === 1 ? ' pendente' : ' pendentes') + ' · ' + esc(money(fx.pendentes_valor)) + '</span>'
    + '</div>'
    + '<div class="home-fin-story__progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pctPago + '" aria-label="Percentual das fixas já pagas">'
    + '<i style="width:' + pctPago + '%"></i></div>';
}

const CAMADAS = [
  { id: 'pix_debito', label: 'PIX / Débito' },
  { id: 'fixas', label: 'Despesas fixas' },
  { id: 'receitas', label: 'Receitas' },
];
let camadaAtiva = 'pix_debito';

/** Dados da camada; se a API antiga não mandar camadas, usa os campos de topo como PIX/débito. */
export function dadosCamada(n, id) {
  const c = n?.camadas?.[id];
  if (c) return c;
  return {
    id: 'pix_debito', tipo_grafico: 'linha', headline: n.headline, status: n.status, cards: null,
    maiores: n.maiores_saidas || [], lista_titulo: 'Maiores saídas PIX do mês',
  };
}

function cardsCamadaHtml(n, camada) {
  if (Array.isArray(camada.cards)) {
    return '<div class="home-fin-story__cards">' + camada.cards.map((c) => '<div class="home-fin-story__card' + (c.tone ? ' is-' + esc(c.tone) : '') + '">'
      + '<span class="home-fin-story__card-label">' + esc(c.label) + '</span>'
      + '<span class="home-fin-story__card-main"><strong class="home-fin-story__card-value">' + esc(c.value) + '</strong>'
      + (c.pill ? '<span class="home-fin-story__pill' + (c.tone ? ' is-' + esc(c.tone) : '') + '">' + esc(c.pill) + '</span>' : '')
      + '</span><span class="home-fin-story__card-context">' + esc(c.context) + '</span></div>').join('') + '</div>';
  }
  return cardsHtml(n);
}

function listaHtml(n, camada) {
  const lista = camada.maiores || [];
  const mm = String(n.mes_ano || '').slice(5, 7);
  if (!lista.length) return '<p class="home-fin-story__empty">Nenhum lançamento até agora.</p>';
  const max = Math.max(...lista.map((s) => s.valor), 1);
  const fixas = camada.id === 'fixas';
  return '<ol class="home-fin-story__saidas' + (fixas ? ' is-fixas' : '') + '">' + lista.map((s, i) => {
    const w = Math.max(4, Math.round((s.valor / max) * 100));
    const meta = fixas
      ? '<span class="home-fin-story__tag is-' + (s.status === 'paga' ? 'paga' : 'pendente') + '">' + (s.status === 'paga' ? 'Paga' : 'Pendente') + '</span>'
      : '<span class="home-fin-story__saida-dia">' + dd(s.dia) + '/' + mm + '</span>';
    return '<li class="home-fin-story__saida">'
      + '<span class="home-fin-story__saida-rank">' + (i + 1) + '</span>'
      + '<span class="home-fin-story__saida-desc" title="' + esc(s.descricao) + '">' + esc(s.descricao) + '</span>'
      + meta
      + '<strong class="home-fin-story__saida-valor">' + esc(money(s.valor)) + '</strong>'
      + '<span class="home-fin-story__saida-bar" aria-hidden="true"><i style="width:' + w + '%"></i></span>'
      + '</li>';
  }).join('') + '</ol>';
}

function tabsHtml(ativa) {
  return '<div class="home-fin-story__tabs" role="tablist" aria-label="Visão do gráfico">' + CAMADAS.map((c) => '<button type="button" role="tab" class="home-fin-story__tab' + (c.id === ativa ? ' is-active' : '') + '" data-story-camada="' + c.id + '" aria-selected="' + (c.id === ativa ? 'true' : 'false') + '">' + c.label + '</button>').join('') + '</div>';
}

function tituloGrafico(id) {
  if (id === 'fixas') return 'Acumulado dia a dia · despesas fixas';
  if (id === 'receitas') return 'Acumulado dia a dia · receitas';
  return 'Acumulado dia a dia · PIX/débito';
}

export function storyHtml(n, ativa = camadaAtiva) {
  const camada = dadosCamada(n, ativa);
  const status = STATUS_LABEL[camada.status] ? camada.status : 'normal';
  return '<article class="home-fin-story" data-status="' + status + '" data-camada="' + esc(camada.id) + '" aria-labelledby="homeFinStoryTitle">'
    + '<header class="home-fin-story__head"><div class="home-fin-story__titles">'
    + '<p class="home-fin-story__eyebrow">História do mês · ' + esc(cap(nomeMes(n.mes_ano))) + '/' + esc(String(n.mes_ano || '').slice(0, 4)) + '</p>'
    + '<h4 class="home-fin-story__headline" id="homeFinStoryTitle" data-story-headline>' + esc(camada.headline) + '</h4>'
    + '</div><div class="home-fin-story__actions">' + tabsHtml(camada.id)
    + '<span class="home-fin-story__badge is-' + status + '" data-story-badge><i aria-hidden="true"></i>' + STATUS_LABEL[status] + '</span></div></header>'
    + '<div data-story-cards>' + cardsCamadaHtml(n, camada) + '</div>'
    + '<div class="home-fin-story__body">'
    + '<section class="home-fin-story__main" aria-label="Gráfico da história do mês">'
    + '<h5 class="home-fin-story__side-title" data-story-chart-title>' + tituloGrafico(camada.id) + '</h5>'
    + '<div class="home-fin-story__chart" data-story-ritmo role="img" aria-label="' + esc(tituloGrafico(camada.id)) + ' de ' + esc(nomeMes(n.mes_ano)) + ' comparado com ' + esc(nomeMes(n.mes_anterior)) + '"></div>'
    + '</section>'
    + '<aside class="home-fin-story__side">'
    + '<section aria-label="Maiores lançamentos"><h5 class="home-fin-story__side-title" data-story-lista-titulo>' + esc(camada.lista_titulo || '') + '</h5><div data-story-lista>' + listaHtml(n, camada) + '</div></section>'
    + '<section class="home-fin-story__fixas" aria-label="Fixas do mês"><h5 class="home-fin-story__side-title">Fixas do mês</h5>' + fixasHtml(n) + '</section>'
    + '</aside></div></article>';
}

export function opcaoCamada(n, id) {
  return camadaOption(n, id);
}

/** Troca a camada sem refazer request nem recriar o gráfico. */
export function aplicarCamada(story, n, id, { aplicarGrafico = true } = {}) {
  if (!story || !n) return;
  camadaAtiva = CAMADAS.some((c) => c.id === id) ? id : 'pix_debito';
  const camada = dadosCamada(n, camadaAtiva);
  const status = STATUS_LABEL[camada.status] ? camada.status : 'normal';
  story.dataset.camada = camada.id;
  story.dataset.status = status;
  const h = story.querySelector('[data-story-headline]');
  if (h) h.textContent = camada.headline || '';
  const badge = story.querySelector('[data-story-badge]');
  if (badge) { badge.className = 'home-fin-story__badge is-' + status; badge.innerHTML = '<i aria-hidden="true"></i>' + STATUS_LABEL[status]; }
  story.querySelectorAll('[data-story-camada]').forEach((btn) => {
    const on = btn.dataset.storyCamada === camadaAtiva;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  const cards = story.querySelector('[data-story-cards]');
  if (cards) cards.innerHTML = cardsCamadaHtml(n, camada);
  const titulo = story.querySelector('[data-story-chart-title]');
  if (titulo) titulo.textContent = tituloGrafico(camada.id);
  const lt = story.querySelector('[data-story-lista-titulo]');
  if (lt) lt.textContent = camada.lista_titulo || '';
  const lista = story.querySelector('[data-story-lista]');
  if (lista) lista.innerHTML = listaHtml(n, camada);
  const chartEl = story.querySelector('[data-story-ritmo]');
  if (chartEl && aplicarGrafico) getChart(chartEl).setOption(opcaoCamada(n, camadaAtiva));
}

function bindTabs(story) {
  if (story._storyTabs) return;
  story._storyTabs = true;
  story.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-story-camada]');
    if (!btn || !story.contains(btn)) return;
    e.stopPropagation();
    aplicarCamada(story, lastData, btn.dataset.storyCamada);
  });
  story.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-story-camada]')) e.stopPropagation();
  });
}

function disposeStoryCharts(story) {
  story?.querySelectorAll('[_echarts_instance_]').forEach((el) => {
    echarts.getInstanceByDom(el)?.dispose();
    charts.delete(el);
  });
}

function ensureResizeObserver(story) {
  if (story._storyResize || typeof ResizeObserver === 'undefined') return;
  story._storyResize = new ResizeObserver(() => {
    story.querySelectorAll('[_echarts_instance_]').forEach((el) => echarts.getInstanceByDom(el)?.resize());
  });
  story._storyResize.observe(story);
}

let inflight = null;

/** Única chamada GET /api/financeiro-narrativa por mês em voo; compartilhada pelo desktop e pela folha mobile. */
export async function buscarNarrativa(mesAno) {
  if (!inflight || inflight.mesAno !== mesAno) {
    inflight = {
      mesAno,
      promise: fetch('/api/financeiro-narrativa?mes_ano=' + encodeURIComponent(mesAno), { cache: 'no-store' })
        .then(async (res) => { if (!res.ok) throw new Error('narrativa indisponível'); return res.json(); })
        .finally(() => { inflight = null; }),
    };
  }
  const data = await inflight.promise;
  if (data?.mes_ano !== mesAno || !data?.ritmo) throw new Error('narrativa inválida');
  return data;
}
let lastKey = '';
let lastData = null;
let lastAt = 0;

/**
 * Monta/atualiza o painel dentro de #homeFinanceSummary, abaixo do banner.
 * Nunca lança: se a narrativa falhar, o banner continua como está.
 */
export async function mountHomeFinanceStory(host, { mesAno, force = false } = {}) {
  if (!host || !isDesktopHome()) return;
  if (!host.querySelector('.home-fin-banner[data-home-fin-open]')) return; // banner em loading/erro
  let story = host.querySelector('.home-fin-story');
  try {
    if (force || !lastData || lastKey !== mesAno || Date.now() - lastAt > 30000) {
      const data = await buscarNarrativa(mesAno);
      if (data?.mes_ano !== mesAno || !data?.ritmo) throw new Error('narrativa inválida');
      lastData = data;
      lastKey = mesAno;
      lastAt = Date.now();
    }
    if (!isDesktopHome() || !host.isConnected) return;
    const banner = host.querySelector('.home-fin-banner[data-home-fin-open]');
    if (!banner) return;
    story = host.querySelector('.home-fin-story');
    const html = storyHtml(lastData);
    if (!story) {
      banner.insertAdjacentHTML('afterend', html);
      story = host.querySelector('.home-fin-story');
    } else if (story.dataset.rendered !== html) {
      // Mantém o container do gráfico para reaproveitar a instância (setOption, sem recriar).
      const ritmoEl = story.querySelector('[data-story-ritmo]');
      story._storyResize?.disconnect();
      story.outerHTML = html;
      story = host.querySelector('.home-fin-story');
      const novoRitmo = story.querySelector('[data-story-ritmo]');
      if (ritmoEl && novoRitmo) novoRitmo.replaceWith(ritmoEl);
      else if (ritmoEl) { echarts.getInstanceByDom(ritmoEl)?.dispose(); charts.delete(ritmoEl); }
    }
    if (!story) return;
    story.dataset.rendered = html;
    host.classList.add('has-story');
    bindTabs(story);
    const ritmoEl = story.querySelector('[data-story-ritmo]');
    if (ritmoEl) getChart(ritmoEl).setOption(opcaoCamada(lastData, camadaAtiva));
    ensureResizeObserver(story);
  } catch (error) {
    console.warn('Narrativa financeira da home indisponível:', error);
    if (story && (!lastData || lastKey !== mesAno)) { disposeStoryCharts(story); story.remove(); host.classList.remove('has-story'); }
  }
}

/** Remove o painel (janela encolheu para menos de 1024px ou usuário sem Financeiro). */
export function unmountHomeFinanceStory(host) {
  const story = host?.querySelector?.('.home-fin-story');
  host?.classList?.remove('has-story');
  if (!story) return;
  story._storyResize?.disconnect();
  disposeStoryCharts(story);
  story.remove();
}
