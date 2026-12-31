# 《事件助手》（`event-assistant`）

面向《命定之诗》的具体地标动态与因果演进轻量世界书扩展。

## 项目定位

与《任务助手》《群像助手》构成互补的生态三件套（三件套双向对齐号段：`事件 1300/101200` → `群像 1400/101300` → `任务 1600/101500` → 原卡事件链 `114514+`）：
- **《任务助手》**：追踪面向主角的委托、羁绊与强叙事剧情线；
- **《群像助手》**：追踪具名 NPC 个体的私人生活、小目标与温和社交；
- **《事件助手》**：追踪**具体地标与局部事态脉络**——在主角离开地标当轮 100% 纯伏笔捕获未深究的环境端倪或 `<user>` 留下的遗留后果与局部影响（严守知情边界），让事态按时间与因果在后台自然演化（`潜伏 → 显化 → 余波`），重返同地标以客观环境自然显现，结案或超期翻篇后压缩沉淀 1 句 `旧事`（上限 100 条、平时 `0 Token`，日后被口语问起时按流逝时间自然淡化知情面）。

## 当前版本与导入

- **当前版本**：`v0.1.0-test.4`（Stage 0 驻留防遗忘轻扫与隐藏楼层免疫版）
- **世界书导入产物**：[命定事件助手世界书v0.1.0-test.4.json](命定事件助手世界书v0.1.0-test.4.json)（双 `[mvu_plot]` 条目：剧情引导 `order: 1300`、变量更新 `order: 101200`）

## 本地构建与校验

```bash
npm install
npm run check
```

`npm run check` 会依次执行：
1. `npm run build`：拼装 `worldbook/*` 分片源码并导出双 `[mvu_plot]` 世界书 JSON（自动清理旧版导出产物）；
2. `npm run lint`：执行全仓 LF 换行、三处版本号同源、世界书产物同步、槽位红线、零具象举例与前台去任务化校验；
3. `npm test`：运行 `tests/*.test.mjs` 全量 Node 单元测试。

## 核心文档索引

- **唯一设计真源**：[docs/stage0-spec.md](docs/stage0-spec.md)
- **开发红线与约束**：[AGENTS.md](AGENTS.md)
- **更新日志与发版模版**：[CHANGELOG.md](CHANGELOG.md)、[docs/changelog-template.md](docs/changelog-template.md)
- **提示词语体与古风清理规范**：[docs/archaic-wording-cleanup.md](docs/archaic-wording-cleanup.md)
- **后续排期与防回潮备忘**：[docs/iteration-backlog.md](docs/iteration-backlog.md)
