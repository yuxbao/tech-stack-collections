import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCollectionsConfig } from './config-reader.mjs';
import {
  collectExistingPermalinks,
  formatLocalCreateTime,
  generatePermalink,
  renderTagsYaml,
} from './frontmatter.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const TEMPLATES_DIR = path.resolve(__dirname, '../templates');
export const ARCHETYPES = ['deep-dive', 'hands-on-repl', 'comparison-rfc', 'troubleshooting'];

function makeError(message, code, exitCode = 2) {
  const err = new Error(message);
  err.code = code;
  err.exitCode = exitCode;
  return err;
}

function hasPathTraversal(segment) {
  if (!segment) return false;
  if (segment.includes('\0')) return true;
  if (path.isAbsolute(segment)) return true;
  const parts = segment.split(/[\\/]+/);
  return parts.some((p) => p === '..');
}

function adaptHandsOnTemplate(content, collection) {
  const replConfig = {
    golang: {
      repl: 'go-repl',
      lang: 'go',
      title: '最小示例：修改参数观察输出',
      code: [
        'package main',
        '',
        'import "fmt"',
        '',
        'func main() {',
        '\t// 保持示例自包含、零外部依赖、15~30 行内',
        '\tfmt.Println("hello")',
        '}',
      ].join('\n'),
      basic: '// 常见标准用法',
      prod: '// 带错误/超时/资源释放的生产写法',
    },
    python: {
      repl: 'python-repl',
      lang: 'python',
      title: '最小示例：修改参数观察输出',
      code: [
        'def main() -> None:',
        '    # 保持示例自包含、零外部依赖、15~30 行内',
        '    print("hello")',
        '',
        '',
        'main()',
      ].join('\n'),
      basic: '# 常见标准用法',
      prod: '# 带类型标注、异常处理与边界校验的写法',
    },
    rust: {
      repl: 'rust-repl',
      lang: 'rust',
      title: '最小示例：修改参数观察输出',
      code: [
        'fn main() {',
        '    // 保持示例自包含、零外部依赖、15~30 行内',
        '    println!("hello");',
        '}',
      ].join('\n'),
      basic: '// 常见标准用法',
      prod: '// 带 Result 错误传播与所有权约束的写法',
    },
    kotlin: {
      repl: 'kotlin-repl',
      lang: 'kotlin',
      title: '最小示例：修改参数观察输出',
      code: [
        'fun main() {',
        '    // 保持示例自包含、零外部依赖、15~30 行内',
        '    println("hello")',
        '}',
      ].join('\n'),
      basic: '// 常见标准用法',
      prod: '// 带空安全与协程取消处理的写法',
    },
  };

  if (replConfig[collection]) {
    const cfg = replConfig[collection];
    return content
      .replace(/::: go-repl editable title="[^"]*"\n```go\n[\s\S]*?\n```\n:::/, `::: ${cfg.repl} editable title="${cfg.title}"\n\`\`\`${cfg.lang}\n${cfg.code}\n\`\`\`\n:::`)
      .replace(/```go\n\/\/ 常见标准用法\n```/, `\`\`\`${cfg.lang}\n${cfg.basic}\n\`\`\``)
      .replace(/```go\n\/\/ 带错误\/超时\/资源释放的生产写法\n```/, `\`\`\`${cfg.lang}\n${cfg.prod}\n\`\`\``);
  }

  // Non-REPL collections (e.g. java, frontend, cs): NEVER emit ::: java-repl.
  const fallbackByCollection = {
    java: {
      note: '<!-- Java 示例请使用标准代码块（当前插件版本不支持 Java REPL） -->',
      lang: 'java',
      code: [
        'public class Demo {',
        '    public static void main(String[] args) {',
        '        // 保持示例自包含、逻辑聚焦于单一知识点',
        '        System.out.println("hello");',
        '    }',
        '}',
      ].join('\n'),
      basic: '// 常见标准用法',
      prod: '// 线程安全、资源关闭与异常处理的生产写法',
    },
    frontend: {
      note: '<!-- 可交互前端示例可按需改用 :::: demo vue ... ::::，纯逻辑示例直接用代码块 -->',
      lang: 'ts',
      code: [
        'function example(input: string): string {',
        '  // 保持示例自包含、无外部副作用',
        '  return input.trim();',
        '}',
        '',
        'console.log(example(" hello "));',
      ].join('\n'),
      basic: '// 常见标准用法',
      prod: '// 带类型约束与边界处理的生产写法',
    },
    cs: {
      note: '<!-- SQL / 算法 / 系统原理示例直接使用对应语言的标准代码块 -->',
      lang: 'sql',
      code: [
        '-- 保持示例结构最小化，便于配合 EXPLAIN 或执行计划分析',
        'SELECT id, name',
        'FROM demo_table',
        'WHERE status = 1;',
      ].join('\n'),
      basic: '-- 基础写法',
      prod: '-- 走索引、控制扫描行数的生产写法',
    },
  };

  const fallback = fallbackByCollection[collection] || {
    note: '<!-- 当前集合未配置专属可运行 REPL，使用标准代码块展示最小示例 -->',
    lang: 'text',
    code: '替换为当前主题的最小可执行示例',
    basic: '常见标准用法',
    prod: '工程推荐写法',
  };

  return content
    .replace(
      /<!--[\s\S]*?-->\n::: go-repl editable title="[^"]*"\n```go\n[\s\S]*?\n```\n:::/,
      `${fallback.note}\n\`\`\`${fallback.lang}\n${fallback.code}\n\`\`\``,
    )
    .replace(/```go\n\/\/ 常见标准用法\n```/, `\`\`\`${fallback.lang}\n${fallback.basic}\n\`\`\``)
    .replace(/```go\n\/\/ 带错误\/超时\/资源释放的生产写法\n```/, `\`\`\`${fallback.lang}\n${fallback.prod}\n\`\`\``);
}

export function scaffoldNote(options) {
  const {
    repoRoot,
    collection,
    subdir = '',
    filename,
    title,
    archetype,
    tags = [],
    slug,
    force = false,
    allowUnregistered = false,
    now = new Date(),
  } = options;

  if (!collection || !String(collection).trim()) {
    throw makeError('Missing required option: --collection', 'INVALID_ARGS', 2);
  }
  if (!filename || !String(filename).trim()) {
    throw makeError('Missing required option: --filename', 'INVALID_ARGS', 2);
  }
  if (!title || !String(title).trim()) {
    throw makeError('Missing required option: --title', 'INVALID_ARGS', 2);
  }
  if (!ARCHETYPES.includes(archetype)) {
    throw makeError(
      `Invalid --archetype "${archetype}". Allowed values: ${ARCHETYPES.join(', ')}`,
      'INVALID_ARCHETYPE',
      2,
    );
  }

  const cleanCollection = String(collection).trim().replace(/^\/+|\/+$/g, '');
  const cleanSubdir = String(subdir || '').trim().replace(/^\/+|\/+$/g, '');
  let cleanFilename = String(filename).trim();
  if (!cleanFilename.endsWith('.md')) cleanFilename += '.md';

  if (
    hasPathTraversal(cleanCollection) ||
    hasPathTraversal(cleanSubdir) ||
    hasPathTraversal(cleanFilename) ||
    cleanFilename.includes('/') ||
    cleanFilename.includes('\\')
  ) {
    throw makeError(
      'Path traversal or invalid path characters detected in collection/subdir/filename.',
      'INVALID_PATH',
      2,
    );
  }

  const docsDir = path.resolve(repoRoot, 'docs');
  const targetDir = cleanSubdir
    ? path.resolve(docsDir, cleanCollection, cleanSubdir)
    : path.resolve(docsDir, cleanCollection);
  const filePath = path.resolve(targetDir, cleanFilename);

  if (!filePath.startsWith(docsDir + path.sep)) {
    throw makeError('Resolved target path escapes docs/ directory.', 'INVALID_PATH', 2);
  }

  const collections = readCollectionsConfig(repoRoot);
  const matchedCollection = collections.find((c) => c.dir === cleanCollection);
  const warnings = [];

  if (!matchedCollection && !allowUnregistered) {
    throw makeError(
      `Collection "${cleanCollection}" is not registered in docs/.vuepress/collections.js. ` +
        `Register it first so sidebars work properly (registered: ${collections.map((c) => c.dir).join(', ')}), ` +
        `or pass --allow-unregistered to override.`,
      'UNREGISTERED_COLLECTION',
      2,
    );
  }

  if (!matchedCollection && allowUnregistered) {
    warnings.push(
      `Collection "${cleanCollection}" is not registered in docs/.vuepress/collections.js; this note will have no sidebar.`,
    );
  }

  if (cleanFilename === 'README.md' && !matchedCollection) {
    warnings.push(
      `Creating README.md inside unregistered directory "${cleanCollection}" can trigger Plume rc.219 auto-tagging pageLayout: home.`,
    );
  }

  const existingPermalinks = collectExistingPermalinks(repoRoot);
  const linkPrefix = matchedCollection ? matchedCollection.linkPrefix : `/${cleanCollection}`;

  // Guard against creating docs/<collection>/README.md when /<collection>/ is already claimed elsewhere (e.g. docs/cs/数据库/README.md).
  let permalink;
  if (cleanFilename === 'README.md' && !cleanSubdir) {
    const rootPermalink = `${linkPrefix}/`;
    const owners = existingPermalinks.get(rootPermalink) || [];
    const relTarget = path.relative(repoRoot, filePath).split(path.sep).join('/');
    const conflicting = owners.filter((o) => o !== relTarget);
    if (conflicting.length > 0) {
      throw makeError(
        `Permalink collision: "${rootPermalink}" is already claimed by ${conflicting.join(', ')}. ` +
          `Resolve the existing README permalink before creating ${relTarget}.`,
        'PERMALINK_COLLISION',
        1,
      );
    }
    permalink = rootPermalink;
  } else {
    permalink = generatePermalink(linkPrefix, existingPermalinks, slug);
  }

  if (fs.existsSync(filePath) && !force) {
    throw makeError(
      `Target file already exists: ${path.relative(repoRoot, filePath)}. Pass --force to overwrite.`,
      'FILE_EXISTS',
      1,
    );
  }

  const templatePath = path.join(TEMPLATES_DIR, `${archetype}.md`);
  let content = fs.readFileSync(templatePath, 'utf8');
  if (archetype === 'hands-on-repl') {
    content = adaptHandsOnTemplate(content, cleanCollection);
  }

  const createTime = formatLocalCreateTime(now);
  const tagsYaml = renderTagsYaml(tags.length > 0 ? tags : [cleanCollection]);

  const rendered = content
    .replaceAll('{{TITLE}}', String(title).trim())
    .replaceAll('{{CREATE_TIME}}', createTime)
    .replaceAll('{{PERMALINK}}', permalink)
    .replaceAll('{{TAGS_YAML}}', tagsYaml);

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, rendered, 'utf8');

  return {
    filePath,
    relativePath: path.relative(repoRoot, filePath).split(path.sep).join('/'),
    permalink,
    createTime,
    collection: cleanCollection,
    archetype,
    warnings,
  };
}
