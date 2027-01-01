import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ejs from 'ejs';
import {
  PLOT_ORDER,
  UPDATE_ORDER,
  VERSION,
  assembleWorldbookSource,
  buildWorldbookJson,
  worldbookFilename,
} from '../build.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const IGNORE_DIRS = new Set(['.git', 'node_modules', 'dist', 'coverage']);
const TEXT_EXTS = new Set([
  '.js', '.mjs', '.ejs', '.json', '.md', '.txt', '.yml', '.yaml',
  '.css', '.html', '.gitattributes', '.gitignore', 'LICENSE',
]);

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walk(full, out);
    } else {
      const ext = path.extname(ent.name).toLowerCase();
      if (TEXT_EXTS.has(ext) || TEXT_EXTS.has(ent.name)) out.push(full);
    }
  }
  return out;
}

const errors = [];

// 1. 全仓库 LF 换行校验
for (const file of walk(ROOT)) {
  const buf = fs.readFileSync(file);
  if (buf.includes(0x0d)) {
    errors.push(`发现 CRLF 换行：${path.relative(ROOT, file)}`);
  }
}

// 2. 版本号三处同源校验（package.json / package-lock.json / worldbook/00-header.ejs）
if (!/^v\d+\.\d+\.\d+(?:-(?:test|dev)\.\d+)?$/.test(VERSION)) {
  errors.push(`版本号格式不符合 SemVer（vX.Y.Z 或 vX.Y.Z-test.N）：${VERSION}`);
}
const rawVer = VERSION.replace(/^v/i, '');
const lockPath = path.join(ROOT, 'package-lock.json');
if (!fs.existsSync(lockPath)) {
  errors.push('缺少 package-lock.json，无法校验锁文件版本号同步');
} else {
  try {
    const lockJson = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    if (lockJson.version !== rawVer || lockJson?.packages?.['']?.version !== rawVer) {
      errors.push(`package-lock.json 版本（${lockJson.version}）与 package.json（${rawVer}）不一致`);
    }
  } catch (err) {
    errors.push(`package-lock.json 解析失败：${err.message}`);
  }
}
const headerPath = path.join(ROOT, 'worldbook', '00-header.ejs');
if (!fs.existsSync(headerPath)) {
  errors.push('缺少 worldbook/00-header.ejs');
} else {
  const headerText = fs.readFileSync(headerPath, 'utf8');
  const m = headerText.match(/\/\/\s*@ev-version\s+(v[^\s]+)/);
  if (!m || m[1] !== VERSION) {
    errors.push(`worldbook/00-header.ejs 的 @ev-version（${m ? m[1] : '缺失'}）与 package.json（${VERSION}）不一致`);
  }
}

// 3. 世界书产物同步、单一残留与槽位红线校验
const wbOutName = worldbookFilename(VERSION);
for (const ent of fs.readdirSync(ROOT, { withFileTypes: true })) {
  if (ent.isFile() && /^命定事件助手世界书.*\.json$/.test(ent.name) && ent.name !== wbOutName) {
    errors.push(`根目录残留旧版本导出（应仅保留 ${wbOutName}）：${ent.name}`);
  }
}

const wbOutPath = path.join(ROOT, wbOutName);
if (!fs.existsSync(wbOutPath)) {
  errors.push(`缺少世界书导出产物：${wbOutName}（请先运行 npm run build）`);
} else {
  const expected = `${JSON.stringify(buildWorldbookJson(assembleWorldbookSource(), VERSION), null, 2)}\n`;
  const actual = fs.readFileSync(wbOutPath, 'utf8');
  if (actual !== expected) {
    errors.push(`世界书导出产物 ${wbOutName} 与 worldbook/* 源码不同步，请重新运行 npm run build`);
  }
  let parsed = null;
  try {
    parsed = JSON.parse(actual);
  } catch (err) {
    errors.push(`世界书导出产物 ${wbOutName} 不是合法 JSON：${err.message}`);
  }
  const e0 = parsed?.entries?.['0'];
  const e1 = parsed?.entries?.['1'];
  if (parsed && (!e0 || !e1)) {
    errors.push('导出世界书缺少双条目 entries["0"] / entries["1"]');
  } else if (parsed) {
    for (const [label, entry, expectOrder] of [
      ['剧情引导', e0, PLOT_ORDER],
      ['变量更新', e1, UPDATE_ORDER],
    ]) {
      if (
        entry.position !== 4
        || entry.role !== 0
        || entry.depth !== 1
        || entry.constant !== true
        || entry.ignoreBudget !== true
      ) {
        errors.push(`${label} 条目槽位配置不符合 position=4/role=0/depth=1/constant=true/ignoreBudget=true`);
      }
      if (entry.order !== expectOrder) {
        errors.push(`${label} 条目 order 应为 ${expectOrder}，实际为 ${entry.order}`);
      }
      if (!String(entry.comment || '').startsWith('[mvu_plot]')) {
        errors.push(`${label} 条目 comment 必须以 [mvu_plot] 开头`);
      }
      try {
        ejs.compile(String(entry.content || ''));
      } catch (err) {
        errors.push(`${label} 条目 EJS 编译失败：${err.message}`);
      }
    }
  }
}

// 4. 模板撰写铁律校验（零具象举例、前台去任务化、无加粗、无后行断言正则）
const forbiddenTemplateExamples = [
  '赤叶林带', '红叶镇', '红丘省', '冷杉', '车辙', '北岔',
  '偷东西', '顺手牵羊', '砸店', '失火', '封城', '喝茶',
];
for (const tplFile of ['30-tpl-plot.ejs', '40-tpl-update.ejs']) {
  const tplPath = path.join(ROOT, 'worldbook', tplFile);
  if (!fs.existsSync(tplPath)) {
    errors.push(`缺少模板文件：worldbook/${tplFile}`);
    continue;
  }
  const tplText = fs.readFileSync(tplPath, 'utf8');
  for (const word of forbiddenTemplateExamples) {
    if (tplText.includes(word)) {
      errors.push(`模板 ${tplFile} 违反零具象举例铁律，出现词：${word}`);
    }
  }
}

const plotTplPath = path.join(ROOT, 'worldbook', '30-tpl-plot.ejs');
if (fs.existsSync(plotTplPath)) {
  const plotText = fs.readFileSync(plotTplPath, 'utf8');
  if (plotText.includes('**')) {
    errors.push('worldbook/30-tpl-plot.ejs 剧情引导条应保持零加粗');
  }
  for (const leakWord of ['潜伏', '显化', '萌芽', '发展', '余波', '阶段', '节拍', '节奏', '治安', '商贸', '民生', '日常', '势力', '异象']) {
    if (plotText.includes(leakWord)) {
      errors.push(`worldbook/30-tpl-plot.ejs 前台模板禁止暴露状态、类别或节奏词：${leakWord}`);
    }
  }
}

const updateTplPath = path.join(ROOT, 'worldbook', '40-tpl-update.ejs');
if (fs.existsSync(updateTplPath)) {
  const updateText = fs.readFileSync(updateTplPath, 'utf8');
  for (const legacyWord of ['旧事', '潜伏', '显化', '节拍', '脉络', '民生', '/态`', "'态':", "'类':"]) {
    if (updateText.includes(legacyWord)) {
      errors.push(`worldbook/40-tpl-update.ejs 后台模板禁止回潮旧 Schema 术语：${legacyWord}`);
    }
  }
}

const wbDir = path.join(ROOT, 'worldbook');
for (const name of fs.readdirSync(wbDir)) {
  if (!/\.(?:js|ejs)$/i.test(name)) continue;
  const content = fs.readFileSync(path.join(wbDir, name), 'utf8');
  if (/\(\?<[=!]/.test(content)) {
    errors.push(`worldbook/${name} 禁止使用后行断言正则（兼容旧版 WebView）`);
  }
}

if (errors.length) {
  console.error('[check-repo] 校验失败：');
  for (const msg of errors) console.error(`  - ${msg}`);
  process.exit(1);
}

console.log(`[check-repo] 全部校验通过（${VERSION}, plot=${PLOT_ORDER}, update=${UPDATE_ORDER}）`);
