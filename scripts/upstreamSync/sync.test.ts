// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { createSync } from './sync.mjs';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { force: true, recursive: true });
});
function setup() {
  const root = mkdtempSync(nodePath.join(tmpdir(), 'smai-sync-'));
  roots.push(root);
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
  git('init', '-b', 'main');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'core.hooksPath', 'unused');
  git('config', 'rerere.enabled', 'false');
  const write = (path: string, value: string) =>
    writeFileSync(nodePath.join(root, path), value + '\n');
  const commit = (path: string, value: string) => {
    write(path, value);
    git('add', path);
    git('commit', '-m', value);
    return git('rev-parse', 'HEAD');
  };
  write('package.json', JSON.stringify({ scripts: { 'type-check': 'node check.cjs' } }));
  write(
    'check.cjs',
    "if(require('node:fs').existsSync('broken')) { console.error('example.ts(4,8): error TS2304'); process.exitCode=1; }",
  );
  git('add', 'package.json', 'check.cjs');
  const upstream = commit('base', 'common');
  git('branch', 'canary');
  const local = commit('base', 'custom');
  const create = () => createSync(root, { local, upstream });
  git('switch', 'canary');
  const ready = () => {
    git('switch', 'main');
    git('update-ref', 'refs/remotes/upstream/canary', 'canary');
    return create();
  };
  return { create, ready, write, commit, git, root, local, upstream };
}
function resolvedConflict() {
  const repo = setup();
  const { commit, git, write, ready } = repo;
  write('also', 'included');
  git('add', 'also');
  const source = commit('base', 'conflicting change');
  const end = commit('next', 'later');
  const sync = ready();
  sync.start({ ...sync.preview(), end });
  expect(sync.step()).toBe(false);
  expect(sync.status().conflicts).toEqual(['base']);
  write('base', 'resolved with custom changes');
  git('add', 'base');
  git('commit', '-C', source);
  return { ...repo, source, end, target: git('rev-parse', 'HEAD') };
}

describe('upstreamSync', () => {
  it('auto-commits a complete migration while excluding translations', () => {
    const { root, write, git, ready } = setup();
    const dir = 'packages/database/migrations/';
    mkdirSync(nodePath.join(root, dir, 'meta'), { recursive: true });
    mkdirSync(nodePath.join(root, 'locales'));
    write('locales/de', 'translation');
    write(
      dir + 'meta/_journal.json',
      JSON.stringify({ entries: [{ idx: 0, tag: '0000_initial', when: 3 }] }),
    );
    write(dir + 'meta/0000_snapshot.json', JSON.stringify({ id: 'first', tables: {} }));
    write(dir + '0000_initial.sql', 'SELECT 1;');
    git('add', 'packages', 'locales');
    git('commit', '-m', 'initial migration');
    const end = git('rev-parse', 'HEAD');
    const sync = ready();
    sync.start({ ...sync.preview(), end });
    expect(sync.step(), sync.state.batch.error).toBe(true);
    expect(sync.status().migration).toEqual({ latest: '0000_initial' });
    expect(git('ls-tree', 'HEAD', 'locales')).toBe('');
    expect(git('log', '-1', '--format=%B')).toContain(end);
  }, 30000);

  it('stops a clean Git pick with a missing snapshot and rechecks the staged repair', async () => {
    const { root, write, git, ready, local, create } = setup();
    const dir = 'packages/database/migrations/';
    mkdirSync(nodePath.join(root, dir, 'meta'), { recursive: true });
    const journal = dir + 'meta/_journal.json';
    const snapshot = dir + 'meta/0000_snapshot.json';
    const sql = dir + '0000_create_users.sql';
    const entry = { idx: 0, tag: '0000_create_users', when: 100 };
    write(journal, JSON.stringify({ entries: [entry] }));
    write(sql, 'CREATE TABLE users(id int);');
    git('add', dir);
    git('commit', '-m', 'missing snapshot');
    const end = git('rev-parse', 'HEAD');
    const sync = ready();
    sync.start({ ...sync.preview(), end });
    expect(sync.step()).toBe(false);
    expect(git('rev-parse', 'HEAD')).toBe(local);
    expect(sync.status().conflicts).toEqual([]);
    expect(sync.status().migration?.error).toContain('0000_snapshot.json');
    write(snapshot, JSON.stringify({ id: 'a', tables: {} }));
    expect(sync.status().migration?.error).toContain('0000_snapshot.json');
    git('add', snapshot);
    const resumed = create();
    expect(resumed.step('continue')).toBe(true);
    expect(git('log', '-1', '--format=%B')).toContain(end);
    const target = git('rev-parse', 'HEAD');
    git('rm', snapshot);
    git('commit', '-m', 'lost snapshot');
    await expect(resumed.finish(false, git('rev-parse', 'HEAD'))).rejects.toThrow(/快照/);
    expect(git('rev-parse', 'main')).toBe(local);
    expect(resumed.state.batch.head).toBe(target);
  }, 30000);

  it('rejects renumbered history and accepts only the linked migration repair after conflict', () => {
    const { root, write, git, ready, create } = setup();
    const dir = 'packages/database/migrations/';
    const journal = dir + 'meta/_journal.json';
    const vault = { idx: 0, tag: '0000_vault', when: 100 };
    const user = { idx: 0, tag: '0000_user_bio', when: 101 };
    const addMigration = (entry: typeof user, id: string) => {
      mkdirSync(nodePath.join(root, dir, 'meta'), { recursive: true });
      write(journal, JSON.stringify({ entries: [entry] }));
      write(dir + entry.tag + '.sql', 'SELECT 1;');
      write(dir + 'meta/0000_snapshot.json', JSON.stringify({ id, tables: {} }));
      git('add', dir);
      git('commit', '-m', entry.tag);
    };
    addMigration(user, 'upstream');
    const end = git('rev-parse', 'HEAD');
    git('switch', 'main');
    addMigration(vault, 'local');
    const sync = ready();
    sync.start({ ...sync.preview(), end });
    expect(sync.step()).toBe(false);
    write(journal, JSON.stringify({ entries: [user, { ...vault, idx: 1 }] }));
    write(dir + 'meta/0000_snapshot.json', JSON.stringify({ id: 'local', tables: {} }));
    git('add', dir);
    expect(sync.status().conflicts).toEqual([]);
    expect(sync.status().migration?.error).toMatch(/0000_vault/);
    expect(sync.status().migration?.error).toContain('编号重复');
    expect(sync.status().migration?.error).toContain('时间戳没有递增');
    expect(sync.step('continue')).toBe(false);
    expect(sync.state.batch.error).toMatch(/0001_snapshot/);
    const fixed = { ...user, idx: 1, tag: '0001_user_bio' };
    git('mv', dir + user.tag + '.sql', dir + fixed.tag + '.sql');
    write(journal, JSON.stringify({ entries: [vault, fixed] }));
    const snapshot = dir + 'meta/0001_snapshot.json';
    write(snapshot, JSON.stringify({ id: 'next', prevId: 'upstream', tables: {} }));
    git('add', dir);
    expect(sync.step('continue')).toBe(false);
    expect(sync.state.batch.error).toContain('prevId');
    write(snapshot, JSON.stringify({ id: 'next', prevId: 'local', tables: {} }));
    mkdirSync(nodePath.join(root, 'packages/database/tests'), { recursive: true });
    write('packages/database/tests/userBioMigration.test.ts', '// regression');
    write('unrelated', 'keep out');
    git('add', 'packages', 'unrelated');
    expect(sync.step('continue')).toBe(false);
    expect(sync.state.batch.error).toContain('额外文件');
    git('stash', 'push', '--', 'unrelated');
    expect(create().step('continue')).toBe(true);
    expect(git('log', '-1', '--format=%B')).toContain(end);
  }, 30000);

  it('records a resolved conflict without a trailer only after explicit confirmation', () => {
    const { create, git, local, source, target, end } = resolvedConflict();
    const sync = create();
    expect(sync.step('continue')).toBe(false);
    expect(sync.step('skip')).toBe(false);
    expect(sync.status().recovery).toMatchObject({ source, target, paths: ['also', 'base'] });
    expect(sync.state.batch.index).toBe(0);
    sync.confirmResolved(source, target);
    const resumed = create();
    expect(resumed.state.batch.queue[0]).toMatchObject({ local: target, reason: '人工确认已合并' });
    expect(resumed.state.batch.index).toBe(1);
    expect(resumed.state.batch.pending).toBe(false);
    expect(() => resumed.confirmResolved(source, target)).toThrow();
    expect(git('rev-parse', 'HEAD')).toBe(target);
    expect(resumed.step()).toBe(true);
    expect(git('log', '-1', '--format=%B')).toContain(end);
    expect(git('rev-parse', 'HEAD^')).toBe(target);
    expect(git('rev-parse', 'main')).toBe(local);
  }, 30000);
  it('revalidates both SHAs, branch, parent and conflict evidence on confirmation', () => {
    const { create, git, source, target, commit } = resolvedConflict();
    const sync = create();
    const batch = sync.state.batch;
    expect(sync.status().recovery.target).toBe(target);
    expect(() => sync.confirmResolved(batch.head, target)).toThrow();
    expect(() => sync.confirmResolved(source, batch.head)).toThrow();
    batch.queue[0].conflicts = [];
    expect(() => sync.confirmResolved(source, target)).toThrow(/冲突/);
    batch.queue[0].conflicts = ['base'];
    git('switch', '-c', 'other');
    expect(() => sync.confirmResolved(source, target)).toThrow();
    git('switch', batch.branch);
    const extra = commit('extra', 'extra');
    expect(() => sync.confirmResolved(source, target)).toThrow();
    expect(() => sync.confirmResolved(source, extra)).toThrow(/父提交/);
    expect(create().state.batch.index).toBe(0);
  }, 30000);
  it('rejects mismatched metadata, foreign source trailers and unexpected paths', () => {
    const { create, git, source, write, root } = resolvedConflict();
    const sync = create();
    function reject(pattern: RegExp) {
      expect(sync.status().recovery.error).toMatch(pattern);
      expect(() => sync.confirmResolved(source, git('rev-parse', 'HEAD'))).toThrow(pattern);
      expect(sync.state.batch.index).toBe(0);
    }
    git('commit', '--amend', '-m', 'conflicting change', '-m', 'different body');
    reject(/提交信息/);
    const other = '(cherry picked from commit ' + sync.state.batch.head + ')';
    git('commit', '--amend', '-m', 'conflicting change', '-m', other);
    reject(/来源标记/);
    git('commit', '--amend', '-C', source, '--author=Other <other@example.invalid>');
    reject(/作者/);
    git('rm', 'also');
    git('commit', '--amend', '-C', source);
    reject(/路径/);
    mkdirSync(nodePath.join(root, 'locales'));
    write('locales/unexpected', 'changed');
    git('add', 'locales/unexpected');
    git('commit', '--amend', '-C', source);
    reject(/locales/);
  }, 30000);
  it('blocks a failed check, persists diagnostics and rechecks an explicitly reviewed repair', async () => {
    const { commit, git, ready, create, local, upstream } = setup();
    const end = commit('broken', 'broken');
    const sync = ready();
    sync.start({ ...sync.preview(), end });
    expect(sync.step()).toBe(true);
    await sync.finish();
    expect(git('rev-parse', 'main')).toBe(local);
    const retry = create();
    expect(retry.state.checkpoint.upstream).toBe(upstream);
    expect(retry.state.batch.check.output).toContain('example.ts(4,8): error TS2304');
    expect(git('branch', '--show-current')).toBe(retry.state.batch.branch);
    const target = commit('check.cjs', "console.log('fixed')");
    await expect(retry.finish()).rejects.toThrow(/核对新增提交/);
    expect(retry.status().candidate.fixes[0].sha).toBe(target);
    await retry.finish(false, target);
    expect(git('rev-parse', 'main')).toBe(target);
    expect(retry.state.last.check.passed).toBe(true);
    expect(retry.state.checkpoint.upstream).toBe(end);
  }, 30000);
  it('refuses to merge when HEAD changed during the check', async () => {
    const { commit, git, ready, local } = setup();
    const end = commit('file', 'update');
    const sync = ready();
    sync.start({ ...sync.preview(), end });
    sync.step();
    const pending = sync.finish();
    await expect(sync.finish()).rejects.toThrow(/进行中/);
    commit('extra', 'extra');
    await expect(pending).rejects.toThrow(/核对最新提交/);
    expect(git('rev-parse', 'main')).toBe(local);
  }, 30000);
  it('blocks old batches with translation changes and corrects only those files after confirmation', async () => {
    const { root, write, commit, git, ready } = setup();
    mkdirSync(nodePath.join(root, 'locales'));
    write('locales/legacy', 'translation');
    git('add', 'locales/legacy');
    const end = commit('kept', 'code');
    const sync = ready();
    sync.start({ ...sync.preview(), end });
    git('cherry-pick', '-x', end);
    sync.state.batch.pending = true;
    expect(sync.step()).toBe(true);
    expect(sync.status().legacy).toEqual(['locales/legacy']);
    await expect(sync.finish()).rejects.toThrow(/locales/);
    sync.excludeLegacy();
    expect(sync.status().legacy).toHaveLength(0);
    await sync.finish();
    expect(git('show', 'main:kept')).toBe('code');
    expect(git('ls-tree', 'main', 'locales')).toBe('');
  }, 30000);
  it('excludes only root locales, preserves local edits and skips translation-only commits', async () => {
    const { root, write, commit, git, ready, create } = setup();
    mkdirSync(nodePath.join(root, 'locales'));
    mkdirSync(nodePath.join(root, 'packages', 'locales'), { recursive: true });
    commit('locales/test', 'translation');
    write('locales/test', 'new translation');
    git('add', 'locales/test');
    const end = commit('packages/locales/default', 'source');
    const sync = ready();
    mkdirSync(nodePath.join(root, 'locales'), { recursive: true });
    commit('locales/test', 'custom');
    write('locales/test', 'unfinished');
    sync.start({ ...sync.preview(), end });
    expect(sync.step()).toBe(true);
    expect(sync.state.batch.queue[0].reason).toContain('locales/');
    const resumed = create();
    expect(resumed.step()).toBe(true);
    expect(git('log', '-1', '--format=%B')).toContain(end);
    await resumed.finish();
    expect(git('show', 'main:packages/locales/default')).toBe('source');
    expect(git('show', 'main:locales/test')).toBe('custom');
    expect(readFileSync(nodePath.join(root, 'locales/test'), 'utf8').trim()).toBe('unfinished');
    expect(create().preview().queue).toHaveLength(0);
  }, 30000);
  it('resumes mixed code conflicts using original source and blocks staged locales', () => {
    const { root, write, commit, git, ready, create } = setup();
    mkdirSync(nodePath.join(root, 'locales'));
    write('locales/language', 'upstream');
    git('add', 'locales/language');
    const end = commit('base', 'conflict');
    const sync = ready();
    sync.start({ ...sync.preview(), end });
    expect(sync.step()).toBe(false);
    const resumed = create();
    expect(resumed.status().own).toBe(true);
    expect(resumed.status().conflicts).toEqual(['base']);
    mkdirSync(nodePath.join(root, 'locales'), { recursive: true });
    write('locales/personal', 'private');
    write('base', 'merged');
    git('add', 'base', 'locales/personal');
    expect(resumed.step('continue')).toBe(false);
    expect(resumed.state.batch.error).toContain('locales/');
    git('rm', '--cached', 'locales/personal');
    expect(resumed.step('continue')).toBe(true);
    expect(git('log', '-1', '--format=%B')).toContain(end);
    expect(git('ls-tree', 'HEAD', 'locales')).toBe('');
  }, 30000);
  it('keeps order through skipped conflicts, restart and a skipped cutoff', async () => {
    const { commit, ready, create, git, local } = setup();
    commit('one', 'one');
    const conflict = commit('base', 'conflicting');
    commit('two', 'two');
    const end = commit('end', 'omit');
    const next = commit('next', 'later');
    const sync = ready();
    const plan = { ...sync.preview(), end };
    expect(() => sync.start({ ...plan, skip: [next] })).toThrow(/略过/);
    sync.start({ ...plan, skip: [conflict, end] });
    expect(sync.step()).toBe(true);
    const resumed = create();
    for (let i = 0; i < 3; i++) expect(resumed.step()).toBe(true);
    await resumed.finish();
    expect(git('log', '--reverse', '--format=%s', local + '..main')).toBe('one\ntwo');
    expect(git('show', 'main:base')).toBe('custom');
    expect(resumed.state.last.queue[1].reason).toContain('略过');
    expect(
      create()
        .preview()
        .queue.map((row) => row.sha),
    ).toEqual([next]);
  }, 30000);
  it('blocks skipping unresolved changes and resumes after an explicit abort', () => {
    const { commit, ready, git } = setup();
    commit('base', 'conflict');
    const end = commit('after', 'later');
    const sync = ready();
    sync.start({ ...sync.preview(), end });
    expect(sync.step()).toBe(false);
    expect(sync.step('skip')).toBe(false);
    expect(sync.status().conflicts).toEqual(['base']);
    git('cherry-pick', '--abort');
    expect(sync.step('skip')).toBe(true);
    expect(sync.step()).toBe(true);
    expect(git('show', 'HEAD:base')).toBe('custom');
    expect(git('show', 'HEAD:after')).toBe('later');
  }, 30000);
  it('runs a fixed prefix in first-parent order including a merge only once, then advances the checkpoint', async () => {
    const { git, ready, commit, create, local } = setup();
    const first = commit('first', 'one');
    git('switch', '-c', 'side');
    commit('side', 'side');
    git('switch', 'canary');
    const second = commit('second', 'two');
    git('merge', '--no-ff', 'side', '-m', 'merge');
    const third = git('rev-parse', 'HEAD');
    const fourth = commit('fourth', 'four');
    const sync = ready();
    const plan = sync.preview();
    expect(plan.queue.map((row) => row.sha)).toEqual([first, second, third, fourth]);
    sync.start({ ...plan, end: third });
    expect(sync.step()).toBe(true);
    const restarted = create();
    expect(restarted.step()).toBe(true);
    expect(restarted.step()).toBe(true);
    expect(restarted.step()).toBe(false);
    expect(git('rev-parse', 'main')).toBe(local);
    expect(git('show', 'HEAD:side')).toBe('side');
    expect(git('log', '--reverse', '--format=%s', local + '..HEAD')).toBe('one\ntwo\nmerge');
    await restarted.finish();
    expect(
      create()
        .preview()
        .queue.map((row) => row.sha),
    ).toEqual([fourth]);
  }, 30000);
  it('pauses on conflict, rejects unrelated staged files and resumes after restart', () => {
    const { create, git, commit, ready, write, root } = setup();
    const first = commit('base', 'upstream');
    const end = commit('next', 'next');
    const sync = ready();
    sync.start({ ...sync.preview(), end });
    expect(sync.step()).toBe(false);
    expect(sync.status().conflicts).toEqual(['base']);
    const again = create();
    expect(again.step('continue')).toBe(false);
    write('base', 'custom plus upstream');
    write('unrelated', 'private');
    git('add', 'base', 'unrelated');
    expect(again.step('continue')).toBe(false);
    expect(again.state.batch.index).toBe(0);
    git('stash', 'push', '--', 'unrelated');
    expect(again.step('continue')).toBe(true);
    expect(git('log', '-1', '--format=%B')).toContain(first);
    expect(readFileSync(nodePath.join(root, 'base'), 'utf8').trim()).toBe('custom plus upstream');
    expect(again.step()).toBe(true);
    expect(again.state.batch.index).toBe(2);
  }, 30000);
  it('requires confirmation for empty changes and preserves main on cancellation', async () => {
    const { commit, ready, git, local, upstream } = setup();
    const end = commit('base', 'custom');
    const sync = ready();
    sync.start({ ...sync.preview(), end });
    expect(sync.step()).toBe(false);
    expect(sync.step('continue')).toBe(false);
    expect(sync.step('empty')).toBe(true);
    await sync.finish(true);
    expect(git('rev-parse', 'HEAD')).toBe(local);
    expect(sync.preview().base).toBe(upstream);
  }, 30000);
  it('stops on a previously recorded source and rejects an unexpected branch switch', async () => {
    const { commit, git, ready } = setup();
    const end = commit('again', 'already');
    const sync = ready();
    git('cherry-pick', '-x', end);
    const plan = sync.preview();
    expect(plan.queue[0].duplicate).toBe(true);
    sync.start({ ...plan, end });
    expect(sync.step()).toBe(false);
    const branch = git('branch', '--show-current');
    git('switch', 'main');
    expect(sync.step('duplicate')).toBe(false);
    git('switch', branch);
    expect(sync.step('duplicate')).toBe(true);
    await sync.finish();
    expect(sync.preview().queue).toHaveLength(0);
  }, 30000);
  it('blocks dirty workspaces, rewritten history and stale previews', () => {
    const { commit, ready, write, git } = setup();
    const end = commit('up', 'up');
    const sync = ready();
    const plan = sync.preview();
    expect(() => sync.start({ ...plan, end, tip: 'other' })).toThrow(/预览/);
    write('mine', 'mine');
    expect(() => sync.start({ ...plan, end })).toThrow(/工作区/);
    git(
      'update-ref',
      'refs/remotes/upstream/canary',
      git('commit-tree', 'HEAD^{tree}', '-m', 'replacement'),
    );
    expect(() => sync.preview()).toThrow(/第一父链/);
  }, 30000);
});
