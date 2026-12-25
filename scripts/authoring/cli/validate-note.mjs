#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { resolveRepoRoot } from '../core/config-reader.mjs';
import { validateRepo } from '../core/validator.mjs';

function printHelp() {
  console.log(`Usage: node scripts/authoring/cli/validate-note.mjs [<file-or-dir>...] [options]

Options:
  --all           Validate every Markdown note under docs/
  --strict        Fail (exit 1) if any warnings are reported
  --repo <path>   Override repository root
  --json          Output machine-readable JSON
  --help          Show this help message
`);
}

try {
  const { values, positionals } = parseArgs({
    options: {
      repo: { type: 'string' },
      all: { type: 'boolean', default: false },
      strict: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
    allowPositionals: true,
    strict: true,
  });

  if (values.help) {
    printHelp();
    process.exit(0);
  }

  if (!values.all && positionals.length === 0) {
    console.error('Error: Specify one or more file/directory paths, or pass --all.');
    process.exit(2);
  }

  const repoRoot = resolveRepoRoot(values.repo);
  const report = validateRepo(repoRoot, positionals, {
    all: values.all,
    strict: values.strict,
  });

  if (values.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const r of report.results) {
      if (r.errors.length === 0 && r.warnings.length === 0) continue;
      console.log(`\n${r.file}`);
      for (const e of r.errors) {
        console.log(`  ERROR   [${e.rule}] L${e.line}: ${e.message}`);
      }
      for (const w of r.warnings) {
        console.log(`  WARNING [${w.rule}] L${w.line}: ${w.message}`);
      }
    }
    if (report.repoWarnings.length > 0) {
      console.log('\n[Repository Config Warnings]');
      for (const w of report.repoWarnings) {
        console.log(`  WARNING [${w.rule}]: ${w.message}`);
      }
    }
    console.log(
      `\nChecked ${report.checkedFiles} file(s): ${report.summary.errors} error(s), ${report.summary.warnings} warning(s) -> ${report.ok ? 'PASS' : 'FAIL'}`,
    );
  }

  process.exit(report.ok ? 0 : 1);
} catch (err) {
  if (err && typeof err.exitCode === 'number') {
    console.error(`Error [${err.code || 'ERROR'}]: ${err.message}`);
    process.exit(err.exitCode);
  }
  console.error(`Error: ${err.message}`);
  process.exit(2);
}
