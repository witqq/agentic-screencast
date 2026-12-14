import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const cli = fileURLToPath(new URL("../../tests/probe.js", import.meta.url));
const ffmpeg = createRequire(import.meta.url)("ffmpeg-static") as string;

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "sc-preflight-"));
  const home = join(root, "screencast-home");
  return {
    root, home,
    write(name: string, value: string) { writeFileSync(join(root, name), value); },
    run(...args: string[]) {
      return spawnSync(process.execPath, [cli, ...args], {
        cwd: root, encoding: "utf8", env: { ...process.env, AGENTIC_SCREENCAST_HOME: home, DEBUG: "pw:api" },
      });
    },
    close() { rmSync(root, { recursive: true, force: true }); },
  };
}

const heading = '# Repro\nlang: ru\nvoice: {"engine":"stub","cps":20}\n';
const page = '<h1>Заголовок</h1><article class="code" data-scene-target="code"><pre><code>return value;</code></pre></article>';
const exactScene = '\n## example · page\npage: page.html\ntarget: h1\nzoom: 1\nspotFrom: 999s\n\n@hold code :: return value\nЗдесь функция возвращает значение.\n';

test("the unchanged example reports both geometry and focus and stops build before voice or rendering", () => {
  const f = fixture();
  try {
    f.write("story.md", heading + exactScene);
    f.write("page.html", page);
    const check = f.run("check", "--source", "story.md");
    assert.equal(check.status, 1, check.stderr);
    const inspected = JSON.parse(check.stdout);
    assert.equal(inspected.failed[0].mustRead, null);
    assert.deepEqual(inspected.focus, [{
      target: "code", hold: true, expression: "return value", index: 0, root: "h1", reason: "target-outside-root",
      scene: "example", beat: "b1", status: "failed",
    }]);

    f.write("kept.mp4", "previous export");
    const build = f.run("build", "--details", "--source", "story.md", "--out", "kept.mp4");
    assert.equal(build.status, 2, build.stderr);
    assert.equal(JSON.parse(build.stdout).phase, "preflight");
    const safe = structuredClone(inspected.focus);
    delete safe[0].expression;
    assert.deepEqual(JSON.parse(build.stdout).focus, safe);
    assert.doesNotMatch(build.stdout+build.stderr,/return value/);
    assert.match(build.stderr, /example\/b1.*target-outside-root.*h1.*code/);
    assert.equal(readFileSync(join(f.root, "kept.mp4"), "utf8"), "previous export");
    assert.equal(existsSync(join(f.root, "kept.report.json")), false);
    assert.equal(existsSync(join(f.home, "cache")), false);
    assert.doesNotMatch(build.stderr, /page\.screenshot/);
  } finally { f.close(); }
});

test("inert data scripts and animated sticker media do not defer a static binding failure", () => {
  const f = fixture();
  try {
    f.write("page.html", '<script type="application/json">{"title":"Static data"}</script>' + page);
    execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", "-f", "lavfi", "-i",
      "testsrc=size=16x16:rate=15:duration=0.2", join(f.root, "badge.gif")]);
    f.write("story.md", heading + exactScene.replace("target: h1\n",
      'target: h1\nmustRead: h1\noverlay: {"stickers":[{"at":0,"image":"badge.gif","point":[0.5,0.5]}]}\n'));
    const check = f.run("check", "--source", "story.md");
    assert.equal(check.status, 1, check.stderr + check.stdout);
    assert.equal(JSON.parse(check.stdout).focus[0].reason, "target-outside-root");
    assert.equal(JSON.parse(check.stdout).focus[0].status, "failed");
    const build = f.run("build", "--source", "story.md", "--details", "--out", "never.mp4");
    assert.equal(build.status, 2, build.stderr + build.stdout);
    assert.equal(JSON.parse(build.stdout).phase, "preflight");
    assert.doesNotMatch(build.stderr, /page\.screenshot/);
    assert.equal(existsSync(join(f.home, "cache")), false);
    assert.equal(existsSync(join(f.root, "never.mp4")), false);
  } finally { f.close(); }
});

test("binding diagnostics preserve the configured scope even when the inherited selector is malformed", () => {
  const f = fixture();
  try {
    f.write("page.html", page);
    f.write("story.md", heading + exactScene.replace("target: h1\n", "target: h1)\n")
      + exactScene.replace("## example", "## second").replace("target: h1\n", "target: h1\nfocusRoot: .absent\n"));
    const expected = [["example", "h1)", "focus-root-invalid"], ["second", ".absent", "focus-root-missing"]];
    const check = f.run("check", "--source", "story.md");
    const build = f.run("build", "--source", "story.md", "--details", "--out", "never.mp4");
    assert.equal(check.status, 1, check.stderr + check.stdout);
    assert.equal(build.status, 2, build.stderr + build.stdout);
    for (const output of [check, build]) {
      assert.deepEqual(JSON.parse(output.stdout).focus.map((row: { scene: string; root: string; reason: string }) =>
        [row.scene, row.root, row.reason]), expected);
    }
    f.write("story.md", heading + exactScene.replace("target: h1\n", "target: h1)\nfocusRoot: body\n")
      + exactScene.replace("## example", "## second").replace("target: h1\n", "target: h1\nfocusRoot: .absent\n")
      + exactScene.replace("## example", "## no-cue").replace("target: h1\n", "target: article)\n")
        .replace("@hold code :: return value\n", ""));
    const independentCheck = f.run("check", "--source", "story.md");
    const independentBuild = f.run("build", "--source", "story.md", "--details", "--out", "never.mp4");
    assert.equal(independentCheck.status, 1, independentCheck.stderr + independentCheck.stdout);
    assert.equal(independentBuild.status, 2, independentBuild.stderr + independentBuild.stdout);
    for (const output of [independentCheck, independentBuild]) {
      const report = JSON.parse(output.stdout);
      assert.deepEqual(report.sceneIssues, [
        { scene: "example", target: "h1)", reason: "camera-target-invalid" },
        { scene: "no-cue", target: "article)", reason: "camera-target-invalid" },
      ]);
      assert.deepEqual(report.focus.map((row: { scene: string; root: string; status: string }) =>
        [row.scene, row.root, row.status]), [["example", "body", "resolved"], ["second", ".absent", "failed"]]);
    }
    assert.equal(existsSync(join(f.home, "cache")), false);
    f.write("story.md", heading + exactScene.replace("target: h1\n", "target: h1)\n"));
    f.write("page.html", page + '<script>window.renderAt=()=>{};</script>');
    const dynamic = f.run("build", "--source", "story.md", "--details", "--out", "never.mp4");
    assert.equal(dynamic.status, 2, dynamic.stderr + dynamic.stdout);
    assert.equal(JSON.parse(dynamic.stdout).focus[0].status, "failed");
    assert.equal(JSON.parse(dynamic.stdout).focus[0].reason, "focus-root-invalid");
  } finally { f.close(); }
});

test("the early binding check recognizes a callback registered by a script that removes itself", () => {
  const f = fixture();
  try {
    f.write("page.html", '<h1>Заголовок</h1><script>'
      + 'function later(){if(document.documentElement.dataset.scMoment==="show"){'
      + 'document.body.insertAdjacentHTML("beforeend",\'<pre data-scene-target="code">return value</pre>\');'
      + '}else requestAnimationFrame(later);}requestAnimationFrame(later);document.currentScript.remove();</script>');
    f.write("story.md", heading + exactScene
      .replace("target: h1\n", 'target: h1\nfocusRoot: body\nmustRead: h1\n')
      .replace("@hold code", "Сначала заголовок.\n\n@moment show\n@hold code"));
    const check = f.run("check", "--source", "story.md");
    assert.equal(check.status, 0, check.stderr + check.stdout);
    assert.equal(JSON.parse(check.stdout).focus[0].status, "deferred");
  } finally { f.close(); }
});

test("every declared cue is resolved inside one scope with separate reasons and the camera stays independent", () => {
  const f = fixture();
  const scene = (id: string, root: string, cues: string) =>
    `\n## ${id} · page\npage: page.html\ntarget: h1\nfocusRoot: ${root}\nmustRead: h1\nzoom: 1\nspotFrom: 999s\n\n${cues}\n`;
  try {
    f.write("page.html", '<h1>Заголовок</h1><article class="scope" data-scene-target="root">'
      + '<div data-scene-target="twice"></div><div data-scene-target="twice"></div>'
      + '<pre data-scene-target="code"><code><span>return</span> <span>value</span>; again again</code></pre>'
      + '</article><aside class="scope" data-scene-target="other"><i data-scene-target="code"></i></aside>');
    f.write("story.md", heading
      + scene("missing", ".absent", "@focus root\nCamera.")
      + scene("ambiguous", ".scope", "@hold root\nThe role.")
      + scene("all-cues", "article", "@hold twice\nFirst.\n\n@focus other\nSecond.\n\n@focus absent\nThird."
        + "\n\n@hold code :: again\nFourth.\n\n@focus code :: missing\nFifth."
        + "\n\n@hold code :: return value\nSixth.\n\n@focus root\nSeventh."));
    const check = f.run("check", "--source", "story.md");
    assert.equal(check.status, 1, check.stderr);
    const inspected = JSON.parse(check.stdout);
    assert.deepEqual(inspected.focus.map((row: { scene: string; beat: string; reason?: string }) => [row.scene, row.beat, row.reason]), [
      ["missing", "b1", "focus-root-missing"], ["ambiguous", "b1", "focus-root-ambiguous"],
      ["all-cues", "b1", "target-ambiguous"], ["all-cues", "b2", "target-outside-root"],
      ["all-cues", "b3", "target-missing"], ["all-cues", "b4", "expression-ambiguous"],
      ["all-cues", "b5", "expression-missing"], ["all-cues", "b6", undefined], ["all-cues", "b7", undefined],
    ]);

    const positive = scene("good", "article", "@hold code :: return value\nCode.");
    f.write("story.md", heading + positive + scene("missing", ".absent", "@focus root\nCamera."));
    const valid = f.run("build", "--details", "--source", "story.md", "--only", "good", "--out", "valid.mp4");
    assert.equal(valid.status, 0, valid.stderr);
    assert.equal(JSON.parse(valid.stdout).verified, 1);
    assert.match(valid.stderr, /page\.screenshot/);
    f.write("story.md", heading + positive);
    const independent = f.run("check", "--source", "story.md");
    assert.equal(independent.status, 0, independent.stderr);
    f.write("story.md", heading + positive.replace("focusRoot: article\n", ""));
    const inherited = f.run("check", "--source", "story.md");
    assert.equal(inherited.status, 1, inherited.stderr);
    assert.equal(JSON.parse(independent.stdout).rows[0].targetShareRaw, JSON.parse(inherited.stdout).rows[0].targetShareRaw);
    assert.equal(JSON.parse(inherited.stdout).focus[0].reason, "target-outside-root");
  } finally { f.close(); }
});

test("the order check uses the authored viewport and focus checks use the selected portrait document", () => {
  const f = fixture();
  try {
    f.write("responsive.html", '<body data-slidecast-elements="2"><script>'
      + 'if(innerWidth === 480) document.body.insertAdjacentHTML("beforeend",'
      + '\'<div class="el" data-at="0">First</div><div class="el" data-at="0">Second</div>\');'
      + '</script></body>');
    f.write("wide.html", '<h1>Заголовок</h1>');
    f.write("portrait.html", page);
    const header = heading + 'frame: {"width":480,"height":360,"fps":12,"scale":1}\n';
    f.write("story.md", header + '\n## responsive · page\npage: responsive.html\nduration: 2\n');
    const order = f.run("order", "--source", "story.md");
    assert.equal(order.status, 0, order.stderr + order.stdout);
    assert.equal(JSON.parse(order.stdout).scenesChecked, 1);
    const scene = exactScene.replace("page: page.html\ntarget: h1", "page: wide.html\npageVertical: portrait.html\ntarget: article.code\nmustRead: h1");
    f.write("story.md", header + scene);
    const portrait = f.run("check", "--source", "story.md", "--format", "vertical");
    assert.equal(portrait.status, 0, portrait.stderr + portrait.stdout);
    assert.equal(JSON.parse(portrait.stdout).rows[0].page, "portrait.html");
    assert.equal(JSON.parse(portrait.stdout).focus[0].status, "resolved");
    const landscape = f.run("check", "--source", "story.md");
    assert.equal(landscape.status, 1, landscape.stderr + landscape.stdout);
    assert.equal(JSON.parse(landscape.stdout).focus[0].reason, "focus-root-missing");
  } finally { f.close(); }
});

test("the preflight visits known beat states but defers content that the stage changes over time", () => {
  const f = fixture();
  try {
    f.write("page.html", page);
    const story = heading + exactScene
      .replace("target: h1\n", 'target: h1\nmustRead: h1\nfocusRoot: html[data-sc-moment="show"]\n')
      .replace("@hold code", "Сначала заголовок.\n\n@moment show\n@hold code");
    f.write("story.md", story);
    const named = f.run("check", "--source", "story.md");
    assert.equal(named.status, 0, named.stderr + named.stdout);
    assert.equal(JSON.parse(named.stdout).focus[0].beat, "b2");
    assert.equal(JSON.parse(named.stdout).focus[0].status, "resolved");
    const exportNamed = f.run("build", "--source", "story.md", "--details", "--out", "named.mp4");
    assert.equal(exportNamed.status, 0, exportNamed.stderr);
    assert.equal(JSON.parse(exportNamed.stdout).verified, 1);
    f.write("story.md", story.replace('focusRoot: html[data-sc-moment="show"]\n', ""));
    const outside = f.run("check", "--source", "story.md");
    assert.equal(outside.status, 1, outside.stderr + outside.stdout);
    assert.equal(JSON.parse(outside.stdout).focus[0].reason, "target-outside-root");
    assert.equal(JSON.parse(outside.stdout).focus[0].status, "failed");

    f.write("page.html", '<html data-sc-page><body><h1>Заголовок</h1>'
      + '<div data-kinetic="fly" data-at="b2"><span data-scene-target="code">return value</span></div></body></html>');
    f.write("story.md", story.replace('html[data-sc-moment="show"]', "body"));
    const kinetic = f.run("check", "--source", "story.md");
    assert.equal(kinetic.status, 0, kinetic.stderr + kinetic.stdout);
    assert.equal(JSON.parse(kinetic.stdout).focus[0].status, "deferred");
  } finally { f.close(); }
});

test("frame geometry uses the cropped window and the order check advances virtual time", () => {
  const f = fixture();
  const header = heading + 'frame: {"width":480,"height":360,"fps":25,"scale":1}\n';
  try {
    f.write("page.html", '<style>body{margin:0;background:#fff}'
      + 'h1{position:absolute;left:8px;top:80px;font:30px sans-serif}'
      + 'article{position:absolute;left:380px;top:80px;width:80px;height:60px}</style>'
      + '<h1>Заголовок</h1><article data-scene-target="code">Code</article>');
    f.write("story.md", header + '\n## crop · page\npage: page.html\ntarget: article\nmustRead: h1\n'
      + 'zoom: 1\nspotFrom: 999s\nduration: 4\n\n@focus code\nКод в кадре.\n');
    const landscape = f.run("check", "--source", "story.md");
    assert.equal(landscape.status, 0, landscape.stderr + landscape.stdout);
    assert.equal(JSON.parse(landscape.stdout).rows[0].mustRead.inFrame, true);
    const portrait = f.run("check", "--source", "story.md", "--format", "vertical");
    assert.equal(portrait.status, 1, portrait.stderr + portrait.stdout);
    assert.equal(JSON.parse(portrait.stdout).rows[0].mustRead.inFrame, false);
    assert.equal(JSON.parse(portrait.stdout).focus[0].status, "resolved");

    f.write("page.html", '<body data-slidecast-elements="2"><div class="el" data-at="0.1">First</div>'
      + '<div class="el" data-at="0.4">Second</div><script>window.renderAt=()=>{'
      + 'const t=performance.now()/1000;const [first,second]=document.querySelectorAll(".el");'
      + 'first.style.opacity=String(+(t>=0.4));second.style.opacity=String(+(t>=0.1));};</script></body>');
    f.write("story.md", header + '\n## clock · page\npage: page.html\ntarget: body\nduration: 4\n');
    const order = f.run("order", "--source", "story.md");
    assert.equal(order.status, 1, order.stderr + order.stdout);
    assert.equal(JSON.parse(order.stdout).violations[0].kind, "appearedBeforePrevious");
    f.write("page.html", '<body data-slidecast-elements="2"><div class="el" data-at="0.1">First</div>'
      + '<div class="el" data-at="0.4">Second</div><iframe srcdoc="<script>'
      + 'function tick(){const t=performance.now()/1000;const [first,second]=parent.document.querySelectorAll(\'.el\');'
      + 'first.style.opacity=String(+(t>=0.4));second.style.opacity=String(+(t>=0.1));requestAnimationFrame(tick);} '
      + 'requestAnimationFrame(tick);</script>"></iframe></body>');
    const embedded = f.run("order", "--source", "story.md");
    assert.equal(embedded.status, 1, embedded.stderr + embedded.stdout);
    assert.equal(JSON.parse(embedded.stdout).violations[0].kind, "appearedBeforePrevious");
  } finally { f.close(); }
});

const measuredHeader = '# Measured\nlang: en\nvoice: {"engine":"stub","cps":15}\n'
  + 'frame: {"width":320,"height":180,"fps":25,"scale":1}\ncaptions: {"style":"none"}\n';
const measuredScene = '\n## example · page\npage: page.html\ntarget: body\nmustRead: h1\nzoom: 1\n'
  + 'fade: none\nspotFrom: 999s\nspeechAt: 2.01\n\n@moment show\n@hold code :: return value\nAnchor.\n';
const authoredPage = (callback: string) => '<html data-sc-page><body><h1>Title</h1><article></article>'
  + '<script>const article=document.querySelector("article");'
  + 'const markup=\'<pre data-scene-target="code">return value</pre>\';' + callback + '</script></body></html>';

test("the measured check inspects the first actual frame and the applied effect before capture", () => {
  const f = fixture();
  try {
    f.write("story.md", measuredHeader + measuredScene);
    f.write("kept.mp4", "previous export");
    const paths = [
      ['window.renderAt=(t, timeline)=>{const {start}=timeline.moment("show");'
        + 'article.innerHTML=t>=start&&t<start+.02 ? markup : "";};', "target-missing"],
      ['window.renderAt=(t,timeline)=>{const {start}=timeline.moment("show");'
        + 'if(t>=start&&!article.firstChild) requestAnimationFrame(()=>{article.innerHTML=markup});};', "target-missing"],
      ['article.innerHTML=markup.replace("value", \'<span style="visibility:hidden">value</span>\');'
        + 'window.renderAt=()=>{};', "focus-out-of-frame"],
      ['article.innerHTML=markup.replace("return value", \'<code style="opacity:0">return value</code>\');'
        + 'window.renderAt=()=>{};', "focus-out-of-frame"],
      ['article.style.cssText="position:relative;width:3px;height:3px;overflow:hidden";'
        + 'article.innerHTML=markup.replace("<pre", \'<pre style="position:relative;left:20px;top:30px"\');'
        + 'window.renderAt=()=>{};', "focus-out-of-frame"],
      ['document.documentElement.style.overflow="hidden"; document.body.style.cssText="position:relative;width:3px;overflow:hidden";'
        + 'article.style.cssText="position:relative;left:20px;top:30px"; article.innerHTML=markup;'
        + 'window.renderAt=()=>{};', "focus-out-of-frame"],
      ['document.body.style.cssText="position:relative;width:3px;height:5px;contain:paint";'
        + 'article.style.cssText="position:relative;left:20px;top:30px"; article.innerHTML=markup;'
        + 'window.renderAt=()=>{};', "focus-out-of-frame"],
    ];
    for (const [index, [path, reason]] of paths.entries()) {
      f.write("page.html", authoredPage(path));
      const build = f.run("build", "--source", "story.md", "--details", "--out", "timing.mp4");
      assert.equal(build.status, 2, build.stderr + build.stdout);
      const report = JSON.parse(build.stdout);
      assert.equal(report.phase, "timing");
      assert.equal(report.focus[0].fps, 25);
      assert.equal(report.focus[0].failedFrame, 51, `case ${index}: 2.04 is the first frame at 25fps`);
      assert.deepEqual(report.focus[0].checkedFrames, [51]);
      assert.equal(report.focus[0].reason, reason);
      assert.doesNotMatch(build.stderr, /page\.screenshot|hold-moved/);
      assert.equal(readFileSync(join(f.root, "kept.mp4"), "utf8"), "previous export");
      assert.equal(existsSync(join(f.root, "kept.report.json")), false);
    }

    f.write("page.html", authoredPage('document.body.style.cssText="position:relative;width:3px;overflow:hidden";'
      + 'article.style.cssText="position:relative;left:20px;top:30px";'
      + 'window.renderAt=(t,timeline)=>{const {start}=timeline.moment("show");'
      + 'if(t>=start&&!article.firstChild) article.innerHTML=markup;};'));
    const accepted = f.run("build", "--source", "story.md", "--details", "--out", "ok.mp4");
    assert.equal(accepted.status, 0, accepted.stderr + accepted.stdout);
    assert.equal(JSON.parse(accepted.stdout).verified, 1);
    const report = JSON.parse(readFileSync(join(f.root, "ok.report.json"), "utf8"));
    assert.equal(report.measuredFocus[0].status, "resolved");
    assert.equal(report.measuredFocus[0].checkedFrames[0], 51);
  } finally { f.close(); }
});

test("the scene clock defers CSS-only visibility and keeps definitive binding failures early", () => {
  const f = fixture();
  try {
    const styledPage = (seconds: number, selector = "pre") => '<!doctype html><style>'
      + '@keyframes reveal {from{opacity:0}to{opacity:1}}'
      + `${selector}{animation:reveal ${seconds}s steps(1,end) both}</style>`
      + '<h1>Title</h1><article><pre data-scene-target="code">return value</pre></article>';
    f.write("story.md", measuredHeader + measuredScene);
    f.write("page.html", styledPage(5));
    const check = f.run("check", "--source", "story.md");
    assert.equal(check.status, 0, check.stderr + check.stdout);
    assert.equal(JSON.parse(check.stdout).focus[0].status, "deferred");
    const late = f.run("build", "--source", "story.md", "--details", "--out", "late.mp4");
    assert.match(late.stdout, /"phase":"timing"/);
    assert.equal(late.status, 2, late.stderr);
    const failure = JSON.parse(late.stdout).focus[0];
    assert.equal(failure.reason, "focus-out-of-frame");
    assert.equal(failure.failedFrame, 51);
    assert.doesNotMatch(late.stderr, /page\.screenshot/);
    assert.equal(existsSync(join(f.root, "late.mp4")), false);

    f.write("unbound.md", measuredHeader + measuredScene.replace("target: body", "target: body\nfocusRoot: h1"));
    const unbound = f.run("check", "--source", "unbound.md");
    assert.equal(unbound.status, 1, unbound.stderr + unbound.stdout);
    assert.equal(JSON.parse(unbound.stdout).focus[0].status, "failed");
    assert.equal(JSON.parse(unbound.stdout).focus[0].reason, "target-outside-root");

    f.write("page.html", styledPage(5, "pre[data-sc-beat-focus]"));
    const unanimated = f.run("check", "--source", "story.md");
    assert.equal(unanimated.status, 0, unanimated.stderr + unanimated.stdout);
    assert.equal(JSON.parse(unanimated.stdout).focus[0].status, "resolved");
    const applied = f.run("build", "--source", "story.md", "--details", "--out", "applied.mp4");
    assert.equal(applied.status, 2, applied.stderr + applied.stdout);
    assert.equal(JSON.parse(applied.stdout).focus[0].failedFrame, 51);
    assert.equal(JSON.parse(applied.stdout).focus[0].reason, "focus-out-of-frame");
    assert.doesNotMatch(applied.stderr, /page\.screenshot/);
    assert.equal(existsSync(join(f.root, "applied.mp4")), false);

    f.write("page.html", styledPage(0.1));
    const early = f.run("build", "--source", "story.md", "--details", "--out", "early.mp4");
    assert.equal(early.status, 0, early.stderr + early.stdout);
    assert.equal(JSON.parse(early.stdout).verified, 1);
    const cached = f.run("build", "--source", "story.md", "--details", "--out", "cached.mp4");
    assert.equal(cached.status, 0, cached.stderr + cached.stdout);
    assert.equal(JSON.parse(cached.stdout).verified, 1);
    const receipt = JSON.parse(readFileSync(join(f.root, "cached.report.json"), "utf8"));
    assert.equal(receipt.scenes[0].cached, true);
    assert.equal(receipt.measuredFocus, undefined);
    assert.doesNotMatch(cached.stderr, /page\.screenshot/);
  } finally { f.close(); }
});

test("measured focus uses the same explicit and selected caption positions as capture", () => {
  const f = fixture();
  try {
    const positioningPage = (position: "top" | "bottom") => authoredPage(
      'window.renderAt=()=>{article.innerHTML='
      + `document.querySelector("#__st")?.dataset.cappos==="${position}" ? markup : "";};`)
      .replace("<h1>", '<h1 style="position:absolute;left:8px;right:8px;bottom:2px;height:68px;margin:0;background:#4553aa">')
      .replace("<article>", '<article style="position:absolute;top:66px;left:18px">');
    const story = (position: "top" | "auto") => measuredHeader.replace('captions: {"style":"none"}',
      `captions: {"style":"subtitle","position":"${position}"}`) + measuredScene;
    f.write("story.md", story("top"));
    f.write("page.html", positioningPage("bottom"));
    const wrong = f.run("build", "--source", "story.md", "--details", "--out", "wrong.mp4");
    assert.equal(wrong.status, 2, wrong.stderr + wrong.stdout);
    assert.equal(JSON.parse(wrong.stdout).focus[0].reason, "target-missing");
    assert.doesNotMatch(wrong.stderr, /page\.screenshot/);
    f.write("page.html", positioningPage("top"));
    for (const position of ["top", "auto"] as const) {
      f.write("story.md", story(position));
      const result = f.run("build", "--source", "story.md", "--details", "--out", position + ".mp4");
      assert.equal(result.status, 0, result.stderr + result.stdout);
      assert.equal(JSON.parse(result.stdout).verified, 1);
      const report = JSON.parse(readFileSync(join(f.root, position + ".report.json"), "utf8"));
      assert.equal(report.measuredFocus[0].status, "resolved");
      if (position === "auto") assert.deepEqual(report.captionPlaces, [{ scene: "example", position: "top" }]);
    }
  } finally { f.close(); }
});

test("export evidence distinguishes a lost hold from movement between sampled frames", () => {
  const f = fixture();
  try {
    f.write("story.md", measuredHeader + measuredScene.replace("speechAt: 2.01", "speechAt: 0"));
    const variants = [
      ['article.innerHTML=briefly ? "" : markup;', "target-missing"],
      ['if(!article.firstChild) article.innerHTML=markup; article.style.transform=briefly ? "translateX(5px)" : "";', "hold-moved"],
    ];
    for (const [statement, reason] of variants) {
      f.write("page.html", authoredPage('window.renderAt=(t)=>{const briefly=t>=.12&&t<.16;'
        + statement + '};'));
      const result = f.run("build", "--source", "story.md", "--details", "--out", "observed.mp4");
      assert.equal(result.status, 2, result.stderr + result.stdout);
      assert.equal(JSON.parse(result.stdout).status,"blocked");
      const report = JSON.parse(result.stdout).details;
      assert.equal(report.measuredFocus[0].status, "resolved");
      assert.ok(!report.measuredFocus[0].checkedFrames.includes(3));
      assert.deepEqual(report.beats[0].observation.reasons, [reason]);
      const sampled = report.scenes[0].frameObservations[0];
      if (reason === "target-missing") {
        assert.deepEqual(sampled.holdFailures, [{frame: 3, reason}]);
        assert.equal(sampled.holdMoved, undefined);
      } else {
        assert.equal(sampled.holdMoved, true);
        assert.equal(sampled.holdFailures, undefined);
      }
    }
  } finally { f.close(); }
});

test("measured frames re-resolve relative overlays and keep previews usable before export", () => {
  const f = fixture();
  try {
    execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=220:duration=6",
      join(f.root, "music.wav")]);
    f.write("story.md", measuredHeader + 'music: {"file":"music.wav","bpm":60}\n'
      + measuredScene.replace("speechAt: 2.01", 'speechAt: 0.02\n'
      + 'overlay: {"titles":[{"at":"b2+0.5","text":"Anchor","hold":2.4}]}')
      .replace("@moment show\n", "The very first statement.\n\n@moment show\n")
      .replace("Anchor.\n", "The second statement has time.\n"));
    f.write("page.html", authoredPage('article.innerHTML=markup;window.renderAt=(t)=>{'
      + 'const start=window.__stage.scene.overlay.titles[0].at;'
      + 'document.body.style.background=t>=start ? "#00ff00" : "#ff0000";'
      + 'const beats=window.__stage.scene.musicBeats ?? [0,.5];'
      + 'document.querySelector("#music-clock").style.background=t>=beats[1] ? "#00ff00" : "#ff0000";};')
      .replace("<body>", '<body style="margin:0">')
      .replace("<article></article>", '<article></article><aside data-kinetic="beat" data-at="0">one two</aside>'
        + '<div id="music-clock" style="position:absolute;left:40px;top:8px;width:20px;height:20px"></div>'));
    const pixel = (file: string, time?: string, x = 120) => {
      const rgb = execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", ...(time ? ["-ss", time] : []),
        "-i", join(f.root, file), "-vframes", "1", "-vf", `crop=4:4:${x}:8,format=rgb24`, "-f", "rawvideo", "pipe:1"]);
      assert.equal(rgb.length, 48);
      assert.ok(Math.abs(rgb[1]! - rgb[0]!) > 20, `missing colour signal at ${x} in ${file}: ${[...rgb.subarray(0, 3)]}`);
      return rgb[1]! > rgb[0]! ? "green" : "red";
    };
    const preview = (out: string, at: string, reference?: string) => {
      const result = f.run("frames", "--source", "story.md", "--scene", "example", "--at", at, "--out", out,
        ...(reference ? ["--timing-from", reference] : []));
      assert.equal(result.status, 0, result.stderr + result.stdout);
      return JSON.parse(result.stdout).frames[0];
    };
    const estimated = preview("estimated.png", "2.8s");
    assert.equal(estimated.timing, "estimated");
    assert.equal(estimated.estimated, true);
    assert.equal(estimated.focus.focus.expression, "return value");
    assert.equal(pixel("estimated.png"), "green");
    const missing = f.run("frames", "--source", "story.md", "--scene", "example", "--out", "missing.png", "--timing-from");
    assert.equal(missing.status, 2, missing.stderr + missing.stdout);
    assert.match(missing.stderr, /--timing-from requires/);
    assert.equal(existsSync(join(f.root, "missing.png")), false);
    const build = f.run("build", "--source", "story.md", "--details", "--voice-json", '{"engine":"stub","cps":10}', "--out", "exact.mp4");
    assert.equal(build.status, 0, build.stderr + build.stdout);
    const receipt = JSON.parse(readFileSync(join(f.root, "exact.report.json"), "utf8"));
    assert.ok(Math.abs(receipt.beats[1].localStart - 2.52) < .001);
    assert.equal(receipt.tempo.bpm, 60);

    const before = preview("before.png", "2.8s", "exact.mp4");
    const after = preview("after.png", "3.04s", "exact.mp4");
    assert.equal(before.timing, "measured");
    assert.equal(before.estimated, false);
    assert.equal(after.frame, 76);
    assert.equal(before.imageSource, "export");
    assert.equal(before.focus, undefined);
    const observed = receipt.scenes[0].frameObservations.find((row: { beat: number }) => row.beat === 1);
    const sample = preview("sample.png", (observed.frame / 25) + "s", "exact.mp4");
    assert.equal(sample.focus.focus.expression, "return value");
    assert.equal(pixel("before.png"), "red");
    assert.equal(pixel("exact.mp4", "2.8"), "red");
    assert.equal(pixel("after.png"), "green");
    assert.equal(pixel("exact.mp4", "3.04"), "green");

    preview("beat-estimate.png", "0.72s");
    preview("beat-exact.png", "0.72s", "exact.mp4");
    assert.equal(pixel("beat-estimate.png", undefined, 44), "green");
    assert.equal(pixel("beat-exact.png", undefined, 44), "red");
    assert.equal(pixel("exact.mp4", "0.72", 44), "red");
  } finally { f.close(); }
});

test("a percentage spotlight uses the length of an unvoiced take", () => {
  const f = fixture();
  try {
    execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=blue:s=320x180:d=8:r=25",
      "-vf", "drawbox=x=192:y=18:w=110:h=144:color=red:t=fill", "-c:v", "libx264", join(f.root, "clip.mp4")]);
    f.write("story.md", measuredHeader + '\n## example · video\nfile: clip.mp4\nfade: none\n'
      + 'spotlight: {"at":"50%","until":"75%","area":[0.68,0.28,0.20,0.44],"scale":2,"dim":0,"ring":false}\n');
    const channel = (file: string, time?: string) => {
      const rgb = execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", ...(time ? ["-ss", time] : []),
        "-i", join(f.root, file), "-vframes", "1", "-vf", "crop=4:4:84:88,format=rgb24", "-f", "rawvideo", "pipe:1"]);
      assert.equal(rgb.length, 48);
      return rgb[0]! > rgb[2]! ? "red" : "blue";
    };
    for (const [name, at] of [["early", "1.2"], ["late", "5.2"]]) {
      const preview = f.run("frames", "--source", "story.md", "--scene", "example", "--at", at + "s", "--out", name + ".png");
      assert.equal(preview.status, 0, preview.stderr + preview.stdout);
      const { timing, estimated } = JSON.parse(preview.stdout).frames[0];
      assert.deepEqual({ timing, estimated }, { timing: "silent", estimated: false });
    }
    assert.equal(channel("early.png"), "blue");
    assert.equal(channel("late.png"), "red");
    const built = f.run("build", "--source", "story.md", "--details", "--out", "clip-tour.mp4");
    assert.equal(built.status, 0, built.stderr + built.stdout);
    const report = JSON.parse(readFileSync(join(f.root, "clip-tour.report.json"), "utf8"));
    assert.equal(report.scenes[0].spotlights[0].at, 4);
    assert.equal(channel("clip-tour.mp4", "1.2"), "blue");
    assert.equal(channel("clip-tour.mp4", "5.2"), "red");
  } finally { f.close(); }
});

test("a measured single-scene preview keeps the full build's part margin and transition fade", () => {
  const f = fixture();
  try {
    f.write("story.md", measuredHeader.replace('"width":320,"height":180', '"width":180,"height":320')
      + 'format: vertical\nzone: platform\nprogress: {"parts":true,"label":"zone"}\n'
      + '\n## example · page\npage: page.html\nduration: 1.2\nfade: {"in":0,"out":0.5}\n'
      + '\n## next · page\npage: page.html\npart: Next\nduration: 1.2\ntransition: cut\n');
    f.write("page.html", '<body style="margin:0"><script>window.renderAt=()=>{'
      + 'const scene=window.__stage.scene;document.body.style.background='
      + 'scene.safe.bottom>81&&scene.effects.fade.out===0 ? "#0f0" : "#f00";};</script>');
    const built = f.run("build", "--source", "story.md", "--details", "--out", "parts.mp4");
    assert.equal(built.status, 0, built.stderr + built.stdout);
    const colour = (file: string, time?: string) => {
      const rgb = execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", ...(time ? ["-ss", time] : []),
        "-i", join(f.root, file), "-vframes", "1", "-vf", "crop=4:4:8:8,format=rgb24", "-f", "rawvideo", "pipe:1"]);
      assert.equal(rgb.length, 48);
      return rgb[1]! > rgb[0]! ? "green" : "red";
    };
    const selected = ["frames", "--source", "story.md", "--scene", "example", "--at", "0.6s"];
    const estimated = f.run(...selected, "--out", "standalone.png");
    const measured = f.run(...selected, "--out", "selected.png", "--timing-from", "parts.mp4");
    assert.equal(estimated.status, 0, estimated.stderr + estimated.stdout);
    assert.equal(measured.status, 0, measured.stderr + measured.stdout);
    assert.equal(colour("standalone.png"), "red");
    assert.equal(colour("selected.png"), "green");
    assert.equal(colour("parts.mp4", "0.6"), "green");
  } finally { f.close(); }
});

test("measured video preview reads the retimed scene in the export at the exact frame rate", () => {
  const f = fixture();
  try {
    execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=red:s=320x180:d=1:r=12",
      "-f", "lavfi", "-i", "color=c=blue:s=320x180:d=2:r=12",
      "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-c:v", "libx264", join(f.root, "clip.mp4")]);
    f.write("story.md", measuredHeader.replace('"fps":25', '"fps":12')
      + '\n## example · video\nfile: clip.mp4\nfade: {"in":0.5,"out":0}\n'
      + 'speed: [{"at":0.5,"hold":2}]\n'
      + 'overlay: {"titles":[{"at":0.082,"text":"First active frame","hold":2.5}]}\n');
    const built = f.run("build", "--source", "story.md", "--details", "--out", "retimed.mp4");
    assert.equal(built.status, 0, built.stderr + built.stdout);
    const preview = (out: string, at: string, measured?: boolean) => {
      const result = f.run("frames", "--source", "story.md", "--scene", "example", "--at", at, "--out", out,
        ...(measured ? ["--timing-from", "retimed.mp4"] : []));
      assert.equal(result.status, 0, result.stderr + result.stdout);
      return JSON.parse(result.stdout).frames[0];
    };
    const pixel = (file: string) => {
      const rgb = execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", "-i", join(f.root, file),
        "-frames:v", "1", "-vf", "crop=4:4:8:8,format=rgb24", "-f", "rawvideo", "pipe:1"]);
      assert.equal(rgb.length, 48);
      return [...rgb.subarray(0, 3)];
    };
    preview("raw.png", "1.5s");
    assert.equal(preview("retimed.png", "1.5s", true).imageSource, "export");
    assert.ok(pixel("raw.png")[2]! > 200);
    assert.ok(pixel("retimed.png")[0]! > 200);
    assert.equal(preview("start.png", "0s", true).frame, 0);
    assert.ok(pixel("start.png").every(channel => channel < 10));

    assert.equal(preview("frame-one.png", "0.083333333s", true).frame, 1);
    const raw = (file: string, filter: string) => execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", "-i", file,
      "-vf", filter + ",format=rgb24", "-frames:v", "1", "-f", "rawvideo", "pipe:1"]);
    assert.deepEqual(raw(join(f.root, "frame-one.png"), "null"), raw(join(f.root, "retimed.mp4"), "select=eq(n\\,1)"));
  } finally { f.close(); }
});

test("the verified preview uses the already faded portrait crop from a landscape page", () => {
  const f = fixture();
  try {
    f.write("story.md", measuredHeader.replace('"fps":25', '"fps":12')
      + '\n## example · page\npage: page.html\nduration: 0.6\nfade: {"in":0.3,"out":0}\n');
    f.write("page.html", '<body style="margin:0;background:#f00"><section style="padding:8px">Material</section></body>');
    const built = f.run("build", "--source", "story.md", "--details", "--format", "vertical", "--out", "portrait.mp4");
    assert.equal(built.status, 0, built.stderr + built.stdout);
    const receipt = JSON.parse(readFileSync(join(f.root, "portrait.report.json"), "utf8"));
    assert.deepEqual(receipt.reframe.from, { width: 320, height: 180 });
    for (const [file, at] of [["first.png", "0s"], ["later.png", "0.5s"]]) {
      const result = f.run("frames", "--source", "story.md", "--scene", "example", "--at", at,
        "--timing-from", "portrait.mp4", "--out", file);
      assert.equal(result.status, 0, result.stderr + result.stdout);
      assert.equal(JSON.parse(result.stdout).frames[0].imageSource, "export");
    }
    const pixel = (file: string) => execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", "-i", join(f.root, file),
      "-vf", "crop=4:4:540:800,format=rgb24", "-frames:v", "1", "-f", "rawvideo", "pipe:1"]);
    assert.ok(pixel("first.png")[0]! < 10);
    assert.ok(pixel("later.png")[0]! > 200);
  } finally { f.close(); }
});

test("measured frames include the final transition and film-wide progress regardless of segment cache", () => {
  const f = fixture();
  try {
    f.write("story.md", measuredHeader + 'progress: {"position":"bottom"}\n'
      + '\n## first · page\npage: first.html\nduration: 1.2\nfade: none\n'
      + '\n## second · page\npage: second.html\nduration: 1.2\nfade: none\ntransition: dip 0.8 white\n');
    f.write("first.html", '<body style="margin:0;background:#f00"></body>');
    f.write("second.html", '<body style="margin:0;background:#00f"></body>');
    const built = f.run("build", "--source", "story.md", "--details", "--out", "composed.mp4");
    assert.equal(built.status, 0, built.stderr + built.stdout);
    const report = JSON.parse(readFileSync(join(f.root, "composed.report.json"), "utf8"));
    assert.equal(report.scenes[1].start, 0.4);
    assert.equal(report.transitions[0].duration, 0.8);
    const segment = report.segments[1].seg;
    assert.ok(segment.startsWith(f.home + "/"));
    const readFrame = (file: string, index = 0) => execFileSync(ffmpeg, ["-nostdin", "-loglevel", "error", "-i", file,
      "-vf", `select=eq(n\\,${index}),format=rgb24`, "-frames:v", "1", "-f", "rawvideo", "pipe:1"]);
    const final = join(f.root, "composed.mp4");
    const transitionFrame = readFrame(final, 20);
    const nextSegmentFrame = readFrame(segment, 10);
    const body = (rgb: Buffer) => rgb.subarray((90 * 320 + 160) * 3, (90 * 320 + 161) * 3);
    const footer = (rgb: Buffer) => rgb.subarray(178 * 320 * 3, 179 * 320 * 3);
    assert.ok(body(transitionFrame).every(channel => channel > 210), "middle of the transition dips to white");
    assert.ok(body(nextSegmentFrame)[0]! < 10, "raw segment alone is blue");
    const filmAfterTransition = readFrame(final, 35);
    const segmentAfterTransition = readFrame(segment, 25);
    assert.deepEqual(body(filmAfterTransition), body(segmentAfterTransition));
    assert.notDeepEqual(footer(filmAfterTransition), footer(segmentAfterTransition), "progress is painted after scene assembly");

    const preview = (out: string, at: string, image: Buffer, frame: number) => {
      const result = f.run("frames", "--source", "story.md", "--scene", "second", "--at", at,
        "--timing-from", "composed.mp4", "--out", out);
      assert.equal(result.status, 0, result.stderr + result.stdout);
      const observation = JSON.parse(result.stdout).frames[0];
      assert.equal(observation.frame, frame);
      assert.equal(observation.imageSource, "export");
      assert.deepEqual(readFrame(join(f.root, out)), image);
    };
    preview("transition.png", "0.4s", transitionFrame, 10);
    preview("progress.png", "1s", filmAfterTransition, 25);
    rmSync(segment);
    preview("no-cache.png", "0.4s", transitionFrame, 10);
  } finally { f.close(); }
});
