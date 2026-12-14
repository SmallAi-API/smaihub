# API 管理一次性清理

适用于已完成工作区表迁移的 PostgreSQL 数据库。脚本从仓库根目录运行，使用应用的 DATABASE\_URL、KEY\_VAULTS\_SECRET 和可选的 KEY\_VAULTS\_FALLBACK\_SECRET。禁止将环境变量、用户数据或凭证粘贴进命令及工单。

## 执行前

1. 确认目标库、受影响范围和可恢复备份。先在签发平台撤销或轮换已泄露的密钥。备份和历史副本仍可能含有旧值。

2. 用同一版本的代码和依赖运行预演。预演使用只读事务，不创建批次表。

   ```powershell
   bun scripts/resetProviders.ts --dry-run
   ```

   Windows 通过 SSH 将本地 15432 转发至服务器的 5432 时，可在命令末尾加 `--ssh-tunnel`。该参数只在脚本进程内将 `my-postgres:5432` 指向 `127.0.0.1:15432`，不会建立隧道或修改文件。预演和正式执行须使用同一目标。通过认证的空白凭证没有可清除的字段，脚本会保留原值。

   ```powershell
   bun --env-file="$HOME\.smaihub-cleanup.env" scripts/resetProviders.ts --dry-run --ssh-tunnel
   ```

3. 核对 keys（三家含 apiKey 字段的记录数）、customProviders、customModels、referencedAgents。personal 是个人配置行数，workspaces 是涉及的工作区数。referencedAgents 仅统计直接引用 openai 或待删除服务商的智能体。检查定时任务和历史绑定，通知受影响用户重新选择模型。

4. ambiguous 或 invalidVaults 非零时整批退出，状态码 2。核实来源冲突、历史表结构及加密配置。不要手工覆盖异常凭证。alreadyApplied 为 true 表示已执行，计数不再代表当前存量。

## 维护窗口

关闭所有客户端访问并排空在途请求和写入任务。保持维护模式直到全部新版本实例、前端和清理脚本一起就绪。新版客户端带有本批次标识，清理前不能让用户用新版界面载入旧值。更新旧版 CLI，刷新桌面端和浏览器。

获得目标库的正式清理授权后，在维护窗口内执行一次。

```powershell
bun scripts/resetProviders.ts --apply --maintenance-confirmed
```

脚本需要 public 模式建表权限及目标表读写权限。事务锁定 ai\_providers 和 ai\_models 的写入，等待锁超过 5 秒则失败。保留内置三家的非密钥配置，删除来源为 custom 的服务商及其所有模型，包含自建同名 openai。来源为 custom 的 smai 或 newapi 会阻止整批执行。忽略其他内置服务商及搜索凭证。

## 验证

核对 applied 为 true 及与预演一致的计数。异常断开时重新预演，检查 public.smai\_provider\_resets 中本批次的完成状态。不要删除批次标记。重复执行不会清理新 Key。

在测试账户验证两家列表、旧详情链接、无 Key 时的错误和重新配置。检查工作区和个人账户。恢复服务后监控异常调用和费用。单独回退应用不会恢复数据，禁止把泄露的 Key 恢复到可用状态。
