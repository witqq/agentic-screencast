import type {Page} from "playwright";
import type {specOf} from "./source.js";
import type {RenderOpts} from "./render.js";
import {sceneClip} from "./scene-browser.js";
const NO_LIMITS: Record<string,number> = {};

/** Apply provider limits to the current frame in an already mounted page. */
export async function inspectFrame(page:Page, frameOptions:RenderOpts, spec: ReturnType<typeof specOf>,
  s:{id:string; page:string; mustRead?:string; target?:string}, sceneReady:boolean) {
  const clip = await sceneClip(page, frameOptions);
  const m = await page.evaluate((bounds) => {
    const left = bounds?.x ?? 0, top = bounds?.y ?? 0;
    const width = bounds?.width ?? innerWidth, height = bounds?.height ?? innerHeight;
    const right = left + width, bottom = top + height;
    const vis = (el: Element): boolean => {
      const st = getComputedStyle(el);
      if (st.visibility === "hidden" || st.display === "none") return false;
      if (Number(st.opacity) < 0.15 || !el.checkVisibility({opacityProperty:true,visibilityProperty:true})) return false;
      const r = el.getBoundingClientRect();
      // Пересечение с кадром по ОБЕИМ осям. На слайдах это ничего
      // не меняет, а на увеличенном экране половина макета уходит
      // за боковые края, и подпись 12 px из невидимой панели иначе
      // покрасила бы сцену красным.
      return r.width > 0 && r.height > 0 &&
        r.top < bottom && r.bottom > top && r.left < right && r.right > left;
    };
    /**
     * Отношение контраста текста к его подложке — по формуле WCAG.
     * Меряется по ФАКТИЧЕСКИМ цветам: цвет текста берётся у элемента,
     * цвет фона — у ближайшего предка, у которого он непрозрачен.
     * Дефект, который это ловит: тема поменяла фон, но не подложку
     * карточек, и тёмный текст лёг на тёмную карточку — читать нельзя,
     * а все прежние признаки зелены: текст короткий, кегль большой,
     * за край не вылезает, содержание на месте.
     */
    // Цвет, смешанный через color-mix, браузер отдаёт в записи
    // `color(srgb 0.97 0.97 0.98 / 0.7)` — каналы там доли единицы, а не
    // уровни 0…255. Прочитанная как `rgb(…)`, светлая подложка становилась
    // почти чёрной, и тёмный текст на ней объявлялся нечитаемым.
    const rgb = (v: string): [number, number, number, number] => {
      const m = v.match(/[\d.]+/g);
      if (!m) return [0, 0, 0, 0];
      const k = v.trim().startsWith("color(") ? 255 : 1;
      return [Number(m[0]) * k, Number(m[1]) * k, Number(m[2]) * k, m[3] === undefined ? 1 : Number(m[3])];
    };
    const lum = ([r, g, b]: [number, number, number, number]): number => {
      const f = (c: number): number => {
        const x = c / 255;
        return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const backdropOf = (el: Element): [number, number, number, number] => {
      let node: Element | null = el;
      while (node) {
        const st = getComputedStyle(node);
        const c = rgb(st.backgroundColor);
        if (c[3] > 0.5) return c;
        node = node.parentElement;
      }
      // Ни у кого нет непрозрачного фона — считаем страницу белой:
      // так её и покажет браузер.
      return [255, 255, 255, 1];
    };
    const contrastOf = (el: Element): number => {
      const ink = lum(rgb(getComputedStyle(el).color));
      const back = lum(backdropOf(el));
      return (Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05);
    };
    let minContrast = 99;
    const unreadable: string[] = [];
    let chars = 0, minBody = 999, maxSize = 0;
    // Две беды, которые прежние меры пропускали, потому что не измеряли
    // ничего похожего: пустое поле, отрисованное словом `undefined`,
    // и текст, вылезший за кадр. Первое коротко и в лимит знаков влезает;
    // второе считается «видимым», раз хоть край попал в кадр.
    const placeholders = [];
    const overflow = [];
    for (const el of document.querySelectorAll("body *")) {
      if (el.id?.startsWith("__")) continue;
      const own = [...el.childNodes].filter((n) => n.nodeType === 3)
        .map((n) => (n.textContent ?? "").trim()).join(" ").trim();
      if (!own || !vis(el)) continue;
      chars += own.length;
      const size = parseFloat(getComputedStyle(el).fontSize);
      maxSize = Math.max(maxSize, size);
      if (own.length > 12) minBody = Math.min(minBody, size);
      if (/\b(undefined|null|NaN|\[object Object\])\b/.test(own)) placeholders.push(own.slice(0, 40));
      const contrast = contrastOf(el);
      if (contrast < minContrast) minContrast = contrast;
      // Основной текст — 4,5:1, крупный — 3:1 (WCAG AA). Крупным в ролике считается кегль заголовка —
      // от 48 точек на кадр 1080: слайдовые 28 точек на экране ноутбука становятся 14 CSS px, и
      // веб-граница «крупного» в 24 px к кадру не подходит.
      const need = size >= 48 * Math.min(width, height) / 1080 ? 3 : 4.5;
      if (contrast < need) unreadable.push(`${own.slice(0, 28)} (${contrast.toFixed(2)} < ${need})`);
      const r = el.getBoundingClientRect();
      if (r.top < top - 1 || r.left < left - 1 || r.bottom > bottom + 1 || r.right > right + 1) {
        overflow.push(`${own.slice(0, 28)} (${Math.round(r.left)},${Math.round(r.top)}–${Math.round(r.right)},${Math.round(r.bottom)})`);
      }
    }
    // Что на странице считается содержанием, говорит САМА страница
    // атрибутом `data-slidecast-content` — списком селекторов через
    // запятую. Прежде здесь стоял список классов пяти видов слайда
    // и, вдобавок, классы одного чужого приложения: кадр чужого
    // материала объявлялся негодным, сколь угодно осмысленный.
    //
    // Страница, которая о себе молчит, этим признаком не судится вовсе:
    // требовать объявления от чужой вёрстки нельзя. Отличить «молчит»
    // от «объявила и не отрисовала» обязательно, поэтому ответ
    // трёхзначный, а не «да/нет».
    const declared = document.body.dataset.slidecastContent ?? null;
    const graphic: Record<string, boolean> | null = declared === null ? null
      : Object.fromEntries(declared.split(",").map((sel) => sel.trim()).filter(Boolean)
          .map((sel) => [sel, !!document.querySelector(sel)]));
    // Геометрия увеличения: коэффициент слоя и прямоугольник цели.
    const zoomEl = document.querySelector("[data-stage-zoom]") ?? document.getElementById("__zoom");
    const k = zoomEl ? (new DOMMatrixReadOnly(getComputedStyle(zoomEl).transform)).a : 1;
    const frame = width * height;
    let targetShare = null, targetShareRaw = null, effBody = null, targetShareFull = null;
    const sel = window.__stage?.scene?.target;
    const tgt = sel ? document.querySelector(sel) : null;
    if (tgt) {
      const r = tgt.getBoundingClientRect();
      const w = Math.max(0, Math.min(r.right, right) - Math.max(r.left, left));
      const h = Math.max(0, Math.min(r.bottom, bottom) - Math.max(r.top, top));
      targetShare = (w * h) / frame;
      targetShareRaw = ((r.width / k) * (r.height / k)) / frame;

      // Читаемость меряется ВНУТРИ подсвеченной области: остальное
      // затемнено подсветкой, и зритель читает именно её.
      //
      // Масштаб берётся у самого элемента — отношение экранной ширины
      // к ширине разметки. Так учитываются оба увеличения сразу: слой
      // композиции и собственное масштабирование холста (граф процесса
      // рисуется трансформацией, и кегль в координатах документа
      // ничего не сказал бы о том, что видно зрителю).
      let mn = Infinity;
      for (const el of tgt.querySelectorAll("*")) {
        const own = [...el.childNodes].filter((n) => n.nodeType === 3)
          .map((n) => (n.textContent ?? "").trim()).join(" ").trim();
        if (own.length < 4) continue;                 // подписи узлов тоже текст
        const rr = el.getBoundingClientRect();
        if (rr.width <= 0 || rr.height <= 0) continue;
        if (rr.right < left || rr.left > right || rr.bottom < top || rr.top > bottom) continue;
        const scale = rr.width / Math.max(1, (el as HTMLElement).offsetWidth);
        mn = Math.min(mn, parseFloat(getComputedStyle(el).fontSize) * scale);
      }
      effBody = mn === Infinity ? null : mn;
      targetShareFull = (r.width * r.height) / frame;
    }

    // Покрывает ли страница кадр. Дефект, который это ловит: требование
    // поставить цель в середину уводило страницу углом внутрь кадра,
    // и остальное занимал фон за документом. Ни один прежний признак
    // его не видел — цель была на месте, читалась и в кадр помещалась.
    let cover: { left: number; top: number; right: number; bottom: number;
      gap?: number; share?: number } | null = null;
    if (zoomEl) {
      const r = zoomEl.getBoundingClientRect();
      cover = {
        left: Math.round(Math.max(0, r.left - left)), top: Math.round(Math.max(0, r.top - top)),
        right: Math.round(Math.max(0, right - r.right)),
        bottom: Math.round(Math.max(0, bottom - r.bottom)),
      };
      cover.gap = Math.max(cover.left, cover.top, cover.right, cover.bottom);
      // Мерой служит ДОЛЯ ПЛОЩАДИ кадра, закрытая страницей, а не ширина
      // полосы у края: страница, которая просто короче кадра на сотню
      // пикселей, и страница, уехавшая в угол, дают полосы одного рода,
      // но закрывают кадр на 88 и на 29 процентов.
      const w = Math.max(0, Math.min(r.right, right) - Math.max(r.left, left));
      const h = Math.max(0, Math.min(r.bottom, bottom) - Math.max(r.top, top));
      cover.share = (w * h) / (width * height);
    }

    // Обещанное репликой: помещается ли целиком в кадр и читаемо ли.
    let mustRead = null;
    const mrSel = window.__stage?.scene?.mustRead;
    if (mrSel) {
      const el = document.querySelector(mrSel);
      if (!el) mustRead = { found: false };
      else {
        const r = el.getBoundingClientRect();
        const scale = r.width / Math.max(1, (el as HTMLElement).offsetWidth);
        const size = parseFloat(getComputedStyle(el).fontSize) * scale;
        mustRead = {
          found: true,
          inFrame: vis(el) && r.left >= left - 1 && r.top >= top - 1 &&
                   r.right <= right + 1 && r.bottom <= bottom + 1,
          size, text: ((el as HTMLElement).innerText || "").trim().slice(0, 40),
        };
      }
    }
    const pageContent = Array.from(document.querySelectorAll("body *")).some(el =>
      !el.closest('[id^="__"]') && vis(el) && (el.matches("img,svg,canvas,video,iframe,object")
        || Array.from(el.childNodes).some(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
        || getComputedStyle(el).backgroundImage !== "none" || rgb(getComputedStyle(el).backgroundColor)[3] > 0));
    return { pageContent, chars, minBody: minBody === 999 ? null : minBody, maxSize, graphic,
      placeholders, overflow,
      contrast: minContrast === 99 ? null : Number(minContrast.toFixed(2)), unreadable,
             compositionFrame: window.__stage?.scene?.__compositionFrame, zoom: k, targetShare, targetShareRaw, targetShareFull, effBody, mustRead, cover };
  }, clip);


  const kinds = m.graphic === null ? [] : Object.entries(m.graphic).filter(([, v]) => v).map(([k]) => k);
  // Молчит страница — признак содержания не применяется; объявила —
  // хотя бы одно из объявленного обязано быть в кадре.
  const contentOk = m.graphic === null || kinds.length > 0;
  // Каким признаком судить кадр, говорит сам материал: у готовой страницы
  // порог читаемости обещанного, у нарисованной — объём текста и кегль.
  // Имени вида проверка не знает.
  const L = spec.check ?? NO_LIMITS;
  const screenLike = [L.mustReadSize,L.targetShareMin,L.targetShareRawMax,L.targetShareFullMax].some(x=>x !== undefined);
  const reasons:string[] = [];
  if (!sceneReady) reasons.push("unresolved scene bindings");
  if (L.chars !== undefined && m.chars > L.chars) reasons.push("chars " + m.chars + " > " + L.chars);
  if (L.body !== undefined && m.minBody !== null && m.minBody < L.body) reasons.push("body " + m.minBody + " < " + L.body);
  if (L.contrastMin !== undefined && ((m.contrast !== null && m.contrast < L.contrastMin) || m.unreadable.length))
    reasons.push("contrast " + (m.contrast ?? "unknown") + ", required " + L.contrastMin + ", unreadable " + m.unreadable.length);
  const share = m.cover?.share ?? (screenLike ? 1 : 0);
  if (L.coverShareMin !== undefined && share < L.coverShareMin) reasons.push("coverage " + share + " < " + L.coverShareMin);
  if (screenLike) {
    const eff = m.effBody;
    const overviewFits = m.compositionFrame && m.targetShare !== null && m.targetShareFull !== null
      && m.targetShareFull - m.targetShare < 1e-6;
    const mr = m.mustRead;
    if (!m.pageContent) reasons.push("empty frame");
    if (s.mustRead && (!mr?.found || !mr.inFrame || (L.mustReadSize !== undefined && mr.size < L.mustReadSize)))
      reasons.push("mustRead missing, clipped or too small");
    const wholePage = !s.target || s.target === "body";
    if (!wholePage) {
      if (L.targetShareMin !== undefined && (m.targetShareRaw === null || m.targetShareRaw < L.targetShareMin))
        reasons.push("target share " + m.targetShareRaw + ", minimum " + L.targetShareMin);
      if (L.targetShareRawMax !== undefined && !overviewFits && Number(m.zoom.toFixed(2)) > 1 &&
          (m.targetShareRaw === null || m.targetShareRaw >= L.targetShareRawMax))
        reasons.push("zoom target share " + m.targetShareRaw + ", must be below " + L.targetShareRawMax);
      if (L.targetShareFullMax !== undefined && (m.targetShareFull === null || m.targetShareFull > L.targetShareFullMax))
        reasons.push("framed share " + m.targetShareFull + ", maximum " + L.targetShareFullMax);
    }
    return {
      id: s.id, page: s.page, criterion: "screen", limits: L,
      zoom: Number(m.zoom.toFixed(2)),
      effBodyInfo: eff === null ? null : Number(eff.toFixed(1)),
      targetShare: m.targetShare === null ? null : Number(m.targetShare.toFixed(3)),
      targetShareFull: m.targetShareFull === null ? null : Number(m.targetShareFull.toFixed(3)),
      targetShareRaw: m.targetShareRaw === null ? null : Number(m.targetShareRaw.toFixed(3)),
      mustRead: mr === null ? null : { ...mr, size: mr.size ? Number(mr.size.toFixed(1)) : null },
      targetFits: !wholePage && m.targetShareFull !== null && L.targetShareFullMax !== undefined ? m.targetShareFull <= L.targetShareFullMax : null,
      coverGap: m.cover?.gap ?? null,
      coverShare: m.cover ? Number((m.cover.share ?? 0).toFixed(3)) : null,
      // Порог «увеличивать нечего» применяется только к сценам, которые
      // ВООБЩЕ увеличивают. Он заводился против того, чтобы целью объявили
      // весь макет и всё равно приблизили; при масштабе единица приближения
      // нет, и правило запрещало бы честный кадр «страница целиком» —
      // например артефакт, который и должен быть виден весь.
      pageContent: m.pageContent,
      reasons, ok: reasons.length === 0,
    };
  } else {
    if (!contentOk) reasons.push("declared graphic missing");
    if (m.placeholders.length) reasons.push("placeholders " + m.placeholders.length);
    if (m.overflow.length) reasons.push("overflow " + m.overflow.length);
    return {
      id: s.id, page: s.page, criterion: "slide", limits: L, chars: m.chars,
      contrast: m.contrast, unreadable: m.unreadable,
      minBody: m.minBody, maxSize: Math.round(m.maxSize), graphic: kinds,
      placeholders: m.placeholders, overflow: m.overflow,
      // Покрытие кадра проверяется и у нарисованной страницы, если
      // поставщик назвал порог. Прежде его мерили только у готовой:
      // страница, свёрстанная под другой кадр, прижималась к левому
      // верхнему углу и оставляла почти половину кадра чернотой —
      // переполнения при этом нет, и признак молчал.
      coverShare: m.cover ? Number((m.cover.share ?? 0).toFixed(3)) : null,
      reasons, ok: reasons.length === 0,
    };
  }
}
