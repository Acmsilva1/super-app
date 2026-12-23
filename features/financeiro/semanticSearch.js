/**
 * Busca semântica por nome das despesas do Financeiro (Despesas fixas e Extrato diário).
 *
 * Módulo puro (sem DOM): recebe a busca e as linhas, devolve as linhas que batem
 * com o nível de correspondência e a pontuação, já ordenadas.
 *
 * Camadas, da mais forte para a mais fraca:
 * 1. literal  – a busca inteira aparece no nome (igual, trecho ou prefixo);
 * 2. tokens   – todas (ou a maioria) das palavras da busca aparecem no nome;
 * 3. fuzzy    – erro de digitação (Levenshtein) em palavras com 4+ letras;
 * 4. related  – mesmo grupo de significado (ex.: "supermercado" ↔ "Carone").
 *
 * As camadas 1 e 2 contam como "exatas"; 3 e 4 como "próximas".
 */

/** Grupos de significado em pt-BR, com redes comuns no Brasil e no Espírito Santo. */
export const SEMANTIC_GROUPS = Object.freeze({
  supermercado: [
    'supermercado', 'mercado', 'mercadinho', 'hipermercado', 'atacadao', 'atacarejo', 'atacado',
    'assai', 'carone', 'extrabom', 'perim', 'casagrande', 'epa', 'ok superatacado', 'ok hipermercado',
    'canguru', 'sao jose', 'bh', 'carrefour', 'pao de acucar', 'hortifruti', 'sacolao', 'feira',
    'acougue', 'padaria', 'panificadora', 'mercearia', 'emporio', 'compras do mes', 'compras',
    'alimentacao', 'verdurao', 'laticinio', 'bebidas', 'bomboniere', "sam's club", 'sams club',
    'makro', 'mateus', 'guanabara', 'mundial', 'sendas', 'extra', 'dia supermercado', 'supermercado dia',
  ],
  alimentacao_fora: [
    'restaurante', 'lanchonete', 'lanche', 'ifood', 'rappi', 'aiqfome', 'delivery', 'pizza', 'pizzaria',
    'hamburguer', 'hamburgueria', 'burger', 'mcdonalds', 'bk', 'burger king', 'subway', 'pastel',
    'salgado', 'acai', 'sorvete', 'sorveteria', 'cafe', 'cafeteria', 'almoco', 'jantar', 'churrascaria',
    'japones', 'sushi', 'marmita', 'self service', 'bar', 'boteco', 'comida', 'padaria',
  ],
  farmacia_saude: [
    'farmacia', 'drogaria', 'drogasil', 'raia', 'droga raia', 'pague menos', 'pacheco', 'santa lucia',
    'monica', 'farmacia popular', 'remedio', 'medicamento', 'manipulacao', 'consulta', 'medico', 'exame',
    'laboratorio', 'tommasi', 'pretti', 'bioclinico', 'clinica', 'hospital', 'plano de saude', 'unimed',
    'medsenior', 'samp', 'dentista', 'odonto', 'ortodontia', 'implante', 'terapia', 'psicologo',
    'fisioterapia', 'otica', 'oculos', 'vacina', 'saude',
  ],
  carro_transporte: [
    'carro', 'veiculo', 'automovel', 'financiamento do carro', 'financiamento carro', 'consorcio',
    'combustivel', 'gasolina', 'etanol', 'alcool', 'diesel', 'posto', 'ipiranga', 'shell', 'posto br',
    'petrobras', 'ale', 'estacionamento', 'pedagio', 'terceira ponte', 'sem parar', 'veloe', 'conectcar',
    'oficina', 'mecanico', 'mecanica', 'revisao', 'pneu', 'lavajato', 'lava jato', 'seguro auto',
    'seguro do carro', 'ipva', 'detran', 'multa', 'licenciamento', 'uber', '99', 'taxi', 'transcol',
    'onibus', 'passagem de onibus', 'transporte',
  ],
  casa_moradia: [
    'casa', 'moradia', 'aluguel', 'condominio', 'iptu', 'energia', 'luz', 'edp', 'escelsa', 'agua',
    'cesan', 'esgoto', 'gas', 'botijao', 'internet', 'fibra', 'wifi', 'wi-fi', 'vivo', 'claro', 'tim',
    'oi', 'logatel', 'sumicity', 'celular', 'telefone', 'tv', 'faxina', 'diarista', 'baba', 'manutencao',
    'reforma', 'construcao', 'material de construcao', 'leroy', 'ferragem', 'moveis', 'eletrodomestico',
    'decoracao', 'contas da casa',
  ],
  assinaturas_tecnologia: [
    'assinatura', 'streaming', 'netflix', 'spotify', 'youtube', 'prime', 'amazon prime', 'disney', 'max',
    'hbo', 'globoplay', 'paramount', 'apple', 'icloud', 'google one', 'chatgpt', 'openai', 'cursor',
    'claude', 'github', 'vps', 'servidor', 'dominio', 'nuvem', 'cloud', 'software', 'app', 'jogo',
    'playstation', 'xbox', 'steam', 'nintendo',
  ],
  educacao: [
    'educacao', 'escola', 'colegio', 'faculdade', 'pos', 'pos graduacao', 'universidade', 'mensalidade',
    'curso', 'livro', 'papelaria', 'material escolar', 'concurso', 'inscricao', 'gran', 'estrategia',
    'qconcursos', 'ingles', 'idioma', 'estacio', 'unicesumar', 'estudo',
  ],
  banco_cartao: [
    'cartao', 'fatura', 'credito', 'nubank', 'itau', 'bradesco', 'santander', 'banestes', 'bb',
    'banco do brasil', 'caixa', 'inter', 'c6', 'picpay', 'mercado pago', 'asaas', 'emprestimo',
    'financiamento', 'parcela', 'carne', 'boleto', 'juros', 'tarifa', 'anuidade', 'pix', 'banco',
  ],
  lazer_compras: [
    'lazer', 'cinema', 'shopping', 'ingresso', 'passeio', 'parque', 'praia', 'roupa', 'roupas',
    'calcado', 'sapato', 'tenis', 'loja', 'renner', 'cea', 'riachuelo', 'shein', 'shopee',
    'mercado livre', 'amazon', 'magalu', 'presente', 'barbearia', 'salao', 'cabelo', 'cabeleireiro',
    'estetica', 'academia', 'smartfit', 'compras online',
  ],
  viagem: ['viagem', 'hotel', 'pousada', 'passagem', 'passagem aerea', 'aerea', 'passeio', 'praia'],
  pet: ['pet', 'petshop', 'racao', 'veterinario'],
  criancas: ['crianca', 'filho', 'filhos', 'fralda', 'brinquedo', 'escola', 'baba'],
  igreja: ['igreja', 'dizimo', 'oferta'],
});

const STOPWORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'as', 'os', 'em', 'no', 'na', 'para', 'com']);

/** Minúsculas, sem acentos, sem pontuação (mantém letras, números e espaços). */
export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Singular simples em pt-BR: supermercados→supermercado, paes→pao, lencois→lencol, flores→flor. */
export function singularize(token) {
  const word = String(token || '');
  if (word.length <= 3 || /^\d+$/.test(word)) return word;
  if (word.endsWith('oes') && word.length > 4) return `${word.slice(0, -3)}ao`;
  if (word.endsWith('aes') && word.length > 4) return `${word.slice(0, -3)}ao`;
  if (word.endsWith('ais') && word.length > 4) return `${word.slice(0, -3)}al`;
  if (word.endsWith('eis') && word.length > 4) return `${word.slice(0, -3)}el`;
  if (word.endsWith('ois') && word.length > 4) return `${word.slice(0, -3)}ol`;
  if (word.endsWith('ns') && word.length > 4) return `${word.slice(0, -2)}m`;
  if (/(res|zes|ses)$/.test(word) && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

export function tokenize(value) {
  const normalized = normalizeText(value);
  return normalized ? normalized.split(' ') : [];
}

/** Distância de Levenshtein com corte: devolve max + 1 quando passa do limite. */
export function levenshtein(a, b, max = Infinity) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const curr = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr.push(value);
      if (value < rowMin) rowMin = value;
    }
    if (rowMin > max) return max + 1;
    prev = curr;
  }
  return prev[b.length];
}

function fuzzyLimit(length) {
  if (length < 4) return 0;
  if (length <= 6) return 1;
  return 2;
}

/** Palavra da busca bate com a palavra do nome: igual, prefixo (3+ letras) ou erro de digitação. */
function tokenMatch(queryToken, itemToken) {
  if (queryToken === itemToken) return 'exact';
  if (queryToken.length >= 3 && itemToken.startsWith(queryToken)) return 'prefix';
  const limit = fuzzyLimit(queryToken.length);
  // Erro de digitação só vale para palavras com 5+ letras e com a mesma inicial;
  // assim "praia"/"raia", "bh"/"br" e "carro"/"barro" não viram a mesma coisa.
  if (limit > 0 && queryToken.length >= 5 && itemToken.length >= 5 && queryToken[0] === itemToken[0]) {
    const distance = levenshtein(queryToken, itemToken, limit);
    if (distance <= limit) return 'fuzzy';
    // Prefixo digitado errado: "supermec" → "supermercado".
    if (queryToken.length >= 6 && itemToken.length > queryToken.length) {
      const head = itemToken.slice(0, queryToken.length);
      if (levenshtein(queryToken, head, 1) <= 1) return 'fuzzy';
    }
  }
  return null;
}

const phraseIn = (haystackTokens, phraseTokens) => {
  if (!phraseTokens.length || phraseTokens.length > haystackTokens.length) return false;
  for (let i = 0; i + phraseTokens.length <= haystackTokens.length; i += 1) {
    let ok = true;
    for (let j = 0; j < phraseTokens.length; j += 1) {
      if (haystackTokens[i + j] !== phraseTokens[j]) { ok = false; break; }
    }
    if (ok) return true;
  }
  return false;
};

/** Tokens normalizados e no singular, sem palavras vazias. */
function contentTokens(value) {
  const tokens = tokenize(value).map(singularize);
  const content = tokens.filter((token) => !STOPWORDS.has(token));
  return content.length ? content : tokens;
}

const GROUP_INDEX = Object.entries(SEMANTIC_GROUPS).map(([id, terms]) => ({
  id,
  terms: terms.map((term) => ({ raw: term, tokens: contentTokens(term) })),
}));

/**
 * Grupos ligados a um conjunto de tokens.
 * - item: o nome contém o termo do grupo (ou erro leve de digitação);
 * - query: além disso, a busca pode ser prefixo/trecho de um termo do grupo
 *   (ex.: "superm" já aponta para supermercado).
 */
function groupsFor(tokens, { asQuery }) {
  const found = new Map();
  const joined = tokens.join(' ');
  const raise = (id, weight) => found.set(id, Math.max(found.get(id) || 0, weight));
  // Palavras que são, elas mesmas, um termo de algum grupo ("mercado", "casa", "carone").
  const known = new Set();
  for (const group of GROUP_INDEX) {
    for (const term of group.terms) {
      if (term.tokens.length === 1 && tokens.includes(term.tokens[0])) known.add(term.tokens[0]);
      if (term.tokens.length > 1 && phraseIn(tokens, term.tokens)) term.tokens.forEach((t) => known.add(t));
    }
  }
  // Frases de várias palavras ("mercado pago") valem pela frase, não pela palavra solta ("mercado").
  const consumed = new Set();
  for (const group of GROUP_INDEX) {
    for (const term of group.terms) {
      if (term.tokens.length > 1 && phraseIn(tokens, term.tokens)) term.tokens.forEach((t) => consumed.add(t));
    }
  }
  for (const group of GROUP_INDEX) {
    for (const term of group.terms) {
      if (phraseIn(tokens, term.tokens)
        && !(term.tokens.length === 1 && consumed.has(term.tokens[0]))) {
        raise(group.id, 1);
        continue;
      }
      if (term.tokens.length !== 1) continue;
      const termToken = term.tokens[0];
      for (const token of tokens) {
        if (token === termToken) continue;
        if (consumed.has(token)) continue;
        // Palavra conhecida não vira "erro de digitação" de outro termo ("carone" ≠ "carnê").
        if (known.has(token)) continue;
        const match = tokenMatch(token, termToken);
        if (match === 'fuzzy') raise(group.id, 0.8);
        // Prefixo só expande a busca ("superm" → supermercado), nunca classifica o nome do lançamento.
        else if (asQuery && match === 'prefix' && token.length >= 4) raise(group.id, 0.7);
      }
    }
  }
  return found;
}

/** Texto pesquisável de uma linha: nome/descrição e, se existirem, categoria e observação. */
export function rowSearchText(row) {
  if (row == null) return '';
  if (typeof row === 'string') return row;
  return [row.descricao, row.nome, row.titulo, row.categoria, row.observacao, row.observacoes]
    .filter((value) => typeof value === 'string' && value.trim())
    .join(' ');
}

const KNOWN_TERMS = new Set(GROUP_INDEX.flatMap((group) => group.terms.filter((t) => t.tokens.length === 1).map((t) => t.tokens[0])));

const LEVEL_RANK = { literal: 0, tokens: 1, fuzzy: 2, related: 3 };

/**
 * Compara uma busca com um texto.
 * Devolve { match, level, score } ou null. level é "exact" (exata) ou "near" (próxima).
 */
export function scoreText(query, text) {
  const qTokens = contentTokens(query);
  if (!qTokens.length) return null;
  const iTokens = tokenize(text).map(singularize);
  if (!iTokens.length) return null;
  const qJoined = qTokens.join(' ');
  const iJoined = iTokens.join(' ');
  const qRaw = normalizeText(query);
  const iRaw = normalizeText(text);

  // 1. literal: igual, trecho ou prefixo de palavra.
  if (iRaw === qRaw || iJoined === qJoined) return { match: 'literal', level: 'exact', score: 100 };
  if (qRaw.length >= 2 && (` ${iRaw} `.includes(` ${qRaw}`) || iTokens.some((token) => token.startsWith(qRaw.replace(/ /g, ''))))) {
    return { match: 'literal', level: 'exact', score: iTokens.some((token) => token.startsWith(qRaw)) ? 95 : 92 };
  }
  if (qJoined.length >= 2 && phraseIn(iTokens, qTokens)) return { match: 'literal', level: 'exact', score: 92 };
  if (qTokens.length === 1 && qTokens[0].length >= 2 && iTokens.some((token) => token.startsWith(qTokens[0]))) {
    return { match: 'literal', level: 'exact', score: 95 };
  }
  if (qTokens.length > 1 && qJoined.length >= 3 && iJoined.includes(qJoined)) {
    return { match: 'literal', level: 'exact', score: 92 };
  }

  // 2 e 3. palavra a palavra.
  const perToken = qTokens.map((q) => {
    let best = null;
    for (const item of iTokens) {
      let match = tokenMatch(q, item);
      if (match === 'fuzzy' && KNOWN_TERMS.has(q) && KNOWN_TERMS.has(item)) match = null;
      if (match === 'exact' || match === 'prefix') { best = match; break; }
      if (match === 'fuzzy') best = 'fuzzy';
    }
    return best;
  });
  const hits = perToken.filter(Boolean).length;
  const literalHits = perToken.filter((m) => m === 'exact' || m === 'prefix').length;
  if (hits === qTokens.length) {
    if (literalHits === qTokens.length) return { match: 'tokens', level: 'exact', score: 88 };
    return { match: 'fuzzy', level: 'near', score: 74 };
  }
  if (qTokens.length >= 3 && hits >= Math.ceil(qTokens.length * 0.6)) {
    return { match: 'tokens', level: literalHits === hits ? 'exact' : 'near', score: 70 };
  }

  // Busca de uma palavra contida dentro de outra (ex.: "mercado" em "hipermercado").
  if (qTokens.length === 1 && qTokens[0].length >= 5 && iTokens.some((token) => token.includes(qTokens[0]))) {
    return { match: 'literal', level: 'exact', score: 86 };
  }

  // 4. mesmo grupo de significado.
  const queryGroups = groupsFor(qTokens, { asQuery: true });
  if (queryGroups.size) {
    const itemGroups = groupsFor(iTokens, { asQuery: false });
    let best = 0;
    for (const [id, qWeight] of queryGroups) {
      const iWeight = itemGroups.get(id);
      if (iWeight) best = Math.max(best, qWeight * iWeight);
    }
    if (best > 0) return { match: 'related', level: 'near', score: Math.round(40 + 20 * best) };
  }

  // Palavra da busca parcialmente batendo (uma palavra só, com erro) já foi coberta acima.
  if (hits > 0 && qTokens.length === 2 && literalHits === hits) {
    return { match: 'tokens', level: 'near', score: 62 };
  }
  return null;
}

/**
 * Filtra e ordena as linhas pela busca.
 * getText opcional extrai o texto pesquisável (padrão: rowSearchText).
 * Devolve { active, results, exactCount, nearCount, total }:
 * results = [{ row, index, match, level, score }], exatas antes das próximas.
 * Busca vazia devolve todas as linhas na ordem original.
 */
export function searchRows(rows, query, getText = rowSearchText) {
  const list = Array.isArray(rows) ? rows : [];
  const sum = (items) => Math.round(items.reduce((acc, row) => acc + (Number(row?.valor) || 0), 0) * 100) / 100;
  if (!contentTokens(query).length) {
    return {
      active: false,
      results: list.map((row, index) => ({ row, index, match: 'all', level: 'exact', score: 0 })),
      exactCount: list.length,
      nearCount: 0,
      total: sum(list),
    };
  }
  const results = [];
  list.forEach((row, index) => {
    const scored = scoreText(query, getText(row));
    if (scored) results.push({ row, index, ...scored });
  });
  results.sort((a, b) => LEVEL_RANK[a.match] - LEVEL_RANK[b.match] || b.score - a.score || a.index - b.index);
  return {
    active: true,
    results,
    exactCount: results.filter((item) => item.level === 'exact').length,
    nearCount: results.filter((item) => item.level === 'near').length,
    total: sum(results.map((item) => item.row)),
  };
}

const suggestionKey = (label) => normalizeText(label);

/** Nome legível de uma linha, sem espaços duplicados. */
function suggestionLabel(row) {
  const raw = typeof row === 'string' ? row : (row?.descricao ?? row?.nome ?? row?.titulo ?? '');
  return String(raw ?? '').replace(/\s+/g, ' ').trim();
}

const byFrequencyThenName = (a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR', { sensitivity: 'base' });

/**
 * Nomes presentes na lista atual da página, para sugerir no campo de busca.
 * Deduplica ignorando caixa, acentos e espaços extras, mantém a grafia original
 * mais frequente e conta quantas vezes cada nome aparece.
 * Sem texto digitado: mais frequentes primeiro, depois ordem alfabética.
 * Com texto: só os nomes da página que batem com a busca (exata, erro de digitação
 * ou sinônimo), na ordem de relevância da busca semântica.
 * Devolve [{ label, count, level }].
 */
export function buildPageNameSuggestions(rows, query = '', { limit = 30 } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const groups = new Map();
  list.forEach((row, index) => {
    const label = suggestionLabel(row);
    const key = suggestionKey(label);
    if (!key) return;
    let group = groups.get(key);
    if (!group) {
      group = { key, count: 0, index, spellings: new Map() };
      groups.set(key, group);
    }
    group.count += 1;
    group.spellings.set(label, (group.spellings.get(label) || 0) + 1);
  });
  const names = [...groups.values()].map((group) => {
    const label = [...group.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0];
    return { label, count: group.count, index: group.index };
  });

  if (!contentTokens(query).length) {
    return names.sort(byFrequencyThenName).slice(0, limit).map(({ label, count }) => ({ label, count, level: 'exact' }));
  }
  const ranked = searchRows(names, query, (item) => item.label);
  return ranked.results.slice(0, limit).map((item) => ({ label: item.row.label, count: item.row.count, level: item.level }));
}
