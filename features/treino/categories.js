// Grupos musculares principais (treino masculino e feminino). O id é gravado no banco; o rótulo é só exibição.
export const TRAINING_CATEGORIES = Object.freeze([
 {id:'peito',nome:'Peito'},
 {id:'costas',nome:'Costas'},
 {id:'ombros',nome:'Ombros'},
 {id:'trapezio',nome:'Trapézio'},
 {id:'biceps',nome:'Bíceps'},
 {id:'triceps',nome:'Tríceps'},
 {id:'antebraco',nome:'Antebraço'},
 {id:'quadriceps',nome:'Quadríceps'},
 {id:'posterior_coxa',nome:'Posterior de coxa'},
 {id:'gluteos',nome:'Glúteos'},
 {id:'adutores_abdutores',nome:'Adutores / Abdutores'},
 {id:'panturrilha',nome:'Panturrilha'},
 {id:'abdomen_core',nome:'Abdômen / Core'},
 {id:'cardio_funcional',nome:'Cárdio / Funcional'},
]);
const BY_ID=new Map(TRAINING_CATEGORIES.map(item=>[item.id,item.nome]));
export const isTrainingCategory=id=>BY_ID.has(id);
export const trainingCategoryName=id=>BY_ID.get(id)||'';
// Categoria é opcional: vazio, nulo ou ausente significam "sem categoria".
export function normalizeTrainingCategory(value){
 const id=String(value??'').trim();
 if(!id)return '';
 if(!isTrainingCategory(id))throw new Error('Categoria do exercício inválida.');
 return id;
}
// Troca exercício de posição (delta -1 sobe, +1 desce). Fora dos limites devolve a mesma lista.
export function moveExercise(items,id,delta){
 const from=items.findIndex(item=>item.id===id),to=from+delta;
 if(from<0||to<0||to>=items.length)return items;
 const next=[...items];[next[from],next[to]]=[next[to],next[from]];return next;
}
// Verdadeiro se o servidor devolveu exercícios sem a categoria enviada (migration ainda não aplicada).
export function lostCategories(sent,saved){
 const kept=new Map((saved?.grupos||[]).flatMap(g=>g.exercicios).map(item=>[item.id,item.categoria||'']));
 return (sent?.grupos||[]).some(g=>g.exercicios.some(item=>item.categoria&&kept.has(item.id)&&!kept.get(item.id)));
}
