---
name: tech-stack-author
description: Author, scaffold, validate, and build-check technical notes for Yux Bao's VuePress + vuepress-theme-plume knowledge base (tech.yux-bao.icu / tech-stack-collections). Use whenever the user asks to write, draft, refactor, or validate an article/note for tech-stack-collections, tech.yux-bao.icu, Java/Golang/CS/Frontend/Algorithm notes, or Plume Markdown docs.
---

# Tech Stack Collections Authoring Skill

Write clean, technically accurate, Plume-native Markdown notes for `https://tech.yux-bao.icu` inside `/Users/baoyuxiang/Documents/MyBlog/tech-stack-collections` (override via `TECH_NOTES_REPO` if set).

## Mandatory Workflow

Follow these steps in order for every new or substantially rewritten note:

1. **Inspect collections & repo state first**
   ```sh
   REPO="${TECH_NOTES_REPO:-/Users/baoyuxiang/Documents/MyBlog/tech-stack-collections}"
   node "$REPO/scripts/authoring/cli/list-collections.mjs" --json
   git -C "$REPO" status --short
   ```
   (Shortcut inside repo: `pnpm run note:collections -- --json`.)
   - Verify the target collection is registered in `docs/.vuepress/collections.js` (`java`, `golang`, `cs`, `frontend`).
   - If the user targets an unregistered directory (`algorithm`, `learn-notes`), warn them explicitly that it has no sidebar (`algorithm` currently 404s in the navbar) and ask whether to register the collection first before writing.
   - Check `git status --short` so you never revert or mix unrelated dirty changes.

2. **Choose the right archetype**
   Pick one of the four templates in `scripts/authoring/templates/`:
   - `deep-dive`: 源码 / 底层原理深挖
   - `hands-on-repl`: 语言 / 框架入门实战（Go/Python/Rust/Kotlin 可配 REPL；Java/JS/CS 自动使用标准代码块）
   - `comparison-rfc`: 技术对比 / 架构选型
   - `troubleshooting`: 踩坑复盘 / 排查手册

3. **Scaffold with deterministic frontmatter**
   Never hand-craft `permalink` or `createTime`. Run:
   ```sh
   node "$REPO/scripts/authoring/cli/scaffold-note.mjs" \
     --collection <collection> \
     --subdir "<subdir>" \
     --filename "<filename>" \
     --title "<title>" \
     --archetype <deep-dive|hands-on-repl|comparison-rfc|troubleshooting> \
     --tags "<tag1,tag2>" \
     --json
   ```
   (Shortcut inside repo: `pnpm run note:new -- ...`.)
   This guarantees:
   - `permalink` starts with the collection's `linkPrefix` (`/java/`, `/golang/`, `/cs/`, `/frontend/`) and ends with `/` (required for Plume sidebars).
   - `permalink` is globally unique across `docs/**/*.md` (8-char lowercase alphanumeric ID matching Plume's convention, or validated `--slug`).
   - `createTime` matches local `YYYY/MM/DD HH:mm:ss`.
   - `hands-on-repl` never emits `::: java-repl` for Java notes.

4. **Draft tasteful, Plume-verified Markdown**
   Read `references/plume-grammar.md` if unsure about any syntax. Hard rules for `vuepress-theme-plume@1.0.0-rc.219`:
   - **NEVER use `::: java-repl`** (`repl.java: true` in `config.js` is ignored by `vuepress-plugin-md-power@1.0.0-rc.219`; only `go-repl`, `python-repl`, `rust-repl`, `kotlin-repl` exist).
   - **NEVER use `::: demo-wrapper`** (deprecated; use `::: window`).
   - **NEVER use disabled syntax**: `::: timeline`, `::: field`, `::: field-group`, `::: chat`, `::: code-tree`, `::: encrypt`, `::: qrcode`, `::: flex`, `@[artPlayer]`, `@[acfun]`, `<NpmBadge>`, `<Swiper>`, `<CustomComponent>`.
   - **Nesting rule**: Outer containers wrapping inner containers MUST use strictly more colons (`::::` outside `:::`).
   - **Headings**: Start body at `##` (never `# `, which conflicts with `docsTitlePlugin` and frontmatter `title`). Do not skip straight to `###`.
   - **Assets**: Store local images under `docs/.vuepress/public/<collection>/<slug>/` and reference via `/<collection>/<slug>/file.png`. Never reference a non-existent image; prefer Mermaid diagrams over placeholder images.
   - **Anti-bloat**: Keep `==highlight==` to <= 6–8 per 1,000 non-whitespace chars, 1–4 callouts (never stacked back-to-back), 0–2 REPLs, and 1–3 diagrams per article. Keep prose crisp and engineering-focused.

5. **Run deterministic validation (must pass with 0 errors)**
   ```sh
   node "$REPO/scripts/authoring/cli/validate-note.mjs" "<target-file>" --strict --json
   ```
   (Shortcut inside repo: `pnpm run note:check -- "<target-file>" --strict`.)
   Fix all reported `errors` (and address reasonable `warnings`) before building.

6. **Run real VuePress build verification**
   ```sh
   cd "$REPO" && pnpm run docs:build
   ```
   Confirm exit code 0 and zero new warnings referencing your file.

7. **Report to user without auto-committing**
   Return:
   - Created/updated file path & generated `permalink`
   - Validation summary (errors/warnings) & `docs:build` status
   - Local preview command (`pnpm run docs:preview` or `pnpm run docs:dev`)
   - Wait for user confirmation before committing or pushing.
