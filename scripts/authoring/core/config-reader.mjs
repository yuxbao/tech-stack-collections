import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_REPO_ROOT = path.resolve(__dirname, '../../..');

export function resolveRepoRoot(explicitRepo) {
  if (explicitRepo) {
    return path.resolve(explicitRepo);
  }
  if (process.env.TECH_NOTES_REPO) {
    return path.resolve(process.env.TECH_NOTES_REPO);
  }
  return DEFAULT_REPO_ROOT;
}

/**
 * Single-pass lexer that strips // and /* *\/ comments while preserving
 * single-quoted, double-quoted, and template string literals (so URLs like
 * https://... are never mangled).
 */
export function stripJsComments(source) {
  let out = '';
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    // Line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') {
        i += 1;
      }
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }

    // String or template literal
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < len) {
        const cur = source[i];
        out += cur;
        if (cur === '\\' && i + 1 < len) {
          i += 1;
          out += source[i];
        } else if (cur === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function normalizePrefix(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let prefix = raw.trim();
  if (!prefix.startsWith('/')) prefix = `/${prefix}`;
  if (prefix.length > 1 && prefix.endsWith('/')) prefix = prefix.slice(0, -1);
  return prefix;
}

function extractStringProp(objectBody, propName) {
  const re = new RegExp(`\\b${propName}\\s*:\\s*(['"\`])([^'"\`]+)\\1`);
  const m = objectBody.match(re);
  return m ? m[2] : undefined;
}

/**
 * Find the matching closing brace index for an opening '{' at startIdx.
 */
function findMatchingBrace(text, startIdx) {
  let depth = 0;
  for (let i = startIdx; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < text.length) {
        if (text[i] === '\\') {
          i += 2;
          continue;
        }
        if (text[i] === quote) break;
        i += 1;
      }
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export function readCollectionsConfig(repoRoot) {
  const configPath = path.join(repoRoot, 'docs/.vuepress/collections.js');
  if (!fs.existsSync(configPath)) {
    throw new Error(`Missing collections config: ${configPath}`);
  }
  const stripped = stripJsComments(fs.readFileSync(configPath, 'utf8'));

  // Extract variable-named defineCollection({ ... }) blocks.
  const defs = new Map();
  const defRe = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*defineCollection\s*\(\s*\{/g;
  let match;
  while ((match = defRe.exec(stripped)) !== null) {
    const varName = match[1];
    const openBraceIdx = stripped.indexOf('{', match.index);
    const closeBraceIdx = findMatchingBrace(stripped, openBraceIdx);
    if (closeBraceIdx === -1) continue;
    const body = stripped.slice(openBraceIdx + 1, closeBraceIdx);
    const type = extractStringProp(body, 'type') || 'doc';
    const dir = extractStringProp(body, 'dir');
    const rawPrefix = extractStringProp(body, 'linkPrefix') || extractStringProp(body, 'link');
    const title = extractStringProp(body, 'title') || dir || varName;
    const sidebar = extractStringProp(body, 'sidebar');
    if (!dir) continue;
    defs.set(varName, {
      varName,
      type,
      dir,
      linkPrefix: normalizePrefix(rawPrefix || `/${dir}`),
      title,
      sidebar: sidebar ?? (type === 'doc' ? 'auto' : null),
    });
  }

  // Extract active identifiers exported in zhCollections = defineCollections([...]).
  const exportMatch = stripped.match(
    /export\s+const\s+zhCollections\s*=\s*defineCollections\s*\(\s*\[([\s\S]*?)\]\s*\)/,
  );
  if (!exportMatch) {
    return Array.from(defs.values());
  }

  const activeNames = exportMatch[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return activeNames
    .map((name) => defs.get(name))
    .filter(Boolean);
}

function parseNavbarArray(arrayText) {
  const items = [];
  let i = 0;

  while (i < arrayText.length) {
    const openIdx = arrayText.indexOf('{', i);
    if (openIdx === -1) break;
    const closeIdx = findMatchingBrace(arrayText, openIdx);
    if (closeIdx === -1) break;
    const objBody = arrayText.slice(openIdx + 1, closeIdx);
    const text = extractStringProp(objBody, 'text') || '';
    const nestedMatch = objBody.match(/\bitems\s*:\s*\[/);
    if (nestedMatch) {
      const nestedStart = objBody.indexOf('[', nestedMatch.index);
      let depth = 0;
      let nestedEnd = -1;
      for (let j = nestedStart; j < objBody.length; j += 1) {
        if (objBody[j] === '[') depth += 1;
        else if (objBody[j] === ']') {
          depth -= 1;
          if (depth === 0) {
            nestedEnd = j;
            break;
          }
        }
      }
      if (nestedEnd !== -1) {
        const children = parseNavbarArray(objBody.slice(nestedStart + 1, nestedEnd));
        for (const child of children) {
          items.push({ ...child, group: text || undefined });
        }
      }
    } else {
      const link = extractStringProp(objBody, 'link');
      if (link) {
        items.push({ text, link });
      }
    }
    i = closeIdx + 1;
  }

  return items;
}

export function readNavbarConfig(repoRoot) {
  const navbarPath = path.join(repoRoot, 'docs/.vuepress/navbar.js');
  if (!fs.existsSync(navbarPath)) {
    throw new Error(`Missing navbar config: ${navbarPath}`);
  }
  const stripped = stripJsComments(fs.readFileSync(navbarPath, 'utf8'));
  const exportMatch = stripped.match(
    /export\s+const\s+zhNavbar\s*=\s*defineNavbarConfig\s*\(\s*\[([\s\S]*)\]\s*\)\s*;?/,
  );
  if (!exportMatch) return [];
  return parseNavbarArray(exportMatch[1]);
}

export function scanMarkdownFiles(dir, results = []) {
  if (!fs.existsSync(dir)) return results;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '.vuepress' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanMarkdownFiles(full, results);
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push(full);
    }
  }
  return results.sort();
}

function collectSubdirs(rootDir, currentDir = rootDir, acc = []) {
  if (!fs.existsSync(currentDir)) return acc;
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const full = path.join(currentDir, entry.name);
    acc.push(path.relative(rootDir, full).split(path.sep).join('/'));
    collectSubdirs(rootDir, full, acc);
  }
  return acc.sort();
}

function quickReadPermalink(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const m = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!m) return undefined;
  const pm = m[1].match(/^permalink\s*:\s*['"]?([^\r\n'"]+)['"]?\s*$/m);
  return pm ? pm[1].trim() : undefined;
}

export function listCollectionsSummary(repoRoot) {
  const docsDir = path.join(repoRoot, 'docs');
  const collections = readCollectionsConfig(repoRoot);
  const navbar = readNavbarConfig(repoRoot);
  const registeredDirs = new Set(collections.map((c) => c.dir));

  const allMdFiles = scanMarkdownFiles(docsDir);
  const permalinkOwners = new Map();
  for (const filePath of allMdFiles) {
    const pm = quickReadPermalink(filePath);
    if (!pm) continue;
    const rel = path.relative(repoRoot, filePath).split(path.sep).join('/');
    if (!permalinkOwners.has(pm)) permalinkOwners.set(pm, []);
    permalinkOwners.get(pm).push(rel);
  }

  const enrichedCollections = collections.map((col) => {
    const colDir = path.join(docsDir, col.dir);
    const exists = fs.existsSync(colDir);
    const rootReadme = path.join(colDir, 'README.md');
    const hasRootReadme = fs.existsSync(rootReadme);
    const existingSubdirs = exists ? collectSubdirs(colDir) : [];
    const mdFiles = exists ? scanMarkdownFiles(colDir) : [];
    const noteCount = mdFiles.filter((f) => path.basename(f) !== 'README.md').length;
    const rootPermalink = `${col.linkPrefix}/`;
    const rootPermalinkOwners = permalinkOwners.get(rootPermalink) || [];
    const assetDir = `docs/.vuepress/public/${col.dir}/`;
    const assetDirExists = fs.existsSync(path.join(repoRoot, assetDir));

    return {
      ...col,
      exists,
      hasRootReadme,
      existingSubdirs,
      noteCount,
      rootPermalink,
      rootPermalinkOwners,
      assetDir,
      assetDirExists,
    };
  });

  const anomalies = [];
  for (const col of enrichedCollections) {
    if (!col.exists) {
      anomalies.push({
        type: 'MISSING_COLLECTION_DIR',
        collection: col.dir,
        message: `Registered collection "${col.dir}" directory docs/${col.dir} does not exist.`,
      });
    } else if (!col.hasRootReadme) {
      const owners = col.rootPermalinkOwners.join(', ');
      anomalies.push({
        type: 'MISSING_ROOT_README',
        collection: col.dir,
        message: owners
          ? `docs/${col.dir}/README.md is missing; "${col.rootPermalink}" is currently claimed by: ${owners}. Creating docs/${col.dir}/README.md with permalink "${col.rootPermalink}" would cause a route collision.`
          : `docs/${col.dir}/README.md is missing for registered collection "${col.dir}".`,
      });
    }
  }

  const unregisteredNavbarItems = [];
  for (const item of navbar) {
    if (!item.link || !item.link.startsWith('/') || item.link === '/') continue;
    const topDir = item.link.replace(/^\/+/, '').split('/')[0];
    if (!topDir || registeredDirs.has(topDir)) continue;
    const fullDir = path.join(docsDir, topDir);
    const dirExists = fs.existsSync(fullDir);
    const mdCount = dirExists ? scanMarkdownFiles(fullDir).length : 0;
    const entry = {
      text: item.text,
      link: item.link,
      dir: topDir,
      group: item.group || null,
      dirExists,
      mdCount,
      isEmpty: dirExists && mdCount === 0,
    };
    unregisteredNavbarItems.push(entry);
    anomalies.push({
      type: mdCount === 0 ? 'NAVBAR_EMPTY_UNREGISTERED' : 'NAVBAR_UNREGISTERED_COLLECTION',
      dir: topDir,
      link: item.link,
      message:
        mdCount === 0
          ? `Navbar item "${item.text}" (${item.link}) points to unregistered empty/missing directory docs/${topDir}/ (likely 404).`
          : `Navbar item "${item.text}" (${item.link}) is not registered in docs/.vuepress/collections.js (no sidebar, and nested README.md may be treated as home page in Plume rc.219).`,
    });
  }

  return {
    repoRoot,
    collections: enrichedCollections,
    navbar,
    unregisteredNavbarItems,
    anomalies,
    assetConvention: 'docs/.vuepress/public/<collection>/<topic-slug>/<filename>.<ext>',
    supportedRepls: ['go-repl', 'python-repl', 'rust-repl', 'kotlin-repl'],
  };
}
