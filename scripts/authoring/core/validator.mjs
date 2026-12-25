import fs from 'node:fs';
import path from 'node:path';
import {
  readCollectionsConfig,
  readNavbarConfig,
  scanMarkdownFiles,
} from './config-reader.mjs';
import { collectExistingPermalinks, parseFrontmatter } from './frontmatter.mjs';

const SUPPORTED_REPLS = new Set(['go-repl', 'python-repl', 'rust-repl', 'kotlin-repl']);
const DISABLED_CONTAINERS = new Set([
  'timeline',
  'field',
  'field-group',
  'chat',
  'code-tree',
  'encrypt',
  'qrcode',
  'flex',
]);
const DISABLED_INLINE_PATTERNS = [
  { re: /@\[artPlayer\]/g, label: '@[artPlayer]' },
  { re: /@\[acfun\]/g, label: '@[acfun]' },
  { re: /<NpmBadge(?:\s|>|\/)/g, label: '<NpmBadge>' },
  { re: /<Swiper(?:\s|>|\/)/g, label: '<Swiper>' },
  { re: /<CustomComponent(?:\s|>|\/)/g, label: '<CustomComponent>' },
];

const STRICT_CREATETIME_RE = /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/;
const SHORT_CREATETIME_RE = /^\d{4}\/\d{2}\/\d{2}$/;
const CALLOUT_START_RE = /^>\s*\[!(note|tip|info|warning|caution|important|danger)\]/i;

function stripInlineCode(line) {
  return line.replace(/`+[^`]*`+/g, '');
}

function cleanAssetTarget(rawTarget) {
  let target = rawTarget.trim();
  // Strip surrounding <> if present
  if (target.startsWith('<') && target.endsWith('>')) {
    target = target.slice(1, -1).trim();
  }
  // Strip optional markdown title or Plume size suffix like `=300x200`
  const titleMatch = target.match(/^(\S+)(?:\s+["'].*["']|\s+=\S*)?$/);
  if (titleMatch) target = titleMatch[1];
  // Strip query string and hash
  target = target.split(/[?#]/)[0];
  return target;
}

function isExternalAsset(target) {
  return /^(?:https?:|data:|mailto:|tel:|\/\/)/i.test(target);
}

function checkLocalAssetExists(assetPath, filePath, repoRoot) {
  const cleaned = cleanAssetTarget(assetPath);
  if (!cleaned || isExternalAsset(cleaned)) return { exists: true, cleaned };
  if (cleaned.startsWith('/')) {
    const publicTarget = path.join(repoRoot, 'docs/.vuepress/public', cleaned.slice(1));
    return { exists: fs.existsSync(publicTarget), cleaned, expected: publicTarget };
  }
  const relTarget = path.resolve(path.dirname(filePath), cleaned);
  return { exists: fs.existsSync(relTarget), cleaned, expected: relTarget };
}

function findCollectionForFile(relPath, collections) {
  if (!relPath.startsWith('docs/')) return null;
  const sub = relPath.slice('docs/'.length);
  const parts = sub.split('/');
  if (parts.length <= 1) return { isRootDoc: true, collection: null, topDir: null };
  const topDir = parts[0];
  const matched = collections.find((c) => c.dir === topDir) || null;
  return { isRootDoc: false, collection: matched, topDir };
}

export function buildValidationContext(repoRoot) {
  return {
    repoRoot,
    collections: readCollectionsConfig(repoRoot),
    navbar: readNavbarConfig(repoRoot),
    permalinkIndex: collectExistingPermalinks(repoRoot),
  };
}

export function validateNote(filePath, context) {
  const { repoRoot, collections, permalinkIndex } = context;
  const relPath = path.relative(repoRoot, filePath).split(path.sep).join('/');
  const content = fs.readFileSync(filePath, 'utf8');
  const fm = parseFrontmatter(content);

  const errors = [];
  const warnings = [];
  const pushError = (rule, line, message) => errors.push({ rule, line, message });
  const pushWarning = (rule, line, message) => warnings.push({ rule, line, message });

  const isHome = fm.data.pageLayout === 'home';
  const loc = findCollectionForFile(relPath, collections);

  // 1. Frontmatter checks
  if (!fm.hasFrontmatter) {
    pushError(
      'FM_MISSING',
      1,
      'Missing YAML frontmatter (--- ... ---). Auto-frontmatter will dirty the file during build.',
    );
  } else {
    const titleVal = fm.data.title;
    if (isHome) {
      if (titleVal === undefined) {
        pushError(
          'FM_TITLE_REQUIRED',
          1,
          'Home page (pageLayout: home) should explicitly declare `title: \'\'` for Plume rc.219.',
        );
      }
    } else if (typeof titleVal !== 'string' || titleVal.trim() === '') {
      pushError(
        'FM_TITLE_REQUIRED',
        fm.keyLines.title || 1,
        'Non-home note must define a non-empty frontmatter `title`.',
      );
    }

    const permalinkVal = fm.data.permalink;
    if (!isHome) {
      if (typeof permalinkVal !== 'string' || permalinkVal.trim() === '') {
        pushError(
          'FM_PERMALINK_FORMAT',
          fm.keyLines.permalink || 1,
          'Missing frontmatter `permalink`. Generate one with scaffold-note.mjs.',
        );
      } else {
        const pm = permalinkVal.trim();
        if (!pm.startsWith('/') || !pm.endsWith('/') || /\s/.test(pm)) {
          pushError(
            'FM_PERMALINK_FORMAT',
            fm.keyLines.permalink || 1,
            `Invalid permalink "${pm}". Must start and end with "/" and contain no whitespace.`,
          );
        } else {
          // Prefix check for registered collections
          if (loc && loc.collection) {
            const requiredPrefix = `${loc.collection.linkPrefix}/`;
            if (!pm.startsWith(requiredPrefix)) {
              pushError(
                'FM_PERMALINK_PREFIX',
                fm.keyLines.permalink || 1,
                `Permalink "${pm}" must start with "${requiredPrefix}" for collection "${loc.collection.dir}" or the sidebar will disappear.`,
              );
            }
          }
          // Duplicate check across repo
          const owners = permalinkIndex.get(pm) || [];
          const others = owners.filter((o) => o !== relPath);
          if (others.length > 0) {
            pushError(
              'FM_PERMALINK_DUPLICATE',
              fm.keyLines.permalink || 1,
              `Duplicate permalink "${pm}" also claimed by: ${others.join(', ')}.`,
            );
          }
        }
      }
    }

    const createTimeVal = fm.data.createTime;
    if (!isHome) {
      if (typeof createTimeVal !== 'string' || createTimeVal.trim() === '') {
        pushError(
          'FM_CREATETIME_FORMAT',
          fm.keyLines.createTime || 1,
          'Missing frontmatter `createTime` (expected YYYY/MM/DD HH:mm:ss).',
        );
      } else {
        const ct = createTimeVal.trim();
        if (STRICT_CREATETIME_RE.test(ct)) {
          // ok
        } else if (SHORT_CREATETIME_RE.test(ct)) {
          pushWarning(
            'FM_CREATETIME_FORMAT',
            fm.keyLines.createTime || 1,
            `Legacy short createTime "${ct}"; prefer strict "YYYY/MM/DD HH:mm:ss".`,
          );
        } else {
          pushError(
            'FM_CREATETIME_FORMAT',
            fm.keyLines.createTime || 1,
            `Invalid createTime "${ct}". Expected "YYYY/MM/DD HH:mm:ss".`,
          );
        }
      }
    }
  }

  // Unregistered collection check (warn on directories not in collections.js)
  if (loc && !loc.isRootDoc && !loc.collection) {
    pushWarning(
      'COLLECTION_UNREGISTERED',
      1,
      `Directory "docs/${loc.topDir}/" is not registered in docs/.vuepress/collections.js (no sidebar).`,
    );
  }

  // Body line-by-line state machine
  const bodyLines = fm.body.split(/\r?\n/);
  let activeFence = null; // { char, len, lang }
  const containerStack = []; // { name, colons, line }
  let firstHeadingSeen = false;
  let lastHeadingLevel = null;
  let replCount = 0;
  let highlightCount = 0;
  let nonWsBodyChars = 0;
  let lastBlockKind = null; // 'callout' | 'prose' | null
  let consecutiveCallouts = 0;
  let inCallout = false;
  let activeCalloutContainerDepth = 0;

  for (let i = 0; i < bodyLines.length; i += 1) {
    const line = bodyLines[i];
    const lineNo = fm.bodyStartLine + i;
    const trimmed = line.trim();

    // Fenced code block tracking
    const fenceOpenMatch = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (activeFence) {
      const fenceCloseRe = new RegExp(`^ {0,3}${activeFence.char}{${activeFence.len},}\\s*$`);
      if (fenceCloseRe.test(line)) {
        activeFence = null;
      }
      continue;
    }

    if (fenceOpenMatch) {
      const fenceStr = fenceOpenMatch[1];
      const info = fenceOpenMatch[2].trim();
      activeFence = { char: fenceStr[0], len: fenceStr.length, lang: info };
      if (!info) {
        pushWarning(
          'STYLE_CODE_FENCE_NO_LANG',
          lineNo,
          'Code fence is missing a language identifier (e.g. ```java, ```go, ```text).',
        );
      }
      lastBlockKind = 'code';
      inCallout = false;
      continue;
    }

    // Track prose character count outside code fences
    nonWsBodyChars += trimmed.replace(/\s+/g, '').length;

    // Container opener: ::: <name> ...
    const openContainerMatch = line.match(/^(:{3,})\s*([a-zA-Z][\w-]*)(.*)$/);
    if (openContainerMatch) {
      const colons = openContainerMatch[1].length;
      const name = openContainerMatch[2];
      const lowerName = name.toLowerCase();

      if (lowerName === 'demo-wrapper') {
        pushError(
          'PLUME_DEPRECATED_DEMO_WRAPPER',
          lineNo,
          '::: demo-wrapper is deprecated in vuepress-theme-plume rc.219; use ::: window instead.',
        );
      } else if (lowerName.endsWith('-repl')) {
        if (!SUPPORTED_REPLS.has(lowerName)) {
          pushError(
            'PLUME_UNSUPPORTED_REPL',
            lineNo,
            `::: ${name} is not supported by vuepress-plugin-md-power@1.0.0-rc.219 (only go/python/rust/kotlin-repl work). Use a standard fenced code block instead.`,
          );
        } else {
          replCount += 1;
        }
      } else if (DISABLED_CONTAINERS.has(lowerName)) {
        pushError(
          'PLUME_DISABLED_SYNTAX',
          lineNo,
          `Container "::: ${name}" is not enabled in docs/.vuepress/config.js.`,
        );
      }

      if (containerStack.length > 0) {
        const parent = containerStack[containerStack.length - 1];
        if (colons >= parent.colons) {
          pushError(
            'CONTAINER_UNCLOSED_OR_NESTING',
            lineNo,
            `Nested container "${':'.repeat(colons)} ${name}" must be wrapped by an outer container "${':'.repeat(parent.colons)} ${parent.name}" (line ${parent.line}) with strictly more colons.`,
          );
        }
      }

      if (['tip', 'note', 'info', 'warning', 'caution', 'danger', 'important'].includes(lowerName)) {
        if (lastBlockKind === 'callout') {
          consecutiveCallouts += 1;
        } else {
          consecutiveCallouts = 1;
        }
        if (consecutiveCallouts >= 2) {
          pushWarning(
            'STYLE_ANTIBLOAT',
            lineNo,
            'Avoid stacking consecutive callout/hint containers back-to-back without prose in between.',
          );
        }
        activeCalloutContainerDepth = containerStack.length + 1;
        lastBlockKind = 'callout';
      } else {
        lastBlockKind = 'container';
      }

      containerStack.push({ name, colons, line: lineNo });
      inCallout = false;
      continue;
    }

    // Container closer: :::
    const closeContainerMatch = line.match(/^(:{3,})\s*$/);
    if (closeContainerMatch) {
      const colons = closeContainerMatch[1].length;
      if (containerStack.length === 0) {
        pushError(
          'CONTAINER_UNCLOSED_OR_NESTING',
          lineNo,
          `Unexpected closing container fence "${closeContainerMatch[1]}" with no matching opener.`,
        );
        continue;
      }
      const top = containerStack[containerStack.length - 1];
      if (top.colons === colons) {
        containerStack.pop();
        if (activeCalloutContainerDepth && containerStack.length < activeCalloutContainerDepth) {
          activeCalloutContainerDepth = 0;
          lastBlockKind = 'callout';
        }
      } else {
        // Check if an outer container matches this colon count
        const matchIdx = [...containerStack].map((c) => c.colons).lastIndexOf(colons);
        if (matchIdx !== -1) {
          const unclosed = containerStack.slice(matchIdx + 1);
          for (const item of unclosed) {
            pushError(
              'CONTAINER_UNCLOSED_OR_NESTING',
              item.line,
              `Unclosed container "${':'.repeat(item.colons)} ${item.name}" before closing "${closeContainerMatch[1]}" at line ${lineNo}.`,
            );
          }
          containerStack.length = matchIdx;
        } else {
          pushError(
            'CONTAINER_UNCLOSED_OR_NESTING',
            lineNo,
            `Closing fence "${closeContainerMatch[1]}" (${colons} colons) does not match open container "${':'.repeat(top.colons)} ${top.name}" (${top.colons} colons, line ${top.line}).`,
          );
        }
      }
      continue;
    }

    // Callout blockquote tracking
    if (CALLOUT_START_RE.test(line)) {
      if (!inCallout) {
        if (lastBlockKind === 'callout') {
          consecutiveCallouts += 1;
        } else {
          consecutiveCallouts = 1;
        }
        if (consecutiveCallouts >= 2) {
          pushWarning(
            'STYLE_ANTIBLOAT',
            lineNo,
            'Avoid stacking consecutive callouts back-to-back without prose in between.',
          );
        }
        inCallout = true;
        lastBlockKind = 'callout';
      }
    } else if (trimmed.startsWith('>')) {
      // stays inside callout if already inCallout
    } else if (trimmed !== '') {
      inCallout = false;
      if (activeCalloutContainerDepth === 0) {
        lastBlockKind = 'prose';
        consecutiveCallouts = 0;
      }
    } else {
      inCallout = false;
    }

    const noInlineCode = stripInlineCode(line);

    // Disabled inline embeds / components
    for (const pat of DISABLED_INLINE_PATTERNS) {
      pat.re.lastIndex = 0;
      if (pat.re.test(noInlineCode)) {
        pushError(
          'PLUME_DISABLED_SYNTAX',
          lineNo,
          `Syntax/component "${pat.label}" is not enabled in docs/.vuepress/config.js or client.js.`,
        );
      }
    }

    // Highlight density count (==text==)
    const hlMatches = noInlineCode.match(/==[^=\n]+==/g);
    if (hlMatches) highlightCount += hlMatches.length;

    // Heading rules
    const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      if (level === 1 && fm.data.title) {
        pushWarning(
          'MD_BODY_H1',
          lineNo,
          'Avoid H1 (`# `) in markdown body when frontmatter `title` is set (docsTitlePlugin strips body H1). Start body headings at `##`.',
        );
      } else if (level >= 2) {
        if (!firstHeadingSeen) {
          firstHeadingSeen = true;
          if (level > 2) {
            pushWarning(
              'MD_HEADING_SKIP',
              lineNo,
              `First body heading jumps straight to H${level} without an H2 (\`##\`). Use \`##\` so outline: [2, 3] renders cleanly.`,
            );
          }
        } else if (lastHeadingLevel !== null && level > lastHeadingLevel + 1) {
          pushWarning(
            'MD_HEADING_SKIP',
            lineNo,
            `Heading level skips from H${lastHeadingLevel} to H${level}.`,
          );
        }
        lastHeadingLevel = level;
      }
    }

    // Local image checks: Markdown ![alt](path)
    const mdImgRe = /!\[[^\]]*\]\(([^)]+)\)/g;
    let imgMatch;
    while ((imgMatch = mdImgRe.exec(noInlineCode)) !== null) {
      const check = checkLocalAssetExists(imgMatch[1], filePath, repoRoot);
      if (!check.exists) {
        pushError(
          'ASSET_LOCAL_MISSING',
          lineNo,
          `Missing local image asset "${check.cleaned}" (expected at ${path.relative(repoRoot, check.expected)}).`,
        );
      }
    }

    // Local image checks: <ImageCard image="..." />
    const imageCardRe = /<ImageCard\b[^>]*\bimage\s*=\s*["']([^"']+)["'][^>]*>/g;
    let cardMatch;
    while ((cardMatch = imageCardRe.exec(noInlineCode)) !== null) {
      const check = checkLocalAssetExists(cardMatch[1], filePath, repoRoot);
      if (!check.exists) {
        pushError(
          'ASSET_LOCAL_MISSING',
          lineNo,
          `Missing local <ImageCard> asset "${check.cleaned}" (expected at ${path.relative(repoRoot, check.expected)}).`,
        );
      }
    }

    // Local image checks: <img src="..." />
    const htmlImgRe = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
    let htmlImgMatch;
    while ((htmlImgMatch = htmlImgRe.exec(noInlineCode)) !== null) {
      const check = checkLocalAssetExists(htmlImgMatch[1], filePath, repoRoot);
      if (!check.exists) {
        pushError(
          'ASSET_LOCAL_MISSING',
          lineNo,
          `Missing local <img> asset "${check.cleaned}" (expected at ${path.relative(repoRoot, check.expected)}).`,
        );
      }
    }

    // Fragile relative short-id permalink links: ](../vbtddbwp/) or ](./abc12345/)
    const fragileLinkRe = /\]\((\.\.?\/[0-9a-z]{8}\/?)\)/g;
    let fragileMatch;
    while ((fragileMatch = fragileLinkRe.exec(noInlineCode)) !== null) {
      pushWarning(
        'MD_FRAGILE_RELATIVE_PERMALINK',
        lineNo,
        `Fragile relative permalink link "${fragileMatch[1]}". Prefer an absolute permalink (e.g. /frontend/vbtddbwp/) or relative .md path.`,
      );
    }
  }

  // Unclosed containers at EOF
  for (const unclosed of containerStack) {
    pushError(
      'CONTAINER_UNCLOSED_OR_NESTING',
      unclosed.line,
      `Unclosed container "${':'.repeat(unclosed.colons)} ${unclosed.name}" opened at line ${unclosed.line}.`,
    );
  }

  // Anti-bloat file-level warnings
  if (replCount > 2) {
    pushWarning(
      'STYLE_ANTIBLOAT',
      1,
      `Article contains ${replCount} interactive REPL blocks (recommended max: 2).`,
    );
  }
  if (nonWsBodyChars >= 300 && highlightCount > 8) {
    const perThousand = (highlightCount / nonWsBodyChars) * 1000;
    if (perThousand > 8) {
      pushWarning(
        'STYLE_ANTIBLOAT',
        1,
        `Highlight density is ${perThousand.toFixed(1)} per 1,000 non-whitespace chars (${highlightCount} total; recommended max: 6–8).`,
      );
    }
  }

  return {
    file: relPath,
    errors,
    warnings,
  };
}

export function collectRepoWarnings(context) {
  const { repoRoot, collections, navbar } = context;
  const registeredDirs = new Set(collections.map((c) => c.dir));
  const warnings = [];
  const docsDir = path.join(repoRoot, 'docs');

  for (const item of navbar) {
    if (!item.link || !item.link.startsWith('/') || item.link === '/') continue;
    const topDir = item.link.replace(/^\/+/, '').split('/')[0];
    if (!topDir || registeredDirs.has(topDir)) continue;
    const fullDir = path.join(docsDir, topDir);
    const mdCount = fs.existsSync(fullDir) ? scanMarkdownFiles(fullDir).length : 0;
    warnings.push({
      rule: 'NAVBAR_COLLECTION_MISMATCH',
      message:
        mdCount === 0
          ? `Navbar item "${item.text}" (${item.link}) points to unregistered empty/missing directory docs/${topDir}/.`
          : `Navbar item "${item.text}" (${item.link}) is not registered in docs/.vuepress/collections.js.`,
    });
  }

  return warnings;
}

export function validateRepo(repoRoot, targets = [], options = {}) {
  const { all = false, strict = false } = options;
  const context = buildValidationContext(repoRoot);
  const docsDir = path.join(repoRoot, 'docs');

  let files = [];
  if (all) {
    files = scanMarkdownFiles(docsDir);
  } else {
    for (const target of targets) {
      const resolved = path.resolve(repoRoot, target);
      if (!fs.existsSync(resolved)) {
        const err = new Error(`Target does not exist: ${target}`);
        err.code = 'MISSING_TARGET';
        err.exitCode = 2;
        throw err;
      }
      const stat = fs.statSync(resolved);
      if (stat.isDirectory()) {
        files.push(...scanMarkdownFiles(resolved));
      } else {
        files.push(resolved);
      }
    }
    files = [...new Set(files)].sort();
  }

  const results = files.map((f) => validateNote(f, context));
  const repoWarnings = all ? collectRepoWarnings(context) : [];
  const totalErrors = results.reduce((sum, r) => sum + r.errors.length, 0);
  const totalWarnings =
    results.reduce((sum, r) => sum + r.warnings.length, 0) + repoWarnings.length;
  const ok = totalErrors === 0 && (!strict || totalWarnings === 0);

  return {
    ok,
    checkedFiles: results.length,
    summary: {
      errors: totalErrors,
      warnings: totalWarnings,
    },
    repoWarnings,
    results,
  };
}
