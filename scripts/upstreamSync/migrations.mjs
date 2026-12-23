import { execFileSync } from 'node:child_process';
import nodePath from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

export const migrations = 'packages/database/migrations/';
const journal = migrations + 'meta/_journal.json';
const number = (i) => String(i).padStart(4, '0');
const snapshot = (idx) => migrations + 'meta/' + number(idx) + '_snapshot.json';
const split = (value) => value.split('\0').filter(Boolean);

export function inspectMigrations(git, base, target = '', sourcePaths = []) {
  const diff = target ? [base, target] : ['--cached', base];
  const changed = split(
    git('diff', '--no-renames', '--name-only', '-z', ...diff, '--', migrations),
  );
  const source = sourcePaths.filter((p) => p.startsWith(migrations));
  if (!changed.length && !source.length) return null;
  const before = new Set(split(git('ls-tree', '-r', '--name-only', '-z', base, '--', migrations)));
  const after = new Set(
    split(
      target
        ? git('ls-tree', '-r', '--name-only', '-z', target, '--', migrations)
        : git('ls-files', '--cached', '-z', '--', migrations),
    ),
  );
  const read = (ref, path) => {
    try {
      return JSON.parse(git('show', ref + ':' + path));
    } catch {
      throw new Error('无法读取迁移文件 ' + path + '，请检查文件和 JSON 格式。');
    }
  };
  const history = before.has(journal) ? read(base, journal).entries : [];
  const entries = after.has(journal) ? read(target, journal).entries : null;
  if (!Array.isArray(entries) || !entries.length) throw new Error('迁移日志缺失或为空 ' + journal);
  const errors = new Set();
  const allowed = new Set();
  const expected = new Set();
  const sql = (tag) => migrations + tag + '.sql';
  const suffix = (path) => path.slice(migrations.length).replace(/^\d+_/, '');
  const sources = source.filter((path) => path.endsWith('.sql'));
  const appended = entries.slice(history.length);
  const original = history.find((entry, i) => !isDeepStrictEqual(entries[i], entry));
  if (original)
    errors.add('本地迁移历史被改写，请保留 ' + original.tag + ' 及其原始编号和时间戳。');
  for (const path of changed) {
    if (
      before.has(path) &&
      (path.endsWith('.sql') || (path.endsWith('_snapshot.json') && after.has(path)))
    ) {
      errors.add('已有迁移不能覆盖或改写 ' + path);
    }
  }
  const prefixes = new Set();
  for (const [i, entry] of entries.entries()) {
    const { idx, tag, when } = entry;
    const prefix = String(tag).split('_')[0];
    if (prefixes.has(prefix)) errors.add('迁移编号重复 ' + prefix + '（' + tag + '）');
    prefixes.add(prefix);
    if (idx !== i || !String(tag).startsWith(number(i) + '_') || /[\\/]/.test(tag))
      errors.add('迁移编号与日志顺序不符，' + tag + ' 应为 ' + number(i));
    if (!Number.isSafeInteger(when) || (i && when <= entries[i - 1].when))
      errors.add('迁移时间戳没有递增 ' + tag);
    const path = sql(tag);
    expected.add(path);
    if (!after.has(path)) errors.add('缺少 SQL 文件 ' + path);
  }
  for (const path of changed) {
    if (path.endsWith('.sql') && after.has(path) && !expected.has(path))
      errors.add('SQL 未登记到迁移日志 ' + path);
    if (
      after.has(path) &&
      path.endsWith('_snapshot.json') &&
      !entries.some(({ idx }) => snapshot(idx) === path)
    )
      errors.add('快照编号没有对应的迁移 ' + path);
  }
  // Historical snapshots are pruned. Validate the newly appended chain against the local tip.
  const first = Math.min(history.length, entries.length - 1);
  let previous =
    first > 0 && before.has(snapshot(first - 1)) ? read(base, snapshot(first - 1)) : null;
  for (let i = first; i < entries.length; i++) {
    const file = snapshot(i);
    if (!after.has(file)) {
      if (!target || i >= entries.length - 10) errors.add('缺少迁移快照 ' + file);
      previous = null;
      continue;
    }
    const current = read(target, file);
    if (
      !current?.id ||
      !current.tables ||
      (previous && (current.prevId !== previous.id || current.id === previous.id))
    )
      errors.add('快照格式或 prevId 继承关系错误 ' + file);
    previous = current;
    if (i < history.length || !source.includes(journal)) continue;
    const path = sql(entries[i].tag);
    if (sources.some((p) => suffix(p) === suffix(path))) {
      allowed.add(path);
      allowed.add(file);
      const name = suffix(path)
        .slice(0, -4)
        .replaceAll(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
      allowed.add('packages/database/tests/' + name + 'Migration.test.ts');
    }
  }
  for (const path of sources) {
    if (!before.has(path) && !appended.some(({ tag }) => suffix(sql(tag)) === suffix(path)))
      errors.add('缺少上游迁移 ' + path + '，重新编号时请保留迁移名称。');
  }
  if (errors.size)
    throw new Error(
      '数据库迁移检查未通过\n' +
        [...errors].slice(0, 10).join('\n') +
        '\n请保留本地历史，从 ' +
        number(history.length) +
        ' 开始重新生成并核对 SQL、日志和快照。',
    );
  return { allowed, latest: entries.at(-1).tag };
}

// Git invokes this editor after its hooks have populated the commit index. Rejecting the
// edit keeps CHERRY_PICK_HEAD and the staged changes available for the normal continue flow.
if (process.argv[1] && nodePath.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const git = (...args) =>
      execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const paths = split(
      git(
        'diff',
        '--no-renames',
        '--name-only',
        '-z',
        'CHERRY_PICK_HEAD^1',
        'CHERRY_PICK_HEAD',
        '--',
        migrations,
      ),
    );
    inspectMigrations(git, 'HEAD', '', paths);
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 1;
  }
}
