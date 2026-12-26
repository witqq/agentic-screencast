// Единый источник ролика: один текстовый файл, из которого порождается
// всё остальное — слайды, сборка и читаемый сценарий.
//
// Почему текст, а не структура данных: сценарий состоит из прозы, и проза
// должна быть первым классом, а не значением поля в кавычках. Но содержимое
// слайдов прозой не является — это две колонки, цепочка узлов, величина, —
// поэтому оно записывается коротким размеченным списком, а не абзацем
// с самодельной разметкой внутри.
//
// Формат:
//
//   # Заголовок ролика
//   voice: {"engine":"speechkit","name":"kuznetsov","speed":1.2}
//   tail: 0.4
//
//   ## s00 · number
//   kicker: пример
//   title: Заголовок сцены
//   value: величина · подпись
//   tags: что это | зачем | как устроено | как начать
//   at: 0.6 2.0
//
//   Первый такт речи. Абзац — это такт: у него своя запись, своя длина,
//   и расписание картинки может на него ссылаться.
//
//   Второй такт. Абзацев столько, сколько логических кусков в реплике.
//   ~ Второй такт, записанный так, как его надо ПРОИЗНЕСТИ.
//
// Строка, начинающаяся с «~», задаёт произносимый вариант своего такта:
// на экране и перед чтецом остаётся обычный текст, а синтезу и адресации
// записи достаётся вариант. Прежнее поле `speech` этим и заменено —
// оно относилось к сцене целиком и такта назвать не могло.
//
// Сцена-экран вместо полей слайда несёт параметры съёмки:
//
//   ## s09 · screen
//   page: screens/graph.mhtml
//   target: .card.selected
//   mustRead: span.font-mono.text-xs
//   zoom: 1.0
//
// Незнакомое поле — ошибка разбора, а не молчаливое игнорирование:
// иначе опечатка в имени поля тихо выкинет содержимое слайда.

import { CAPTION_POSITIONS, validateCaptions } from "./caption-options.js";
import { validSceneId } from "./scene-id.js";
import { motionFields } from "./cinematic-schema.js";
import { bindDirection, resolveTakes, assemblePitch } from "./cinematic-source.js";
import { structured, bindText, dictionary, type PageInput } from "./film-markdown.js";
import { expandIncludes, type ResolvedInput } from "./fragments.js";
import { expandBoards } from "./provider/slides/storyboard.js";
import { takeReader } from "./cast.js";
import { declaredPaths } from "./material-paths.js";
import type { CinematicBeat, CinematicFilm } from "./cinematic.js";
import { parseHits, type Hit } from "./effects.js";
import { measureCue, parseEvents, resolveEvents, type SceneEvent } from "./events.js";
import { contentDuration, tailForTransition } from "./scene-timing.js";
import { namedClipArea, parseFit, type Fit } from "./fit.js";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { isBuiltin as isBuiltinProvider, providerFor, type KindSpec } from "./provider/index.js";
import { parseOverlay, type SceneOverlay } from "./overlay.js";
import { resolveTheme, SCHEMES, type Scheme, type ThemeInput } from "./theme.js";
import { filmTimeOf, parseSpeed, type SpeedStep } from "./speed.js";
import { msg, useLang } from "./msg.js";
import { AIMED, CUT, MORPH, parseTransition, ZOOM, type Transition } from "./transition.js";
import { anchorSeconds, estimateBeats, parseSpotlight, spotlightItems, type Spotlight } from "./spotlight.js";
import { parseStills, type Still } from "./stills.js";
import { isMarkReference, marksOf, resolveMark, resolveMarks, trimMarks, type AutoZoom, type Trim } from "./marks.js";
import type { Music } from "./mix.js";
import { deviceProjection, parseDevice, type Device } from "./device.js";
import { parseLook, type Look } from "./look.js";
import { frameOf, parseFormat, parseZone, safeOf, type Safe, type Zone } from "./format.js";
import { existsSync } from "node:fs";
import { plainTitle } from "./provider/slides/markup.js";

/**
 * Вид сцены — ПРОИЗВОЛЬНАЯ строка: его смысл знает поставщик материала,
 * а не разбор. Незнакомый вид — по-прежнему ошибка, но отвечает на этот
 * вопрос поставщик, названный заголовком сцены.
 */
export type SceneKind = string;

// Данные голоса объявлены там, где живёт договор о движке: два
// одинаковых объявления прошли бы проверку типов структурно и разошлись
// бы молча. Реэкспорт оставлен ради читателя разбора источника.
export type { VoiceData } from "./voice/types.js";

/**
 * Такт речи: логический кусок реплики со своей записью и своей длиной.
 *
 * `text` человек читает вслух и видит зритель; `speech` — то же самое
 * в том виде, в каком это надо ПРОИЗНЕСТИ, когда они расходятся.
 * Такт — единица не только звука, но и времени: расписание картинки
 * ссылается на такты, поэтому оно тянется вместе с голосом, а не живёт
 * в секундах, назначенных до записи.
 */
export interface BeatFocus {
  target: string;
  expression?: string;
  hold: boolean;
  alsoVisible?: string[];
  minSeconds?: number;
}

export interface Beat extends CinematicBeat {
  focus?: BeatFocus;
}

/** Сцена как она записана в источнике: поля ещё строки, речь уже разобрана. */
export interface RawScene {
  pageInput?: PageInput;
  /** Resolved across providers before selecting a standalone preview. */
  incoming?: Transition;
  outgoing?: Transition;
  joinedIn?: boolean;
  joinedOut?: boolean;
  id: string;
  /** имя поставщика материала: часть заголовка до точки */
  provider: string;
  /** вид сцены у этого поставщика: часть после точки */
  kind: SceneKind;
  fields: Record<string, string>;
  /** такты речи по порядку; пустой список разрешает silentOk у вида поставщика */
  beats: Beat[];
  /** вся речь сцены одной строкой — для подсказки в кадре и отчётов */
  caption: string;
  __line?: number;
  /** The recording UI may omit a scene whose take is still being made. */
  recordUnavailable?: Pick<UnavailableMaterial, "kind" | "file">;
}

export interface UnavailableMaterial {
  id: string;
  kind: "video" | "marks" | "image" | "data" | "file" | "page";
  file: string;
}

/** Кадр ролика: размер, темп и множитель плотности. */
export interface Frame { width?: number; height?: number; fps?: number; scale?: number }

/** Как кодируется готовый файл. */
export interface Encode { crf?: number; preset?: string; pix?: string; audio?: string }

/**
 * Оформление: пары «переменная — значение», которые уходят в корень
 * страницы и в слой композиции. Ядро их не толкует: имена переменных
 * знают тот, кто рисует страницу, и тема, которая их задаёт.
 *
 * В шапке источника вместо набора пишут ИМЯ поставляемой темы — тогда
 * разбор разрешает его в полный набор здесь же, и всё, что ниже по
 * течению, по-прежнему видит обычные переменные.
 */
export type Theme = Record<string, string>;

/** Всё, что относится к ролику целиком, а не к отдельной сцене. */
/** Как ролик показывает речь на экране и нужен ли файл субтитров. */
export interface Captions {
  /** Способ показа речи в кадре. none оставляет кадр без текста речи. */
  style?: "bar" | "subtitle" | "karaoke" | "none";
  /** показывать и на тех сценах, где поставщик подпись прячет (слайды) */
  everywhere?: boolean;
  /** положить рядом с MP4 файл субтитров .srt */
  srt?: boolean;
  /** кегль субтитров относительно обычного, 0,8–1,6: кадр и SRT режут реплику под него, слайды оставляют ему место */
  size?: number;
  /** outline — белый текст с тёмной обводкой без плашки (умолчание); plate — текст на плотной плашке */
  look?: "outline" | "plate";
  /** где стоят субтитры и подпись: внизу (умолчание), вверху или посередине; сцена может сменить полем `captions` */
  position?: CaptionPosition;
}

export { CAPTION_POSITIONS };
export type CaptionPosition = typeof CAPTION_POSITIONS[number];

/** Ведущий в кадре: видео в круге поверх всего ролика. */
export interface Pip {
  file: string;
  corner?: "bottom-right" | "bottom-left" | "top-right" | "top-left";
  /** диаметр круга долей ширины кадра */
  size?: number;
  from?: number;
  to?: number;
}

/** Полоса хода ролика с названием текущей главы. */
export interface Progress {
  position?: "top" | "bottom";
  /** где название части: edge — в строке полосы, у края кадра; zone — у края безопасной зоны */
  label?: "edge" | "zone";
  /** показывать название текущей части ролика */
  parts?: boolean;
}

export interface Film {
  /** Collect local inputs consumed by a page compiler for the delivery receipt. */
  recordInputs?: (files: string[]) => void;
  frame?: Frame;
  encode?: Encode;
  theme?: Theme;
  /** правила чтения: имя поставляемого набора, путь к своему или сам набор */
  pronounce?: unknown;
  /** язык ролика: им помечается страница и по нему форматируются числа */
  lang?: string;
  /** каталог сценария: от него считаются файлы, названные сценой */
  dir?: string;
  /** безопасная зона кадра: отступы в точках кадра, куда площадка кладёт своё */
  safe?: Safe;
  /** подписи идут и поверх слайдов: низ слайда оставляет им место */
  captionsOnSlides?: boolean;
  /** кегль субтитров относительно обычного (`captions.size`) */
  captionsSize?: number;
  /** где на этой сцене стоят субтитры: слайд оставляет им место у того края */
  captionsAt?: CaptionPosition;
  /** у ролика полоса хода с названиями частей: край слайда у неё оставляет им место */
  progressAt?: "top" | "bottom";
}

interface TakeMetadata {
  viewport?: {width:number;height:number};
  path:string;
  marks: Record<string,number>;
  authored?:Record<string,string>;
  stillMarkNames?:string[];
  overlayTiming?: { json:string; marks:Record<string,number> };
}
export interface Source {
  /** Internal take references are never part of a public scene or a provider payload. */
  takes?: Map<string,TakeMetadata>;
  cinematicFilm?: CinematicFilm;
  /** Files observed while resolving authoring references, including absent sidecars. */
  resolvedInputs?: ResolvedInput[];
  /** Local scene owner, including #fragment for generated reading pages. */
  sceneOrigins?: Map<string,string>;
  /** Protect other editions from output collisions without treating them as active build inputs. */
  alternateMaterials?: Set<string>;
  title: string;
  /** языки, на которых написан сценарий: язык шапки и все `.xx` и `[xx]` */
  langs?: string[];
  /** выбранный перевод, если он не язык шапки: от него зависят имена порождённого */
  variant?: string;
  /** поля оригинала без перевода в этом варианте; видимые из них называет `lint` */
  untranslated?: Array<{ n: number; key: string; scene: number }>;
  voice: import("./voice/types.js").VoiceData | null;
  tail?: number;
  /** посторонние поставщики материала: имя → команда */
  providers?: Record<string, string>;
  /** кадр, кодирование и оформление — свойства ролика, а не инструмента */
  frame?: Frame;
  encode?: Encode;
  theme?: Theme;
  /** схема тем ролика: светлая или тёмная; без неё — схема темы по умолчанию */
  scheme?: Scheme;
  pronounce?: unknown;
  lang?: string;
  captions?: Captions;
  pip?: Pip;
  progress?: Progress;
  /** свои каталоги с картинками эмодзи Noto — дополняют поставляемый набор */
  emoji?: { dir: string };
  music?: Music;
  /** звуки-акценты ролика: момент ролика (секунды или доля музыки `m8`) и файл */
  sfx?: SfxCue[];
  /** цель громкости итога, LUFS */
  loudness?: number;
  /** false — ролик без звуковой дорожки (немой ролик под свою музыку или субтитры) */
  audio?: boolean;
  /** `auto` — стыки без своего перехода получают переход по смыслу: ролик течёт, а не мигает затемнениями */
  flow?: "auto";
  /** размытие движения камеры: подкадров на кадр и доля выдержки */
  motionBlur?: { samples: number; shutter: number };
  /** вид плёнки: грейд, виньетка, зерно, каше */
  look?: Look;
  /** пресет формата: кадр и безопасная зона */
  format?: string;
  /** где ролик смотрят: в ленте площадки (зона её кнопок) или вне её (поля симметричны) */
  zone?: Zone;
  safe?: Safe;
  /**
   * Горизонтальный сценарий, собираемый в другом формате (`build --format vertical`):
   * кадр, в котором свёрстаны его страницы и сняты клипы. Страницы и видео
   * кадрируются из него окном формата, а не перекладываются.
   */
  reframe?: { width: number; height: number };
  /** что сборка в другом формате оставила от вида плёнки: каше в высоком кадре не рисуется */
  lookNote?: string;
  scenes: RawScene[];
  dir: string;
}

export interface Column {
  title: string;
  text?: string;
  items?: string[];
  tone?: "bad" | "good" | "plain";
}

export interface Slide {
  id: string;
  kind: Exclude<SceneKind, "screen">;
  kicker?: string;
  title?: string;
  /** One complete explanatory sentence in an opening or chapter. */
  body?: string;
  left?: Column;
  right?: Column;
  nodes?: Array<{ label: string; kind?: "acc" | "bad" }>;
  back?: string;
  values?: Array<{ value: string; label: string }>;
  tags?: string[];
  parts?: Array<{ label: string; text: string }>;
  /** приписка под содержимым; порождается только чужими наборами данных */
  note?: string;
  /** пункты шагов, возможностей и таймлайна: значок, заголовок, пояснение */
  items?: Array<{ icon?: string; title: string; text?: string }>;
  /** картинка сцены, уже встроенная в страницу, и её размер в пикселях */
  image?: { src: string; width: number; height: number };
  /** куда наезжает картинка (доли кадра) и масштаб в начале и в конце сцены */
  focus?: [number, number];
  zoom?: [number, number];
  /** код: строки с номерами, уже размеченные подсветкой, и выделенные строки */
  code?: { lines: Array<{ no: number; html: string }>; name?: string; highlight: number[]; speed: number };
  /** рамка устройства вокруг снимка */
  device?: import("./device.js").Device;
  /** призыв и адрес финальной карточки */
  cta?: string;
  url?: string;
  /** живой фон слайда вместо того, что назвала тема */
  background?: string;
  /** где содержимое слайда стоит по высоте: сверху, посередине, снизу или разложено на всю высоту */
  align?: "top" | "center" | "bottom" | "fill";
  /** движение кадра целиком: медленный облёт, наезд или неподвижность */
  move?: "drift" | "push" | "still" | "dolly" | "pan" | "orbit3d" | "handheld";
  /** жизнь элементов после входа: покачивание, парение или дрожь */
  alive?: "wiggle" | "float" | "jitter" | "pulse";
  /** свечение, бегущее по рамке карточек */
  glow?: "border";
  /** кривая входов: стандартная, выразительная, пружина */
  ease?: "standard" | "emphasized" | "expressive" | "spring" | "bouncy";
  /** порядок входа пунктов: с начала, из центра, с краёв или вразброс */
  wave?: "start" | "center" | "edges" | "random";
  /** шаг между входами пунктов, секунды */
  stagger?: number;
  /** крутить ли числа при появлении */
  count?: boolean;
  /** сколько тактов речи у сцены: от этого зависят умолчания моментов */
  beats?: number;
  /** как собираются заголовок и текст: стили кинетики (см. KINETIC) */
  text?: { title?: string; body?: string };
  /** как входят пункты слайда: имя входа поставщика слайдов */
  enter?: string;
  /** моменты появления элементов якорями: `b2`, `b2+0.4`, `40%`, `1.2s` */
  at?: string[];
  /** «было/стало»: второй снимок, подписи сторон и путь разделителя (доли ширины) */
  after?: { src: string; width: number; height: number };
  labels?: [string, string];
  split?: [number, number];
  /** параллакс: панели снимка (доли картинки) и их глубина 0…1, где 1 — ближе всего */
  panels?: Array<{ x: number; y: number; w: number; h: number; depth: number }>;
  /** бегущая лента: число строк (вторая идёт навстречу) и скорость в точках кадра за секунду */
  rows?: 1 | 2;
  speed?: number;
  /** график из CSV: вид, строки «подпись — значение», подсвеченная строка */
  chart?: { type: "bar" | "line" | "race"; rows: Array<{ label: string; value: number; shown: string }>; peak?: number;
    /** гонка: периоды из шапки CSV и значения каждой строки по периодам */
    race?: { periods: string[]; rows: Array<{ label: string; values: number[] }> } };
  /** мини-графики у значений счётчика: ряд чисел на каждое значение */
  spark?: number[][];
  /** стена снимков: картинки, уже встроенные в страницу */
  images?: Array<{ src: string; width: number; height: number }>;
  /** картинка, которой залиты буквы заголовка */
  fill?: { src: string; width: number; height: number };
  /** как сменяется слово `{a|b}`: выезжает (умолчание) или перетекает, как жидкость */
  swap?: "slide" | "morph";
  /** плоская карта из точек вместо глобуса */
  map?: "flat";
  /** подпись окна терминала */
  name?: string;
  /** темп сцены: входы спокойнее или резче */
  pace?: "calm" | "brisk" | "snap";
}

/** Подвижный фокус: «селектор @ якорь момента». */
export interface Focus { sel: string; at: string }

export interface PitchScene {
  eventCues?: SceneEvent[];
  pageInput?: PageInput;
  cinematic?: number;
  captions?: Captions;
  look?: Look;
  id: string;
  /** поставщик материала и его вид — как их назвал заголовок сцены */
  provider: string;
  kind: string;
  /** страница либо готовый файл: что именно, знает поставщик */
  page: string;
  /** A page authored for the portrait viewport, selected instead of cropping a landscape page. */
  nativePortrait?: true;
  /** материал — видеофайл, а не страница */
  video?: boolean;
  target?: string;
  focusRoot?: string;
  mustRead?: string;
  focus?: Focus[];
  offline?: boolean;
  tail?: number;
  /** такты речи: у каждого своя запись, своя длина и свой ключ кэша */
  beats: Beat[];
  caption: string;
  duration?: number;
  /** Freeze this second of a source clip for a camera-guided explanation. */
  freezeAt?: number;
  /** Named stops address the trimmed recording before speed changes. */
  freezeMark?: string;
  /** как клип другой пропорции ложится в кадр: целиком с полями или на весь кадр со срезом */
  fit?: Fit;
  /** кусок дубля, который показывает видеосцена: секунды исходного клипа */
  trim?: Trim;
  /** Retiming of the source clip: stretches played at another rate and stops of time. */
  speed?: SpeedStep[];
  effects: Record<string, unknown>;
  overlay?: SceneOverlay;
  /** накладка как написана, когда её моменты названы якорями тактов: сборка переводит их по речи */
  overlayRaw?: string | TakeMetadata["overlayTiming"];
  /** название главы, которая начинается этой сценой */
  chapter?: string;
  /** переход ИЗ предыдущей сцены В эту */
  transition?: Transition;
  /** фокусы внимания одной записью; сборка переводит их в камеру, карточки и замедление */
  spotlight?: Spotlight[];
  /** контрольные кадры: моменты, в которые сборка снимает кадр готового ролика в файл */
  stills?: Still[];
  /** наезды к местам кликов живого дубля */
  autoZoom?: AutoZoom;
  /** звуки-акценты сцены: момент — якорь сцены (`b2`, `1.5s`) */
  sfx?: SfxCue[];
  /** музыка с этой сцены: новая подложка или остановка музыки, с начала сцены или с якоря в ней */
  music?: SceneMusic;
  /** с какой секунды сцены начинается речь: сначала удар или картинка, потом голос */
  speechAt?: number;
  /** где на этой сцене стоят субтитры и подпись, поверх `captions.position` шапки */
  captionsAt?: CaptionPosition;
  /** вспышки и тряска кадра на якорях сцены */
  flash?: Hit[];
  shake?: Hit[];
  /** расслоение цвета кадра на якорях сцены */
  rgb?: Hit[];
  /** рамка устройства вокруг материала сцены */
  device?: Device;
  /** тема этой сцены поверх темы ролика: слайды, страница и слой сцены рисуются ею */
  theme?: Theme;
}

/** Звук-акцент: момент и файл рядом со сценарием; кусок файла и то, как акцент уступает речи. */
export interface SfxCue { at: string; file: string; gain?: number; from?: number; length?: number; fadeOut?: number; duck?: number; duckAll?: boolean }

/**
 * Музыка сцены. С файлом — новая подложка с момента `at` сцены: она сменяет прежнюю наплывом
 * длиной `fadeIn` и звучит до следующей смены, остановки или конца ролика. `stop` — музыка
 * замолкает в момент `at` за `fadeOut` секунд (по умолчанию почти мгновенно — это приём).
 */
export interface SceneMusic {
  at: string; stop?: boolean; file?: string; from?: number; level?: number; duck?: number; fadeIn?: number; fadeOut?: number;
}

export interface Pitch {
  selection?: { incoming?: Transition; outgoing?: Transition };
  cinematicFilm?: CinematicFilm;
  scenes: PitchScene[];
  /** Явные части из авторского сценария, независимо от порождённого списка глав. */
  authoredParts?: string[];
  /** Ролик для ленты (вертикаль или квадрат с зоной площадки): его первый кадр — превью и начало петли. */
  feed?: boolean;
  tail?: number;
  /** посторонние поставщики: их объявил ролик, и проверкам они тоже нужны */
  providers?: Record<string, string>;
  frame?: Frame;
  previewCps?: number;
  encode?: Encode;
  theme?: Theme;
  pronounce?: unknown;
  lang?: string;
  /** каталог источника: по нему разрешается путь к своему набору правил */
  dir?: string;
  captions?: Captions;
  pip?: Pip;
  progress?: Progress;
  emoji?: { dir: string };
  music?: Music;
  sfx?: SfxCue[];
  loudness?: number;
  audio?: boolean;
  motionBlur?: { samples: number; shutter: number };
  look?: Look;
  format?: string;
  safe?: Safe;
  reframe?: { width: number; height: number };
  lookNote?: string;
}

/**
 * Поля, допустимые у ЛЮБОЙ сцены: хвост тишины и временные аннотации
 * принадлежат композиции, а не конкретному поставщику материала.
 */
export const COMMON: string[] = ["tail", "overlay", "duration", "part", "transition", "fade", "events", "sfx", "music", "flash", "shake", "rgb", "speechAt", "captions", "spotlight", "theme", "stills", "focusRoot"];

/**
 * Состав полей и их обязательность живут у ПОСТАВЩИКА и спрашиваются
 * у него. Второй список в ядре разошёлся бы с первым молча — этот дефект
 * в продукте уже случался трижды, и способ против него принят: описание
 * извлекается оттуда, где предмет живёт.
 */
export function specOf(scene: { provider: string; kind: string },
  providers: Record<string, string> = {}): KindSpec {
  const p = providerFor(scene.provider, providers);
  const kinds = p.kinds();
  const spec = Object.hasOwn(kinds, scene.kind) ? kinds[scene.kind] : undefined;
  if (!spec) {
    throw new SourceError(msg("provider.unknownKind", {
      provider: scene.provider, kind: scene.kind,
      kinds: Object.keys(kinds).join(", ") || "—" }));
  }
  return spec;
}

/** Select a ready material file once for build, frames, lint, and recorder pictures. */
export function materialFileOf(src: Source, scene: RawScene, spec: KindSpec): { file: string; nativePortrait?: true } {
  if (!spec.fileField) throw new Error(`scene ${scene.id} does not name a ready material file`);
  const portrait = scene.provider === "page" && src.format === "vertical" && scene.fields.pageVertical !== undefined;
  const field = portrait ? "pageVertical" : spec.fileField;
  const file = scene.fields[field]?.trim() ?? "";
  if (!file) throw new SourceError(msg("source.fileMissing", { field, file }));
  return { file, ...(portrait ? { nativePortrait: true } : {}) };
}

export class SourceError extends Error {
  readonly sourceError = true;
}

/** A referenced file has not been made yet; other source errors remain fatal in the recorder. */
export class MissingMaterialError extends SourceError {
  constructor(message: string, readonly kind: UnavailableMaterial["kind"], readonly file: string) {
    super(message);
  }
}

const err = (line: number, why: string): never => {
  throw new SourceError(msg("source.line", { line, why }));
};

export function beatsOf(prose: string[], directed = false): Beat[] {
  let cue: Record<string,unknown> | undefined;
  const beats: Beat[] = [];
  const names = new Set<string>();
  let moment: string | undefined;
  let text: string[] = [];
  let speech: string[] = [];
  let focus: BeatFocus | undefined;
  const close = (): void => {
    const t = text.join(" ").replace(/\s+/g, " ").trim();
    const s = speech.join(" ").replace(/\s+/g, " ").trim();
    if (cue && !t && !s) throw new SourceError("A cue needs a phrase immediately below it.");
    if (moment && !t && !s) throw new SourceError("A named moment needs narration: "+moment);
    if (focus && !t && !s) throw new SourceError("A focus needs a narration beat.");
    if (t || s) beats.push({ ...cue, text: t || s, ...(moment ? {moment} : {}), ...(s ? { speech: s } : {}), ...(focus ? { focus } : {}) });
    cue = undefined;
    focus = undefined;
    moment = undefined;
    text = [];
    speech = [];
  };
  for (const raw of prose) {
    const line = raw.trim();
    if (!line) { close(); continue; }
    if (/^@cue\b/.test(line)) {
      close();
      cue = dictionary(structured(line.slice(4).trim(), "@cue"), "@cue");
      for (const key of Object.keys(cue)) {
        if (!["moment","target","motion","mark"].includes(key) || (!directed && key !== "moment"))
          throw new SourceError("Unexpected @cue field " + key + (directed ? "" : ". Use @focus for a page."));
      }
      if (cue.moment !== undefined) {
        const name = cue.moment;
        if (typeof name !== "string" || !/^[a-z][a-z0-9-]*$/.test(name) || names.has(name))
          throw new SourceError("Expected a unique moment name in @cue.");
        names.add(name);
      }
    } else if (line.startsWith("> ")) text.push(line.slice(2));
    else if (/^@moment\b/.test(line)) {
      close();
      const id = /^@moment\s+([a-z][a-z0-9-]*)$/.exec(line)?.[1];
      if (!id || names.has(id)) throw new SourceError("Expected a unique @moment name in this scene: "+line);
      names.add(id);
      moment = id;
    } else if (/^@(focus|hold)\b/.test(line)) {
      const match = /^@(focus|hold)\s+([\w.:-]+)(?:\s+::\s+(.+))?$/.exec(line);
      if (!match || focus) throw new SourceError("Use one @focus or @hold target [:: exact expression] per narration beat.");
      focus = { target: match[2]!, hold: match[1] === "hold", ...(match[3] ? { expression: match[3] } : {}) };
    } else if (/^@with\b/.test(line)) {
      const match = /^@with\s+([\w.:-]+(?:\s+[\w.:-]+)*?)(?:\s+for\s+(\d+(?:\.\d+)?)s)?$/.exec(line);
      const targets = match?.[1]?.split(/\s+/) ?? [];
      const seconds = match?.[2] === undefined ? undefined : Number(match[2]);
      if (!focus?.hold || focus.alsoVisible || !targets.length || targets.includes(focus.target)
        || new Set(targets).size !== targets.length || targets.includes("for")
        || (seconds !== undefined && (!Number.isFinite(seconds) || seconds <= 0))) {
        throw new SourceError("After @hold, use one @with otherTarget [anotherTarget] [for 1.5s] with distinct names in the same paragraph.");
      }
      focus.alsoVisible = targets;
      if (seconds !== undefined) focus.minSeconds = seconds;
    } else if (line.startsWith("~")) speech.push(line.slice(1).trim());
    else text.push(line);
  }
  close();
  return beats;
}

/**
 * Разбор якоря момента: `b2`, `b2.end`, `b2+0.4`, `b2-0.2`, `40%`, `1.2s`,
 * голое число — секунды. Возвращает номер такта, если якорь на такт,
 * иначе `null`; на мусоре бросает.
 *
 * Проверять значения обязательно. Имена полей разбор проверяет с самого
 * начала — ровно затем, чтобы опечатка не выбрасывала содержимое молча, —
 * а значения якорей принимались какими угодно: `b9` при трёх тактах
 * и `zz+` проходили и разбор, и проверку порядка, и сборку. Узнать
 * об этом можно было, только отрисовав кадр.
 */
export function beatOfAnchor(a: string): number | null {
  const text = a.trim();
  const beat = /^b(\d+)(\.end)?(?:\s*[+-]\s*[\d.]+)?$/i.exec(text);
  if (beat) return Number(beat[1]);
  if (/^[\d.]+\s*%$/.test(text)) return null;
  if (/^[\d.]+\s*s?$/i.test(text)) return null;
  throw new SourceError(msg("source.badAnchor", { anchor: text }));
}

/** Поля шапки ролика: по ним подсказывается ближайшее к опечатке. */
export const FILM_FIELDS = ["data", "page", "genre", "direction", "sound", "effects", "voice", "tail", "providers", "frame", "encode", "theme", "scheme", "pronounce", "lang", "captions",
  "pip", "progress", "music", "sfx", "loudness", "audio", "flow", "motionBlur", "format", "zone", "look", "emoji"];

/**
 * Расстояние правки с перестановкой соседей: сколько знаков вставить, убрать,
 * заменить или поменять местами. Перестановка — самая частая опечатка
 * («titel»), и без неё она стоила бы двух правок и оставалась без подсказки.
 */
function distance(a: string, b: string): number {
  const A = a.toLowerCase(), B = b.toLowerCase();
  const d = Array.from({ length: A.length + 1 }, (_, i) => Array.from({ length: B.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= A.length; i++) {
    for (let j = 1; j <= B.length; j++) {
      const cost = A[i - 1] === B[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
    }
  }
  return d[A.length]![B.length]!;
}

/**
 * Подсказка к опечатке: ближайшее допустимое имя, если оно близко. Отказ
 * «поле titel недопустимо» заставлял читать схему; «возможно, title» —
 * нет.
 */
export function didYouMean(word: string, known: string[]): string {
  const best = known.map((k) => ({ k, d: distance(word, k) })).sort((x, y) => x.d - y.d)[0];
  return best && best.d <= Math.max(1, Math.floor(word.length / 3)) ? msg("source.didYouMean", { name: best.k }) : "";
}

/**
 * Многострочные поля сворачиваются в одну логическую строку до разбора.
 *
 *   key: |            — значение: следующие строки с отступом, переносы сохраняются
 *     первая строка     (код, длинный текст); если каждая строка начинается
 *     вторая строка     с «- », это список, и пункты соединяются через « | »
 *   key: {"a":        — JSON продолжается, пока не закроются скобки
 *     1}
 *
 * Прежде длинная накладка писалась одной строкой в несколько сотен знаков, и
 * ошибку в ней нельзя было найти глазами. Номер строки у свёрнутого поля —
 * номер его первой строки.
 */
export function foldLines(lines: string[]): Array<{ n: number; line: string }> {
  const out: Array<{ n: number; line: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!.trimEnd();
    const m = /^([a-zA-Z][a-zA-Z]*(?:\.[a-z]{2,3}(?:-[A-Za-z]{2,4})?)?):\s*(.*)$/.exec(raw);
    if (m && !m[2] && /^\s{2,}\S/.test(lines[i+1] ?? "")) {
      let j = i + 1;
      while (j < lines.length && /^\s{2,}\S/.test(lines[j]!)) j++;
      const value = structured(lines.slice(i+1,j).join("\n"), "line " + (i+1) + " " + m[1]);
      out.push({ n:i+1, line:m[1] + ": " + (typeof value === "string" ? value : JSON.stringify(value)) });
      i = j-1;
      continue;
    }
    if (m && m[2] === "|") {
      const block: string[] = [];
      let j = i + 1;
      for (; j < lines.length; j++) {
        const l = lines[j]!.replace(/\s+$/, "");
        if (l === "" && j + 1 < lines.length && /^\s{2,}\S/.test(lines[j + 1]!)) { block.push(""); continue; }
        if (!/^\s{2,}\S/.test(l)) break;
        block.push(l);
      }
      const indent = Math.min(...block.filter(Boolean).map((l) => /^\s*/.exec(l)![0].length));
      const body = block.map((l) => l.slice(Number.isFinite(indent) ? indent : 0));
      const items = body.filter(Boolean);
      const value = items.length && items.every((l) => l.startsWith("- "))
        ? items.map((l) => l.slice(2).trim()).join(" | ") : body.join("\n");
      out.push({ n: i + 1, line: `${m[1]}: ${value}` });
      i = j - 1;
      continue;
    }
    if (m && /^[[{]/.test(m[2]!.trim())) {
      // Считаются скобки вне строк JSON: закрылись — значение кончилось.
      let text = raw, j = i;
      const open = (t: string): number => {
        let depth = 0, str = false, esc = false;
        for (const ch of t.slice(t.indexOf(":") + 1)) {
          if (str) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') str = false; continue; }
          if (ch === '"') str = true; else if (ch === "{" || ch === "[") depth++; else if (ch === "}" || ch === "]") depth--;
        }
        return depth;
      };
      while (open(text) > 0 && j + 1 < lines.length && lines[j + 1]!.trim() !== "" && !/^##? /.test(lines[j + 1]!)) {
        j++;
        text += " " + lines[j]!.trim();
      }
      out.push({ n: i + 1, line: text });
      i = j;
      continue;
    }
    out.push({ n: i + 1, line: raw });
  }
  return out;
}

/** Имя языка в суффиксе поля и в метке блока речи: `ru`, `en`, `pt-BR`. */
const LANG = "[a-z]{2,3}(?:-[A-Za-z]{2,4})?";
const LOCAL_KEY = new RegExp(`^([a-zA-Z][a-zA-Z]*)\\.(${LANG}):\\s*([\\s\\S]*)$`);
const LANG_BLOCK = new RegExp(`^\\[(${LANG})\\]$`);
const FIELD = /^([a-zA-Z][a-zA-Z]*):\s*([\s\S]*)$/;

export interface Localized {
  alternateMaterials: Set<string>;
  originalCounts: Map<number,number>;
  lines: Array<{ n: number; line: string }>;
  /** язык шапки и все языки переводов, по порядку появления */
  langs: string[];
  /** выбранный язык, если он не язык шапки */
  variant?: string;
  /** поля чужих языков, выброшенные из этого варианта: их имена проверяются всё равно */
  dropped: Array<{ n: number; key: string; scene: number }>;
  /** поля оригинала, оставшиеся в варианте без перевода; `scene` −1 — шапка */
  untranslated: Array<{ n: number; key: string; scene: number }>;
  errors: Array<{ n: number; why: string }>;
}

/**
 * Один сценарий на несколько языков: вариант выбирается до разбора.
 *
 * Перевод пишется рядом с оригиналом: поле — с суффиксом языка (`title.ru:`,
 * `overlay.ru:`, `page.ru: page.ru.html`, в шапке `voice.ru:` и `title.ru:` для
 * названия ролика), речь — блоком после метки `[ru]` внутри сцены. Язык шапки
 * (`lang:`) — язык полей без суффикса. Выбранный вариант подменяет поле его
 * переводом на том же месте, а речь — блоком перевода; поля и блоки остальных
 * языков выбрасываются. Дальше идёт обычный разбор, поэтому перевод проверяется
 * теми же правилами, что и оригинал.
 *
 * Монтаж у всех языков один: якоря `b2`, `b3` называют такты по номеру, поэтому
 * у перевода столько же тактов, сколько у оригинала, и сцена с речью без
 * перевода — ошибка варианта, а не молчаливая подстановка чужого языка.
 */
export function localize(folded: Array<{ n: number; line: string }>, want?: string): Localized {
  const alternateMaterials = new Set<string>();
  const reserve = (scene:number,key:string, value:string) => {
    if (scene<0 && key==="data") return;
    for (const path of declaredPaths(key,value.trim())) alternateMaterials.add(path);
  };
  const originalCounts = new Map<number,number>();
  const errors: Localized["errors"] = [], dropped: Localized["dropped"] = [], untranslated: Localized["untranslated"] = [];
  // Разбивка на шапку и сцены: у каждой — поля, речь оригинала и блоки переводов.
  interface Part { head?: { n: number; line: string }; body: Array<{ n: number; line: string }> }
  const parts: Part[] = [{ body: [] }];
  for (const l of folded) {
    if (l.line.startsWith("## ")) parts.push({ head: l, body: [] });
    else parts[parts.length - 1]!.body.push(l);
  }
  let base: string | undefined;
  const langs: string[] = [];
  const note = (x: string): void => { if (!langs.includes(x)) langs.push(x); };
  for (const l of parts[0]!.body) {
    const m = FIELD.exec(l.line);
    if (m && m[1] === "lang") base = m[2]!.trim();
  }
  if (base) note(base);
  for (const p of parts) for (const l of p.body) {
    const k = LOCAL_KEY.exec(l.line), b = LANG_BLOCK.exec(l.line.trim());
    if (k) note(k[2]!); else if (b) note(b[1]!);
  }
  const target = want && want !== base ? want : undefined;
  useLang(target ?? base);
  if (target && !langs.includes(target)) {
    errors.push({ n: 1, why: msg("source.missingLanguage", { lang: target }) });
  }
  if (!base && langs.length) errors.push({ n: 1, why: msg("source.translationHeader") });

  const out: Array<{ n: number; line: string }> = [];
  parts.forEach((p, idx) => {
    const scene = idx - 1;
    if (p.head) out.push(p.head);
    // Первый проход: переводы полей и блоки речи этой части.
    const local = new Map<string, { n: number; value: string }>();
    const blocks = new Map<string, Array<{ n: number; line: string }>>();
    const baseKeys = new Set<string>();
    let inProse = false, block: string | null = null;
    const baseProse: Array<{ n: number; line: string }> = [];
    for (const l of p.body) {
      const b = LANG_BLOCK.exec(l.line.trim());
      if (b && p.head) { block = b[1]!; blocks.set(block, blocks.get(block) ?? []); continue; }
      if (block) { blocks.get(block)!.push(l); continue; }
      const k = !inProse ? LOCAL_KEY.exec(l.line) : null;
      if (k) {
        if (k[2] === target) local.set(k[1]!, { n: l.n, value: k[3]! });
        else {
          dropped.push({ n: l.n, key: k[1]!, scene });
          reserve(scene,k[1]!,k[3]!);
        }
        continue;
      }
      const f = !inProse ? FIELD.exec(l.line) : null;
      if (f) { baseKeys.add(f[1]!); continue; }
      if (p.head && l.line.trim()) { inProse = true; baseProse.push(l); }
      else if (inProse) baseProse.push(l);
    }
    // Второй проход: вывод варианта.
    const translated = target ? blocks.get(target) : undefined;
    if (target && p.head && baseProse.some((x) => x.line.trim()) && !translated) {
      errors.push({ n: p.head.n, why: msg("source.missingNarration", { id: p.head.line.slice(3).split("·")[0]!.trim(), lang: target }) });
    }
    if (translated) {
      const motion = /·\s*motion\./u.test(p.head!.line);
      const original = beatsOf(baseProse.map(l => l.line),motion);
      const localized = beatsOf(translated.map(l => l.line),motion);
      originalCounts.set(scene,original.length);
      if (!localized.length && original.length) errors.push({ n:p.head!.n,why:msg("source.missingNarration",{id:p.head!.line.slice(3).split("·")[0]!.trim(),lang:target!}) });
      for (const {moment} of original) if (moment && !localized.some(b => b.moment === moment))
        errors.push({ n:p.head!.n, why:"Missing moment " + moment + " in " + target });
    }
    inProse = false; block = null;
    for (const l of p.body) {
      const b = LANG_BLOCK.exec(l.line.trim());
      if (b && p.head) { block = b[1]!; continue; }
      if (block) { if (block === target) out.push(l); continue; }
      if (!inProse && LOCAL_KEY.exec(l.line)) {
        const k = LOCAL_KEY.exec(l.line)!;
        // Перевод поля, которого нет в оригинале, встаёт на своём месте.
        if (k[2] === target && !baseKeys.has(k[1]!)) {
          if (!p.head && k[1] === "title") out.push({ n: l.n, line: `# ${k[3]!.trim()}` });
          else out.push({ n: l.n, line: `${k[1]}: ${k[3]}` });
        }
        continue;
      }
      const f = !inProse ? FIELD.exec(l.line) : null;
      if (f) {
        const t = local.get(f[1]!);
        if (t) reserve(scene,f[1]!,f[2]!);
        if (target && !t && !(!p.head && f[1] === "lang")) untranslated.push({ n: l.n, key: f[1]!, scene });
        if (!p.head && f[1] === "lang" && target) out.push({ n: l.n, line: `lang: ${target}` });
        else out.push(t ? { n: t.n, line: `${f[1]}: ${t.value}` } : l);
        continue;
      }
      if (!p.head && l.line.startsWith("# ") && target && !local.has("title")) untranslated.push({ n: l.n, key: "title", scene: -1 });
      if (!p.head && l.line.startsWith("# ") && target && local.has("title")) {
        out.push({ n: local.get("title")!.n, line: `# ${local.get("title")!.value.trim()}` });
        continue;
      }
      if (p.head && l.line.trim()) inProse = true;
      if (inProse && translated) continue;
      out.push(l);
    }
  });
  return { originalCounts, lines: out, langs, ...(target ? { variant: target } : {}), dropped, alternateMaterials, untranslated, errors };
}

export interface SourceReadOptions {
  lang?: string;
  format?: string;
  recording?: boolean;
  onlyScene?: string;
  exceptScene?: string;
  beforeSceneValidation?: (header: Readonly<Pick<Source, "voice" | "audio" | "pronounce" | "dir">>, scenes: readonly RawScene[]) => void;
  builtinProvidersOnly?: boolean;
}

export function parseSource(file: string, opts: SourceReadOptions = {}): Source {
  // Язык сбрасывается к тому, что задало окружение, и только затем ролик
  // может его назвать. Без сброса язык прошлого разбора оставался бы
  // назначенным: в одном процессе роликов бывает несколько — так, сервер
  // записи разбирает свой сценарий, а проверка рядом чужой, — и второй
  // говорил бы языком первого. Обнаружено прогоном: сообщения соседнего
  // разбора приходили на чужом языке.
  useLang(undefined);
  const direction: Record<string,unknown> = {};
  let data: Record<string,unknown> | undefined;
  let page: string | undefined;
  const text = readFileSync(file, "utf8");
  const out: Source = { title: "", voice: null, scenes: [], dir: dirname(resolve(file)) };
  const inputs: ResolvedInput[] = [];
  const origins = new Map<string,string>();
  const {read:readTakes,pending} = takeReader(out.dir, inputs);
  const excluded = (id:string) => Boolean(opts.onlyScene && id !== opts.onlyScene) || opts.exceptScene === id;
  let lines: string[];
  try {
    const parts = expandIncludes(text, file, inputs, origins);
    lines = expandBoards(parts, out.dir, inputs, origins, id=>!!opts.recording || excluded(id)).split("\n");
  } catch (error) { throw new SourceError((error as Error).message); }
  if (origins.size) out.sceneOrigins = origins;
  let themeWritten: { line: number; input: ThemeInput } | undefined;
  let schemeLine: number | undefined;
  let lookLine = 1;
  const spec = (sc: { provider: string; kind: string }): KindSpec => {
    if (opts.builtinProvidersOnly && !isBuiltinProvider(sc.provider) && Object.hasOwn(out.providers ?? {}, sc.provider)) {
      throw new SourceError(msg("source.externalProviderPlan", { provider: sc.provider }));
    }
    return specOf(sc, out.providers ?? {});
  };
  let scene: RawScene | null = null;
  let prose: string[] = [];
  const fieldLines = new Map<RawScene, Array<{ name: string; line: number }>>();

  const closeScene = () => {
    if (!scene) return;
    if (scene.fields.events?.startsWith("{{takes:")) {
      try { scene.fields.events = readTakes(scene.fields.events); }
      catch (error) { err(scene.__line!, (error as Error).message); }
    }
    scene.beats = beatsOf(prose, scene.provider === "motion");
    if (scene.provider === "page" && scene.kind === "page") {
      if (page) scene.fields.page ??= page;
      const state = scene.fields.state;
      if (state !== undefined && !state) err(scene.__line!, "Empty page state");
      if (state || data || page) scene.pageInput = { state:state ?? scene.id, data:data ?? {} };
    }
    bindText(scene, data ?? {});
    scene.caption = scene.beats.map(beat => beat.text).join(" ").replace(/\s+/g, " ").trim();
    out.scenes.push(scene);
    scene = null;
    prose = [];
  };

  const validateScene = (s: RawScene, previous?: RawScene) => {
    try { spec(s); } catch (error) { err(s.__line ?? 0, (error as Error).message); }
    for (const { name, line } of fieldLines.get(s) ?? []) {
      if (!spec(s).fields.includes(name) && !COMMON.includes(name)) {
        err(line, msg("source.badField", { key: name, kind: s.kind }) + didYouMean(name, [...spec(s).fields, ...COMMON]));
      }
    }
    const conflicts: string[] = [];
    const beats = s.beats;
    const timed: string[] = [];
    function note(value: unknown): void {
      if (typeof value === "string" && /^b\d+/i.test(value)) timed.push(value);
    }
    if (spec(s).video && beats.some(beat => beat.focus)) throw new SourceError("DOM beat focus needs a rendered scene, not captured video.");
    // Речь обязательна всем, кроме видов, объявивших себя молчаливыми:
    // ею задаётся длина сцены, и её отсутствие — почти всегда обрыв
    // сценария. У готового видео длину задаёт файл.
    if (!beats.length && !spec(s).silentOk) err(s.__line ?? 0, msg("source.noSpeech", { id: s.id }));
    if (s.fields.duration !== undefined) {
      const duration = Number(s.fields.duration);
      if (!Number.isFinite(duration) || duration <= 0 || duration > 600)
        err(s.__line ?? 0, msg("source.duration", { id: s.id }));
    }
    // The recorder and a frame preview of other scenes can be useful before a take exists.
    // Defer only its material lookup: authoring errors in this scene must still be checked.
    const omitted = excluded(s.id);
    const deferMaterial = opts.recording || omitted;
    const needsAudio = (file: string) => {
      if (omitted || s.recordUnavailable) return false;
      if (!opts.recording || existsSync(resolve(out.dir, file))) return true;
      s.recordUnavailable ??= { kind: "file", file };
      return false;
    };
    let missingMaterial = false;
    if (deferMaterial && spec(s).video && s.fields.file) {
      const take = resolve(out.dir, s.fields.file);
      const f = s.fields;
      const markIn = (value?: string): boolean => /^\s*@[A-Za-z]/u.test(value ?? "") || /"@[A-Za-z]/u.test(value ?? "");
      const usesMarks = [f.from, f.to, f.freezeAt, f.speed, f.spotlight].some(markIn)
        || /"(?:at|area)"\s*:\s*"@[A-Za-z]/u.test(f.overlay ?? "")
        || (f.stills ?? "").split("|").some((part) => /^\s*@[A-Za-z]/u.test(part))
        || Boolean(f.autoZoom);
      const missing = !existsSync(take) ? { kind: "video" as const, file: f.file }
        : usesMarks && !existsSync(`${take}.marks.json`) ? { kind: "marks" as const, file: `${f.file}.marks.json` }
          : null;
      if (missing) {
        missingMaterial = true;
        if (opts.recording) s.recordUnavailable = missing;
      }
    }
    if (missingMaterial && (s.fields.from !== undefined || s.fields.to !== undefined)) {
      // A mark's second is unknown until recording, but plain seconds and mark syntax are
      // independent of the take. Keep their validation visible to record and frames.
      const second = (field: "from" | "to"): number | undefined => {
        const value = s.fields[field]?.trim();
        if (value === undefined || isMarkReference(value)) return undefined;
        const n = Number(value);
        if (!Number.isFinite(n)) err(s.__line ?? 0, msg("source.sceneField", { id: s.id, field }) + ": " + msg("source.badAnchor", { anchor: value }));
        return n;
      };
      const from = second("from"), to = second("to");
      if (from !== undefined && from < 0) err(s.__line ?? 0, msg("source.trimFrom", { id: s.id }));
      if (to !== undefined && to <= (from ?? 0))
        err(s.__line ?? 0, msg("source.trimTo", { id: s.id, from: from ?? 0 }));
    }
    // Отметки живого дубля: `@имя` в полях видеосцены становится секундами
    // из файла отметок рядом с роликом, до всех остальных проверок.
    if (!missingMaterial && spec(s).video && s.fields.file) {
      let sidecar = "";
      const full = marksOf(resolve(out.dir, s.fields.file), (path, digest) => {
        (out.resolvedInputs ??= []).push({path, digest});
        sidecar=path;
      });
      const take:TakeMetadata={path:sidecar,marks:full?.marks ?? {},authored:Object.fromEntries(
        Object.entries(s.fields).filter(([field])=>["from","to","freezeAt","speed","spotlight","overlay"].includes(field))
      )};
      (out.takes ??= new Map()).set(s.id,take);
      // Кусок дубля: `from`/`to` — секунды или отметки исходного клипа. Дальше все секунды клипа
      // в сцене — отметки, `speed`, `freezeAt`, `stills` — считаются от начала куска.
      let trim: Trim | undefined;
      if (s.fields.from !== undefined || s.fields.to !== undefined) {
        try {
          const sec = (k: "from" | "to"): number | undefined => s.fields[k] === undefined ? undefined
            : Number(resolveMarks(s.fields[k]!.trim(), full, msg("source.sceneField", { id: s.id, field: k })));
          const from = sec("from") ?? 0, to = sec("to");
          if (!Number.isFinite(from) || from < 0) throw new Error(msg("source.trimFrom", { id: s.id }));
          if (to !== undefined && !(Number.isFinite(to) && to > from)) throw new Error(msg("source.trimTo", { id: s.id, from }));
          s.fields.from = String(from);
          if (to !== undefined) s.fields.to = String(to);
          trim = { from, ...(to !== undefined ? { to } : {}) };
        } catch (e) { err(s.__line ?? 0, String((e as Error).message)); }
      }
      const marks = trimMarks(full, trim);
      // Элемент, записанный в дубле у отметки (`take.mark(name, locator)`), — цель по имени:
      // `"area":"@name"` в накладке и фокусе становится его прямоугольником в долях кадра, как
      // клип ложится в кадр (fit). Камеру устройства преобразует слой съёмки.
      for (const k of ["overlay", "spotlight"]) {
        if (!s.fields[k]?.includes('"@')) continue;
        const project = (name:string, camera:boolean) => {
          const rect = full?.rects?.[name];
          if (!rect) throw new Error(msg("source.markArea", { id: s.id, field: k, name })
              + (full?.rects ? msg("source.markRecorded", { names: Object.keys(full.rects).join(", ") || msg("source.none") }) : ""));
          const frame = frameOf(out.format, out.frame);
          const size = {width:Number(frame?.width ?? 1920),height:Number(frame?.height ?? 1080)};
          const clip = full?.size;
          take.viewport=clip;
          const ref = `scene ${s.id} ${k} @${name}`;
          if (!s.fields.device) return namedClipArea(ref,rect,clip,size,s.fields.fit ? parseFit(s.fields.fit) : undefined);
          const visible=namedClipArea(ref,rect,clip,clip ?? size,undefined);
          if (camera) return visible;
          const target=want && want!==(out.format ?? "landscape") ? frameOf(want,undefined) : size;
          return deviceProjection(parseDevice(s.fields.device),clip!.width/clip!.height,
            Number(target?.width),Number(target?.height)).map(visible);
        };
        try {
          if (k==="overlay") {
            const overlay=JSON.parse(s.fields[k]!);
            // Only named anchors need mapping. Numeric areas are already in the space of their role.
            const visit=(node:unknown,camera:boolean):void=>{
              if (!node || typeof node!=="object") return;
              const item=node as Record<string,unknown>;
              const name=typeof item.area==="string" && /^@([A-Za-z][\w-]*)$/.exec(item.area);
              if(name)item.area=project(name[1]!,camera);
              for(const child of Object.values(item))visit(child,camera);
            };
            for(const [role,items] of Object.entries(overlay))visit(items,role==="camera");
            s.fields[k]=JSON.stringify(overlay);
          } else {
            s.fields[k] = s.fields[k]!.replace(/"area"\s*:\s*"@([A-Za-z][\w-]*)"/g,
              (_, name:string) => '"area":'+JSON.stringify(project(name,true)));
          }
        } catch(e) {err(s.__line ?? 0,String((e as Error).message));}
      }
      // Resolve edit bounds in recording time before projecting visual cues into playback time.
      for (const k of ["freezeAt", "speed"]) {
        if (s.fields[k]?.includes("@")) {
          try { s.fields[k] = resolveMarks(s.fields[k], marks, msg("source.sceneField", { id: s.id, field: k })); }
          catch (e) { err(s.__line ?? 0, String((e as Error).message)); }
        }
      }
      for (const key of ["overlay", "spotlight"]) {
        const raw = s.fields[key];
        if (!raw?.includes('"@')) continue;
        try {
          const speed = s.fields.speed ? parseSpeed(s.fields.speed) : [];
          const where = msg("source.sceneField", {id:s.id,field:key});
          // Leave card text, handles and already-authored playback seconds untouched.
          s.fields[key] = raw.replace(/("(?:at|until)"\s*:\s*)"(@[^"]+)"/g, (_, field, ref) => {
            const mark = resolveMark(ref, marks, where);
            if (!mark) throw new Error(msg("source.badAnchor", {anchor:ref}));
            if (key === "overlay" && !speed.length && s.fields.spotlight) {
              (take.overlayTiming ??= { json:raw, marks:{} }).marks[ref] = mark.second;
            }
            return field + filmTimeOf(speed, mark.second);
          });
        } catch (e) { err(s.__line ?? 0, String((e as Error).message)); }
      }
      // Keep the author's mark name beside its resolved clip second: timing follows retiming,
      // while the report and still filename keep the identity the author can recognize.
      if (s.fields.stills?.split("|").some((i) => i.split("::")[0]!.includes("@"))) {
        try {
          s.fields.stills = s.fields.stills.split("|").map((item) => {
            const [moment, ...rest] = item.split("::");
            const m = moment!.trim();
            const mark = m.startsWith("@") ? resolveMark(m, marks, msg("source.stillsWhere", { id: s.id })) : undefined;
            if (!mark) return item;
            (take.stillMarkNames ??= []).push(mark.name);
            return [`clip:${mark.second}${m}`, ...rest].join(" ::");
          }).join("|");
        } catch (e) { err(s.__line ?? 0, String((e as Error).message)); }
      }
    }
    if (s.fields.autoZoom) {
      if (!missingMaterial && !marksOf(resolve(out.dir, s.fields.file ?? "")))
        err(s.__line ?? 0, msg("source.autoZoomMarks", { id: s.id, file: s.fields.file }));
      try { parseAutoZoom(s.fields.autoZoom); } catch (e) { err(s.__line ?? 0, msg("source.sceneReason", { id: s.id, why: (e as Error).message })); }
    }
    if (s.fields.stills !== undefined) {
      // У видеосцены отметки уже заменены секундами выше (или об ошибке уже сказано там).
      if (!spec(s).video && s.fields.stills.split("|").some((i) => i.split("::")[0]!.includes("@"))) err(s.__line ?? 0, msg("source.stillMarkOnly", { id: s.id }));
      try {
        // A mark's time needs the take; the rest of the stills grammar does not.
        const value = missingMaterial ? s.fields.stills.split("|").map((item) => {
          const [moment, ...rest] = item.split("::");
          const mark = moment!.trim();
          return isMarkReference(mark) ? [`clip:0${mark}`, ...rest].join("::") : item;
        }).join("|") : s.fields.stills;
        for (const still of parseStills(value, msg("source.stillsWhere", { id: s.id }))) note(still.at);
      } catch (e) { err(s.__line ?? 0, (e as Error).message); }
    }
    if (s.fields.freezeAt !== undefined) {
      const freezeAt = Number(s.fields.freezeAt);
      if (!(missingMaterial && isMarkReference(s.fields.freezeAt.trim()))
        && (!s.fields.freezeAt.trim() || !Number.isFinite(freezeAt) || freezeAt < 0))
        err(s.__line ?? 0, msg("source.freezeAt", { id: s.id }));
    }
    if (!beats.length && spec(s).silentOk && !spec(s).video && !s.fields.duration)
      err(s.__line ?? 0, msg("source.silentDuration", { id: s.id }));
    // Проверьте обязательные поля до передачи материала поставщику.
    for (const group of spec(s).required) {
      if (group.some((f) => s.fields[f])) continue;
      const names = group.map((f) => `«${f}»`).join(" / ");
      err(s.__line ?? 0, msg("source.required", { id: s.id, kind: s.kind, names }));
    }
    let eventDuration = 0;
    if (s.fields.sfx || s.fields.events !== undefined) {
      try {
        const cues = sceneSounds(s, out.dir, needsAudio) ?? [];
        for (const cue of cues) note(cue.at);
        eventDuration = sourceEventDuration(out, s, cues, note, file => {
          const required = needsAudio(file);
          if (required && pending.has(file)) {
            const owners = parseEvents(s.fields.events!).filter(cue=>cue.file===file);
            throw new Error("Missing recording for " + owners.map(c=>c.id).join(", ") +
              ". Run agentic-screencast voices --plan " + JSON.stringify(pending.get(file)) + " and supply the local WAV.");
          }
          return required;
        });
      } catch (e) { err(s.__line ?? 0, String((e as Error).message)); }
    }
    if (s.fields.overlay) {
      try {
        const overlay = missingMaterial ? s.fields.overlay
          .replace(/("area"\s*:\s*)"@[A-Za-z][\w-]*"/gu, '$1[0.1,0.1,0.2,0.2]')
          .replace(/("at"\s*:\s*)"@[A-Za-z][\w-]*(?:\s*[+-]\s*[\d.]+)?"/gu, '$1 0') : s.fields.overlay;
        const layer = sourceOverlay(out,s,overlay,eventDuration);
        if (spec(s).video && s.fields.freezeAt === undefined && layer.loupe?.some(l => l.target))
          throw new Error(msg("build.loupeTarget",{id:s.id}));
      }
      catch (e) { err(s.__line ?? 0, String((e as Error).message)); }
    }
    // Переигрывание проверяется здесь же, на разборе: негодная запись
    // иначе всплыла бы отказом `ffmpeg` посреди сборки, где о причине
    // читателю не скажет никто.
    if (s.fields.transition) {
      try {
        const t = parseTransition(s.fields.transition);
        if (previous && t.kind === MORPH && (spec(previous).video || spec(s).video))
          throw new Error(msg("source.morphClip",{previous:previous.id}));
        if (previous && AIMED.includes(t.kind) && t.element && !t.at && spec(previous).video)
          throw new Error(msg("source.aimedClip",{kind:t.kind,previous:previous.id}));
        if (t.sound && needsAudio(t.sound) && !existsSync(resolve(out.dir, t.sound))) throw new Error(msg("source.transitionSound", { file: t.sound }));
      } catch (e) { err(s.__line ?? 0, msg("source.sceneReason", { id: s.id, why: String((e as Error).message) })); }
    }
    if (s.fields.captions !== undefined && !(CAPTION_POSITIONS as readonly string[]).includes(s.fields.captions.trim()))
      err(s.__line ?? 0, msg("source.captionsPosition", { id: s.id, positions: CAPTION_POSITIONS.join(" | ") }));
    if (s.fields.speechAt !== undefined) {
      const v = Number(s.fields.speechAt.replace(/s$/i, ""));
      if (!Number.isFinite(v) || v < 0 || v > 10) err(s.__line ?? 0, msg("source.speechAt", { id: s.id }));
    }
    for (const k of ["flash", "shake", "rgb"] as const) {
      if (!s.fields[k]) continue;
      try { for (const hit of parseHits(s.fields[k], k)) note(hit.at); }
      catch (e) { err(s.__line ?? 0, msg("source.sceneReason", { id: s.id, why: String((e as Error).message) })); }
    }
    if (s.fields.fit) {
      try { parseFit(s.fields.fit); }
      catch (e) { err(s.__line ?? 0, msg("source.sceneReason", { id: s.id, why: String((e as Error).message) })); }
    }
    if (s.fields.music) {
      try { note(parseSceneMusic(s.fields.music, out.dir, needsAudio).at); }
      catch (e) { err(s.__line ?? 0, msg("source.sceneReason", { id: s.id, why: String((e as Error).message) })); }
    }
    if (s.fields.fade) {
      try { parseFade(s.fields.fade); }
      catch (e) { err(s.__line ?? 0, msg("source.sceneReason", { id: s.id, why: String((e as Error).message) })); }
    }
    if (s.fields.spotlight) {
      try {
        const spotlight = missingMaterial ? s.fields.spotlight
          .replace(/("area"\s*:\s*)"@[A-Za-z][\w-]*"/gu, '$1[0.1,0.1,0.2,0.2]') : s.fields.spotlight;
        const list = parseSpotlight(spotlight);
        for (const spot of list) { note(spot.at); note(spot.until); }
        if (s.fields.speed && list.some((f) => f.slow !== undefined))
          conflicts.push("spotlight.slow + speed");
      } catch (e) { err(s.__line ?? 0, msg("source.sceneReason", { id: s.id, why: String((e as Error).message) })); }
    }
    if (s.fields.theme) {
      try { sceneTheme(s.fields.theme, out.theme, out.scheme); }
      catch (e) { err(s.__line ?? 0, msg("source.sceneThemeReason", { id: s.id, why: String((e as Error).message) })); }
    }
    if (s.fields.device) {
      try { parseDevice(s.fields.device); }
      catch (e) { err(s.__line ?? 0, msg("source.sceneReason", { id: s.id, why: String((e as Error).message) })); }
    }
    if (s.fields.speed) {
      try {
        const speed = missingMaterial ? s.fields.speed
          .replace(/("(?:at|from)"\s*:\s*)"@[A-Za-z][\w-]*(?:\s*[+-]\s*[\d.]+)?"/gu, '$1 0')
          .replace(/("to"\s*:\s*)"@[A-Za-z][\w-]*(?:\s*[+-]\s*[\d.]+)?"/gu, '$1 1000000000') : s.fields.speed;
        // Unknown mark times cannot establish the order between steps yet. Check each step's
        // independent shape and ranges, and retain ordering checks within numeric runs.
        // The full schedule is checked when the take exists.
        if (missingMaterial && speed !== s.fields.speed) {
          const steps = JSON.parse(speed) as unknown;
          if (!Array.isArray(steps) || !steps.length) parseSpeed(speed);
          else {
            const original = JSON.parse(s.fields.speed) as unknown[];
            let numeric: unknown[] = [];
            const checkNumeric = (): void => { if (numeric.length) parseSpeed(JSON.stringify(numeric)); numeric = []; };
            steps.forEach((step, index) => {
              if (JSON.stringify(original[index]).includes("@")) {
                checkNumeric();
                parseSpeed(JSON.stringify([step]));
              } else numeric.push(step);
            });
            checkNumeric();
          }
        } else parseSpeed(speed);
      }
      catch (e) { err(s.__line ?? 0, String((e as Error).message)); }
    }
    if (conflicts.length) err(s.__line ?? 0, msg("source.incompatible", { id: s.id, fields: conflicts.join("; ") }));
    // Якоря проверяются здесь, а не при чтении поля: номер такта имеет
    // смысл только когда речь сцены разобрана целиком.
    const anchors: string[] = [
      ...timed,
      ...(s.fields.at ? s.fields.at.split(/\s+/) : []),
      ...(s.fields.spotFrom && s.fields.spotFrom !== "none" ? [s.fields.spotFrom] : []),
      ...(s.fields.focus ? s.fields.focus.split("|").map((x) => x.split("@")[1] ?? "") : []),
      ...[...(s.fields.overlay ?? "").matchAll(/"at"\s*:\s*"(b\d[^"]*)"/g)].map((m) => m[1]!),
    ].filter((x) => x.trim());
    for (const a of anchors) {
      let n: number | null;
      try { n = beatOfAnchor(a); }
      catch (e) { err(s.__line ?? 0, String((e as Error).message)); continue; }
      const original = loc.originalCounts.get(out.scenes.indexOf(s));
      if (n !== null && original !== undefined && original !== beats.length)
        err(s.__line ?? 0,msg("source.translationBeats",{id:s.id,lang:loc.variant!,original,translated:beats.length}));
      if (n !== null && n > beats.length) {
        err(s.__line ?? 0, msg("source.beatOutOfRange",
          { anchor: a.trim(), id: s.id, beats: beats.length }));
      }
    }
    delete s.__line;
  };

  // Вариант языка выбирается до разбора: `--lang` у команды доходит сюда окружением.
  const loc = localize(foldLines(lines), opts.lang ?? (process.env.AGENTIC_SCREENCAST_FILM_LANG || undefined));
  for (const e of loc.errors) err(e.n, e.why);
  if (loc.langs.length > 1) out.langs = loc.langs;
  if (loc.alternateMaterials.size) out.alternateMaterials = loc.alternateMaterials;
  if (loc.variant) { out.variant = loc.variant; out.untranslated = loc.untranslated; }
  for (const { n, line } of loc.lines) {

    if (line.startsWith("# ")) { out.title = line.slice(2).trim(); continue; }

    if (line.startsWith("## ")) {
      closeScene();
      const parts = line.slice(3).split("·").map((s) => s.trim());
      const [id, what = "slides.hero"] = parts;
      if (parts.length > 2) err(n, msg("source.badHeader"));
      if (!validSceneId(id) || !what) err(n, msg("source.badHeader"));
      if (out.scenes.some(item => item.id === id)) err(n, msg("source.duplicateScene", { id: id! }));
      // До точки — поставщик материала, после — его вид. Без точки имя
      // значит и то и другое: так устроены поставщики с единственным
      // видом, вроде готовой страницы и готового видео.
      const dot = what!.indexOf(".");
      const providerName = dot > 0 ? what!.slice(0, dot) : what!;
      const kind = dot > 0 ? what!.slice(dot + 1) : what!;
      scene = { id: id as string, provider: providerName, kind, __line: n,
        fields: {}, beats: [], caption: "" };
      if (parts.length === 1) scene.fields.title = id!;
      fieldLines.set(scene, []);
      continue;
    }

    const m = line.match(/^([a-zA-Z][a-zA-Z]*):\s*([\s\S]*)$/);
    if (m && (!scene || prose.length === 0)) {
      const [, key, value] = m;
      if (!scene) {                       // шапка ролика
        if (key === "data") data = dictionary(structured(value!, "data"), "data");
        else if (key === "page") page = value!.trim();
        else if (key === "genre" || key === "direction" || key === "sound" || key === "effects")
          direction[key] = structured(value!, key);
        else if (key === "voice") out.voice = objectOf(value!, "voice") as import("./voice/types.js").VoiceData;
        else if (key === "tail") out.tail = Number(value);
        // Посторонние поставщики объявляются ДО первой сцены: их имена
        // нужны уже на разборе заголовка, а шапка ролика идёт раньше.
        else if (key === "providers") out.providers = objectOf(value!, "providers") as Record<string, string>;
        // Кадр, кодирование и оформление — данные ролика. Прежде это были
        // числа в ядре, и вертикальный ролик или светлую тему нельзя было
        // сделать, не правя инструмент.
        else if (key === "frame") {
          const frame = objectOf(value!, "frame");
          onlyKeys(frame, ["width","height","fps","scale"], "frame");
          for (const [k,v] of Object.entries(frame)) {
            if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 ||
              ((k === "width" || k === "height") && !Number.isInteger(v))) err(n,"frame." + k + ": expected a positive frame value");
          }
          out.frame = frame;
        }
        else if (key === "encode") {
          const encode = objectOf(value!, "encode");
          onlyKeys(encode, ["crf","preset","pix","audio"], "encode");
          out.encode = encode;
        }
        // Тема пишется именем (`theme: synthwave`), набором переменных
        // или тем и другим (`{"preset":"noir","--acc":"#fff"}`). Разрешается
        // она СРАЗУ: дальше по течению тема — всегда плоский набор, и ни
        // страница слайдов, ни слой композиции о поставляемых наборах
        // не знают.
        // Тема разрешается после шапки: схема (`scheme: dark`) может стоять и ниже неё.
        else if (key === "theme") {
          const raw = value!.trim();
          themeWritten = { line: n, input: raw.startsWith("{") ? (objectOf(raw, "theme") as ThemeInput) : raw };
        }
        else if (key === "scheme") {
          const v = value!.trim();
          if (SCHEMES.includes(v as Scheme)) out.scheme = v as Scheme;
          else err(n, msg("theme.scheme", { scheme: v, available: SCHEMES.join(", ") }));
          schemeLine = n;
        }
        // Правила чтения и язык — свойства РОЛИКА. Прежде правила
        // выбирались по имени движка голоса, то есть инструмент решал
        // за автора, на каком языке его ролик.
        else if (key === "pronounce") {
          // Путь к набору правил пишут и без кавычек: `pronounce: rules.json` — это строка, а не ошибка JSON.
          try { out.pronounce = JSON.parse(value!) as unknown; } catch { out.pronounce = value!.trim(); }
        }
        else if (key === "lang") { out.lang = value!.trim(); useLang(out.lang); }
        else if (key === "captions") {
          try { out.captions = parseCaptions(value!); } catch (e) { err(n, String((e as Error).message)); }
        } else if (key === "pip") {
          try { out.pip = parsePip(value!); } catch (e) { err(n, String((e as Error).message)); }
        } else if (key === "progress") {
          try { out.progress = parseProgress(value!); } catch (e) { err(n, String((e as Error).message)); }
        } else if (key === "music") {
          try { out.music = parseMusic(value!, out.dir); } catch (e) { err(n, String((e as Error).message)); }
        } else if (key === "sfx") {
          try { out.sfx = parseSfx(value!, out.dir, "sfx", /^(m\d+(\.\d+)?|[\d.]+s?)$/); }
          catch (e) { err(n, String((e as Error).message)); }
        } else if (key === "loudness") {
          const v = Number(value);
          if (!Number.isFinite(v) || v < -30 || v > -8) err(n, msg("source.loudness"));
          out.loudness = v;
        } else if (key === "audio") {
          if (value!.trim() !== "false" && value!.trim() !== "true") err(n, msg("source.audio"));
          out.audio = value!.trim() !== "false";
        } else if (key === "flow") {
          if (value!.trim() !== "auto") err(n, msg("source.flow"));
          else out.flow = "auto";
        } else if (key === "motionBlur") {
          const raw = value!.trim();
          if (raw === "true") out.motionBlur = { samples: 6, shutter: 0.5 };
          else {
            try {
              const v = objectOf(raw, "motionBlur");
              onlyKeys(v, ["samples","shutter"], "motionBlur");
              const samples = v.samples === undefined ? 6 : Number(v.samples);
              const shutter = v.shutter === undefined ? 0.5 : Number(v.shutter);
              if (!Number.isInteger(samples) || samples < 2 || samples > 16) throw new Error(msg("source.motionBlurSamples"));
              if (!(shutter > 0 && shutter <= 1)) throw new Error(msg("source.motionBlurShutter"));
              out.motionBlur = { samples, shutter };
            } catch (e) { err(n, String((e as Error).message)); }
          }
        } else if (key === "format") {
          try { out.format = parseFormat(value!); } catch (e) { err(n, String((e as Error).message)); }
        } else if (key === "zone") {
          try { out.zone = parseZone(value!); } catch (e) { err(n, String((e as Error).message)); }
        } else if (key === "look") {
          try { out.look = parseLook(value!); lookLine = n; } catch (e) { err(n, String((e as Error).message)); }
        } else if (key === "emoji") {
          try {
            const v = objectOf(value!, "emoji");
            onlyKeys(v, ["dir"], "emoji");
            if (typeof v.dir !== "string" || !v.dir.trim()) throw new Error(msg("source.emojiDir"));
            out.emoji = { dir: v.dir.trim() };
          } catch (e) { err(n, String((e as Error).message)); }
        }
        else err(n, msg("source.badFilmField", { key: key! }) + didYouMean(key!, FILM_FIELDS));
        continue;
      }
      fieldLines.get(scene)!.push({ name: key!, line: n });
      scene.fields[key!] = value!.trim();
      continue;
    }

    if (line.trim() === "") { if (prose.length) prose.push(""); continue; }
    if (scene && /^events(?:\.[a-zA-Z-]+)?:\s*\{\{takes:/u.test(line.trim()))
      err(n, "Place events: {{takes: cast.json}} before narration, with the other scene fields.");
    if (scene) prose.push(line.trim());
    else if (line.trim()) err(n, msg("source.textOutside"));
  }
  closeScene();
  if (inputs.length) out.resolvedInputs = inputs;
  if (!out.scenes.length) err(1, msg("source.noScenes"));
  const directed = new Set(out.scenes.filter(s => s.provider === "motion"));
  try { bindDirection(out, direction); }
  catch (error) { throw new SourceError((error as Error).message); }
  const want = opts.format ?? (process.env.AGENTIC_SCREENCAST_FILM_FORMAT || undefined);
  if (want && want !== (out.format ?? "landscape")) {
    try { parseFormat(want); } catch (e) { err(1, msg("source.badFormat", { why: (e as Error).message })); }
    if (out.format && out.format !== "landscape") err(1, msg("source.formatReframe", { format: want, current: out.format }));
  }
  opts.beforeSceneValidation?.(out, out.scenes);
  const problems: string[] = [];
  for (const [index,raw] of out.scenes.entries()) if (!directed.has(raw)) {
    try { validateScene(raw,out.scenes[index-1]); }
    catch (error) { problems.push(raw.id + ": " + (error as Error).message); }
  }
  if (problems.length) throw new SourceError(problems.join("\n"));
  // Поле чужого языка выброшено из варианта, но его имя проверяется всё равно:
  // опечатка в `titel.ru` иначе всплыла бы только в сборке на русском.
  for (const d of loc.dropped) {
    if (d.scene < 0) {
      if (d.key !== "title" && !FILM_FIELDS.includes(d.key)) err(d.n, msg("source.badFilmField", { key: d.key }) + didYouMean(d.key, FILM_FIELDS));
      continue;
    }
    const sc = out.scenes[d.scene];
    if (sc && directed.has(sc)) {
      if (!motionFields.includes(d.key)) err(d.n, "Unknown motion field: " + d.key + didYouMean(d.key,motionFields));
      continue;
    }
    if (sc && !spec(sc).fields.includes(d.key) && !COMMON.includes(d.key))
      err(d.n, msg("source.badField", { key: d.key, kind: sc.kind }) + didYouMean(d.key, [...spec(sc).fields, ...COMMON]));
  }

  // Сборка горизонтального сценария в другом формате (`build --format vertical`).
  // Сценарий не переписывается: его страницы свёрстаны в своём кадре, клипы сняты
  // в нём же, и сборка кадрирует их окном нового формата у цели фокуса. Слайды
  // рисуются заново под новый кадр — у них вёрстка и есть содержание.
  if (want && want !== (out.format ?? "landscape")) {
    if (want !== "landscape") {
      const src = { width: Number(out.frame?.width ?? 1920), height: Number(out.frame?.height ?? 1080) };
      out.reframe = src;
      const { width: _w, height: _h, ...rest } = out.frame ?? {};
      out.frame = rest as Frame;
      out.format = want;
      // Каше — приём широкого кадра; в высоком от него осталась бы лента.
      if (out.look?.bars) {
        const { bars: _b, ...look } = out.look;
        out.look = look;
        out.lookNote = msg("source.letterboxReframe", { format: want });
      }
    }
  }
  // Формат разрешается в конце шапки: `frame` может стоять и до него, и после,
  // и названные им числа перекрывают числа пресета.
  if (out.format) {
    out.frame = frameOf(out.format, out.frame);
    const safe = safeOf(out.format, out.frame, "safe", out.zone);
    if (safe) out.safe = safe;
    // Название части в ленте площадки встаёт у края зоны: у края кадра его закроют имя и кнопки
    // площадки. Вне ленты (`zone: plain`) ему место в строке полосы хода — там оно не ложится
    // на интерфейс в кадре.
    if (out.progress && !out.progress.label) out.progress = { ...out.progress, label: safe && out.zone !== "plain" ? "zone" : "edge" };
  }
  // Каше ложится на готовый ролик поверх всех сцен, поэтому всё, что читают, —
  // подписи, субтитры, карточки, содержимое слайдов — раскладывается между
  // полосами: полоса входит в безопасную зону. Высокому кадру каше не нужно:
  // в вертикали от 2.39 остаётся лента в четверть высоты.
  if (out.look?.bars) {
    const w = Number(out.frame?.width ?? 1920), h = Number(out.frame?.height ?? 1080);
    if (w <= h * 1.2) err(lookLine, msg("source.lookBars", { width: w, height: h }));
    const bar = Math.max(0, Math.round((h - w / out.look.bars) / 2));
    if (bar > 0) {
      const z = out.safe ?? { top: 0, bottom: 0, left: 0, right: 0 };
      out.safe = { ...z, top: Math.max(z.top, bar), bottom: Math.max(z.bottom, bar) };
    }
  }
  // Ролик без темы носит тему по умолчанию из таблицы тем: запасных значений в коде рисования нет.
  // Схема шапки выбирает светлый или тёмный набор названной темы.
  try { out.theme = resolveTheme(themeWritten?.input, undefined, out.scheme); }
  catch (e) { err(themeWritten?.line ?? schemeLine ?? 1, String((e as Error).message)); }
  if (out.cinematicFilm) resolveTakes(out, out.cinematicFilm, opts);
  {
    // Keep outgoing time even for a selection that omits its neighbour's material.
    const film = out.cinematicFilm;
    for (const [index, raw] of out.scenes.entries()) {
      const next = out.scenes[index+1];
      if (!next || (directed.has(raw) && directed.has(next))) continue;
      if (!next.fields.transition && raw.provider === "video" && next.provider === "video"
        && raw.fields.file === next.fields.file && raw.fields.to !== undefined
        && (next.fields.from !== undefined || next.fields.to !== undefined)
        && Math.abs(Number(raw.fields.to) - Number(next.fields.from ?? 0)) <= 0.05) {
        next.joinedIn = raw.joinedOut = true;
        continue;
      }
      const into = next.fields.transition ? parseTransition(next.fields.transition)
        : out.flow === "auto" ? automaticJoin(out,next,startsPart(out,next)) : undefined;
      if (!into) continue;
      raw.outgoing = next.incoming = into;
      if (!film || !directed.has(raw)) continue;
      const edges = film.boundaries ??= [];
      const edge = edges.find(b => b.from === raw.id);
      const duration = into.duration;
      const info = {from:raw.id,to:next.id,duration,overlap:duration};
      if (edge) Object.assign(edge,info);
      else edges.push(info);
    }
  }
  return out;
}

/**
 * Каталог порождённых слайдов относительно источника. Одна константа на весь
 * продукт: разойдись она с той, по которой слайды пишутся, — и сборка возьмёт
 * подложки из пустого места, что уже случалось.
 */
export const SLIDES_DIR = "slides";

/**
 * Тема сцены. Названная тема (`theme: noir`, `{"preset":"noir",…}`) берётся целиком, как в
 * шапке: иначе переменные темы ролика, которых нет в названной, протекли бы в сцену. Набор
 * переменных без имени ложится поверх темы ролика — чтобы сменить акцент одной сцены, не
 * переписывая тему.
 */
export function sceneTheme(raw: string, film: Theme | undefined, scheme?: Scheme): Theme {
  const text = raw.trim();
  const written = (text.startsWith("{") ? objectOf(text, "theme") : text) as ThemeInput;
  // Названная тема сцены носит схему ролика, если сцена не назвала свою (`{"preset","scheme"}`).
  if (typeof written === "string" || written.preset !== undefined) return resolveTheme(written, undefined, scheme);
  return resolveTheme(written, film ?? resolveTheme(undefined, undefined, scheme));
}

/**
 * Якоря тактов в `at` накладки — в секунды по оценке тактов: разбор сценария ещё не знает
 * звука. Сборка переводит те же якоря заново по измеренным тактам (`overlayRaw`).
 */
export function overlayMoment(beats: Beat[], fields: Record<string, string | undefined>, voice: Source["voice"], eventDuration = 0): (a: string) => number {
  const { starts, ends } = estimateBeats(beats, Number((fields.speechAt ?? "0").replace(/s$/i, "")) || 0, previewCps(voice));
  const duration = Math.max(ends.at(-1) ?? 0, Number(fields.duration) || 0, eventDuration);
  return (a) => anchorSeconds(a, starts.length ? starts : [0], duration, ends);
}

function sourceEventDuration(source: Source, scene: RawScene, sounds?: SfxCue[], note?: (anchor: unknown) => void,
  needsAudio?: (file: string) => boolean) {
  const { beats, fields } = scene;
  if (fields.events === undefined && !sounds?.some(c => c.at.startsWith("@"))) return 0;
  const eventCues = fields.events !== undefined ? parseEvents(fields.events, note) : [];
  const timing = estimateBeats(beats, speechLeadOf(fields.speechAt), previewCps(source.voice));
  const forecast = new Set<string>();
  const events = resolveEvents({ eventCues, beats }, timing, source.dir, forecast, needsAudio);
  const sfx = sounds ?? sceneSounds(scene, source.dir);
  const tail = tailForTransition(fields.tail ? Number(fields.tail) : source.tail, scene.outgoing);
  const fps = frameOf(source.format, source.frame)?.fps ?? 25;
  const duration = contentDuration({ duration:Number(fields.duration) || 0, sfx }, timing.ends.at(-1) ?? 0, { events, tail, fps, forecast });
  return events.length ? duration : 0;
}

/** Source checks, pitch and input collection share the same provisional
 * overlay. A take mark can still move when a spotlight retimes the clip. */
export function sourceOverlay(source:Source,scene:RawScene,json:string,eventDuration = sourceEventDuration(source, scene)):SceneOverlay {
  const pending=source.takes?.get(scene.id)?.overlayTiming;
  const timed=pending&&scene.fields.spotlight&&parseSpotlight(scene.fields.spotlight).some(cue=>cue.slow!==undefined);
  return parseOverlay(json,overlayMoment(scene.beats,scene.fields,source.voice,eventDuration),{
    source:timed?JSON.parse(pending.json):undefined,marks:pending?.marks
  });
}

function previewCps(voice: Source["voice"]): number {
  const cps = Number((voice as { cps?: number } | null)?.cps);
  return Number.isFinite(cps) && cps > 0 ? cps : 15;
}

/** В накладке есть момент, названный якорем такта, — сборка переводит его по измеренной речи. */
const overlayAnchored = (raw: string): boolean => /"at"\s*:\s*"(?!@)/.test(raw);

/**
 * Сцены источника → сцены сборки.
 *
 * Ядро не знает ни одного вида сцены: чем сцена нарисована и как она
 * движется, говорит поставщик. Сцена вправе перебить его расписание
 * своими полями — `zoom`, `spotFrom`, `focus`, — но выбирать умолчание
 * ядру не приходится.
 */
/**
 * Поток (`flow: auto`): каждый стык без своего перехода получает переход по смыслу, а не
 * затемнение. Внутри главы следующая сцена толкает прежнюю по одной оси — вбок в широком кадре
 * и вверх в высоком, как лента; на границе главы кадр хлёстом уходит в ту же сторону; в
 * заставку главы и финал камера влетает; карта и титул трейлера врезаются склейкой. Куски одного дубля встык остаются склейкой без
 * перехода: это одна съёмка. Переход, названный сценой, — решение автора, и поток его не трогает.
 */
function startsPart(src:Source,scene:RawScene) {
  return Boolean(scene.fields.part || (!src.scenes.some(s => s.fields.part) &&
    specOf(scene,src.providers ?? {}).chapterFrom?.some(k => scene.fields[k])));
}

function automaticJoin(src:Source, raw:RawScene, newPart:boolean): Transition {
  const frame = frameOf(src.format, src.frame) ?? { width: 1920, height: 1080 };
  const axis = Number(frame.height) > Number(frame.width) ? "up" as const : "left" as const;
  const spec = specOf(raw,src.providers ?? {});
  return spec.trailer ? {kind:CUT,duration:0} : spec.arrival ? {kind:ZOOM,duration:0.7}
    : {kind:newPart ? "whip" : "push",duration:newPart ? 0.5 : 0.6,direction:axis};
}

export function speechLeadOf(field: string | undefined): number {
  return field ? Number(field.replace(/s$/i, "")) : 0;
}

export function toPitch(src: Source, slidesDir: string = SLIDES_DIR,
  staging?: (selection: ReturnType<typeof assemblePitch>) => void): Pitch {
  const members = new Set(src.cinematicFilm?.scenes.map(scene => scene.id));
  const selected = src.scenes.filter(s => members.has(s.id));
  const direction = selected.length ? assemblePitch({...src, scenes:selected}) : undefined;
  const staged = new Map(direction?.scenes.map(s => [s.id,s]));
  // Части ролика: явные `part:` берут верх. Если автор назвал части сам, заставки глав и титры
  // (виды с `chapterFrom`) новых частей не открывают — иначе обзор с пятнадцатью частями получал в
  // полосе хода и в главах каждый титр и каждую заставку темы отдельной частью.
  const explicitParts = src.scenes.some((s) => s.fields.part);
  const scenes: PitchScene[] = src.scenes.map((s): PitchScene => {
    const directed = staged.get(s.id);
    if (directed) {
      if (s.incoming) directed.transition = s.incoming;
      return directed;
    }
    const f = s.fields;
    const spec = specOf(s, src.providers ?? {});
    // Материал: готовый файл, названный полем, либо страница, которую
    // поставщик порождает рядом с источником.
    const material = spec.fileField ? materialFileOf(src, s, spec) : undefined;
    const page = material ? material.file : `${slidesDir}/${s.id}.html`;
    const effects: Record<string, unknown> = { ...spec.effects };
    // Наезд и пятно — ручки самой сцены поверх умолчаний поставщика.
    const zoom = effects.zoom as Record<string, unknown> | undefined;
    if (zoom) effects.zoom = { ...zoom, scale: Number(f.zoom ?? (zoom.scale as number) ?? 1) };
    const spot = effects.spot as Record<string, unknown> | undefined;
    if (spot && f.spotFrom) effects.spot = f.spotFrom === "none" ? { ...spot, hidden: true } : { ...spot, from: f.spotFrom };
    // Затемнения краёв сцены: поле сцены поверх умолчаний поставщика.
    if (f.fade) effects.fade = { ...(effects.fade as Record<string, unknown> | undefined), ...parseFade(f.fade) };
    if (!f.fade && (s.joinedIn || s.joinedOut))
      effects.fade = { ...(effects.fade as object), ...(s.joinedIn ? {in:0} : {}), ...(s.joinedOut ? {out:0} : {}) };
    const take = src.takes?.get(s.id);
    const stop = take?.authored?.freezeAt;
    const spotlight = f.spotlight ? parseSpotlight(f.spotlight) : undefined;
    const timed = spotlight?.some(item => item.slow !== undefined);
    // Keep recording coordinates until the durations of earlier holds are known.
    if (timed && take?.authored?.spotlight) {
      const original = spotlightItems(take.authored.spotlight);
      spotlight?.forEach((item, index) => {
        const raw = original[index] as {at?: string; until?: string};
        if (isMarkReference(String(raw.at))) item.clipAt = Number(item.at);
        if (isMarkReference(String(raw.until))) item.clipUntil = Number(item.until);
      });
    }
    const overlayRaw = (timed && take?.overlayTiming) || (f.overlay && overlayAnchored(f.overlay) ? f.overlay : undefined);
    return {
      ...(s.pageInput ? {pageInput:s.pageInput} : {}),
      ...(f.tail ? { tail: Number(f.tail) } : {}),
      ...(f.duration ? { duration: Number(f.duration) } : {}),
      ...(f.freezeAt !== undefined ? { freezeAt: Number(f.freezeAt) } : {}),
      ...(stop && isMarkReference(stop.trim()) ? { freezeMark: stop } : {}),
      ...(f.fit ? { fit: parseFit(f.fit) } : {}),
      ...(spec.video && (f.from !== undefined || f.to !== undefined) ? { trim: { from: Number(f.from ?? 0), ...(f.to !== undefined ? { to: Number(f.to) } : {}) } } : {}),
      ...(f.speed ? { speed: parseSpeed(f.speed) } : {}),
      ...(spec.offline ? { offline: true } : {}),
      ...(spec.video ? { video: true } : {}),
      ...(f.target ? { target: f.target } : { target: "body" }),
      ...(f.focusRoot ? { focusRoot: f.focusRoot } : {}),
      ...(f.mustRead ? { mustRead: f.mustRead } : {}),
      // Подвижный фокус: «селектор @ якорь момента», через «|».
      // Кадр при этом стоит на месте — переходит только пятно, вслед
      // за голосом. Без этого реплика вела зрителя по трём местам экрана,
      // а подсвечено всё это время было одно.
      ...(f.focus ? { focus: f.focus.split("|").map((x) => {
        const [sel, at] = x.split("@").map((y) => y.trim());
        return { sel: sel!, at: at! };
      }) } : {}),
      beats: s.beats,
      id: s.id,
      provider: s.provider,
      kind: s.kind,
      page,
      ...(material?.nativePortrait ? { nativePortrait: true } : {}),
      caption: s.caption,
      effects,
      ...(f.overlay ? { overlay: sourceOverlay(src,s,f.overlay) } : {}),
      ...(overlayRaw ? { overlayRaw } : {}),
      // Глава начинается там, где её назвали полем, а заставка главы
      // называет её сама — своим надзаголовком или заголовком.
      ...(s.incoming ? {transition:s.incoming} : f.transition ? { transition: parseTransition(f.transition) } : {}),
      ...(f.autoZoom ? { autoZoom: parseAutoZoom(f.autoZoom) } : {}),
      ...(f.device ? { device: parseDevice(f.device) } : {}),
      ...(f.theme ? { theme: sceneTheme(f.theme, src.theme, src.scheme) } : {}),
      ...(spotlight ? { spotlight } : {}),
      ...(f.stills ? { stills: parseStills(f.stills, `scene ${s.id} stills`) } : {}),
      ...(f.events ? { eventCues: parseEvents(f.events) } : {}),
      ...(f.sfx ? { sfx: sceneSounds(s, src.dir) } : {}),
      ...(f.music ? { music: parseSceneMusic(f.music, src.dir) } : {}),
      ...(f.speechAt ? { speechAt: speechLeadOf(f.speechAt) } : {}),
      ...(f.captions ? { captionsAt: f.captions.trim() as CaptionPosition } : {}),
      ...(f.flash ? { flash: parseHits(f.flash, "flash") } : {}),
      ...(f.shake ? { shake: parseHits(f.shake, "shake") } : {}),
      ...(f.rgb ? { rgb: parseHits(f.rgb, "rgb") } : {}),
      ...(f.part ? { chapter: f.part }
        : !explicitParts && spec.chapterFrom?.some((k) => f[k]) ? { chapter: plainTitle(spec.chapterFrom.map((k) => f[k]).find(Boolean)!) } : {}),
    };
  });
  const pitch: Pitch = { scenes, previewCps: previewCps(src.voice) };
  if (direction) {
    pitch.cinematicFilm = direction.film;
    staging?.(direction);
  }
  if (explicitParts) pitch.authoredParts = src.scenes.flatMap((s) => s.fields.part ? [s.fields.part] : []);
  if (src.tail !== undefined) pitch.tail = src.tail;
  if (src.providers) pitch.providers = src.providers;
  if (src.frame) pitch.frame = src.frame;
  if (src.encode) pitch.encode = src.encode;
  if (src.theme) pitch.theme = src.theme;
  if (src.pronounce !== undefined) pitch.pronounce = src.pronounce;
  if (src.lang) pitch.lang = src.lang;
  if (src.captions) pitch.captions = src.captions;
  if (src.pip) pitch.pip = src.pip;
  if (src.progress) pitch.progress = src.progress;
  if (src.emoji) pitch.emoji = src.emoji;
  if (src.music) pitch.music = src.music;
  if (src.sfx) pitch.sfx = src.sfx;
  if (src.loudness !== undefined) pitch.loudness = src.loudness;
  if (src.audio === false) pitch.audio = false;
  if (src.motionBlur) pitch.motionBlur = src.motionBlur;
  if (src.look) pitch.look = src.look;
  if (src.format) pitch.format = src.format;
  if (src.safe) pitch.safe = src.safe;
  // Лента: первый кадр — превью и начало петли, и он показывает предмет (правило 64), а не чёрный
  // вход; последний кадр переходит в первый без затемнения. Автор, назвавший fade, решает сам.
  if (src.safe && src.zone !== "plain" && scenes.length) {
    pitch.feed = true;
    const fadeOf = (x: PitchScene): Record<string, unknown> => ((x.effects ??= {}).fade ??= {}) as Record<string, unknown>;
    if (!src.scenes[0]!.fields.fade) fadeOf(scenes[0]!).in = 0;
    if (!src.scenes.at(-1)!.fields.fade) fadeOf(scenes.at(-1)!).out = 0;
  }
  if (src.reframe) pitch.reframe = src.reframe;
  if (src.lookNote) pitch.lookNote = src.lookNote;
  pitch.dir = src.dir;
  return pitch;
}

/** Сцены источника → читаемый сценарий. Печатается, а не хранится. */
export function toScript(src: Source): string {
  const out = [`# ${src.title}`, ""];
  for (const s of src.scenes) {
    out.push(`## ${s.id} · ${s.kind}${s.fields.title ? " · " + s.fields.title : ""}`, "");
    // Такты печатаются по одному абзацу: читатель видит те же куски,
    // которыми речь и записывается, а не склейку.
    for (const b of s.beats) out.push(b.text, "");
  }
  const words = src.scenes.reduce((n, s) => n + s.caption.split(/\s+/).length, 0);
  const beats = src.scenes.reduce((n, s) => n + s.beats.length, 0);
  out.push("---", "", msg("script.summary", { scenes: src.scenes.length, beats, words }));
  return out.join("\n");
}

const objectOf = (json: string, what: string): Record<string, unknown> => {
  let v: unknown;
  try { v = JSON.parse(json); } catch { throw new Error(msg("source.jsonObject", { field: what })); }
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(msg("source.jsonObject", { field: what }));
  return v as Record<string, unknown>;
};
const onlyKeys = (v: Record<string, unknown>, allowed: string[], what: string): void => {
  for (const k of Object.keys(v)) if (!allowed.includes(k)) throw new Error(msg("source.unknownProperty", { field: what, key: k }));
};

/**
 * Поле `fade`: затемнения на входе и выходе сцены. `none` снимает оба (сцена встаёт и уходит
 * встык), число задаёт обоим длину в секундах, объект `{"in":0.2,"out":0}` — каждому свою.
 */
export function parseFade(raw: string): { in?: number; out?: number } {
  const text = raw.trim();
  const secs = (v: unknown, what: string): number => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 3) throw new Error(msg("source.fadeRange", { part: what }));
    return n;
  };
  if (text === "none") return { in: 0, out: 0 };
  if (!text.startsWith("{")) { const n = secs(text, ""); return { in: n, out: n }; }
  let v: Record<string, unknown>;
  try { v = JSON.parse(text) as Record<string, unknown>; } catch { throw new Error(msg("source.fadeForm")); }
  for (const k of Object.keys(v)) if (k !== "in" && k !== "out") throw new Error(msg("source.unknownProperty", { field: "fade", key: k }));
  return { ...(v.in !== undefined ? { in: secs(v.in, ".in") } : {}), ...(v.out !== undefined ? { out: secs(v.out, ".out") } : {}) };
}

/** Шапка `captions:` — стиль подписи, показ везде, файл субтитров, кегль, вид и место. */
export function parseCaptions(json: string): Captions {
  const v = objectOf(json, "captions");
  onlyKeys(v, ["style", "everywhere", "srt", "size", "look", "position"], "captions");
  return validateCaptions(v);
}

/** Шапка `pip:` — видео ведущего в круге. */
export function parsePip(json: string): Pip {
  const v = objectOf(json, "pip");
  onlyKeys(v, ["file", "corner", "size", "from", "to"], "pip");
  if (typeof v.file !== "string" || !v.file.trim()) throw new Error(msg("source.pipFile"));
  if (v.corner !== undefined && !["bottom-right", "bottom-left", "top-right", "top-left"].includes(String(v.corner)))
    throw new Error(msg("source.pipCorner"));
  if (v.size !== undefined && (typeof v.size !== "number" || v.size < 0.08 || v.size > 0.45))
    throw new Error(msg("source.pipSize"));
  for (const k of ["from", "to"]) if (v[k] !== undefined && (typeof v[k] !== "number" || (v[k] as number) < 0))
    throw new Error(msg("source.pipTime", { field: k }));
  return v as unknown as Pip;
}

/** Шапка `progress:` — полоса хода и название главы. */
export function parseProgress(json: string): Progress {
  const v = objectOf(json, "progress");
  onlyKeys(v, ["position", "parts", "label"], "progress");
  if (v.label !== undefined && !["edge", "zone"].includes(String(v.label)))
    throw new Error(msg("source.progressLabel"));
  if (v.position !== undefined && !["top", "bottom"].includes(String(v.position)))
    throw new Error(msg("source.progressPosition"));
  if (v.parts !== undefined && typeof v.parts !== "boolean")
    throw new Error(msg("source.booleanField", { field: "progress.parts" }));
  return v as Progress;
}

/** Шапка `music:` — файл подложки и её уровни; файл обязан существовать. */
export function parseMusic(json: string, dir: string): Music {
  const v = objectOf(json, "music");
  onlyKeys(v, ["file", "level", "duck", "fadeIn", "fadeOut", "from", "bpm", "offset"], "music");
  if (typeof v.file !== "string" || !v.file.trim()) throw new Error(msg("source.musicFile"));
  if (!existsSync(resolve(dir, v.file))) throw new Error(msg("source.fileMissing", { field: "music.file", file: v.file }));
  const range = (k: string, lo: number, hi: number): void => {
    if (v[k] !== undefined && (typeof v[k] !== "number" || (v[k] as number) < lo || (v[k] as number) > hi))
      throw new Error(msg("source.range", { field: `music.${k}`, low: lo, high: hi }));
  };
  range("level", -50, -6); range("duck", 6, 40); range("fadeIn", 0, 10); range("fadeOut", 0, 10);
  range("from", 0, 3600); range("bpm", 40, 240); range("offset", 0, 60);
  return v as unknown as Music;
}

/** Якорь внутри сцены: такт (`b2`, `b2.end+0.3`), доля сцены (`40%`) или секунды (`1.5s`). */
const SCENE_ANCHOR = /^(b\d+(\.end)?(\s*[+-]\s*[\d.]+)?|[\d.]+\s*%|[\d.]+s?)$/;
const SFX_ANCHOR = new RegExp(SCENE_ANCHOR.source + "|^@");

/**
 * Поле `music` сцены: `stop`, `stop b2.end` или объект — `{"file":"a.mp3","at":"b2","from":12,
 * "level":-22,"duck":18,"fadeIn":0.5}` для новой подложки, `{"stop":true,"at":"b1","fadeOut":0.4}`
 * для остановки.
 */
export function parseSceneMusic(raw: string, dir: string, needsFile?: (path: string) => boolean): SceneMusic {
  const text = raw.trim();
  const words = /^stop(?:\s+(.+))?$/.exec(text);
  const v: Record<string, unknown> = words ? { stop: true, ...(words[1] ? { at: words[1] } : {}) } : objectOf(text, "music");
  onlyKeys(v, ["file", "at", "from", "level", "duck", "fadeIn", "fadeOut", "stop"], "music");
  const at = String(v.at ?? "0").trim();
  if (!SCENE_ANCHOR.test(at)) throw new Error(msg("source.musicMoment", { at }));
  const range = (k: string, lo: number, hi: number): void => {
    if (v[k] !== undefined && (typeof v[k] !== "number" || (v[k] as number) < lo || (v[k] as number) > hi))
      throw new Error(msg("source.range", { field: `music.${k}`, low: lo, high: hi }));
  };
  range("level", -50, -6); range("duck", 6, 40); range("fadeIn", 0, 10); range("fadeOut", 0, 10); range("from", 0, 3600);
  if (v.stop !== undefined && v.stop !== true) throw new Error(msg("source.options", { field: "music.stop", options: "true" }));
  if (v.stop) {
    for (const k of ["file", "from", "level", "duck", "fadeIn"]) if (v[k] !== undefined) throw new Error(msg("source.musicStop", { field: k }));
    return { at, stop: true, ...(v.fadeOut !== undefined ? { fadeOut: v.fadeOut as number } : {}) };
  }
  if (typeof v.file !== "string" || !v.file.trim()) throw new Error(msg("source.musicFileOrStop"));
  if ((!needsFile || needsFile(v.file)) && !existsSync(resolve(dir, v.file)))
    throw new Error(msg("source.fileMissing", { field: "music.file", file: v.file }));
  return { ...(v as unknown as SceneMusic), file: v.file.trim(), at };
}

function sceneSounds(scene: RawScene, dir: string, needsFile?: (path:string) => boolean) {
  if (!scene.fields.sfx) return;
  const where = msg("source.sceneField", { id: scene.id, field: "sfx" });
  const cues = parseSfx(scene.fields.sfx, dir, where, SFX_ANCHOR, needsFile);
  if (scene.fields.events && parseEvents(scene.fields.events).length) {
    for (const [index, cue] of cues.entries()) {
      if (!cue.at.endsWith("%")) continue;
      const percent = Number(cue.at.slice(0,-1));
      if (!Number.isFinite(percent) || percent > 100) throw new Error(where + "[" + index + "]: expected 0…100%");
      if (!needsFile || needsFile(cue.file)) cue.length = measureCue(cue, dir, "local", where + "[" + index + "]").duration;
    }
  }
  return cues;
}

/** Список акцентов: момент (по правилу места), файл, усиление; файлы обязаны существовать. */
export function parseSfx(json: string, dir: string, what: string, anchor: RegExp, needsFile?: (path: string) => boolean): SfxCue[] {
  let v: unknown;
  try { v = JSON.parse(json); } catch { throw new Error(msg("source.jsonList", { field: what })); }
  if (!Array.isArray(v)) throw new Error(msg("source.jsonList", { field: what }));
  return v.map((raw, i) => {
    if (!raw || typeof raw !== "object") throw new Error(msg("source.expectedObject", { field: `${what}[${i}]` }));
    const r = raw as Record<string, unknown>;
    onlyKeys(r, ["at", "file", "gain", "from", "length", "fadeOut", "duck", "duckAll"], `${what}[${i}]`);
    const at = String(r.at ?? "").trim();
    if (!at || !anchor.test(at)) throw new Error(msg("source.unexpectedMoment", { field: `${what}[${i}].at`, at }));
    if (typeof r.file !== "string" || !r.file.trim()) throw new Error(msg("source.audioFile", { field: `${what}[${i}].file` }));
    const required = !needsFile || needsFile(r.file);
    if (required && !existsSync(resolve(dir, r.file))) throw new Error(msg("source.fileMissing", { field: `${what}[${i}].file`, file: r.file }));
    if (r.gain !== undefined && (typeof r.gain !== "number" || r.gain < -30 || r.gain > 12))
      throw new Error(msg("source.sfxGain", { field: `${what}[${i}].gain` }));
    for (const [k, lo, hi] of [["from", 0, 3600], ["length", 0.02, 600], ["fadeOut", 0, 30], ["duck", 0, 40]] as const)
      if (r[k] !== undefined && (typeof r[k] !== "number" || (r[k] as number) < lo || (r[k] as number) > hi))
        throw new Error(msg("source.range", { field: `${what}[${i}].${k}`, low: lo, high: hi }));
    if (r.duckAll !== undefined && typeof r.duckAll !== "boolean") throw new Error(msg("source.booleanField", { field: `${what}[${i}].duckAll` }));
    const extra = Object.fromEntries(["gain", "from", "length", "fadeOut", "duck", "duckAll"].filter((k) => r[k] !== undefined).map((k) => [k, r[k]]));
    const cue = { at, file: r.file.trim(), ...extra } as SfxCue;
    if (at.startsWith("@") && cue.length !== undefined && (cue.fadeOut ?? 0) > cue.length)
      throw new Error(what + "[" + i + "]: fadeOut exceeds the trimmed duration");
    if (required && at.startsWith("@")) {
      // A named strike may be the very last action. Its measured end must
      // contribute to the scene duration even when the author omitted length.
      cue.length = measureCue(cue, dir, "local", what + "[" + i + "]").duration;
    }
    return cue;
  });
}

/** Поле `autoZoom`: `true` или `{"scale":1.8,"hold":1.2,"size":0.36}`. */
export function parseAutoZoom(raw: string): AutoZoom {
  const text = raw.trim();
  if (text === "true") return {};
  const v = objectOf(text, "autoZoom");
  onlyKeys(v, ["scale", "hold", "size", "follow"], "autoZoom");
  if (v.follow !== undefined && v.follow !== "cursor") throw new Error(msg("source.autoZoomFollow"));
  if (v.scale !== undefined && (typeof v.scale !== "number" || v.scale <= 1 || v.scale > 3)) throw new Error(msg("source.autoZoomScale"));
  if (v.hold !== undefined && (typeof v.hold !== "number" || v.hold < 0.8 || v.hold > 6)) throw new Error(msg("source.autoZoomHold"));
  if (v.size !== undefined && (typeof v.size !== "number" || v.size < 0.1 || v.size > 0.8)) throw new Error(msg("source.autoZoomSize"));
  return v as AutoZoom;
}
