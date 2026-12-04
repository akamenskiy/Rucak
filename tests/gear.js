// Проверка разметки техники и посуды (gear у блюд и у их запасных способов в index.html).
//
//   node tests/gear.js        проверить; при ошибках код возврата 1
//   node tests/gear.js show   ещё и напечатать, что понадобится каждому блюду, сколько блюд чему нужно
//                             и сколько блюд остаётся на разных кухнях
//
// Зачем: gear пишется руками рядом с шагами. Если шаг переписать («запечь» вместо «потушить»),
// а разметку оставить, блюдо с духовкой попадёт в меню тому, у кого духовки нет.
//
// Что проверяется — для каждого способа приготовления, основного и запасных:
//   — в gear только известные id, без повторов;
//   — слова в шагах сходятся с разметкой: где запекают — есть духовка, где пробивают блендером — блендер,
//     и наоборот: плита, духовка, аэрогриль, блендер, форма, фольга, толкушка и сито размечены только там,
//     где о них сказано;
//   — блюду, которое готовят на плите, есть в чём готовить; форме и противню нужна духовка;
//   — запасной способ без духовки не обещает её ни в названии, ни в совете на второй день
//     и обходится без чего-то из того, что нужно основному;
//   — на любой кухне блюдо готовят первым способом, для которого всё есть, а если такого нет, в меню оно не попадает.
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
  ['oven', /духовк|[Зз]апека|запеч|[Вв]ыпека/, '='],
  ['airfryer', /аэрогрил/, '='],
  ['blender', /(?<!можно )[Пп]робить блендером(?! или)/, '='],
  ['form', /[Фф]орм[уаые]/, '='],
  ['foil', /фольг/, '='],
  ['sieve', /сито/, '='],
  ['tray', /противн|противен/, '>'],
  ['grater', /тёрт|(?<!или )натереть(?! сол| на тёрке или)/, '>'], // и там, где сыром «посыпают»: пармезан продают куском
  ['colander', /[Оо]ткинуть/, '>'],
  ['masher', /отварить и размять|(?<!блендером или )[Рр]азмять толкушкой/, '='],
  ['puree', /блендером или размять/, '='],
  ['stove', /[Оо]бжар|[Жж]арить|пожарить|[Вв]арить|сварить|отварить|[Вв]ариться|[Тт]ушить|[Тт]омить|кипен|кипят|прогреть|растоп|вытопить/, '='],
];
const POTS = ['bigpot', 'pot', 'heavypot'], PANS = ['deeppan', 'lidpan', 'pan'];
const OVEN_TALK = /духовк|запеч|запека|печён|выпеч/;

// разметка как написана: известные id без повторов
for (const d of RAW_DISH) for (const [what, gear] of [[d.id, d.gear || []]].concat((d.alt || []).map(w => [`${d.id} (${w.say})`, w.gear || []]))) {
  for (const g of gear) if (!RAW_GEAR[g]) bad(`${what}: в gear неизвестное «${g}»`);
  if (new Set(gear).size !== gear.length) bad(`${what}: в gear повторы`);
}

let ways = 0;
for (const base of C.DISHES) for (const d of base.vars) {
  const name = d === base ? d.id : `${d.id} (${d.way})`, gear = d.gear, text = d.steps.join(' ');
  const has = g => gear.includes(g), any = list => list.some(has);

  for (const [g, re, dir] of WORDS) {
    const said = re.test(text);
    if (said && !has(g)) bad(`${name}: в шагах есть «${text.match(re)[0]}», а «${RAW_GEAR[g][0]}» в gear нет`);
    if (!said && has(g) && dir === '=') bad(`${name}: в gear «${RAW_GEAR[g][0]}», а в шагах об этом ни слова`);
  }
  if (/°C/.test(text) && !has('oven') && !has('airfryer')) bad(`${name}: в шагах температура, а ни духовки, ни аэрогриля в gear нет`);
  if (/сковород/.test(text) && !any(PANS)) bad(`${name}: в шагах сковорода, а в gear её нет`);
  if (/кастрюл|казан/.test(text) && !any(POTS)) bad(`${name}: в шагах кастрюля, а в gear её нет`);
  if (/сотейник/.test(text) && !has('deeppan')) bad(`${name}: в шагах сотейник, а в gear его нет`);
  if (/под крышкой|накрыть крышкой/.test(text) && !any(POTS) && !has('lidpan') && !has('deeppan')) bad(`${name}: готовят под крышкой, а посуды с крышкой в gear нет`);
  if (has('stove') && !any(POTS) && !any(PANS)) bad(`${name}: плита есть, а готовить не в чем`);
  if (!has('stove') && (any(POTS) || any(PANS))) bad(`${name}: кастрюля или сковорода без плиты`);
  if ((has('form') || has('tray')) && !has('oven')) bad(`${name}: форма или противень без духовки`);
  if (has('oven') && !has('form') && !has('tray')) bad(`${name}: духовка есть, а запекать не в чем`);
  if (has('puree') && (has('blender') || has('masher'))) bad(`${name}: «блендер или толкушка» вместе с блендером или толкушкой`);

  if (d !== base) {
    ways++;
    if (base.gear.every(has)) bad(`${name}: запасному способу нужно всё то же, что основному, — до него дело не дойдёт`);
    if (!has('oven')) {
      if (OVEN_TALK.test(d.n + ' ' + d.sub)) bad(`${name}: духовки нет, а название обещает её: «${d.n}, ${d.sub}»`);
      if (/духовк/.test(d.keep || '')) bad(`${name}: духовки нет, а совет на второй день о ней: «${d.keep}»`);
    }
  }
}

// логика: на любой кухне — первый способ, для которого всё есть; нет такого — блюда в меню нет
const asks = C.GEAR_ASK.map(g => g.id), opts = C.GEAR_OPT.map(g => g.id);
const kitchens = [];
for (let m = 0; m < (1 << asks.length); m++) for (let h = 0; h < (1 << opts.length); h++) {
  const lack = asks.filter((_, i) => m & (1 << i)), have = opts.filter((_, i) => h & (1 << i));
  kitchens.push({ lack, have, miss: C.missing(lack, have) });
}
for (const k of kitchens) {
  if (opts.some(g => k.miss.has(g) === k.have.includes(g)) || asks.some(g => k.miss.has(g) !== k.lack.includes(g))) bad(`missing([${k.lack}], [${k.have}]) = [${[...k.miss]}]`);
  for (const d of C.DISHES) {
    const first = d.vars.find(v => !v.gear.some(g => k.miss.has(g))) || null, month = d.months[0];
    if (C.view(d, k.miss) !== first) bad(`${d.id}, нет [${[...k.miss]}]: выбран не первый подходящий способ`);
    if (C.shown(d, k.miss) !== (first || d)) bad(`${d.id}, нет [${[...k.miss]}]: в меню показан не тот способ`);
    if (C.allowed(d, month, [new Set()], k.miss) !== !!first) bad(`${d.id}, нет [${[...k.miss]}]: блюдо ${first ? 'выпало' : 'осталось'}`);
  }
}
for (const d of C.DISHES) if (C.view(d) !== d || !C.allowed(d, d.months[0], [new Set()])) bad(`${d.id}: когда кухня не задана, готовим основным способом`);
if (C.cleanLack(['pan', 'oven', 'nope', 'blender', 'oven', 'airfryer']).join() !== 'oven,blender') bad('cleanLack пропускает то, о чём в настройках не спрашиваем');
if (C.cleanHave(['oven', 'airfryer', 'x', 'airfryer']).join() !== 'airfryer') bad('cleanHave пропускает то, что есть у всех');

if (show) {
  for (const d of C.DISHES) {
    console.log(`[${d.n}] ${C.gearNames(d).join(', ') || '—'}`);
    for (const v of d.vars.slice(1)) console.log(`    или ${v.way}${v.n !== d.n ? ' («' + v.n + '»)' : ''}: ${C.gearNames(v).join(', ') || '—'}`);
  }
  console.log('');
  for (const id of Object.keys(RAW_GEAR)) {
    const n = C.DISHES.filter(d => d.gear.includes(id)).length, alt = C.DISHES.filter(d => !d.gear.includes(id) && d.vars.some(v => v.gear.includes(id))).length;
    console.log(`${String(n).padStart(3)}  ${RAW_GEAR[id][0]}${alt ? `, ещё ${alt} запасным способом` : ''}${C.GEAR[id].ask ? '  (в настройках: нет на кухне)' : C.GEAR[id].opt ? '  (в настройках: есть на кухне)' : ''}`);
  }
  console.log('\nСколько блюд из ' + C.DISHES.length + ' можно приготовить:');
  for (const k of kitchens) {
    const n = C.DISHES.filter(d => C.view(d, k.miss)).length;
    console.log(`${String(n).padStart(3)}  ${k.lack.length ? 'нет: ' + k.lack.map(g => RAW_GEAR[g][0]).join(', ') : 'есть всё'}${k.have.length ? '; есть ' + k.have.map(g => RAW_GEAR[g][0]).join(', ') : ''}`);
  }
  console.log('');
}

const marked = RAW_DISH.filter(d => (d.gear || []).length).length;
console.log(`Блюд с разметкой: ${marked} из ${RAW_DISH.length}. Без техники и посуды: ${RAW_DISH.length - marked}. Запасных способов: ${ways}.`);
console.log(fails ? `Ошибок: ${fails}` : 'Всё в порядке.');
process.exit(fails ? 1 : 0);
