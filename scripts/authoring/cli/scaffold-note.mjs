#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { resolveRepoRoot } from '../core/config-reader.mjs';
import { ARCHETYPES, scaffoldNote } from '../core/scaffold.mjs';

function printHelp() {
  console.log(`Usage: node scripts/authoring/cli/scaffold-note.mjs [options]

Required:
  --collection <name>    Registered collection dir (java, golang, cs, frontend)
  --filename <name>      Note filename (.md optional)
  --title <title>        Human-readable title for frontmatter
  --archetype <type>     One of: ${ARCHETYPES.join(', ')}

Optional:
  --subdir <path>        Subdirectory under docs/<collection>/ (e.g. Juc, 数据库/MySQL)
  --tags <csv>           Comma-separated tags (e.g. "golang,context,concurrency")
  --slug <slug>          Custom permalink suffix ([a-z0-9-]+); default: 8-char random ID
  --force                Overwrite target file if it already exists
  --allow-unregistered   Allow writing to a directory not in collections.js
  --repo <path>          Override repository root
  --json                 Output machine-readable JSON
  --help                 Show this help message
`);
}

try {
  const { values } = parseArgs({
    options: {
      repo: { type: 'string' },
      collection: { type: 'string' },
      subdir: { type: 'string', default: '' },
      filename: { type: 'string' },
      title: { type: 'string' },
      archetype: { type: 'string' },
      tags: { type: 'string', default: '' },
      slug: { type: 'string' },
      force: { type: 'boolean', default: false },
      'allow-unregistered': { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
    strict: true,
  });

  if (values.help) {
    printHelp();
    process.exit(0);
  }

  const repoRoot = resolveRepoRoot(values.repo);
  const tags = values.tags
    ? values.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  const result = scaffoldNote({
    repoRoot,
    collection: values.collection,
    subdir: values.subdir,
    filename: values.filename,
    title: values.title,
    archetype: values.archetype,
    tags,
    slug: values.slug,
    force: values.force,
    allowUnregistered: values['allow-unregistered'],
  });

  if (values.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`Created:    ${result.relativePath}`);
    console.log(`Permalink:  ${result.permalink}`);
    console.log(`CreateTime: ${result.createTime}`);
    console.log(`Archetype:  ${result.archetype}`);
    for (const w of result.warnings) {
      console.log(`WARNING: ${w}`);
    }
  }
  process.exit(0);
} catch (err) {
  if (err && typeof err.exitCode === 'number') {
    console.error(`Error [${err.code || 'ERROR'}]: ${err.message}`);
    process.exit(err.exitCode);
  }
  console.error(`Error: ${err.message}`);
  process.exit(2);
}
