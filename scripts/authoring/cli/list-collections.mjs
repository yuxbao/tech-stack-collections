#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { listCollectionsSummary, resolveRepoRoot } from '../core/config-reader.mjs';

function printHelp() {
  console.log(`Usage: node scripts/authoring/cli/list-collections.mjs [options]

Options:
  --repo <path>   Override repository root (default: TECH_NOTES_REPO or script repo)
  --json          Output machine-readable JSON
  --help          Show this help message
`);
}

try {
  const { values } = parseArgs({
    options: {
      repo: { type: 'string' },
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
  const summary = listCollectionsSummary(repoRoot);

  if (values.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`Repo: ${summary.repoRoot}`);
    console.log('\nRegistered Collections:');
    for (const c of summary.collections) {
      const subdirs = c.existingSubdirs.length ? c.existingSubdirs.join(', ') : '(none)';
      console.log(
        `  - ${c.dir.padEnd(10)} prefix=${c.linkPrefix.padEnd(10)} notes=${String(c.noteCount).padEnd(3)} rootReadme=${c.hasRootReadme ? 'yes' : 'NO '} subdirs=[${subdirs}]`,
      );
    }
    if (summary.anomalies.length > 0) {
      console.log('\nAnomalies & Mismatches:');
      for (const a of summary.anomalies) {
        console.log(`  [${a.type}] ${a.message}`);
      }
    }
    console.log(`\nAsset convention: ${summary.assetConvention}`);
    console.log(`Supported REPLs:  ${summary.supportedRepls.join(', ')}`);
  }
  process.exit(0);
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(2);
}
