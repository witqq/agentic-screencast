import type { CinematicGenre } from "./genre.js";
import type { CinematicBeat, CinematicScene } from "./cinematic.js";

function scene(
  page: string, id: string, kind: CinematicScene["kind"], beats: CinematicBeat[],
  options: Pick<CinematicScene, "climax" | "seam"> = {},
): CinematicScene {
  return { id, kind, material: { source: `pages/${page}.html` }, beats, ...options };
}

export function cinematicStarter(genre: CinematicGenre): CinematicScene[] {
  if (genre === "product-demo") return [
    scene("product-demo", "situation", "reveal", [
      { text: "Хотим вдвоём попасть на занятие по керамике.", target: "problem", motion: "still" },
      { moment: "change", text: "В субботу как раз два свободных места.", target: "product", motion: "highlight" },
    ]),
    scene("product", "task", "assembly", [
      { text: "Выбираю два круга у окна.", target: "task", motion: "still" },
      { moment: "change", text: "Подтверждаю бронь на места пять и шесть.", target: "result", motion: "still" },
    ], { climax: true, seam: "cut" }),
    scene("product-calendar", "evidence", "proof", [
      { text: "Теперь на субботу записаны все шесть человек.", target: "proof", motion: "still" },
      { moment: "change", text: "Ближайшее свободное место уже на воскресенье.", target: "next", motion: "highlight" },
    ], { seam: "reveal" }),
  ];
  if (genre === "pitch") return [
    scene("pitch-counter", "problem", "contrast", [
      { text: "Допустим, к вечеру в пекарне осталось шесть буханок.", target: "problem", motion: "still" },
      { moment: "change", text: "Если продать две по 120 рублей, получим 240.", target: "current", motion: "highlight" },
    ]),
    scene("pitch-discount", "value", "transformation", [
      { text: "Что, если после семи снизить цену вдвое?", target: "product", motion: "still" },
      { moment: "change", text: "Тогда за те же 240 рублей нужно продать четыре буханки.", target: "benefit", motion: "kinetic" },
    ], { climax: true, seam: "cut" }),
    scene("pitch", "traction", "proof", [
      { text: "А если по новой цене купят пять буханок?", target: "proof", motion: "still" },
      { moment: "change", text: "Получим на 60 рублей больше. На полке останется одна буханка.", target: "evidence", motion: "still" },
    ], { seam: "cut" }),
    scene("pitch-test", "offer", "mechanism", [
      { text: "Предлагаю проверить спрос в одной пекарне.", target: "offer", motion: "highlight" },
      { moment: "change", text: "Сравним выручку и остатки в одинаковые дни двух недель.", target: "cta", motion: "still" },
    ], { seam: "cut" }),
  ];
  if (genre === "trailer") return [
    scene("trailer", "hook", "reveal", [
      { text: "Сегодня ночью погас маяк.", target: "hook", motion: "still" },
      { moment: "change", text: "И в ту же минуту заговорило старое радио.", target: "product", motion: "kinetic" },
    ], { climax: true }),
    scene("trailer-radio", "escalation", "contrast", [
      { text: "Кто-то просит зажечь огонь.", target: "problem", motion: "still" },
      { moment: "change", text: "Смотритель узнаёт собственный голос.", target: "result", motion: "kinetic" },
    ], { seam: "surge" }),
    scene("trailer-night", "payoff", "proof", [
      { text: "Но запись сделана завтра.", target: "proof", motion: "still" },
      { moment: "change", text: "Радиоспектакль «Ночная вахта».", target: "cta", motion: "kinetic" },
    ], { seam: "cut" }),
  ];
  if (genre === "explainer") return [
    scene("explainer-chain", "terms", "mechanism", [
      { text: "У передней звезды велосипеда 36 зубьев.", target: "problem", motion: "still" },
      { moment: "change", text: "За оборот педалей она протягивает 36 звеньев цепи.", target: "terms", motion: "highlight" },
    ]),
    scene("explainer", "mechanism", "mechanism", [
      { text: "У задней звезды всего 18 зубьев.", target: "mechanism", motion: "highlight" },
      { moment: "change", text: "Поэтому за один оборот педалей она успеет сделать два.", target: "result", motion: "still" },
    ], { climax: true, seam: "cut" }),
    scene("explainer-gear", "evidence", "proof", [
      { text: "Переключимся на заднюю звезду с 24 зубьями.", target: "proof", motion: "still" },
      { moment: "change", text: "Теперь за тот же оборот педалей она сделает полтора.", target: "evidence", motion: "still" },
    ], { seam: "dissolve" }),
  ];
  if (genre === "release") return [
    scene("release", "before", "contrast", [
      { text: "Три снимка с горной прогулки открылись боком.", target: "before", motion: "still" },
      { moment: "change", text: "В новой версии их можно повернуть вместе.", target: "after", motion: "highlight" },
    ]),
    scene("release-rotate", "capability", "transformation", [
      { text: "Отмечаем первый, третий и четвёртый кадры.", target: "product", motion: "still" },
      { moment: "change", text: "Поворачиваем их на 90 градусов вправо.", target: "result", motion: "still" },
    ], { climax: true, seam: "cut" }),
    scene("release-album", "availability", "proof", [
      { text: "Второй снимок остался как был.", target: "proof", motion: "still" },
      { moment: "change", text: "Теперь на всех четырёх кадрах небо сверху.", target: "next", motion: "highlight" },
    ], { seam: "reveal" }),
  ];
  return [
    scene("reel-hook", "hook", "reveal", [
      { text: "Сколько слоёв в одном листе?", target: "hook", motion: "still" },
      { moment: "change", text: "Сложим пополам. Уже два.", target: "product", motion: "highlight" },
    ], { climax: true }),
    scene("reel-motion", "motion", "transformation", [
      { text: "Второй сгиб удваивает толщину.", target: "task", motion: "still" },
      { moment: "change", text: "Получаем четыре слоя.", target: "result", motion: "kinetic" },
    ], { seam: "surge" }),
    scene("reel-loop", "loop", "contrast", [
      { text: "Третий сгиб даёт восемь.", target: "proof", motion: "still" },
      { moment: "change", text: "А развернёшь — снова один лист.", target: "cta", motion: "kinetic" },
    ], { seam: "cut" }),
  ];
}
