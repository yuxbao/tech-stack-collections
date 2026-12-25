import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { scanMarkdownFiles } from './config-reader.mjs';

const PERMALINK_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
const PERMALINK_LENGTH = 8;

function unquoteScalar(value) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    const inner = trimmed.slice(1, -1);
    return trimmed.startsWith("'") ? inner.replace(/''/g, "'") : inner.replace(/\\"/g, '"');
  }
  return trimmed;
}

/**
 * Parse YAML frontmatter sufficient for VuePress/Plume markdown files without external dependencies.
 */
export function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    return {
      hasFrontmatter: false,
      raw: '',
      data: {},
      keyLines: {},
      bodyStartLine: 1,
      body: content,
    };
  }

  const raw = match[1];
  const fullHeader = match[0];
  const body = content.slice(fullHeader.length);
  const bodyStartLine = fullHeader.split(/\r?\n/).length + (fullHeader.endsWith('\n') ? 0 : 1);

  const lines = raw.split(/\r?\n/);
  const data = {};
  const keyLines = {};
  let currentListKey = null;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    const lineNo = idx + 2; // line 1 is opening ---
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const listMatch = line.match(/^\s+-\s*(.*)$/);
    if (listMatch && currentListKey) {
      data[currentListKey].push(unquoteScalar(listMatch[1]));
      continue;
    }

    const kvMatch = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
    if (!kvMatch) {
      currentListKey = null;
      continue;
    }

    const key = kvMatch[1];
    const rawVal = kvMatch[2].trim();
    keyLines[key] = lineNo;

    if (rawVal === '') {
      data[key] = [];
      currentListKey = key;
      continue;
    }

    currentListKey = null;

    if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      const inner = rawVal.slice(1, -1).trim();
      data[key] = inner
        ? inner.split(',').map((item) => unquoteScalar(item))
        : [];
      continue;
    }

    if (rawVal === 'true') {
      data[key] = true;
    } else if (rawVal === 'false') {
      data[key] = false;
    } else {
      data[key] = unquoteScalar(rawVal);
    }
  }

  return {
    hasFrontmatter: true,
    raw,
    data,
    keyLines,
    bodyStartLine,
    body,
  };
}

/**
 * Scan docs/**\/*.md and return a Map<permalink, string[] (relative POSIX paths)>.
 */
export function collectExistingPermalinks(repoRoot) {
  const docsDir = path.join(repoRoot, 'docs');
  const index = new Map();
  for (const filePath of scanMarkdownFiles(docsDir)) {
    const content = fs.readFileSync(filePath, 'utf8');
    const fm = parseFrontmatter(content);
    const pm = typeof fm.data.permalink === 'string' ? fm.data.permalink.trim() : '';
    if (!pm) continue;
    const rel = path.relative(repoRoot, filePath).split(path.sep).join('/');
    if (!index.has(pm)) index.set(pm, []);
    index.get(pm).push(rel);
  }
  return index;
}

function randomShortId(length = PERMALINK_LENGTH) {
  const bytes = crypto.randomBytes(length);
  let id = '';
  for (let i = 0; i < length; i += 1) {
    id += PERMALINK_ALPHABET[bytes[i] % PERMALINK_ALPHABET.length];
  }
  return id;
}

export function generatePermalink(linkPrefix, existingPermalinks = new Set(), customSlug) {
  const normalizedPrefix = linkPrefix.startsWith('/')
    ? linkPrefix.replace(/\/+$/, '')
    : `/${linkPrefix.replace(/\/+$/, '')}`;

  const hasPermalink = (pm) =>
    existingPermalinks instanceof Map
      ? existingPermalinks.has(pm)
      : existingPermalinks.has(pm);

  if (customSlug !== undefined && customSlug !== null && customSlug !== '') {
    const slug = String(customSlug).trim();
    if (!/^[a-z0-9-]+$/.test(slug)) {
      const err = new Error(
        `Invalid --slug "${slug}". Only lowercase ASCII letters, digits, and hyphens ([a-z0-9-]+) are allowed.`,
      );
      err.code = 'INVALID_SLUG';
      err.exitCode = 2;
      throw err;
    }
    const candidate = `${normalizedPrefix}/${slug}/`;
    if (hasPermalink(candidate)) {
      const err = new Error(`Permalink collision: "${candidate}" already exists in docs/.`);
      err.code = 'PERMALINK_COLLISION';
      err.exitCode = 1;
      throw err;
    }
    return candidate;
  }

  for (let attempt = 0; attempt < 100; attempt += 1) {
    const candidate = `${normalizedPrefix}/${randomShortId()}/`;
    if (!hasPermalink(candidate)) return candidate;
  }

  throw new Error('Failed to generate a unique 8-character permalink after 100 attempts.');
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatLocalCreateTime(date = new Date()) {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const mm = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return `${y}/${m}/${d} ${hh}:${mm}:${ss}`;
}

export function renderTagsYaml(tags = []) {
  const cleaned = tags
    .map((t) => String(t).trim())
    .filter(Boolean);
  if (cleaned.length === 0) {
    return '  - notes';
  }
  return cleaned.map((t) => `  - ${t}`).join('\n');
}
