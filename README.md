# 题册 · QuizFolio

本地优先的刷题与复习应用，支持 Web PWA（离线可用）以及 Tauri 2 跨端客户端（Windows / macOS / Android）。

- **在线网页版（PWA）**：https://fyodorushakov.github.io/quizfolio/

## 主要特性

- **极简自适应界面**：参考 Flutter.dev 视觉体系，原生支持浅色 / 深色 / 跟随系统，桌面侧栏与移动端底部导航自适应。
- **长按 / 右键排除选项**：移动端长按（400ms）、桌面端长按 / 右键 / `Shift + 键位` 排除干扰项（灰显加删除线，切题保留，再次触发恢复）。
- **完整练习与复习体系**：学习首页、间隔重复复习计划、考纲覆盖、章节练习、高频考点、随机刷题、错题强化、收藏/标记、病例专项、大题背诵与限时模拟考试。
- **题库导入与自制**：兼容 `zhixu.custom.v1` JSON 题库与备份，内置文本制题解析校验与 AI 制题提示词模板，全部数据以 JSON 形式保存在本地。
- **多端交付**：Web PWA 离线缓存 + Tauri 2（Windows / macOS / Android）自动构建。

## 本地开发与构建

```bash
pnpm install
pnpm dev            # Web 开发预览
pnpm build          # 构建 Web + PWA（输出至 dist/）
pnpm tauri build    # 打包桌面客户端
```

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
