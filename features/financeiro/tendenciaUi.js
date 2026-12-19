import { brazilMonth } from './service/simulador.js';

const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const monthsLong = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const money = value => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const label = value => Math.abs(value) >= 1000
  ? (value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil'
  : value.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const axisLabel = value => value === 0 ? 'R$ 0'
  : Math.abs(value) >= 1000 ? 'R$ ' + (value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil'
  : 'R$ ' + value.toLocaleString('pt-BR', { maximumFractionDigits: 0 });

/** Passo "redondo" (1, 2, 2,5 ou 5 × 10^n) para o eixo Y. */
function niceStep(range, ticks = 4) {
  const rough = range / ticks;
  const pow = 10 ** Math.floor(Math.log10(rough || 1));
  const frac = rough / pow;
  const nice = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 2.5 ? 2.5 : frac <= 5 ? 5 : 10;
  return nice * pow;
}

/** Curva suave monotônica (Fritsch–Carlson), sem ultrapassar os valores dos pontos. */
function smoothCurve(pts) {
  if (pts.length < 2) return '';
  if (pts.length === 2) return 'L ' + pts[1].x.toFixed(1) + ' ' + pts[1].y.toFixed(1);
  const n = pts.length;
  const dx = [], slope = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1].x - pts[i].x);
    slope.push((pts[i + 1].y - pts[i].y) / (pts[i + 1].x - pts[i].x || 1));
  }
  const m = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    if (slope[i - 1] * slope[i] <= 0) { m.push(0); continue; }
    const w1 = 2 * dx[i] + dx[i - 1], w2 = dx[i] + 2 * dx[i - 1];
    m.push((w1 + w2) / (w1 / slope[i - 1] + w2 / slope[i]));
  }
  m.push(slope[n - 2]);
  let d = '';
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ' C ' + (pts[i].x + h).toFixed(1) + ' ' + (pts[i].y + m[i] * h).toFixed(1)
      + ', ' + (pts[i + 1].x - h).toFixed(1) + ' ' + (pts[i + 1].y - m[i + 1] * h).toFixed(1)
      + ', ' + pts[i + 1].x.toFixed(1) + ' ' + pts[i + 1].y.toFixed(1);
  }
  return d;
}

export function monthTotals(data) {
  const tables = data.tabelas || {};
  const count = ['receitas', 'gastos_variados', 'despesas_fixas'].reduce((sum, key) => sum + (tables[key]?.length || 0), 0);
  const income = Number(data.dashboard?.receitas || 0);
  const fixed = Number(data.dashboard?.despesas_fixas || 0);
  const daily = Number(data.dashboard?.despesas_variadas || 0);
  if (![income, fixed, daily].every(Number.isFinite)) throw new Error('Totais inválidos');
  return { mes: data.mes_ano, receita: income, fixa: fixed, extrato: daily, despesa: Math.round((fixed + daily) * 100) / 100, hasData: count > 0 };
}

export async function renderFinanceTrend(host, { currentData, year, onYearChange } = {}) {
  if (!document.querySelector('link[data-finance-trend]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = '/features/financeiro/tendencia.css'; link.dataset.financeTrend = 'true';
    document.head.append(link);
  }
  const [currentYear, currentMonth] = brazilMonth().split('-').map(Number);
  let selected = Number(year) || currentYear;
  let generation = 0;
  host.className = 'fin-trend';
  host.innerHTML = '<header class="fin-trend-header"><div class="fin-trend-heading"><h3>Evolução financeira</h3>'
    + '<p class="fin-trend-sub">Receitas e despesas totais, mês a mês</p></div>'
    + '<div class="fin-trend-tools"><div class="fin-trend-legend"><span><i></i>Receitas</span><span><i></i>Despesas totais</span></div>'
    + '<label class="fin-trend-year"><span>Ano</span><select aria-label="Ano do gráfico"></select></label></div></header>'
    + '<div class="fin-trend-kpis" aria-label="Totais do ano"></div>'
    + '<div class="fin-trend-viewport" tabindex="0" aria-label="Gráfico anual"></div>'
    + '<div class="fin-trend-detail" role="status" aria-live="polite"></div><p class="fin-trend-note"></p>';
  const select = host.querySelector('select'), view = host.querySelector('.fin-trend-viewport');
  const detail = host.querySelector('.fin-trend-detail'), note = host.querySelector('.fin-trend-note');
  const kpis = host.querySelector('.fin-trend-kpis');
  const firstYear = Math.min(currentYear - 15, selected);
  for (let y = currentYear; y >= firstYear; y--) {
    const option = document.createElement('option'); option.value = y; option.textContent = y; select.append(option);
  }
  select.value = String(selected);

  async function load() {
    const ticket = ++generation;
    selected = Number(select.value);
    onYearChange?.(selected);
    view.replaceChildren(); kpis.replaceChildren(); detail.textContent = 'Carregando evolução financeira…'; note.textContent = '';
    const count = selected === currentYear ? currentMonth : 12;
    try {
      const rows = [];
      // Reutiliza a rota autenticada existente, com no máximo três consultas simultâneas.
      for (let start = 0; start < count; start += 3) {
        const batch = await Promise.all(Array.from({ length: Math.min(3, count - start) }, async (_, offset) => {
          const mes = selected + '-' + String(start + offset + 1).padStart(2, '0');
          if (currentData?.mes_ano === mes) return monthTotals(currentData);
          const response = await fetch('/api/financeiro?secao=data&mes_ano=' + mes, { cache: 'no-store' });
          if (!response.ok) throw new Error('Consulta indisponível');
          const data = await response.json();
          if (data.mes_ano !== mes || !data.dashboard || !data.tabelas) throw new Error('Resposta inválida');
          return monthTotals(data);
        }));
        if (ticket !== generation || !host.isConnected) return;
        rows.push(...batch);
      }
      draw(rows);
    } catch {
      if (ticket !== generation || !host.isConnected) return;
      view.replaceChildren(); detail.textContent = 'Não foi possível carregar o gráfico. ';
      const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Tentar novamente';
      retry.addEventListener('click', load); detail.append(retry);
    }
  }

  function draw(rows) {
    if (!rows.some(row => row.hasData)) {
      detail.textContent = 'Nenhum registro financeiro neste ano.'; return;
    }
    const W = 1200, H = 500;
    const left = 92, right = 1168, top = 44, bottom = 432;
    const values = rows.filter(r => r.hasData).flatMap(r => [r.receita, r.despesa]);
    const rawMin = Math.min(0, ...values), rawMax = Math.max(1, ...values);
    const step = niceStep(rawMax * 1.12 - rawMin);
    const min = Math.floor(rawMin / step) * step;
    let max = Math.ceil((rawMax * 1.12) / step) * step;
    if (max <= min) max = min + step;
    const band = (right - left) / 12;
    const x = i => left + band * (i + 0.5);
    const y = value => bottom - (value - min) / (max - min) * (bottom - top);
    const baseY = y(Math.max(min, 0));

    // Eixo Y e grade discreta.
    const ticks = [];
    for (let v = min; v <= max + step / 1000; v += step) ticks.push(Math.round(v * 100) / 100);
    const grid = ticks.map(v => '<line class="fin-trend-grid' + (v === 0 ? ' is-zero' : '') + '" x1="' + left + '" y1="' + y(v).toFixed(1) + '" x2="' + right + '" y2="' + y(v).toFixed(1) + '"/>'
      + '<text class="fin-trend-axis" x="' + (left - 14) + '" y="' + (y(v) + 4).toFixed(1) + '">' + axisLabel(v) + '</text>').join('');

    // Segmentos contínuos (meses sem registro interrompem a linha).
    const segments = key => {
      const out = []; let cur = [];
      rows.forEach((r, i) => {
        if (!r.hasData) { if (cur.length) out.push(cur); cur = []; return; }
        cur.push({ x: x(i), y: y(r[key]), i });
      });
      if (cur.length) out.push(cur);
      return out;
    };
    const series = [['receita', '#95c11f', 'Receita'], ['despesa', '#7dd3fc', 'Despesa']];
    const areas = series.map(([key, , name]) => segments(key).map(seg => {
      if (seg.length < 2) return '';
      const start = 'M ' + seg[0].x.toFixed(1) + ' ' + seg[0].y.toFixed(1);
      return '<path class="fin-trend-area fin-trend-area--' + key + '" d="' + start + ' ' + smoothCurve(seg)
        + ' L ' + seg[seg.length - 1].x.toFixed(1) + ' ' + baseY.toFixed(1) + ' L ' + seg[0].x.toFixed(1) + ' ' + baseY.toFixed(1) + ' Z"><title>' + name + '</title></path>';
    }).join('')).join('');
    const lines = series.map(([key, color]) => segments(key).map(seg => seg.length < 2
      ? ''
      : '<path class="fin-trend-line" stroke="' + color + '" d="M ' + seg[0].x.toFixed(1) + ' ' + seg[0].y.toFixed(1) + ' ' + smoothCurve(seg) + '"/>').join('')).join('');

    // Rótulos sem sobreposição: o maior valor do mês vai acima do ponto, o menor vai abaixo;
    // se ainda ficarem perto, afasta o de baixo. Etiquetas com fundo para leitura sobre as linhas.
    const placed = [];
    const labelFor = (i, key, color, px, py, ly) => {
      const text = label(rows[i][key]);
      const w = text.length * 7.4 + 14, h = 20;
      let cy = ly;
      // Evita colisão com etiquetas já posicionadas de meses vizinhos.
      for (let guard = 0; guard < 6; guard++) {
        const hit = placed.find(p => Math.abs(p.cx - px) < (p.w + w) / 2 && Math.abs(p.cy - cy) < h + 2);
        if (!hit) break;
        cy += cy < py ? -(h + 3) : (h + 3);
      }
      cy = Math.max(top - 24 + h / 2, Math.min(bottom + 4, cy));
      placed.push({ cx: px, cy, w });
      return '<g class="fin-trend-tag"><rect x="' + (px - w / 2).toFixed(1) + '" y="' + (cy - h / 2).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h + '" rx="10" stroke="' + color + '"/>'
        + '<text class="fin-trend-label" x="' + px.toFixed(1) + '" y="' + (cy + 4).toFixed(1) + '" fill="' + color + '">' + text + '</text></g>';
    };
    const points = rows.map((r, i) => {
      if (!r.hasData) return '';
      const px = x(i);
      const items = series.map(([key, color]) => ({ key, color, py: y(r[key]) })).sort((a, b) => a.py - b.py);
      const gap = items[1].py - items[0].py;
      let upY = items[0].py - 20;
      let downY = items[1].py + 24;
      if (gap < 6) { upY = items[0].py - 22; downY = items[1].py + 26; }
      // Perto do topo: joga a etiqueta de cima para baixo do ponto de baixo, se houver espaço.
      if (upY - 10 < top - 22 && gap > 50) upY = items[0].py + 24;
      return series.map(([key, color]) => '<circle class="fin-trend-halo fin-trend-halo--' + key + '" data-halo="' + i + '" cx="' + px.toFixed(1) + '" cy="' + y(r[key]).toFixed(1) + '" r="11"/>'
        + '<circle class="fin-trend-point" data-point="' + i + '" stroke="' + color + '" cx="' + px.toFixed(1) + '" cy="' + y(r[key]).toFixed(1) + '" r="5.5"/>').join('')
        + labelFor(i, items[0].key, items[0].color, px, items[0].py, upY)
        + labelFor(i, items[1].key, items[1].color, px, items[1].py, downY);
    }).join('');

    const monthTooltips = rows.map((r, i) => !r.hasData ? ''
      : monthsLong[i] + ' · Receitas: ' + money(r.receita) + ' · Despesas totais: ' + money(r.despesa) + ' · Saldo: ' + money(r.receita - r.despesa));
    const partial = i => selected === currentYear && i === currentMonth - 1;
    view.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="Receitas e despesas mensais de ' + selected + '">'
      + '<defs>'
      + '<linearGradient id="fin-trend-grad-receita" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#95c11f" stop-opacity=".34"/><stop offset="1" stop-color="#95c11f" stop-opacity="0"/></linearGradient>'
      + '<linearGradient id="fin-trend-grad-despesa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7dd3fc" stop-opacity=".26"/><stop offset="1" stop-color="#7dd3fc" stop-opacity="0"/></linearGradient>'
      + '</defs>'
      + grid
      + rows.map((r, i) => '<rect class="fin-trend-band" data-band="' + i + '" x="' + (x(i) - band / 2 + 6).toFixed(1) + '" y="' + (top - 24) + '" width="' + (band - 12).toFixed(1) + '" height="' + (bottom - top + 36) + '" rx="12"/>').join('')
      + areas + lines + points
      + months.map((mes, i) => '<text class="fin-trend-date' + (rows[i]?.hasData ? '' : ' is-empty') + '" x="' + x(i).toFixed(1) + '" y="' + (bottom + 40) + '">' + mes + (partial(i) ? '*' : '') + '</text>').join('')
      + rows.map((r, i) => !r.hasData ? '' : '<rect class="fin-trend-hit" data-month="' + i + '" x="' + (x(i) - band / 2).toFixed(1) + '" y="8" width="' + band.toFixed(1) + '" height="' + (H - 16) + '" fill="transparent" tabindex="0" role="button" aria-label="' + monthTooltips[i] + '"/>').join('')
      + '</svg><div class="fin-trend-tip" role="presentation" hidden></div>';

    const tip = view.querySelector('.fin-trend-tip');
    const svg = view.querySelector('svg');
    const tipHtml = i => {
      const r = rows[i];
      const saldo = r.receita - r.despesa;
      return '<strong>' + monthsLong[i] + ' de ' + selected + (partial(i) ? ' <em>(parcial)</em>' : '') + '</strong>'
        + '<span><i class="is-receita"></i>Receitas<b>' + money(r.receita) + '</b></span>'
        + '<span><i class="is-despesa"></i>Despesas totais<b>' + money(r.despesa) + '</b></span>'
        + '<span class="fin-trend-tip__saldo ' + (saldo < 0 ? 'is-neg' : 'is-pos') + '">Saldo<b>' + money(saldo) + '</b></span>';
    };
    const setActive = (i, on) => {
      view.querySelector('[data-band="' + i + '"]')?.classList.toggle('is-active', on);
      view.querySelectorAll('[data-point="' + i + '"], [data-halo="' + i + '"]').forEach(node => node.classList.toggle('is-active', on));
    };
    const showTip = i => {
      tip.innerHTML = tipHtml(i);
      tip.hidden = false;
      const viewRect = view.getBoundingClientRect();
      const pt = svg.getBoundingClientRect();
      const scale = pt.width / W;
      const cx = pt.left - viewRect.left + view.scrollLeft + x(i) * scale;
      const topY = pt.top - viewRect.top + Math.min(y(rows[i].receita), y(rows[i].despesa)) * scale;
      const tw = tip.offsetWidth, th = tip.offsetHeight;
      let tx = cx + 18;
      if (tx + tw > view.clientWidth - 8) tx = cx - 18 - tw;
      tx = Math.max(8, tx);
      let ty = topY - th - 14;
      if (ty < 4) ty = topY + 22;
      tip.style.transform = 'translate(' + Math.round(tx) + 'px,' + Math.round(ty) + 'px)';
    };
    const show = index => {
      const r = rows[index];
      detail.textContent = monthsLong[index] + ': receita ' + money(r.receita) + ' · despesas ' + money(r.despesa) + ' · saldo ' + money(r.receita - r.despesa);
    };
    view.querySelectorAll('[data-month]').forEach(node => {
      const i = Number(node.dataset.month);
      node.addEventListener('mouseenter', () => { setActive(i, true); showTip(i); });
      node.addEventListener('mouseleave', () => { setActive(i, false); tip.hidden = true; });
      node.addEventListener('focus', () => { setActive(i, true); showTip(i); show(i); });
      node.addEventListener('blur', () => { setActive(i, false); tip.hidden = true; });
      node.addEventListener('click', () => show(i));
      node.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); show(i); }
      });
    });

    // Totais do ano (apenas meses com registro).
    const withData = rows.filter(r => r.hasData);
    const totalR = withData.reduce((s, r) => s + r.receita, 0);
    const totalD = withData.reduce((s, r) => s + r.despesa, 0);
    const saldo = totalR - totalD;
    const media = key => withData.reduce((s, r) => s + r[key], 0) / withData.length;
    kpis.innerHTML = '<div class="fin-trend-kpi fin-trend-kpi--receita"><span>Receitas no ano</span><strong>' + money(totalR) + '</strong><small>média ' + money(media('receita')) + '/mês</small></div>'
      + '<div class="fin-trend-kpi fin-trend-kpi--despesa"><span>Despesas no ano</span><strong>' + money(totalD) + '</strong><small>média ' + money(media('despesa')) + '/mês</small></div>'
      + '<div class="fin-trend-kpi ' + (saldo < 0 ? 'is-neg' : 'is-pos') + '"><span>Saldo no ano</span><strong>' + money(saldo) + '</strong><small>' + withData.length + (withData.length === 1 ? ' mês com registro' : ' meses com registro') + '</small></div>';

    detail.textContent = 'Passe o mouse ou clique em um mês para ver os valores.';
    note.textContent = 'Despesas = fixas + extrato diário. Meses sem registros ficam sem pontos.'
      + (selected === currentYear ? ' Mês atual parcial (*).' : '');
  }
  select.addEventListener('change', load);
  await load();
}
