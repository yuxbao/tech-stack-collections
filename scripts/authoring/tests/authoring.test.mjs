import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_REPO_ROOT,
  listCollectionsSummary,
  stripJsComments,
} from '../core/config-reader.mjs';
import {
  formatLocalCreateTime,
  generatePermalink,
  parseFrontmatter,
} from '../core/frontmatter.mjs';
import { scaffoldNote } from '../core/scaffold.mjs';
import { validateNote, validateRepo } from '../core/validator.mjs';

function createFixtureRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tech-notes-test-'));
  fs.mkdirSync(path.join(root, 'docs/.vuepress/public/java'), { recursive: true });
  fs.mkdirSync(path.join(root, 'docs/java/Juc'), { recursive: true });
  fs.mkdirSync(path.join(root, 'docs/golang/Go基础'), { recursive: true });
  fs.mkdirSync(path.join(root, 'docs/cs/数据库'), { recursive: true });
  fs.mkdirSync(path.join(root, 'docs/algorithm'), { recursive: true });

  fs.writeFileSync(
    path.join(root, 'docs/.vuepress/collections.js'),
    `import { defineCollection, defineCollections } from "vuepress-theme-plume";
const zhJavaDoc = defineCollection({
  type: "doc",
  dir: "java",
  linkPrefix: "/java",
  title: "Java",
  sidebar: "auto",
});
const zhGolangDoc = defineCollection({
  type: "doc",
  dir: "golang",
  linkPrefix: "/golang",
  title: "Golang",
  sidebar: "auto",
});
const zhCSDoc = defineCollection({
  type: "doc",
  dir: "cs",
  linkPrefix: "/cs",
  title: "CS",
  sidebar: "auto",
});
// const zhBlog = defineCollection({ type: "post", dir: "blog", link: "/blog/", title: "Blog" });
export const zhCollections = defineCollections([zhJavaDoc, zhGolangDoc, zhCSDoc]);
`,
    'utf8',
  );

  fs.writeFileSync(
    path.join(root, 'docs/.vuepress/navbar.js'),
    `import { defineNavbarConfig } from "vuepress-theme-plume";
export const zhNavbar = defineNavbarConfig([
  { text: "首页", link: "/" },
  { text: "博客", link: "https://www.yux-bao.icu/blog/" },
  {
    text: "笔记",
    items: [
      { text: "Java", link: "/java/" },
      { text: "Golang", link: "/golang/" },
      { text: "算法", link: "/algorithm/" },
    ],
  },
]);
`,
    'utf8',
  );

  fs.writeFileSync(path.join(root, 'docs/.vuepress/public/java/ok.png'), 'png', 'utf8');
  fs.writeFileSync(
    path.join(root, 'docs/cs/数据库/README.md'),
    `---\ntitle: 数据库\ncreateTime: 2026/01/01 10:00:00\npermalink: /cs/\n---\n\n## 概述\n\n内容。\n`,
    'utf8',
  );
  fs.writeFileSync(
    path.join(root, 'docs/java/Juc/existing.md'),
    `---\ntitle: Existing\ncreateTime: 2026/01/01 10:00:00\npermalink: /java/abcd1234/\ntags:\n  - java\n---\n\n## 概述\n\n内容。\n`,
    'utf8',
  );

  return root;
}

function removeDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

test('stripJsComments preserves URLs inside strings and removes line/block comments', () => {
  const input = `
  // line comment
  const url = "https://www.yux-bao.icu/blog/"; /* block
  comment */ const other = 'http://example.com';
  const active = true; // trailing
  `;
  const out = stripJsComments(input);
  assert.match(out, /https:\/\/www\.yux-bao\.icu\/blog\//);
  assert.match(out, /http:\/\/example\.com/);
  assert.doesNotMatch(out, /line comment/);
  assert.doesNotMatch(out, /block/);
  assert.doesNotMatch(out, /trailing/);
});

test('listCollectionsSummary audits real repo accurately', () => {
  const summary = listCollectionsSummary(DEFAULT_REPO_ROOT);
  const dirs = summary.collections.map((c) => c.dir);
  assert.deepEqual(dirs, ['java', 'golang', 'cs', 'frontend']);

  const unregisteredDirs = summary.unregisteredNavbarItems.map((i) => i.dir).sort();
  assert.deepEqual(unregisteredDirs, ['algorithm', 'learn-notes']);

  const missingCsReadme = summary.anomalies.find(
    (a) => a.type === 'MISSING_ROOT_README' && a.collection === 'cs',
  );
  assert.ok(missingCsReadme, 'Expected missing docs/cs/README.md anomaly');
  assert.match(missingCsReadme.message, /docs\/cs\/数据库\/README\.md/);
});

test('parseFrontmatter, generatePermalink, and formatLocalCreateTime handle core formats', () => {
  const fm = parseFrontmatter(
    `---\ntitle: ''\npageLayout: home\ntags:\n  - go\n  - conc\npermalink: /golang/12345678/\n---\n\n## Hello\n`,
  );
  assert.equal(fm.hasFrontmatter, true);
  assert.equal(fm.data.title, '');
  assert.equal(fm.data.pageLayout, 'home');
  assert.deepEqual(fm.data.tags, ['go', 'conc']);

  const existing = new Set(['/java/taken123/']);
  const generated = generatePermalink('/java', existing);
  assert.match(generated, /^\/java\/[0-9a-z]{8}\/$/);
  assert.throws(() => generatePermalink('/java', existing, 'taken123'), /collision/i);
  assert.throws(() => generatePermalink('/java', existing, 'Bad_Slug!'), /Invalid --slug/);

  const ct = formatLocalCreateTime(new Date(2026, 11, 25, 9, 5, 3));
  assert.equal(ct, '2026/12/25 09:05:03');
});

test('scaffoldNote validates safety, generates valid files, and adapts hands-on-repl for java', () => {
  const root = createFixtureRepo();
  try {
    // Reject unregistered collection
    assert.throws(
      () =>
        scaffoldNote({
          repoRoot: root,
          collection: 'algorithm',
          filename: 'dp',
          title: 'DP',
          archetype: 'deep-dive',
        }),
      (err) => err.code === 'UNREGISTERED_COLLECTION' && err.exitCode === 2,
    );

    // Reject path traversal
    assert.throws(
      () =>
        scaffoldNote({
          repoRoot: root,
          collection: 'java',
          subdir: '../escape',
          filename: 'bad',
          title: 'Bad',
          archetype: 'deep-dive',
        }),
      (err) => err.code === 'INVALID_PATH',
    );

    // Reject cs/README.md collision with cs/数据库/README.md
    assert.throws(
      () =>
        scaffoldNote({
          repoRoot: root,
          collection: 'cs',
          filename: 'README.md',
          title: 'CS',
          archetype: 'deep-dive',
        }),
      (err) => err.code === 'PERMALINK_COLLISION',
    );

    // Adapt hands-on-repl for java: must NOT emit ::: java-repl
    const javaRes = scaffoldNote({
      repoRoot: root,
      collection: 'java',
      subdir: 'Juc',
      filename: 'locks-demo',
      title: 'Java Lock 入门',
      archetype: 'hands-on-repl',
      tags: ['java', 'juc'],
    });
    const javaContent = fs.readFileSync(javaRes.filePath, 'utf8');
    assert.match(javaRes.permalink, /^\/java\/[0-9a-z]{8}\/$/);
    assert.doesNotMatch(javaContent, /java-repl/);
    assert.doesNotMatch(javaContent, /go-repl/);
    assert.match(javaContent, /```java/);

    const javaReport = validateRepo(root, [javaRes.relativePath], { strict: true });
    assert.equal(javaReport.ok, true, JSON.stringify(javaReport, null, 2));

    // All 4 archetypes on golang pass --strict
    for (const archetype of ['deep-dive', 'hands-on-repl', 'comparison-rfc', 'troubleshooting']) {
      const res = scaffoldNote({
        repoRoot: root,
        collection: 'golang',
        subdir: 'Go基础',
        filename: `tpl-${archetype}`,
        title: `Test ${archetype}`,
        archetype,
        tags: ['golang'],
      });
      const rep = validateRepo(root, [res.relativePath], { strict: true });
      assert.equal(rep.ok, true, `Archetype ${archetype} failed strict validation: ${JSON.stringify(rep)}`);
    }
  } finally {
    removeDir(root);
  }
});

test('validateNote catches all ERROR and WARNING rules without fenced-code false positives', () => {
  const root = createFixtureRepo();
  try {
    const badPath = path.join(root, 'docs/java/Juc/bad.md');
    fs.writeFileSync(
      badPath,
      `---
title: Bad Note
createTime: 2026-01-01
permalink: /wrong/abcd1234/
---

# Body H1

### Skipped to H3

::: demo-wrapper title="Old"
text
:::

::: java-repl
\`\`\`java
System.out.println("nope");
\`\`\`
:::

::: timeline
x
:::

:::: demo title="Valid outer"
::: code-tabs
@tab A
\`\`\`java
// ok
\`\`\`
:::
::::

::: demo title="Bad nesting"
::: code-tabs
@tab B
\`\`\`java
// bad
\`\`\`
:::
:::

::: tip
hint 1
:::

::: warning
hint 2
:::

![missing](/java/missing.png)
![ok](/java/ok.png)
<ImageCard image="/java/missing-card.png" />
[fragile](../abcd1234/)

\`\`\`
bare fence
\`\`\`

\`\`\`markdown
Inside code block, never trigger:
::: java-repl
::: demo-wrapper
![nope](/java/does-not-exist.png)
::: timeline
\`\`\`

${Array.from({ length: 12 }, (_, idx) => `这里是一段包含 ==高亮${idx}== 的测试正文内容用来检查高亮密度是否过高。`).join('\n\n')}

::: go-repl
\`\`\`go
package main
\`\`\`
:::
::: go-repl
\`\`\`go
package main
\`\`\`
:::
::: go-repl
\`\`\`go
package main
\`\`\`
:::

::: info
unclosed container
`,
      'utf8',
    );

    const dupPath = path.join(root, 'docs/java/Juc/dup.md');
    fs.writeFileSync(
      dupPath,
      `---\ntitle: Dup\ncreateTime: 2026/01/01\npermalink: /java/abcd1234/\n---\n\n## OK\n`,
      'utf8',
    );

    const unregPath = path.join(root, 'docs/algorithm/dp.md');
    fs.writeFileSync(
      unregPath,
      `---\ntitle: DP\ncreateTime: 2026/01/01 12:00:00\npermalink: /algorithm/12345678/\n---\n\n## OK\n`,
      'utf8',
    );

    const noFmPath = path.join(root, 'docs/java/Juc/nofm.md');
    fs.writeFileSync(noFmPath, `## No frontmatter\n`, 'utf8');

    const report = validateRepo(root, [], { all: true });
    const byFile = new Map(report.results.map((r) => [r.file, r]));

    const bad = byFile.get('docs/java/Juc/bad.md');
    const badErrorRules = new Set(bad.errors.map((e) => e.rule));
    const badWarnRules = new Set(bad.warnings.map((w) => w.rule));

    for (const expectedErr of [
      'FM_PERMALINK_PREFIX',
      'FM_CREATETIME_FORMAT',
      'PLUME_DEPRECATED_DEMO_WRAPPER',
      'PLUME_UNSUPPORTED_REPL',
      'PLUME_DISABLED_SYNTAX',
      'CONTAINER_UNCLOSED_OR_NESTING',
      'ASSET_LOCAL_MISSING',
    ]) {
      assert.ok(badErrorRules.has(expectedErr), `Expected error rule ${expectedErr}, got ${[...badErrorRules]}`);
    }

    // Ensure fenced code block did NOT trigger missing image /java/does-not-exist.png
    assert.equal(
      bad.errors.some((e) => e.message.includes('does-not-exist.png')),
      false,
      'Fenced code block must not trigger ASSET_LOCAL_MISSING',
    );
    // Ensure valid /java/ok.png did NOT trigger error
    assert.equal(
      bad.errors.some((e) => e.message.includes('/java/ok.png')),
      false,
      'Existing /java/ok.png must pass',
    );

    for (const expectedWarn of [
      'MD_BODY_H1',
      'MD_HEADING_SKIP',
      'MD_FRAGILE_RELATIVE_PERMALINK',
      'STYLE_CODE_FENCE_NO_LANG',
      'STYLE_ANTIBLOAT',
    ]) {
      assert.ok(badWarnRules.has(expectedWarn), `Expected warning rule ${expectedWarn}, got ${[...badWarnRules]}`);
    }

    const dup = byFile.get('docs/java/Juc/dup.md');
    assert.ok(dup.errors.some((e) => e.rule === 'FM_PERMALINK_DUPLICATE'));
    assert.ok(dup.warnings.some((w) => w.rule === 'FM_CREATETIME_FORMAT'));

    const unreg = byFile.get('docs/algorithm/dp.md');
    assert.ok(unreg.warnings.some((w) => w.rule === 'COLLECTION_UNREGISTERED'));

    const noFm = byFile.get('docs/java/Juc/nofm.md');
    assert.ok(noFm.errors.some((e) => e.rule === 'FM_MISSING'));

    assert.ok(report.repoWarnings.some((w) => w.rule === 'NAVBAR_COLLECTION_MISMATCH'));
  } finally {
    removeDir(root);
  }
});

test('validateNote catches missing title and invalid permalink format', () => {
  const root = createFixtureRepo();
  try {
    const f = path.join(root, 'docs/java/Juc/missing-fields.md');
    fs.writeFileSync(
      f,
      `---\ntitle: ''\ncreateTime: 2026/01/01 12:00:00\npermalink: java/no-slashes\n---\n\n## OK\n`,
      'utf8',
    );
    const report = validateRepo(root, ['docs/java/Juc/missing-fields.md']);
    const rules = new Set(report.results[0].errors.map((e) => e.rule));
    assert.ok(rules.has('FM_TITLE_REQUIRED'));
    assert.ok(rules.has('FM_PERMALINK_FORMAT'));
    // Test validateNote directly returns expected shape
    const direct = validateNote(f, {
      repoRoot: root,
      collections: [],
      navbar: [],
      permalinkIndex: new Map(),
    });
    assert.equal(direct.file, 'docs/java/Juc/missing-fields.md');
  } finally {
    removeDir(root);
  }
});
