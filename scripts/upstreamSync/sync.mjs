import { execFile, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import nodePath from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { inspectMigrations, migrations } from './migrations.mjs';

async function typeCheck(cwd) {
  const windows = process.platform === 'win32';
  try {
    await promisify(execFile)(
      windows ? 'cmd.exe' : 'bun',
      windows ? ['/d', '/s', '/c', 'bun run type-check'] : ['run', 'type-check'],
      {
        cwd,
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
        env: { ...process.env, NO_COLOR: '1' },
      },
    );
    return '';
  } catch (error) {
    const message = [error.stdout, error.stderr].filter(Boolean).join('\n').trim() || error.message;
    return message.length > 64000 ? message.slice(0, 64000) + '\n… 输出过长，已截断。' : message;
  }
}

const initial = {
  local: 'b1023101935f1df548ea97a026af3b2042b10286',
  upstream: 'bc58ab421b80ca327e7973004e387da3d309c880',
};
const remote = 'refs/remotes/upstream/canary';
const lines = (s) => s.split('\n').filter(Boolean);
const files = (s) => s.split('\0').filter(Boolean);
const requireState = (ok, message) => {
  if (!ok) throw new Error(message);
};

export function createSync(cwd, seed = initial) {
  const git = (...args) => invoke({}, ...args);
  function invoke({ input, author, checkMigration }, ...args) {
    try {
      return execFileSync('git', args, {
        cwd,
        encoding: 'utf8',
        windowsHide: true,
        maxBuffer: 64 * 1024 * 1024,
        input,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          ...process.env,
          ...author,
          GIT_EDITOR: checkMigration ? 'node "$SMAI_MIGRATION_CHECK"' : 'true',
          SMAI_MIGRATION_CHECK: fileURLToPath(
            new URL('./migrations.mjs', import.meta.url),
          ).replaceAll('\\', '/'),
          GIT_TERMINAL_PROMPT: '0',
          GIT_OPTIONAL_LOCKS: '0',
        },
      }).replace(/\n$/, '');
    } catch (error) {
      const msg =
        [error.stderr, error.stdout].filter(Boolean).join('\n') ||
        'Git 执行失败，请检查仓库和分支。';
      throw new Error(msg.replaceAll(/https?:\/\/[^/\s]+@/g, 'https://***@').slice(0, 3000), {
        cause: error,
      });
    }
  }
  const dir = git('rev-parse', '--absolute-git-dir');
  const folder = nodePath.join(dir, 'smaihub-sync');
  const file = nodePath.join(folder, 'state.json');
  const read = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null);
  const write = (path, value) => {
    mkdirSync(folder, { recursive: true });
    const tmp = path + '.' + randomUUID();
    writeFileSync(tmp, JSON.stringify(value, null, 2));
    renameSync(tmp, path);
  };
  const state = read(file) || { checkpoint: seed, batch: null };
  const save = () => write(file, state);
  const head = () => git('rev-parse', 'HEAD');
  const branch = () => git('branch', '--show-current');
  const picking = () => {
    const ref = nodePath.join(dir, 'CHERRY_PICK_HEAD');
    return existsSync(ref) ? readFileSync(ref, 'utf8').trim() : '';
  };
  const conflicts = () => files(git('diff', '--name-only', '--diff-filter=U', '-z'));
  const staged = () => files(git('diff', '--cached', '--name-only', '--no-renames', '-z'));
  function idle() {
    for (const op of [
      'MERGE_HEAD',
      'REVERT_HEAD',
      'rebase-apply',
      'rebase-merge',
      'sequencer',
      'BISECT_START',
    ]) {
      requireState(!existsSync(nodePath.join(dir, op)), '已有 Git 操作进行中，请先处理 ' + op);
    }
  }
  const isLocale = (path) => path === 'locales' || path.startsWith('locales/');
  const ensureNoLocales = (paths) =>
    requireState(!paths.some(isLocale), '暂存区包含 locales/，请先移出这些文件。');
  // Use Git trees so the excluded changes never reach the working directory or index.
  function filteredPick(row) {
    const parent = row.sha + '^1';
    const locale = git('ls-tree', parent, '--', 'locales');
    if (locale === git('ls-tree', row.sha, '--', 'locales')) return row.sha;
    row.excluded = 'locales/';
    const tree = treeWithLocales(row.sha, locale);
    if (tree === git('rev-parse', parent + '^{tree}')) return null;
    const [name, email, date, message] = git(
      'show',
      '-s',
      '--format=%an%x00%ae%x00%aI%x00%B',
      row.sha,
    ).split('\0');
    return invoke(
      {
        author: { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_AUTHOR_DATE: date },
        input: message.trimEnd() + '\n\n(cherry picked from commit ' + row.sha + ')\n',
      },
      'commit-tree',
      tree,
      '-p',
      parent,
      '--no-gpg-sign',
    );
  }
  function treeWithLocales(sha, locale) {
    const entries = lines(git('-c', 'core.quotePath=true', 'ls-tree', sha)).filter(
      (entry) => !entry.endsWith('\tlocales'),
    );
    if (locale) entries.push(locale);
    return invoke(
      { input: entries.length ? entries.join('\n') + '\n' : '' },
      'mktree',
      '--missing',
    );
  }
  function legacyPaths(b) {
    return files(git('diff', '--no-renames', '--name-only', '-z', b.main, b.head, '--', 'locales'));
  }
  function excludeLegacy() {
    const b = state.batch;
    requireState(b && b.index === b.queue.length, '请先处理当前批次。');
    guard(b);
    clean();
    const paths = legacyPaths(b);
    requireState(
      paths.length && !git('status', '--porcelain', '-uall', '--', 'locales'),
      '请先检查 locales/ 的本地改动。',
    );
    const tree = treeWithLocales(b.head, git('ls-tree', b.main, '--', 'locales'));
    const correction = invoke(
      { input: '🌐 保留同步前的 locales/ 翻译\n' },
      'commit-tree',
      tree,
      '-p',
      b.head,
      '--no-gpg-sign',
    );
    git('cherry-pick', correction);
    const updated = head();
    requireState(
      git('rev-parse', updated + '^') === b.head && git('rev-parse', updated + '^{tree}') === tree,
      '请核对翻译排除结果。',
    );
    b.head = updated;
    b.localeCorrection = { paths, local: updated };
    save();
  }
  const isTool = (path) =>
    /^(Upstream-Sync\.cmd|scripts\/upstreamSync\/(server\.mjs|sync\.mjs|migrations\.mjs|sync\.test\.ts|index\.html|panel\.js|panel\.css|README\.md))$/.test(
      path,
    );
  const untracked = () =>
    files(git('ls-files', '--others', '--exclude-standard', '-z')).filter(
      (path) => !isTool(path) && !isLocale(path),
    );
  function clean() {
    idle();
    requireState(!picking(), '还有未结束的 cherry-pick。');
    ensureNoLocales(staged());
    // A fresh download of this tool can run before its files are committed.
    const dirty = files(git('status', '--porcelain=v1', '-z', '-uall')).filter(
      (entry) =>
        !(
          (entry.startsWith('?? ') && isTool(entry.slice(3))) ||
          (state.batch && entry.startsWith(' M ') && isTool(entry.slice(3))) ||
          ((entry.startsWith('?? ') || entry.startsWith(' ')) && isLocale(entry.slice(3)))
        ),
    );
    requireState(
      !dirty.length,
      '请先保存并提交或暂存到 stash，工作区有改动\n' + dirty.slice(0, 8).join('\n'),
    );
  }
  function ancestry() {
    const { local } = state.checkpoint;
    requireState(
      git('merge-base', local, 'refs/heads/main') === local,
      '本地 main 缺少上次同步记录，请核对历史。',
    );
  }
  function preview() {
    requireState(!state.batch, '请先处理当前批次。');
    ancestry();
    const base = state.checkpoint.upstream;
    const tip = git('rev-parse', '--verify', remote);
    const history = lines(
      git('log', '--first-parent', '--reverse', '--format=%H %P%x09%cs%x09%s', base + '..' + tip),
    );
    let prev = base;
    const queue = history.map((line) => {
      const [parents, date, ...rest] = line.split('\t');
      const [sha, first, second] = parents.split(' ');
      requireState(first === prev, '上次同步点不在 canary 第一父链上。请核对上游历史，已停止。');
      prev = sha;
      return { sha, date, title: rest.join(' '), merge: Boolean(second) };
    });
    requireState(prev === tip, '上游历史回退，已停止。');
    // Use exact trailers, never subjects or timestamps, as evidence of previous picks.
    const log = git('log', '--format=%B', state.checkpoint.local + '..refs/heads/main');
    const sources = new Set(
      [...log.matchAll(/^\(cherry picked from commit ([a-f0-9]{40})\)$/gm)].map((m) => m[1]),
    );
    for (const row of queue) row.duplicate = sources.has(row.sha);
    return { base, tip, queue, main: git('rev-parse', 'refs/heads/main') };
  }
  function refresh() {
    requireState(!state.batch, '当前队列已锁定。');
    git('fetch', '--no-tags', '--no-recurse-submodules', 'upstream', 'refs/heads/canary:' + remote);
    return preview();
  }
  function start(plan) {
    const p = preview();
    const end = p.queue.findIndex((row) => row.sha === plan.end);
    requireState(
      end >= 0 && plan.base === p.base && plan.main === p.main && plan.tip === p.tip,
      '预览已变化，请刷新后重新选择。',
    );
    const queue = p.queue.slice(0, end + 1);
    const { skip = [] } = plan;
    requireState(Array.isArray(skip), '略过列表无效。');
    const excluded = new Set(skip);
    requireState(
      excluded.size === skip.length &&
        queue.filter((row) => excluded.has(row.sha)).length === skip.length,
      '略过列表包含重复或本批范围以外的提交。',
    );
    for (const row of queue) if (excluded.has(row.sha)) row.skip = true;
    requireState(branch() === 'main' && head() === p.main, '请在 main 分支开始同步。');
    clean();
    const id = randomUUID();
    const name = 'codex/upstream-' + p.queue[end].sha.slice(0, 10) + '-' + id.slice(0, 6);
    git('switch', '-c', name, p.main);
    state.batch = {
      id,
      branch: name,
      base: p.base,
      main: p.main,
      head: p.main,
      queue,
      index: 0,
    };
    save();
  }
  function guard(b) {
    requireState(b && branch() === b.branch, '请切回本批次同步分支。');
    idle();
    requireState(head() === b.head, '同步分支有额外提交，已暂停。请检查历史。');
  }
  function advance(b, row, local, reason) {
    row.local = local;
    row.reason = reason;
    b.head = local || b.head;
    b.index++;
    b.pending = false;
    b.error = '';
    save();
  }
  function capture(b, row) {
    if (picking() !== (row.pick || row.sha)) return;
    row.conflicts = conflicts();
    row.paths = [...new Set([...staged(), ...row.conflicts])];
    save();
  }
  function migrationStatus(base, target, paths) {
    try {
      const check = inspectMigrations(git, base, target, paths);
      return check && { latest: check.latest };
    } catch (error) {
      return { error: error.message };
    }
  }
  function recovery(b, currentBranch) {
    const row = b?.queue[b.index];
    if (!row || !b.pending || currentBranch !== b.branch || picking()) return null;
    const target = head();
    if (target === b.head) return null;
    const source = row.sha;
    const metadata = (sha) => git('show', '-s', '--format=%P%x00%an%x00%ae%x00%B', sha).split('\0');
    try {
      idle();
      const [parent, name, email, message] = metadata(target);
      requireState(parent === b.head, '父提交不匹配。请核对同步分支是否多了提交或合并记录。');
      inspectMigrations(git, parent, target, row.paths);
      if (lines(message).includes('(cherry picked from commit ' + source + ')'))
        return { source, target, marked: true };

      // An editor may have completed our conflicted pick without preserving Git's -x line.
      requireState(
        !/^\s*\(cherry picked from commit\b/im.test(message),
        '本地提交有其他来源标记。',
      );
      const recorded = new Set(row.paths);
      requireState(
        row.pick && row.conflicts?.length && row.conflicts.every((path) => recorded.has(path)),
        '缺少本条的完整冲突记录，无法核对本地提交。',
      );
      const [, author, address, original] = metadata(source);
      requireState(name === author && email === address, '本地提交的作者与上游不一致。');
      requireState(message.trimEnd() === original.trimEnd(), '本地提交信息与上游不一致。');
      const paths = files(git('diff', '--no-renames', '--name-only', '-z', parent, target));
      requireState(!paths.some(isLocale), '本地提交包含根目录 locales/ 改动。');
      requireState(
        paths.length === recorded.size && paths.every((path) => recorded.has(path)),
        '本地提交的变更路径与冲突时记录的文件清单不一致。',
      );
      return { source, target, paths };
    } catch (error) {
      return { source, target, error: error.message };
    }
  }
  function confirmResolved(source, target) {
    const b = state.batch;
    const match = recovery(b, branch());
    requireState(
      match && !match.marked && match.source === source && match.target === target,
      '待确认的提交已变化，请点击「检查状态」重新核对。',
    );
    requireState(!match.error, match.error);
    requireState(
      branch() === b.branch && head() === target && !picking(),
      '分支已变化，请重新核对。',
    );
    // Only acknowledge the reviewed commit. A separate continue runs the usual clean-worktree check.
    advance(b, b.queue[b.index], target, '人工确认已合并');
  }
  function step(action = 'pick') {
    const b = state.batch;
    if (!b || b.index === b.queue.length) return false;
    const row = b.queue[b.index];
    try {
      // A process may have stopped after Git committed but before the state rename.
      const match = b.pending && recovery(b, branch());
      if (match) {
        requireState(match.marked, match.error || '缺少来源标记，请核对本地提交后确认已合并。');
        advance(b, row, match.target);
        return true;
      }
      guard(b);
      const active = picking();
      if (action === 'skip' || row.skip) {
        requireState(!active, '请先在 VS Code 中止当前 cherry-pick，再检查状态并略过。');
        clean();
        row.skip = true;
        advance(b, row, null, '用户主动略过');
        return true;
      }
      if (active) {
        requireState(
          active === (row.pick || row.sha) && b.pending,
          '检测到其他 cherry-pick，已暂停。',
        );
        requireState(action === 'continue' || action === 'empty', '请检查当前提交并确认继续。');
        requireState(!conflicts().length, '请在 VS Code 解决冲突并暂存已解决的文件。');
        requireState(
          !files(git('diff', '--name-only', '--no-renames', '-z')).some(
            (path) => !isLocale(path) && !isTool(path),
          ) && !untracked().length,
          '还有未暂存或未跟踪的文件，请先检查。',
        );
        const paths = staged();
        ensureNoLocales(paths);
        if (action === 'empty') {
          requireState(!paths.length, '暂存区不为空，无法跳过。');
          git('cherry-pick', '--quit');
          advance(b, row, null, '已人工确认无差异');
          return true;
        }
        requireState(paths.length, '没有待提交差异，请核对后确认空提交。');
        const check = inspectMigrations(git, b.head, '', row.paths);
        requireState(
          paths.every((path) => row.paths?.includes(path) || check?.allowed.has(path)),
          '暂存区包含额外文件，请移出后重试。',
        );
        invoke({ checkMigration: Boolean(check) }, 'cherry-pick', '--continue');
      } else {
        clean();
        if (row.duplicate) {
          requireState(action === 'duplicate', 'main 已记录此来源，请确认是否已纳入。');
          advance(b, row, null, 'main 已有来源记录，人工确认');
          return true;
        }
        requireState(action !== 'empty' && action !== 'duplicate', '当前状态已变化。');
        const pick = filteredPick(row);
        if (!pick) {
          advance(b, row, null, '仅修改 locales/，已排除');
          return true;
        }
        row.pick = pick;
        delete row.paths;
        b.pending = true;
        b.error = '';
        save();
        const checkMigration = Boolean(
          git('diff', '--name-only', pick + '^1', pick, '--', migrations),
        );
        invoke(
          { checkMigration },
          'cherry-pick',
          ...(checkMigration ? ['--edit'] : []),
          ...(pick === row.sha ? ['-x'] : []),
          ...(pick === row.sha && row.merge ? ['-m', '1'] : []),
          pick,
        );
      }
      const current = head();
      requireState(
        git('rev-parse', current + '^') === b.head && branch() === b.branch,
        '提交父节点或分支异常。',
      );
      advance(b, row, current);
      return true;
    } catch (error) {
      if (!row.paths && b.pending) capture(b, row);
      b.error = error.message;
      save();
      return false;
    }
  }
  function candidate(b) {
    const target = git('rev-parse', 'refs/heads/' + b.branch);
    if (target === b.head) return { target, fixes: [] };
    const log = lines(
      git('log', '--reverse', '--first-parent', '--format=%H %P%x09%s', b.head + '..' + target),
    );
    let parent = b.head;
    const fixes = [];
    for (const line of log) {
      const [refs, ...title] = line.split('\t');
      const [sha, base, merge] = refs.split(' ');
      if (base !== parent || merge) return null;
      fixes.push({ sha, title: title.join(' ') });
      parent = sha;
    }
    return parent === target ? { target, fixes } : null;
  }
  let checking = false;
  async function finish(cancel = false, expected) {
    requireState(!checking, '全仓类型检查进行中。');
    const b = state.batch;
    requireState(b, '没有活动批次。');
    if (cancel) return finalize(true);
    requireState(b.index === b.queue.length, '尚未执行完毕。');
    const next = candidate(b);
    requireState(
      next && next.target === (expected || b.head),
      '同步分支已变化，请点击「检查状态」核对新增提交。',
    );
    const { target, fixes } = next;
    function validate() {
      requireState(
        branch() === b.branch && head() === target,
        '请切回同步分支并检查状态，核对最新提交。',
      );
      clean();
      requireState(git('rev-parse', 'refs/heads/main') === b.main, 'main 已变化，请核对差异。');
      requireState(
        !git('diff', '--name-only', b.main, target, '--', 'locales'),
        '本批包含 locales/ 改动，已阻止合入。',
      );
    }
    // Recovery after a successful fast-forward interrupted before the state file was written.
    if (branch() === 'main' && head() === b.head && b.check?.passed && b.check.target === b.head)
      return finalize(false);
    validate();
    inspectMigrations(git, b.main, target);
    checking = true;
    try {
      const output = await typeCheck(cwd);
      b.check = { target, passed: !output, output, at: new Date().toISOString() };
      if (output) {
        save();
        return;
      }
      validate();
      if (fixes.length) {
        b.fixes = [...(b.fixes || []), ...fixes];
        b.head = target;
      }
      save();
      finalize(false);
    } finally {
      checking = false;
    }
  }
  function finalize(cancel) {
    const b = state.batch;
    requireState(b, '没有活动批次。');
    const onMain = branch() === 'main';
    if (!onMain) guard(b);
    requireState(!cancel || !onMain || head() === b.main, 'main 已变化，请核对批次是否已合入。');
    clean();
    requireState(cancel || b.index === b.queue.length, '尚未执行完毕。');
    if (!cancel) {
      inspectMigrations(git, b.main, b.head);
      requireState(
        !git('diff', '--name-only', b.main, b.head, '--', 'locales'),
        '本批已提交的改动包含 locales/，请核对同步分支，已阻止合入。',
      );
      requireState(git('rev-parse', 'refs/heads/' + b.branch) === b.head, '同步分支已变化。');
      const current = git('rev-parse', 'refs/heads/main');
      requireState(current === b.main || current === b.head, 'main 已变化，请核对差异。');
    }
    if (!onMain) git('switch', 'main');
    requireState(branch() === 'main', '切回 main 失败。');
    if (!cancel) {
      if (head() !== b.head) git('merge', '--ff-only', b.head);
      requireState(head() === b.head, '未能快进至目标提交。');
      state.checkpoint = { local: b.head, upstream: b.queue.at(-1).sha };
    }
    state.last = { ...b, cancelled: cancel, finished: new Date().toISOString() };
    write(nodePath.join(folder, b.id + '.json'), state.last);
    state.batch = null;
    save();
  }
  function status() {
    const b = state.batch;
    const active = b && picking();
    const currentBranch = branch();
    const match = recovery(b, currentBranch);
    const own = Boolean(
      active &&
      b.pending &&
      active === (b.queue[b.index]?.pick || b.queue[b.index]?.sha) &&
      currentBranch === b.branch,
    );
    const unresolved = own ? conflicts() : [];
    const paths = own ? staged() : [];
    const next = b && b.index === b.queue.length ? candidate(b) : null;
    const migration =
      own && !unresolved.length && paths.length
        ? migrationStatus(b.head, '', b.queue[b.index].paths)
        : next
          ? migrationStatus(b.main, next.target)
          : null;
    return {
      ...state,
      checking,
      migration,
      candidate: next,
      legacy: b && b.index === b.queue.length ? legacyPaths(b) : [],
      editor: 'vscode://file/' + cwd.replaceAll('\\', '/').replace(/^\//, ''),
      branch: currentBranch,
      recovery: match?.marked ? null : match,
      conflicts: unresolved,
      staged: paths,
      own,
    };
  }
  return { start, step, confirmResolved, excludeLegacy, finish, preview, refresh, status, state };
}
