import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
if (!pkg || typeof pkg.version !== 'string' || !pkg.version.trim()) {
  throw new Error('package.json 缺少有效的 version 字段');
}
export const VERSION = `v${pkg.version.trim().replace(/^v/i, '')}`;
export const IS_PRERELEASE = VERSION.includes('-');

export const PLOT_ORDER = 1300;
export const UPDATE_ORDER = 101200;

export function worldbookFilename(version = VERSION) {
  return `命定事件助手世界书${String(version ?? '').trim()}.json`;
}

export function createWorldbookEntry({ uid, comment, order, content }) {
  return {
    uid,
    displayIndex: uid,
    comment,
    disable: false,
    constant: true,
    selective: false,
    key: [],
    selectiveLogic: 0,
    keysecondary: [],
    scanDepth: null,
    vectorized: false,
    position: 4,
    role: 0,
    depth: 1,
    order,
    content,
    useProbability: true,
    probability: 100,
    excludeRecursion: false,
    preventRecursion: true,
    delayUntilRecursion: false,
    sticky: null,
    cooldown: null,
    delay: null,
    addMemo: true,
    matchPersonaDescription: false,
    matchCharacterDescription: false,
    matchCharacterPersonality: false,
    matchCharacterDepthPrompt: false,
    matchScenario: false,
    matchCreatorNotes: false,
    group: '',
    groupOverride: false,
    groupWeight: 100,
    caseSensitive: null,
    matchWholeWords: null,
    useGroupScoring: null,
    automationId: '',
    ignoreBudget: true,
    outletName: '',
    triggers: [],
    characterFilter: { isExclude: false, names: [], tags: [] },
  };
}

/** 按数字前缀顺序拼装 worldbook/ 分片源码（统一 LF）。 */
export function assembleWorldbookSource(worldbookDir = path.join(__dirname, 'worldbook')) {
  if (!fs.existsSync(worldbookDir)) {
    throw new Error(`未找到世界书源码目录：${worldbookDir}`);
  }
  const files = fs
    .readdirSync(worldbookDir)
    .filter((name) => /^\d{2}-.+\.(?:ejs|js)$/i.test(name))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (!files.length) {
    throw new Error(`世界书源码目录为空：${worldbookDir}`);
  }
  return files
    .map((name) => {
      const raw = fs.readFileSync(path.join(worldbookDir, name), 'utf8').replace(/\r\n?/g, '\n');
      return raw.endsWith('\n') ? raw : `${raw}\n`;
    })
    .join('');
}

/** 从单源 EJS 派生双条目标准 SillyTavern 世界书 JSON（剧情引导 1300 + 变量更新 101200）。 */
export function buildWorldbookJson(ejsSource, version = VERSION) {
  const normalized = String(ejsSource ?? '').replace(/\r\n?/g, '\n');
  const roleConstRe = /const\s+_evRole\s*=\s*['"]all['"]\s*;/;
  const roleMetaRe = /\/\/\s*@ev-role\s+all\b/;
  if (!roleConstRe.test(normalized) || !roleMetaRe.test(normalized)) {
    throw new Error("世界书源码缺少角色声明（`// @ev-role all` 与 `const _evRole = 'all';`）");
  }

  const ver = String(version ?? '').trim();
  const verMetaMatch = normalized.match(/\/\/\s*@ev-version\s+([^\s\r\n]+)/i);
  if (!verMetaMatch) {
    throw new Error('世界书源码缺少版本声明（`// @ev-version vX.Y.Z` 或 `vX.Y.Z-test.N`）');
  }
  const srcVer = verMetaMatch[1].replace(/^v/i, '');
  const targetVer = ver.replace(/^v/i, '');
  if (srcVer !== targetVer) {
    throw new Error(`世界书源码 @ev-version（v${srcVer}）与 package.json（v${targetVer}）不一致`);
  }

  const deriveRole = (role) => {
    const out = normalized
      .replace(roleMetaRe, `// @ev-role ${role}`)
      .replace(roleConstRe, `const _evRole = '${role}';`);
    if (out === normalized || !out.includes(`// @ev-role ${role}`) || !out.includes(`const _evRole = '${role}';`)) {
      throw new Error(`派生世界书角色失败：${role}`);
    }
    return out;
  };

  return {
    entries: {
      '0': createWorldbookEntry({
        uid: 0,
        comment: `[mvu_plot]事件助手-剧情引导${ver}`,
        order: PLOT_ORDER,
        content: deriveRole('plot'),
      }),
      '1': createWorldbookEntry({
        uid: 1,
        comment: `[mvu_plot]事件助手-变量更新${ver}`,
        order: UPDATE_ORDER,
        content: deriveRole('update'),
      }),
    },
  };
}

export function buildAll(rootDir = __dirname) {
  const wbSource = assembleWorldbookSource(path.join(rootDir, 'worldbook'));
  const wbJson = buildWorldbookJson(wbSource, VERSION);
  const outName = worldbookFilename(VERSION);
  const outPath = path.join(rootDir, outName);

  // 清理根目录旧版世界书导出产物
  for (const ent of fs.readdirSync(rootDir, { withFileTypes: true })) {
    if (ent.isFile() && /^命定事件助手世界书.*\.json$/.test(ent.name) && ent.name !== outName) {
      fs.unlinkSync(path.join(rootDir, ent.name));
    }
  }

  fs.writeFileSync(outPath, `${JSON.stringify(wbJson, null, 2)}\n`, 'utf8');
  return { outName, outPath, wbJson };
}

const isDirectRun = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isDirectRun) {
  const { outName } = buildAll(__dirname);
  console.log(`[build] 已生成 ${outName}（plot=${PLOT_ORDER}, update=${UPDATE_ORDER}）`);
}
