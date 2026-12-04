// Проверка правил замен в рецептах (sw у блюд в index.html).
//
//   node tests/rules.js        проверить; при ошибках код возврата 1
//   node tests/rules.js show   ещё и напечатать, какой текст получается из каждого правила
//
// Зачем: правка шага ищет в нём точный фрагмент текста. Если шаг переписать, а правило оставить,
// приложение молча покажет шаг без правки, и в рецепте останется продукт, который не едят.
//
// Что проверяется:
//   — правило относится к продукту из рецепта, ссылается на существующий шаг и существующие продукты;
//   — фрагмент «было» встречается в своём шаге ровно один раз;
//   — для каждого сочетания правил одного блюда (продукты не ест никто; не ест один едок из двух
//     или трёх): каждая правка находит свой текст после остальных, итоговый текст похож на текст,
//     никто не получает продукт, который не ест, а блюдо выпадает только там, где это задумано.
'use strict';
const fs = require('fs'), path = require('path');

// логика приложения без интерфейса: всё от справочника видов до конца модуля Core
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const from = html.indexOf('const RAW_KIND'), to = html.indexOf('// ───────── Интерфейс');
if (from < 0 || to < 0) { console.error('В index.html не найдены границы модуля Core'); process.exit(1); }
const C = new Function(html.slice(from, to) + '\nreturn Core;')();

const show = process.argv[2] === 'show', names = ['Аня', 'едок 2', 'Боря'];
let fails = 0;
const bad = msg => { fails++; console.log('ОШИБКА', msg); };
const banned = (id, no) => no.has(id) || C.covered(id, no);
// текст шага: с заглавной буквы, с точкой в конце, без следов вырезанного (двойных пробелов, «, .», {кто})
const textOK = t => !/[{}]/.test(t) && !/\s{2}/.test(t) && !/\s[,.:;!?]/.test(t) && !/[,;:]\s*[.,]/.test(t) && !/\.\./.test(t) &&
  /^[А-ЯЁ0-9«]/.test(t) && /[.!?]$/.test(t) && !/[.!?] [а-яё]/.test(t);
// блюдо в двух сезонах: зимнем и летнем
const fit = (d, who) => C.fit(d, who, 12) || C.fit(d, who, 7);

let options = 0, combos = 0, dropped = 0;
for (const d of C.DISHES) {
  const ids = d.ing.map(x => x[0]);
  d.steps.forEach((t, i) => { if (!textOK(t)) bad(`${d.id}: шаг ${i} написан не как текст: «${t}»`); });

  for (const id of Object.keys(d.sw)) {
    if (!ids.includes(id)) bad(`${d.id}: правило для «${id}», а такого продукта в рецепте нет`);
    if (!d.sw[id].length) bad(`${d.id}/${id}: правило без вариантов`);
    for (const o of d.sw[id]) {
      options++;
      if (!o.say) bad(`${d.id}/${id}: не сказано, как назвать изменение (say)`);
      if (o.kind === 'to' && !C.ING[o.id]) bad(`${d.id}/${id}: замена на неизвестный продукт «${o.id}»`);
      if (o.give && !C.ING[o.give[0]]) bad(`${d.id}/${id}: взамен неизвестный продукт «${o.give[0]}»`);
      for (const e of o.kind === 'plate' ? (o.at ? [o.at] : []) : o.edits) {
        const step = d.steps[e[0]];
        if (step === undefined) bad(`${d.id}/${id}: шага ${e[0]} нет`);
        else if (e.length >= 3 || o.kind === 'plate') {
          const n = step.split(e[1]).length - 1;
          if (n !== 1) bad(`${d.id}/${id}: «${e[1]}» встречается в шаге ${e[0]} ${n} раз, а должно один`);
        } else if (o.kind !== 'own') bad(`${d.id}/${id}: строка для едока вне правила own`);
      }
    }
  }

  const R = Object.keys(d.sw);
  if (R.length > 10) bad(`${d.id}: правил слишком много для полного перебора`);
  for (let mask = 1; mask < (1 << R.length); mask++) {
    const S = new Set(R.filter((_, i) => mask & (1 << i))), what = `${d.id} [${[...S]}]`;
    for (const who of [[S], [S, S], [S, new Set()], [new Set(), S, new Set()]]) {
      combos++;
      const p = fit(d, who);
      if (!p) {
        dropped++;
        // выпасть блюдо может, только когда продукт не ест никто, а готовить без него рецепт не умеет
        const nobody = who.every(no => no.size);
        const stuck = [...S].some(x => !d.sw[x].some(o => o.kind !== 'own'));
        if (!(nobody && stuck)) bad(`${what}, едоков ${who.length}: блюдо выпало, хотя правила позволяют его приготовить`);
        continue;
      }
      const steps = d.steps.slice();
      for (const e of p.edits) {
        if (e.from === undefined) continue;
        if (!steps[e.s].includes(e.from)) bad(`${what}: «${e.from}» не найдено после остальных правок`);
        steps[e.s] = steps[e.s].replace(e.from, e.to);
      }
      const cooked = C.cook(d, p, names);
      if (!cooked.length) bad(`${what}: в рецепте не осталось шагов`);
      for (const x of cooked) for (const t of [x.t].concat(x.notes)) if (t && !textOK(t)) bad(`${what}, едоков ${who.length}: «${t}»`);
      for (const e of p.ing) {
        if (!(e.part > 0 && e.part <= 1)) bad(`${what}: доля ${e.part} у «${e.id}»`);
        who.forEach((no, i) => {
          const gets = e.only ? e.only.includes(i) : !(e.skip && e.skip.includes(i));
          if (gets && no.size && banned(e.id, no)) bad(`${what}: едок ${i + 1} получает «${e.id}», хотя не ест`);
        });
      }
    }
  }
}

if (show) {
  // что получается из каждого правила: продукт не ест никто — и не ест только Аня
  const view = (d, p) => {
    const cooked = C.cook(d, p, names.slice(0, 2));
    return C.said(p, names).join('. ') +
      cooked.filter(x => !d.steps.includes(x.t) || x.notes.length).map(x => '\n      ' + x.t + x.notes.map(n => ' ⟶ ' + n).join('')).join('') +
      (d.steps.length > cooked.length ? '\n      (шаг убран)' : '');
  };
  for (const d of C.DISHES) for (const id of Object.keys(d.sw)) {
    const S = new Set([id]), all = fit(d, [S]), some = fit(d, [S, new Set()]);
    const a = all ? view(d, all) : 'блюдо выпадает', b = some ? view(d, some) : 'блюдо выпадает';
    console.log(`[${d.n}] ${C.noName(id)}\n   никто: ${a}` + (b !== a ? `\n   Аня:   ${b}` : ''));
  }
  console.log('');
}

const withRules = C.DISHES.filter(d => Object.keys(d.sw).length).length;
console.log(`Блюд с правилами: ${withRules} из ${C.DISHES.length}. Вариантов правил: ${options}. Сочетаний проверено: ${combos}, из них блюдо выпадает в ${dropped}.`);
console.log(fails ? `Ошибок: ${fails}` : 'Всё в порядке.');
process.exit(fails ? 1 : 0);
