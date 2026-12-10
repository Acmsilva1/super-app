/** Saúde, camada de validação: valida e normaliza payloads (sem banco, sem HTTP). */
import { validWaterAmount, validWaterGoal, validWaterRequestId } from '../../features/saude/service/waterIntakeService.js';
import { DIET_MEALS, DIET_WEEK } from '../../features/saude/service/dietasService.js';
import { PROFILE_MEASURE_FIELDS } from './constants.js';

export function validateNutritionPayload(body) {
  const categoria = String(body?.categoria || '').trim();
  const item = String(body?.item || '').trim();
  const porcao = String(body?.porcao ?? body?.porcao_equivalente ?? '').trim();

  if (!categoria || !item || !porcao) {
    return { error: 'Nome do item, tipo da tabela e quantidade da porcao sao obrigatorios.' };
  }
  if (categoria.length > 80) return { error: 'Tipo da tabela deve ter no maximo 80 caracteres.' };
  if (item.length > 200) return { error: 'Nome do item deve ter no maximo 200 caracteres.' };
  if (porcao.length > 2000) return { error: 'Quantidade da porcao deve ter no maximo 2000 caracteres.' };

  return { data: { categoria, item, porcao } };
}

export function validateFoodPayload(body) {
  const categoria = String(body?.categoria || '').trim();
  const item = String(body?.item || '').trim();
  const porcao = String(body?.porcao ?? body?.porcao_equivalente ?? '').trim();
  const observacoes = String(body?.observacoes || '').trim();
  const fonte_nutricional = String(body?.fonte_nutricional || 'Cadastro manual').trim();
  const pesoRaw = body?.peso_referencia_g ?? body?.peso_g;
  const peso_referencia_g = pesoRaw === '' || pesoRaw == null ? null : Number(String(pesoRaw).replace(',', '.'));
  const peso_unidade_g = body?.peso_unidade_g === '' || body?.peso_unidade_g == null ? null : Number(String(body.peso_unidade_g).replace(',', '.'));
  const rawNutrients = [body?.kcal_100g, body?.proteina_100g, body?.carboidrato_100g, body?.gordura_100g];
  if (rawNutrients.some((value) => value == null || String(value).trim() === '')) {
    return { error: 'Preencha calorias, proteína, carboidrato e gordura por 100 g/ml.' };
  }
  const [kcal_100g, proteina_100g, carboidrato_100g, gordura_100g] = rawNutrients
    .map((value) => Number(String(value).replace(',', '.')));
  if (!categoria || !item || !porcao) return { error: 'Categoria, alimento e porção de referência são obrigatórios.' };
  if (categoria.length > 80 || item.length > 200 || porcao.length > 200 || observacoes.length > 1000 || fonte_nutricional.length > 200) {
    return { error: 'Um ou mais campos do alimento ultrapassam o limite permitido.' };
  }
  if (peso_referencia_g !== null && (!Number.isFinite(peso_referencia_g) || peso_referencia_g <= 0 || peso_referencia_g > 10000)) {
    return { error: 'O peso de referência deve ser maior que zero e não passar de 10000 g/ml.' };
  }
  if (peso_unidade_g !== null && (!Number.isFinite(peso_unidade_g) || peso_unidade_g < 0.01 || peso_unidade_g > 10000)) return { error: 'Informe um peso por unidade entre 0,01 e 10000 g.' };
  const nutrientValues = [kcal_100g, proteina_100g, carboidrato_100g, gordura_100g];
  if (nutrientValues.some((value, index) => !Number.isFinite(value) || value < 0 || value > (index === 0 ? 2000 : 1000))) {
    return { error: 'Informe valores nutricionais válidos por 100 g/ml.' };
  }
  return { data: { categoria, item, porcao, peso_referencia_g, peso_unidade_g, kcal_100g, proteina_100g,
    carboidrato_100g, gordura_100g, observacoes: observacoes || null, fonte_nutricional: fonte_nutricional || 'Cadastro manual' } };
}

export function parseId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function validateWaterGoalPayload(body) {
  const profile_id = parseId(body?.profile_id);
  if (!profile_id) return { error: 'Informe o perfil de saude.' };
  const nome = String(body?.nome || '').trim();
  const meta_ml = Number(body?.meta_ml);
  if (!nome || nome.length > 80) return { error: 'Informe um nome de ate 80 caracteres para a meta.' };
  if (!validWaterGoal(meta_ml)) {
    return { error: 'A meta diária deve ter entre 100 e 10000 ml.' };
  }
  return { data: { nome, meta_ml, profile_id } };
}

export function validateWaterProgressPayload(body) {
  const profile_id = parseId(body?.profile_id);
  if (!profile_id) return { error: 'Informe o perfil de saude.' };
  const quantidade_ml = Number(body?.quantidade_ml);
  const request_id = body?.request_id;
  if (!validWaterAmount(quantidade_ml) || !validWaterRequestId(request_id)) return {error:'Escolha 100, 200, 300, 400, 500 ml, 1 L ou 2 L e informe o identificador do check-in.'};
  return {data:{quantidade_ml,request_id,profile_id}};
}

export function dateInSaoPaulo(value) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${byType.year}-${byType.month}-${byType.day}`;
}

export function slugify(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
}

export function validateDietPayload(body, isCreate = false, allowEmpty = false) {
  if (body?.semanal !== undefined && typeof body.semanal !== 'boolean') return { error: 'Tipo de dieta inválido.' };
  if (body?.semanal) {
    if (!Array.isArray(body.semana) || body.semana.length !== 7) return { error: 'A dieta semanal precisa dos sete dias, de segunda a domingo.' };
    const semana = [];
    let base;
    let total = 0;
    for (const [index, day] of body.semana.entries()) {
      if (!Array.isArray(day?.refeicoes)) return { error: `Informe as refeições de ${DIET_WEEK[index]}.` };
      const validated = validateDietPayload({ ...body, semanal: false, refeicoes: day.refeicoes }, isCreate, true);
      if (validated.error) return validated;
      base = validated.data;
      total += base.refeicoes.reduce((sum, meal) => sum + meal.itens.length, 0);
      semana.push({ titulo: DIET_WEEK[index], refeicoes: base.refeicoes });
    }
    if (!total) return { error: 'Adicione pelo menos um alimento à semana.' };
    return { data: { ...base, semanal: true, semana, refeicoes: [], duracao_dias: 7,
      dias: semana.map((day, index) => ({ numero: index + 1, titulo: day.titulo, jejum_horas: 0, quantidade_refeicoes: day.refeicoes.filter(meal => meal.itens.length).length, carboidrato: '', conteudo: '' })) } };
  }
  const titulo = String(body?.titulo || '').trim();
  const objetivo = String(body?.objetivo || 'Plano alimentar').trim();
  const descricao = String(body?.descricao || '').trim();
  const orientacoes_gerais = String(body?.orientacoes_gerais || '').trim();
  const ritual_diario = String(body?.ritual_diario || '').trim();
  const observacoes = String(body?.observacoes || '').trim();
  const meta_calorias = body?.meta_calorias === '' || body?.meta_calorias == null ? null : Number(body.meta_calorias);
  const duracao_dias = Number(body?.duracao_dias);
  const dias = Array.isArray(body?.dias) ? body.dias : [];
  const refeicoes = Array.isArray(body?.refeicoes) ? body.refeicoes : null;
  const perfil_id = parseId(body?.perfil_id);

  if (isCreate && !perfil_id) {
    return { error: 'É necessário selecionar um perfil para cadastrar a dieta.' };
  }
  if (body?.perfil_id !== undefined && body?.perfil_id !== null && !perfil_id) {
    return { error: 'Perfil selecionado é inválido.' };
  }

  const profileField = perfil_id ? { perfil_id } : {};

  if (meta_calorias !== null && (!Number.isInteger(meta_calorias) || meta_calorias < 500 || meta_calorias > 10000)) {
    return { error: 'A meta diaria deve ficar entre 500 e 10000 kcal.' };
  }

  if (refeicoes) {
    if (!titulo || titulo.length > 160 || objetivo.length > 120 || descricao.length > 2000 || observacoes.length > 4000) {
      return { error: 'Nome, objetivo, descricao ou observacoes ultrapassam o limite permitido.' };
    }

    const normalizedMeals = [];
    let itemCount = 0;
    for (const mealDefinition of DIET_MEALS) {
      const meal = refeicoes.find((entry) => entry?.tipo === mealDefinition.tipo);
      const items = Array.isArray(meal?.itens) ? meal.itens : [];
      if (items.length > 50) return { error: `${mealDefinition.titulo} deve ter no maximo 50 itens.` };
      const normalizedItems = [];
      for (const item of items) {
        const nome = String(item?.nome || '').trim();
        let quantidade = String(item?.quantidade || '').trim();
        const structuredQuantity = item?.quantidade_valor != null || item?.quantidade_unidade != null;
        const quantidade_valor = structuredQuantity ? Number(String(item.quantidade_valor).replace(',', '.')) : null;
        const quantidade_unidade = String(item?.quantidade_unidade || '');
        if (structuredQuantity) {
          if (!Number.isFinite(quantidade_valor) || quantidade_valor <= 0 || quantidade_valor > 10000 || !['g', 'ml', 'un', 'porcao'].includes(quantidade_unidade)) return { error: 'Informe uma quantidade maior que zero e uma unidade válida.' };
          quantidade = `${quantidade_valor} ${quantidade_unidade === 'un' ? 'unidades' : quantidade_unidade === 'porcao' ? 'porções' : quantidade_unidade}`;
        }
        const observacao = String(item?.observacao || '').trim();
        const calorias = item?.calorias === '' || item?.calorias == null ? null : Number(item.calorias);
        const alimento_id = item?.alimento_id == null || item?.alimento_id === '' ? null : parseId(item.alimento_id);
        if (!nome || !quantidade) return { error: `Alimento e quantidade sao obrigatorios em ${mealDefinition.titulo}.` };
        if (calorias !== null && (!Number.isInteger(calorias) || calorias < 0 || calorias > 10000)) {
          return { error: `As calorias de cada alimento devem ser um numero inteiro entre 0 e 10000.` };
        }
        if (item?.alimento_id != null && item?.alimento_id !== '' && !alimento_id) return { error: 'O alimento selecionado é inválido.' };
        if (nome.length > 160 || quantidade.length > 120 || observacao.length > 500) {
          return { error: `Um item de ${mealDefinition.titulo} ultrapassa o limite permitido.` };
        }
        normalizedItems.push({ nome, quantidade, observacao, calorias, alimento_id,
          ...(structuredQuantity ? { quantidade_valor, quantidade_unidade } : {}) });
      }
      itemCount += normalizedItems.length;
      normalizedMeals.push({ ...mealDefinition, itens: normalizedItems });
    }
    if (itemCount === 0 && !allowEmpty) return { error: 'Adicione pelo menos um alimento à dieta.' };

    const activeMealCount = normalizedMeals.filter((meal) => meal.itens.length > 0).length;
    return {
      data: {
        ...profileField,
        titulo,
        objetivo,
        duracao_dias: 1,
        descricao,
        orientacoes_gerais: '',
        ritual_diario: '',
        dias: [{ numero: 1, titulo: 'Plano alimentar', jejum_horas: 0, quantidade_refeicoes: activeMealCount, carboidrato: '', conteudo: '' }],
        refeicoes: normalizedMeals,
        semanal: false, semana: [],
        meta_calorias,
        observacoes,
      },
    };
  }

  if (!titulo || !objetivo || !Number.isInteger(duracao_dias) || duracao_dias < 1 || duracao_dias > 31) {
    return { error: 'Titulo, objetivo e duracao entre 1 e 31 dias sao obrigatorios.' };
  }
  if (titulo.length > 160 || objetivo.length > 120 || descricao.length > 2000 || orientacoes_gerais.length > 12000 || ritual_diario.length > 12000 || observacoes.length > 4000) {
    return { error: 'Um ou mais campos ultrapassam o limite permitido.' };
  }
  if (dias.length !== duracao_dias) return { error: 'O plano deve conter exatamente um registro para cada dia.' };

  const normalizedDays = [];
  for (let index = 0; index < dias.length; index += 1) {
    const day = dias[index] || {};
    const tituloDia = String(day.titulo || '').trim();
    const carboidrato = String(day.carboidrato || '').trim();
    const conteudo = String(day.conteudo || '').trim();
    const jejum_horas = Number(day.jejum_horas);
    const quantidade_refeicoes = Number(day.quantidade_refeicoes);
    if (!tituloDia || !conteudo || !Number.isInteger(jejum_horas) || jejum_horas < 0 || jejum_horas > 24 || !Number.isInteger(quantidade_refeicoes) || quantidade_refeicoes < 1 || quantidade_refeicoes > 12) {
      return { error: `Dados invalidos no dia ${index + 1}.` };
    }
    normalizedDays.push({ numero: index + 1, titulo: tituloDia.slice(0, 160), jejum_horas, quantidade_refeicoes, carboidrato: carboidrato.slice(0, 1000), conteudo: conteudo.slice(0, 12000) });
  }

  return { data: { ...profileField, titulo, objetivo, duracao_dias, descricao, orientacoes_gerais, ritual_diario, dias: normalizedDays, refeicoes: [], observacoes, meta_calorias } };
}

export function parseDecimal(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(String(value).replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export function validateProfilePayload(body) {
  const nome = String(body?.nome || '').trim();
  const sexo = String(body?.sexo || '').trim();
  const data_nascimento = String(body?.data_nascimento || '').trim();
  const data_medicao = String(body?.data_medicao || '').trim();
  const allowedSex = new Set(['feminino', 'masculino', 'outro', 'nao_informado']);
  const birthDate = /^\d{4}-\d{2}-\d{2}$/.test(data_nascimento) ? new Date(`${data_nascimento}T12:00:00Z`) : null;
  const measurementDate = /^\d{4}-\d{2}-\d{2}$/.test(data_medicao) ? new Date(`${data_medicao}T12:00:00Z`) : null;
  const today = new Date();

  if (!nome || nome.length > 120) return { error: 'Nome deve ter entre 1 e 120 caracteres.' };
  if (!allowedSex.has(sexo)) return { error: 'Sexo invalido.' };
  if (!birthDate || Number.isNaN(birthDate.getTime()) || birthDate.toISOString().slice(0, 10) !== data_nascimento || birthDate > today || birthDate.getUTCFullYear() < 1900) {
    return { error: 'Data de nascimento invalida.' };
  }
  if (!measurementDate || Number.isNaN(measurementDate.getTime()) || measurementDate.toISOString().slice(0, 10) !== data_medicao) {
    return { error: 'Data da medicao invalida.' };
  }

  const data = { nome, sexo, data_nascimento, data_medicao };
  for (const field of PROFILE_MEASURE_FIELDS) data[field] = parseDecimal(body?.[field]);
  if (!Number.isFinite(data.peso_kg) || data.peso_kg < 1 || data.peso_kg > 500) return { error: 'Peso deve estar entre 1 e 500 kg.' };
  if (!Number.isFinite(data.altura_cm) || data.altura_cm < 30 || data.altura_cm > 260) return { error: 'Altura deve estar entre 30 e 260 cm.' };
  return { data };
}

export function validateProfileMeasurementPayload(body) {
  const data_medicao = String(body?.data_medicao || '').trim();
  const measurementDate = /^\d{4}-\d{2}-\d{2}$/.test(data_medicao) ? new Date(`${data_medicao}T12:00:00Z`) : null;
  if (!measurementDate || Number.isNaN(measurementDate.getTime()) || measurementDate.toISOString().slice(0, 10) !== data_medicao) {
    return { error: 'Data da medicao invalida.' };
  }

  const data = { data_medicao };
  for (const field of PROFILE_MEASURE_FIELDS) data[field] = parseDecimal(body?.[field]);
  if (!Number.isFinite(data.peso_kg) || data.peso_kg < 1 || data.peso_kg > 500) return { error: 'Peso deve estar entre 1 e 500 kg.' };
  if (!Number.isFinite(data.altura_cm) || data.altura_cm < 30 || data.altura_cm > 260) return { error: 'Altura deve estar entre 30 e 260 cm.' };
  return { data };
}

export function validateNewWeightPayload(body) {
  const perfil_id = parseId(body?.perfil_id);
  const peso_kg = parseDecimal(body?.peso_kg);
  if (!perfil_id) return { error: 'Perfil invalido.' };
  if (!Number.isFinite(peso_kg) || peso_kg < 1 || peso_kg > 500) return { error: 'Peso deve estar entre 1 e 500 kg.' };
  return { data: { perfil_id, peso_kg } };
}
