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
describe('upstreamSync', () => {
  it('blocks old batches with translation changes and corrects only those files after confirmation', () => {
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
    expect(() => sync.finish()).toThrow(/locales/);
    sync.excludeLegacy();
    expect(sync.status().legacy).toHaveLength(0);
    sync.finish();
    expect(git('show', 'main:kept')).toBe('code');
    expect(git('ls-tree', 'main', 'locales')).toBe('');
  }, 30000);
  it('excludes only root locales, preserves local edits and skips translation-only commits', () => {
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
    resumed.finish();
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
  it('keeps order through skipped conflicts, restart and a skipped cutoff', () => {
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
    resumed.finish();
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
  it('runs a fixed prefix in first-parent order including a merge only once, then advances the checkpoint', () => {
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
    restarted.finish();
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
  it('requires confirmation for empty changes and preserves main on cancellation', () => {
    const { commit, ready, git, local, upstream } = setup();
    const end = commit('base', 'custom');
    const sync = ready();
    sync.start({ ...sync.preview(), end });
    expect(sync.step()).toBe(false);
    expect(sync.step('continue')).toBe(false);
    expect(sync.step('empty')).toBe(true);
    sync.finish(true);
    expect(git('rev-parse', 'HEAD')).toBe(local);
    expect(sync.preview().base).toBe(upstream);
  }, 30000);
  it('stops on a previously recorded source and rejects an unexpected branch switch', () => {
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
    sync.finish();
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
