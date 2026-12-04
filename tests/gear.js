// Проверка разметки техники и посуды (gear у блюд в index.html).
//
//   node tests/gear.js        проверить; при ошибках код возврата 1
//   node tests/gear.js show   ещё и напечатать, что понадобится каждому блюду и сколько блюд чему нужно
//
// Зачем: gear пишется руками рядом с шагами. Если шаг переписать («запечь» вместо «потушить»),
// а разметку оставить, блюдо с духовкой попадёт в меню тому, у кого духовки нет.
//
// Что проверяется:
//   — в gear только известные id, без повторов;
//   — слова в шагах сходятся с разметкой: где запекают — есть духовка, где пробивают блендером — блендер,
//     и наоборот: плита, духовка, блендер, форма, фольга, толкушка и сито размечены только там, где о них сказано;
//   — блюду, которое готовят на плите, есть в чём готовить; форме и противню нужна духовка.
'use strict';
const fs = require('fs'), path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const from = html.indexOf('const RAW_KIND'), to = html.indexOf('// ───────── Интерфейс');
if (from < 0 || to < 0) { console.error('В index.html не найдены границы модуля Core'); process.exit(1); }
const { C, RAW_DISH, RAW_GEAR } = new Function(html.slice(from, to) + '\nreturn { C: Core, RAW_DISH, RAW_GEAR };')();

const show = process.argv[2] === 'show';
let fails = 0;
const bad = msg => { fails++; console.log('ОШИБКА', msg); };

// [что размечено, о чём говорят шаги, в какую сторону проверяем: '=' — в обе, '>' — слова в шагах требуют разметки]
// Оговорки «или» («пробить блендером или размять», «натереть или мелко нарезать») требованием не считаем,
// как и «натереть солью» и блендер по желанию («можно пробить»).
const WORDS = [
  ['oven', /°C|духовк|[Зз]апека|запеч|[Вв]ыпека/, '='],
  ['blender', /(?<!можно )[Пп]робить блендером(?! или)/, '='],
  ['form', /[Фф]орм[уаые]/, '='],
  ['foil', /фольг/, '='],
  ['sieve', /сито/, '='],
  ['tray', /противн|противен/, '>'],
  ['grater', /тёрт|(?<!или )натереть(?! сол| на тёрке или)/, '>'], // и там, где сыром «посыпают»: пармезан продают куском
  ['colander', /[Оо]ткинуть/, '>'],
  ['masher', /отварить и размять/, '='],
  ['puree', /блендером или размять/, '='],
  ['stove', /[Оо]бжар|[Жж]арить|пожарить|[Вв]арить|сварить|отварить|[Вв]ариться|[Тт]ушить|[Тт]омить|кипен|кипят|прогреть|растоп|вытопить/, '='],
];
const POTS = ['bigpot', 'pot', 'heavypot'], PANS = ['deeppan', 'lidpan', 'pan'];

for (const d of RAW_DISH) {
  const gear = d.gear || [], text = d.steps.join(' ');
  for (const g of gear) if (!RAW_GEAR[g]) bad(`${d.id}: в gear неизвестное «${g}»`);
  if (new Set(gear).size !== gear.length) bad(`${d.id}: в gear повторы`);
  const has = g => gear.includes(g), any = list => list.some(has);

  for (const [g, re, dir] of WORDS) {
    const said = re.test(text);
    if (said && !has(g)) bad(`${d.id}: в шагах есть «${text.match(re)[0]}», а «${RAW_GEAR[g][0]}» в gear нет`);
    if (!said && has(g) && dir === '=') bad(`${d.id}: в gear «${RAW_GEAR[g][0]}», а в шагах об этом ни слова`);
  }
  if (/сковород/.test(text) && !any(PANS)) bad(`${d.id}: в шагах сковорода, а в gear её нет`);
  if (/кастрюл|казан/.test(text) && !any(POTS)) bad(`${d.id}: в шагах кастрюля, а в gear её нет`);
  if (/сотейник/.test(text) && !has('deeppan')) bad(`${d.id}: в шагах сотейник, а в gear его нет`);
  if (/под крышкой|накрыть крышкой/.test(text) && !any(POTS) && !has('lidpan') && !has('deeppan')) bad(`${d.id}: готовят под крышкой, а посуды с крышкой в gear нет`);
  if (has('stove') && !any(POTS) && !any(PANS)) bad(`${d.id}: плита есть, а готовить не в чем`);
  if (!has('stove') && (any(POTS) || any(PANS))) bad(`${d.id}: кастрюля или сковорода без плиты`);
  if ((has('form') || has('tray')) && !has('oven')) bad(`${d.id}: форма или противень без духовки`);
  if (has('oven') && !has('form') && !has('tray')) bad(`${d.id}: духовка есть, а запекать не в чем`);
  if (has('puree') && (has('blender') || has('masher'))) bad(`${d.id}: «блендер или толкушка» вместе с блендером или толкушкой`);
}

// логика: размеченное доходит до блюд, а без техники блюдо в меню не годится
for (const d of C.DISHES) {
  const raw = RAW_DISH.find(x => x.id === d.id).gear || [];
  if (d.gear.length !== raw.length) bad(`${d.id}: разметка потерялась при загрузке`);
  for (const g of C.GEAR_ASK) {
    const lack = new Set([g.id]), month = d.months[0];
    if (C.allowed(d, month, [new Set()], lack) === d.gear.includes(g.id)) bad(`${d.id}: без «${g.n}» блюдо ${d.gear.includes(g.id) ? 'осталось' : 'выпало'}`);
  }
}
if (C.cleanLack(['pan', 'oven', 'nope', 'blender', 'oven']).join() !== 'oven,blender') bad('cleanLack пропускает то, о чём в настройках не спрашиваем');

if (show) {
  for (const d of C.DISHES) console.log(`[${d.n}] ${C.gearNames(d).join(', ') || '—'}`);
  console.log('');
  for (const id of Object.keys(RAW_GEAR)) {
    const n = C.DISHES.filter(d => d.gear.includes(id)).length;
    console.log(`${String(n).padStart(3)}  ${RAW_GEAR[id][0]}${C.GEAR[id].ask ? '  (спрашиваем в настройках)' : ''}`);
  }
  console.log('');
}

const marked = RAW_DISH.filter(d => (d.gear || []).length).length;
console.log(`Блюд с разметкой: ${marked} из ${RAW_DISH.length}. Без техники и посуды: ${RAW_DISH.length - marked}.`);
console.log(fails ? `Ошибок: ${fails}` : 'Всё в порядке.');
process.exit(fails ? 1 : 0);
