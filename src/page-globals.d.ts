// Слой композиции живёт в браузере, но вызывается из узла через
// `page.evaluate`. Объявления нужны обеим сторонам: в браузерной части
// они лежат в `src/browser/globals.d.ts`, здесь — их узловой двойник.
// Держать один файл на обе части нельзя: браузерная часть собирается
// отдельным проходом с библиотекой DOM и без типов узла.

interface StageFocusInspection {
  index: number;
  root: string;
  target: string;
  hold: boolean;
  expression?: string;
  alsoVisible?: string[];
  minSeconds?: number;
  deferred?: boolean;
  reason?: string;
}

interface StageFocusState {
  focus: { target: string | null; expression?: string; x: number; y: number; width: number; height: number; visible: boolean } | null;
  focusError?: string;
  alsoVisible?: string[];
  companionRects?: Array<{ target: string; selector: string; x: number; y: number; width: number; height: number }>;
}

interface Window {
  __scObjects?: Array<{ id: string; readonly box: import("./page.js").PageRect }>;
  __reportIslands?: import("./observe-subject.js").IslandBridge;
  // Часы внедряются `addInitScript` во все кадры страницы, поэтому здесь
  // они обязательны. Осторожное `?.` в обходе вложенных кадров остаётся:
  // кадр может быть о чужом происхождении и до внедрения не дожить.
  __clock: { seek(t: number): void; now(): number; realNow(): number };
  __stage: {
    moments(): Array<{name:string; start:number; end:number}>;
    mount(scene: unknown, inspection?: import("./report-composition.js").SceneInspection):
      import("./report-composition.js").SceneMountIssue | void;
    inspectFocus(authoredMotion?: boolean): StageFocusInspection[];
    observeFocus(clip?: { x: number; y: number; width: number; height: number }): StageFocusState;
    renderAt(t: number): void;
    targetRect(): { left: number; top: number; width: number; height: number } | null;
    moving(t: number): boolean;
    focusX(): number;
    rectOf(a: unknown): { left: number; top: number; width: number; height: number };
    materialRects(): Array<{ left: number; top: number; width: number; height: number }>;
    fontPx(sel: string): number | null;
    cutText(sel: string): string[];
    shown(sel: string): boolean;
    smallText(min: number): Array<{ text: string; px: number }>;
    /** самый длинный кусок субтитра в строках, как он лёг в кадре */
    captionLines(): { lines: number; text: string };
    /** текст страницы за безопасной зоной ленты в кадре как есть */
    outsideSafe(safe: { top: number; bottom: number; left: number; right: number }): Array<{ text: string; side: string }>;
    clippedRect: typeof import("./dom-visibility.js").clippedRect;
    /** текст, видимый в кадре сейчас: страница и слой */
    visibleText(clip?: import("./dom-visibility.js").CaptureRect): string;
    floor(): number;
    readonly scene: { __compositionFrame?: boolean; __cropWidth?: number; target?: string; mustRead?: string; duration?: number } | null;
  };
  renderAt?: (t: number) => void;
}
