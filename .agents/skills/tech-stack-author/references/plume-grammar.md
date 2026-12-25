# Plume `1.0.0-rc.219` Grammar Cheat Sheet (`tech-stack-collections`)

Strictly scoped to features verified as enabled in `docs/.vuepress/config.js` + `docs/.vuepress/client.js` with `vuepress-theme-plume@1.0.0-rc.219` and `vuepress-plugin-md-power@1.0.0-rc.219`.

## 1. Frontmatter

```yaml
---
title: Go Context 源码解析与取消传播机制   # 必填；正文禁止再写 # 一级标题
createTime: 2026/03/20 14:30:00           # 必填；严格 YYYY/MM/DD HH:mm:ss
permalink: /golang/k9m2p7qx/              # 必填；必须以 collection.linkPrefix 开头并以 / 结尾
tags:
  - golang
  - concurrency
---
```

- 首页 (`pageLayout: home`) 必须显式写 `title: ''`。
- 不要手写 `permalink` 或 `createTime`，一律由 `scaffold-note.mjs` 生成。

## 2. Containers (Enabled)

| Purpose | Syntax | Notes |
| --- | --- | --- |
| Hints | `::: tip` / `note` / `info` / `warning` / `caution` / `danger` / `important` / `details` | `danger` renders as `caution` style |
| Callouts | `> [!tip] 标题` / `> [!note]- 折叠` / `> [!warning]+ 展开` | Don't stack two back-to-back |
| Collapse | `::: collapse` with `- + 标题` / `- 标题` | For long stack traces / secondary code |
| Tabs | `::: tabs` with `@tab 标签` | Wrap with `::::` if nesting another container |
| Code tabs | `::: code-tabs` with `@tab 标签` + fenced code | Great for JDK7 vs JDK8 / sync vs async |
| Steps | `::: steps` with `1. 步骤标题` | Troubleshooting & call chains |
| File tree | `::: file-tree` with Markdown list | Supports `**bold**`, `++added++`, `--removed--` |
| Table wrapper | `::: table title="..." align="left" full-width` | Optional; plain Markdown tables work fine |
| Window box | `::: window title="示例" no-padding height="200px"` | **Replaces deprecated `::: demo-wrapper`** |
| Package cmd | `::: npm-to` | Auto npm/pnpm/yarn/bun tabs |
| Live demo | `:::: demo vue title="..."` ... `::::` | Use `::::` outside inner `:::` |
| Alignment | `::: center` / `right` / `left` | Images, captions, formulas |

## 3. Runnable REPLs (Critical Pitfall)

- ✅ **Enabled**: `::: go-repl`, `::: python-repl`, `::: rust-repl`, `::: kotlin-repl` (supports `editable title="..."`)
- ❌ **DO NOT USE**: `::: java-repl` — `repl.java: true` in `config.js` is silently ignored by `vuepress-plugin-md-power@1.0.0-rc.219`. Use standard `` ```java `` blocks or `::: code-tabs`.

## 4. Diagrams, Charts & Math

- Preferred diagrams: `` ```mermaid `` (`mermaid@12.3.0`) — quote labels containing `()` or `:`, e.g. `A["ThreadLocalMap (线性探测)"]`.
- Charts: `` ```echarts ``, `` ```chart `` (Chart.js), `` ```flowchart ``.
- Math (KaTeX): inline `$O(n \log n)$`, block `$$ ... $$` on standalone lines.

## 5. Inline Enhancements, Code Annotations & Components

- Highlights: `==默认==`, `==信息=={.info}`, `==核心=={.important}`, `==提示=={.tip}`, `==注意=={.warning}`, `==危险=={.caution}`
- Abbreviations & annotations: `*[CAS]: Compare-And-Swap`, `[+零拷贝]: ...`
- Spoiler / self-check: `!!答案!!`
- Shiki magic comments: `// [!code highlight]`, `// [!code ++]`, `// [!code --]`, `// [!code focus]`, `// [!code error]`, `// [!code warning]`, `// [!code word:kw]`
- Built-in Vue components: `<Badge>`, `<Icon>`, `<ImageCard>`, `<CardGrid>`, `<LinkCard>`, `<Card>`, `<CardMasonry>`, `<RepoCard>`
- Embeds: `<!-- @include: ./snippet.md -->`, `@[pdf](/x.pdf)`, `@[caniuse](feature)`, `@[bilibili](BV...)`, `@[youtube](id)`, `@[codepen](user/slash)`, `@[codeSandbox](id)`, `@[replit](user/repl)`, `@[jsfiddle](user/id)`, `@[audioReader](/a.mp3)`

## 6. Disabled / Forbidden Syntax

- `::: demo-wrapper` (deprecated → use `::: window`)
- `::: java-repl` (unsupported)
- `::: timeline`, `::: field`, `::: field-group`, `::: chat`, `::: code-tree`, `::: encrypt`, `::: qrcode`, `::: flex`
- `@[artPlayer]`, `@[acfun]`
- `<NpmBadge>`, `<NpmBadgeGroup>`, `<Swiper>`, `<CustomComponent>`
- Relative short-ID links like `](../vbtddbwp/)` (use absolute `/frontend/vbtddbwp/` or relative `.md` path)

## 7. Assets & Anti-Bloat Guardrails

- Asset path: `docs/.vuepress/public/<collection>/<topic-slug>/<file>.<ext>`, referenced as `/<collection>/<topic-slug>/<file>.<ext>`. Never leave dead image paths (`imageSize: "local"` fails silently).
- Budget per article: `==highlight==` <= 6–8 per 1,000 non-whitespace chars, 1–4 callouts, 0–2 REPLs, 1–3 diagrams.
- Prose: start with a 1-sentence positioning summary, add spaces between Chinese and English/numbers, avoid filler intros, keep paragraphs 3–5 lines.
