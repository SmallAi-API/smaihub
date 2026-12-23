const el = (id) => document.getElementById(id);
const short = (sha) => sha.slice(0, 10);
const node = (tag, label, cls = '') => {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = label;
  return n;
};
const omitted = new Set();
const selectedSkips = (p) => p.queue.slice(0, cutoff + 1).filter((entry) => omitted.has(entry.sha));
let state,
  cutoff,
  timer,
  busy = false;
async function request(action = 'status') {
  if (busy) return;
  busy = true;
  clearTimeout(timer);
  el('error').hidden = true;
  el('fetch').disabled = true;
  el('fetch').textContent = action === 'fetch' ? '正在获取…' : '刷新上游';
  const { batch, plan } = state || {};
  const input = { action, id: batch?.id, index: batch?.index };
  if (action === 'confirmResolved') {
    input.source = state.recovery.source;
    input.target = state.recovery.target;
  }
  if (action === 'finish') {
    input.target = state.candidate?.target;
    el('badge').textContent = '检查中';
    el('actions').replaceChildren();
    el('detail').replaceChildren(node('p', '正在运行全仓类型检查，通过后将自动合入本地 main…'));
  }
  if (action === 'start')
    Object.assign(input, {
      base: plan.base,
      main: plan.main,
      tip: plan.tip,
      end: plan.queue[cutoff].sha,
      skip: selectedSkips(plan).map((entry) => entry.sha),
    });
  try {
    const response = await fetch('/api', {
      method: 'POST',
      headers: {
        'X-Sync-Token': document.querySelector('meta[name=session]').content,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
    });
    if (response.status === 403) throw new Error('会话已更新，请重新载入页面。');
    const result = await response.json();
    if (result.error) throw new Error(result.error);
    state = result;
    if (state.batch || plan?.base !== state.plan?.base) omitted.clear();
    if (state.plan && (!plan || plan.tip !== state.plan.tip || plan.base !== state.plan.base)) {
      const selected =
        plan && cutoff < plan.queue.length - 1
          ? state.plan.queue.findIndex((row) => row.sha === plan.queue[cutoff].sha)
          : -1;
      cutoff = selected >= 0 ? selected : state.plan.queue.length - 1;
    }
    render();
    if (state.checking) timer = setTimeout(() => request(), 1500);
    else if (state.running) timer = setTimeout(() => request(), 450);
  } catch (err) {
    if (action === 'finish') render();
    el('error').textContent = err.message;
    el('error').hidden = false;
  } finally {
    busy = false;
    el('fetch').disabled = false;
    el('fetch').textContent = state?.batch ? '检查状态' : '刷新上游';
  }
}
function button(label, fn, primary = false) {
  const btn = node('button', label, primary ? 'primary' : '');
  btn.onclick = () => {
    if (!busy) fn();
  };
  el('actions').append(btn);
}
function command(label, action, message, primary = true) {
  button(
    label,
    () => {
      if (!message || window.confirm(message)) request(action);
    },
    primary,
  );
}
function renderRecovery(detail, row, recovery) {
  const { source, target, paths, error } = recovery;
  const pair = '上游 ' + short(source) + ' → 本地 ' + short(target);
  detail.append(node('p', pair));
  if (error) {
    detail.append(node('pre', error), node('p', '请在 VS Code 核对提交历史，再点「检查状态」。'));
  } else {
    el('badge').textContent = '待确认';
    const list = node('details', '', 'skipped');
    list.append(node('summary', '查看全部 ' + paths.length + ' 个变更路径'));
    for (const path of paths) list.append(node('p', path));
    detail.append(
      node('p', '本地提交缺少来源标记。父提交、作者、提交信息和变更路径均与记录匹配。'),
      node('p', '请核对以下 ' + row.conflicts.length + ' 个冲突文件的合并结果。'),
    );
    for (const path of row.conflicts) detail.append(node('p', path));
    detail.append(list);
    command(
      '确认已合并',
      'confirmResolved',
      [pair, '已核对冲突处理结果？确认后只登记本条，后续同步和合入 main 需另行操作。'].join('\n'),
    );
  }
  button('在 VS Code 打开项目', () => {
    window.location.href = state.editor;
  });
}
function render() {
  const { batch: b, plan: p, running, branch, conflicts, staged, own, last } = state;
  const q = (b || p).queue;
  const row = b && q[b.index];
  const done = b && !row;
  const skipped = b ? q.filter((entry) => entry.skip) : selectedSkips(p);
  const included = cutoff + 1 - skipped.length;
  const note = skipped.length ? ' · 略过 ' + skipped.length + ' 条' : '';
  el('branch').textContent = '本地 · ' + (branch || 'HEAD 分离');
  el('badge').textContent = b ? (done ? '等待合入' : running ? '同步中' : '已暂停') : '本地记录';
  el('count').textContent = b
    ? '已处理 ' + b.index + ' / ' + q.length + ' 条' + note
    : q.length
      ? '同步 ' + included + ' 条' + note + '，共 ' + q.length + ' 条'
      : '本地记录没有新增提交';
  el('range').textContent =
    short((b || p).base) + ' → ' + short(b ? q.at(-1).sha : q[cutoff]?.sha || p.tip);
  el('progress').hidden = !b;
  if (b) {
    el('progress').max = q.length;
    el('progress').value = b.index;
  }
  el('actions').replaceChildren();
  const detail = el('detail');
  detail.replaceChildren();
  if (skipped.length) {
    const summary = node('details', '', 'skipped');
    summary.append(node('summary', '查看略过清单（' + skipped.length + '）'));
    for (const entry of skipped) summary.append(node('p', short(entry.sha) + '　' + entry.title));
    detail.append(
      summary,
      node('p', '合入 main 后，下次从截止位置之后继续。请检查后续提交是否依赖略过的改动。'),
    );
  }
  let hint;
  if (!b) {
    hint = q.length
      ? '用「同步至此」选择终点，点「略过」排除单条。搜索只筛选显示，其余提交按原顺序执行。'
      : '点击「刷新上游」获取 GitHub 上最新的 canary 提交。';
    if (q.length)
      command(
        included ? '开始同步 ' + included + ' 条' : '仅记录略过',
        'start',
        '将从 main 新建并切换到同步分支，截止 ' +
          short(q[cutoff].sha) +
          '。同步 ' +
          included +
          ' 条，略过 ' +
          skipped.length +
          ' 条。' +
          (skipped.length ? '合入后略过的提交不再自动排队。' : '') +
          '确认开始？',
      );
    if (skipped.length)
      button('恢复本批略过项', () => {
        for (const entry of skipped) omitted.delete(entry.sha);
        render();
      });
    if (cutoff < q.length - 1)
      button('选到最新', () => {
        cutoff = q.length - 1;
        render();
      });
    if (last)
      detail.append(node('p', (last.cancelled ? '上次已取消 · ' : '上次已合入 · ') + last.branch));
  } else {
    hint = '同步分支 ' + b.branch;
    if (done)
      button('在 VS Code 打开项目', () => {
        window.location.href = state.editor;
      });
    if (row)
      detail.append(node('p', '第 ' + (b.index + 1) + ' 条　' + short(row.sha) + '　' + row.title));
    const migration = state.migration;
    if (migration?.error) {
      el('badge').textContent = '迁移检查未通过';
      detail.append(node('pre', migration.error));
      detail.append(
        node(
          'p',
          done
            ? '在同步分支提交修复后，点击「检查状态」。'
            : '暂存修复后，点击「检查状态」重新核对。',
        ),
      );
    } else if (migration) {
      detail.append(node('p', '迁移日志与快照检查通过 · ' + migration.latest));
    }
    if (state.checking) {
      el('badge').textContent = '检查中';
      el('actions').replaceChildren();
      detail.append(node('p', '正在运行全仓类型检查，通过后将自动合入本地 main…'));
    } else if (running) command('本条完成后暂停', 'pause');
    else {
      if (done && state.legacy?.length) {
        detail.append(node('pre', '旧批次仍有翻译差异\n' + state.legacy.join('\n')));
        command(
          '排除旧批次翻译',
          'excludeLegacy',
          '将在当前同步分支新增一条提交，让以上 ' +
            state.legacy.length +
            ' 个翻译文件与本批开始时的 main 一致。确认执行？',
        );
      } else if (done) {
        const check = b.check;
        const fixes = state.candidate?.fixes || [];
        if (check?.output) {
          el('badge').textContent = '上次检查未通过';
          detail.append(
            node(
              'p',
              '上次检查的提交为 ' +
                short(check.target) +
                '。请在同步分支修复并提交，再点「检查状态」核对修复提交。',
            ),
          );
          const log = node('pre', check.output);
          detail.append(log);
          button('复制给 Codex', async () => {
            const report = [
              '请在当前同步分支修复以下全仓类型检查错误，保留本地二次开发和 locales/，完成后重新验证。',
              '分支 ' + b.branch,
              '检查提交 ' + check.target,
              '上游范围 ' + b.base + '..' + b.queue.at(-1).sha,
              'bun run type-check',
              check.output,
            ].join('\n');
            try {
              await navigator.clipboard.writeText(report);
              detail.append(node('p', '已复制，可粘贴到 Codex。'));
            } catch {
              const selection = window.getSelection();
              selection.selectAllChildren(log);
              detail.append(node('p', '已选中错误信息，请按 Ctrl+C 复制。'));
            }
          });
        }
        if (fixes.length)
          detail.append(
            node(
              'pre',
              '待合入的本地修复提交\n' + fixes.map((f) => short(f.sha) + ' ' + f.title).join('\n'),
            ),
          );
        detail.append(node('p', '合入前自动运行全仓类型检查。检查失败时保留当前批次和同步分支。'));
        if (!migration?.error)
          command(
            check?.output ? '重新检查并合入 main' : '合入 main',
            'finish',
            (fixes.length ? '本次包含 ' + fixes.length + ' 条额外提交。' : '') +
              '确认运行全仓类型检查并在通过后更新本地 main 和同步点？' +
              (skipped.length ? '略过的 ' + skipped.length + ' 条不再自动排队。' : ''),
          );
      } else if (state.recovery) {
        renderRecovery(detail, row, state.recovery);
      } else if (own) {
        detail.append(
          node(
            'pre',
            conflicts.length
              ? '待解决文件\n' + conflicts.join('\n')
              : '已暂存 ' + staged.length + ' 个文件\n' + staged.join('\n'),
          ),
        );
        detail.append(node('p', '在 VS Code 的源代码管理中解决冲突并暂存，回到面板检查状态。'));
        button('在 VS Code 打开项目', () => {
          window.location.href = state.editor;
        });
        if (!migration?.error) command('继续同步', 'continue', '确认仅提交本次解决的文件并继续？');
        if (!conflicts.length && !staged.length)
          command('确认无差异', 'empty', '确认这条提交无需改动？将记录原因并继续。', false);
      } else if (row.duplicate)
        command('确认已纳入', 'duplicate', 'main 已记录相同的来源 SHA，确认跳过本条并继续？');
      else command('继续同步', 'continue');
      if (row && !own && !row.skip && !state.recovery)
        command(
          '略过当前条并继续',
          'skip',
          '略过 ' + short(row.sha) + ' 并继续执行？合入后这条提交不再自动排队。',
          false,
        );
      if (b.error && !state.recovery) {
        const more = node('details', '');
        more.append(node('summary', '查看 Git 提示'), node('pre', b.error));
        more.open = !own;
        detail.append(more);
      }
      if (own)
        detail.append(
          node(
            'p',
            '要略过当前条或取消本批，请先保存需要保留的修改，在 VS Code 中中止当前 cherry-pick，再点击「检查状态」。',
          ),
        );
      if (!own && !state.recovery)
        command(
          '取消本批',
          'cancel',
          '切回 main，保留同步分支和报告，不更新同步点。确认取消？',
          false,
        );
    }
  }
  el('hint').textContent = hint + '　自动排除根目录 locales/，保留 packages/locales/ 的改动。';
  if ((b || last) && !running)
    button('下载报告', () => {
      const a = node('a', '');
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(b || last, null, 2)], { type: 'application/json' }),
      );
      a.download = 'sync-' + (b || last).id + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 500);
    });
  renderList();
}
function renderList() {
  if (!state) return;
  const { batch: b, plan: p } = state;
  const term = el('search').value.trim().toLowerCase();
  const frag = document.createDocumentFragment();
  (b || p).queue.forEach((row, i) => {
    if (![row.sha, row.title, row.local || ''].join(' ').toLowerCase().includes(term)) return;
    const current = i === (b ? b.index : cutoff);
    const item = node('div', '', 'row' + (current ? ' current' : !b && i > cutoff ? ' out' : ''));
    const content = node('div', '');
    const link = node('a', short(row.sha));
    link.href = 'https://github.com/lobehub/lobe-chat/commit/' + row.sha;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const meta = node('p', '');
    meta.append(
      link,
      '　' +
        row.date +
        (row.merge ? '　合并提交' : '') +
        (row.excluded ? '　已排除 locales/' : '') +
        (row.duplicate ? '　已有来源记录' : '') +
        (row.local ? '　→ ' + short(row.local) : '') +
        (row.local && row.reason ? '　' + row.reason : ''),
    );
    content.append(node('div', row.title), meta);
    item.append(node('small', String(i + 1)), content);
    const skip = b ? row.skip : omitted.has(row.sha);
    if (skip) {
      item.classList.add('omitted');
      if (!b) meta.append('　已选略过');
    }
    if (!b) {
      const toggle = node('button', skip ? '恢复' : '略过', 'toggle');
      toggle.id = 'toggle-' + row.sha;
      toggle.setAttribute('aria-label', toggle.textContent + '第 ' + (i + 1) + ' 条');
      toggle.onclick = () => {
        if (busy) return;
        if (skip) omitted.delete(row.sha);
        else omitted.add(row.sha);
        render();
        el(toggle.id)?.focus({ preventScroll: true });
      };
      item.append(toggle);
    }
    if (!b && !current) {
      const choose = node('button', '同步至此');
      choose.onclick = () => {
        if (!busy) {
          cutoff = i;
          render();
          window.scrollTo(0, 0);
        }
      };
      item.append(choose);
    } else
      item.append(
        node(
          'strong',
          !b
            ? '截止位置'
            : row.skip
              ? i < b.index
                ? '已略过'
                : '将略过'
              : row.local
                ? '已提交'
                : row.excluded && row.reason && !row.local
                  ? '已排除'
                  : row.reason
                    ? '已确认'
                    : current
                      ? '当前'
                      : '等待',
        ),
      );
    frag.append(item);
  });
  if (!frag.childNodes.length)
    frag.append(node('div', term ? '没有匹配的提交' : '暂无待同步提交', 'empty'));
  el('list').replaceChildren(frag);
}
el('fetch').onclick = () => request(state?.batch ? 'status' : 'fetch');
el('search').oninput = renderList;
request();
