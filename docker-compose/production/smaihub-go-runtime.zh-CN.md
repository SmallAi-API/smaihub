# SMAI.AI 生产运维手册・SmallAi 与独立 Go Agent Runtime

适用于宝塔 Nginx、单台 Linux amd64 主机、Docker Compose 和 PostgreSQL 17。基线为 2027-01-01 上线的 `2.0.4`，提交 `870e8f365fa83d88b7508ad8792dcd1dcf565b22`。本文记录实际部署，并给出今后的操作方案。示例命令在生产服务器的 Bash 终端执行，源码对比在 Git 工作区执行。本文不含密码、私钥或完整环境文件。

**上线前先确认三件事：备份能恢复、两个镜像来自同一提交、没有待处理的旧任务会被遗弃。** 单机只有一个 Worker 和一个 Gateway，两个 Watchdog 不能保证无中断升级。涉及重建时安排维护窗口。

| 要做的事             | 从哪里开始                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------- |
| 查看现状、重建环境   | [部署基线](#baseline) · [首次部署顺序](#install) · [配置清单](#settings)                 |
| 更新版本、改环境变量 | [变更前](#before) · [版本升级](#upgrade) · [按变更范围重建](#changes)                    |
| 迁移、续签、恢复     | [证书与密钥](#tls) · [迁移服务器](#move) · [回退](#rollback)                             |
| 判断上线是否成功     | [验收命令](#verify) · [故障定位](#issues) · [交接记录](#record) · [编排模板](#templates) |

<a id="baseline"></a>

## 1. 已上线的结构与验证边界

浏览器通过主站创建任务，SmallAi 决定执行引擎、签发浏览器票据并执行服务端工具。Go Worker 调用模型、写 PostgreSQL、将执行状态保存在独立 Redis，向 Go Gateway 发布事件。Watchdog 检查无人处理的任务。原有设备网关、旧引擎、主应用缓存和 QStash 继续运行。

```text
浏览器 ─ HTTPS ─ www.smallai.asia ─ SmallAi (lobe)
浏览器 ─ WSS ─ go-gateway.smallai.asia/v2/ws ─ Nginx ─ 127.0.0.1:18082 ─ runtime-gw:8082
SmallAi (smai-host:8443) ⇄ mTLS ⇄ Worker (smai-worker:8443) ─ mTLS → runtime-gw:8443
Worker + 两个 Watchdog ─→ my-postgres:5432 / lobehub_staging
Worker + 两个 Watchdog ─→ 同一网络空间的 127.0.0.1:6379 / DB 0
```

| 位置 / 服务    | 生产配置                                                                                               | 更新时注意                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| 宝塔主应用项目 | 服务 `lobe`，容器 `SmallAi`，`wasskayyy/smaihub:2.0.4`，回环端口 3210                                  | 使用原宝塔项目。保留 `lobe-network` 与 `smai-qstash-net`、旧网关及 `AGENT_RUNTIME_MODE=queue`               |
| 搜索同步       | `smai-fts-search-sync`，同一主镜像，`/bin/node /app/fts-search-elasticsearch-sync.cjs`                 | 独立维护，未见 Compose 项目标签。保留 ES 环境、证书、原启动参数和超时脚本。主应用升级不会自动更新它         |
| 数据库         | `my-postgres`，ParadeDB PG17，`/data/postgres17`，本次约 50 GB                                         | `lobehub_staging` 是线上实际库名。按当前主应用连接核实，切勿仅凭名称判断。Go 角色为 `lobehub_agent_runtime` |
| Go 项目        | `/www/docker/smai-go`，项目名 `smai-go`，外部网络 `lobe-network`                                       | 自动合并 `compose.yaml` 和 `compose.override.yaml`。显式指定 `-f` 时必须同时列出两份                        |
| 其他依赖       | 旧 `lobehub-gateway`、`smai-redis`、`smai-qstash`、SearXNG、Valkey、Browserless、RustFS、Elasticsearch | 独立核对版本、持久化和访问地址。QStash 当前用 `dev` 模式，迁机前另评估待投递任务与持久性                    |

四个 Go 服务共用 `wasskayyy/smaihub-runtime:2.0.4`。镜像基于 scratch，无 Shell、无默认启动命令。这个镜像不包含独立 Go API 或独立 OIDC 服务。

| Compose 服务 / 容器                 | 进程             | 宿主机回环映射                     | 内存上限 / GOMEMLIMIT        | 停止宽限 |
| ----------------------------------- | ---------------- | ---------------------------------- | ---------------------------- | -------- |
| `runtime-store` / `smai-go-redis`   | `redis:7-alpine` | 19091→9091、19092→9092、19093→9093 | 512 MiB / Redis 数据 256 MiB | 1 分钟   |
| `runtime-gw` / `smai-go-gateway`    | `/gateway`       | 18082→8082、19090→9090             | 256 / 192 MiB                | 2 分钟   |
| `worker` / `smai-go-worker`         | `/worker`        | 19091，映射在 Redis                | 1024 / 832 MiB               | 60 分钟  |
| `watchdog-1` / `smai-go-watchdog-1` | `/watchdog`      | 19092，映射在 Redis                | 128 / 96 MiB                 | 1 分钟   |
| `watchdog-2` / `smai-go-watchdog-2` | `/watchdog`      | 19093，映射在 Redis                | 128 / 96 MiB                 | 1 分钟   |

**已验证**：两个镜像在 [发布工作流](https://github.com/SmallAi-API/smaihub/actions/runs/53108503934) 构建并通过摘要校验。主应用和 FTS 实际镜像 ID 一致。数据库迁移、专用角色登录、双向 RPC、Gateway 路由、8 个探针、WSS 握手通过。五轮 Go 对话均 `done`，覆盖 GPT、Claude、跨模型记忆与联网搜索，共 13 次模型调用、8 次工具调用。使用手动选择的测试话题，旧引擎仍可用。

**未验证或待跟进**：实际商业扣费、长上下文自动压缩、高负载、整机故障恢复和迁机演练。五轮都有上下文差异警告，用户确认本次回复正确。只做了 Docker 和 FTS 配置备份，未在本次操作中验证数据库恢复点。未启用 Go S3 执行录制。后面的迁移与回退是操作预案。

<a id="install"></a>

## 2. 本次从 2.0.3 首次接入的顺序

1. 将双镜像 [发布工作流](../../.github/workflows/release-docker.yml) 推到 `main`，在 GitHub Releases 选择包含改动的提交，发布 `2.0.4`。拉取并核验两个镜像，保留 2.0.3。记录线上容器、网络和端口，备份旧配置。
2. 创建 `/www/docker/smai-go` 和 `tls/{host,worker,gateway}`，签发内部证书。基础编排启动 `runtime-store`，确认 `PONG`、AOF、`noeviction`。配置独立域名、宝塔 HTTPS 和 WebSocket，确认主站 JWKS 可用。
3. 扩展编排加入 `runtime-gw`，启动后验证公网握手、内部路由。主应用和独立 FTS 升级至 2.0.4，当时尚未启用 Go。主应用负责迁移，Go 不迁移数据库。
4. 核对迁移结果，创建随机密码的专用登录角色，应用发布提交的授权脚本。在 Worker 使用的网络中验证专用登录。准备 `worker.env` 和 `store.env`，将 Worker 与两个 Watchdog 加入扩展编排。
5. 先给 SmallAi 配置主机证书、`smai-host` 别名、部署 ID 和公网 Gateway 地址，暂不设置 `AGENT_RUNTIME_WORKER_URL`。重新创建主应用，确认 Worker 证书访问 Host 成功。
6. 启动其余三个容器，确认全部探针和 Host → Worker RPC 后，才在主应用启用 Worker URL 并重建。用私有 Agent 新话题逐步验证，见第 9 节。

首次接入时主应用先准备回调接口，之后才能启用 Go。**已有 Go 服务的常规升级使用第 5 节的顺序**，避免新主应用向仍在服役的旧 Worker 发送不兼容请求。

<a id="settings"></a>

## 3. 配置归属与不变量

### 主应用

在原有 `services.lobe` 下合并以下字段。保留其他环境变量、卷、`env_file`、外部网络及顶层声明。不得把这个片段直接覆盖到完整项目。

```yaml
services:
  lobe:
    environment:
      AGENT_RUNTIME_MODE: 'queue'
      INTERNAL_TLS_DIR: /etc/internal-tls
      INTERNAL_TLS_PORT: '8443'
      AGENT_RUNTIME_DEPLOYMENT_ID: smaihub-production
      AGENT_RUNTIME_GATEWAY_URL: https://go-gateway.smallai.asia
      AGENT_RUNTIME_WORKER_URL: https://smai-worker:8443
    volumes:
      - /www/docker/smai-go/tls/host:/etc/internal-tls:ro
    networks:
      lobe-network:
        aliases: [smai-host]
      smai-qstash-net: {}
```

`AGENT_RUNTIME_WORKER_URL` 是接入开关。启用后 2.0.4 的默认自动灰度仍为 0%，有权限的用户可以手动选择。保留原 `AGENT_GATEWAY_URL`、`DEVICE_GATEWAY_URL` 及其凭证。主应用使用已有 `JWKS_KEY`，Gateway 只获取公钥。参见 [配置校验](../../apps/server/src/modules/GoAgentRuntime/configuration.ts) 和 [灰度策略](../../packages/business-server/src/agent-run/agentRuntimeAccess.ts)。

### Go 项目

目录及敏感文件归 root 管理，项目目录 `700`，环境文件 `600`。Compose 插件需支持 `env_file.format: raw`（2.30.0 起，本次服务器 5.5.0）。raw 文件逐行写 `KEY=value`，不加包裹引号，不在值后写注释，不用 Shell `source` 加载。

| 文件                          | 哪些进程读取          | 维护内容                                                                                                                                                                                                       |
| ----------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compose.yaml`                | 主机 Compose          | Redis、卷、后端网络、三个共享探针端口                                                                                                                                                                          |
| `compose.override.yaml`       | 主机 Compose          | Gateway、Worker、两个 Watchdog，`watchdog-2` 继承第一个的 YAML 锚点，检查展开结果                                                                                                                              |
| `release.env`                 | 四个 Go 进程          | `AGENT_RUNTIME_DEPLOYMENT_ID=smaihub-production` 长期固定。`AGENT_RUNTIME_RELEASE=2.0.4-870e8f365f` 随发布更新，四个进程保持一致                                                                               |
| `gateway.env`                 | Gateway               | `INTERNAL_TLS_DIR=/etc/internal-tls`、`INTERNAL_TLS_PORT=8443`、`AGENT_RUNTIME_GATEWAY_ADDR=:8081`、`AGENT_RUNTIME_GATEWAY_PUBLIC_ADDR=:8082`、`AGENT_RUNTIME_METRICS_ADDR=:9090`、`GOMEMLIMIT=192MiB`         |
| `gateway.env`                 | Gateway               | `AGENT_RUNTIME_GATEWAY_ALLOWED_ORIGINS=https://www.smallai.asia`，`AGENT_RUNTIME_GATEWAY_JWKS_URL=https://www.smallai.asia/oidc/jwks`。浏览器来源按协议、域名、端口精确匹配，多个来源用逗号分隔                |
| `worker.env`                  | Worker                | `NODE_ENV=production`，与 Gateway 相同的 TLS 目录及端口，`AGENT_RUNTIME_HOST_RPC_URL=https://smai-host:8443`、`AGENT_RUNTIME_GATEWAY_INTERNAL_URL=https://runtime-gw:8443`、`AGENT_RUNTIME_METRICS_ADDR=:9091` |
| `worker.env`                  | Worker                | `GOMEMLIMIT=832MiB`、`AGENT_RUNTIME_LOG_SAMPLE_RATE=1`、`SSRF_ALLOW_PRIVATE_IP_ADDRESS=0`。`KEY_VAULTS_SECRET`、`KEY_VAULTS_FALLBACK_SECRET`、`ANTHROPIC_CLIENT_TIMEOUT` 从主应用同步，禁止打印密钥            |
| `store.env`                   | Worker、两个 Watchdog | `DATABASE_URL` 指向 `my-postgres:5432/lobehub_staging`，使用专用角色。`AGENT_RUNTIME_REDIS_URL` 指向 `redis://:占位密码@127.0.0.1:6379/0`。替换占位符并按 URL 规则编码                                         |
| `redis.conf`                  | Runtime Redis         | `bind 127.0.0.1`、`requirepass`、`appendonly yes`、`appendfsync always`、`maxmemory 256mb`、`maxmemory-policy noeviction`、`dir /data`。配置文件 root 所有、Redis 实际容器组可读，权限 `440`                   |
| Watchdog 各自的 `environment` | 对应 Watchdog         | `AGENT_RUNTIME_METRICS_ADDR` 各为 `:9092`、`:9093`，`GOMEMLIMIT=96MiB`。无需模型密钥和 mTLS 私钥                                                                                                               |

- Worker 和两个 Watchdog 设 `network_mode: service:runtime-store`，所以能用回环地址访问 Redis。`smai-worker` 是 `runtime-store` 在 `lobe-network` 下的别名。Redis 数据卷实际名 `smai-go_runtime-data`，改项目名会改变默认卷名，出现空卷立即停止启动。
- 远程 Redis 需要 `rediss://`、可信证书及私有网络。改成远程 Redis 时重新设计 Worker 网络、别名和探针映射，不能只改 URL。不要复用现有 `allkeys-lru` 业务缓存配置。
- `2.0.4` 根据内存动态接收任务，旧的 `AGENT_RUNTIME_CONCURRENCY` 已不控制这里的并发。指标从容器内存用量和排队时间判断。若增加代理、模型超时或私网模型地址，复核 Host 与 Worker 的代理、`NO_PROXY`、`SSRF_ALLOW_IP_ADDRESS_LIST` 和模型选路，避免开放全部内网。
- 若以后开启录制，同时配置完整的 `AGENT_RUNTIME_S3_*` 和 `S3_*`。前者用独立的私有临时桶，生命周期不能清理主应用的文件或永久追踪桶。

### 宝塔反向代理

公网只将 `go-gateway.smallai.asia` 的 `/v2/ws` 转到 Gateway 公共端口。保留 HTTPS 证书配置，不重复添加 location。可视化编辑后检查末尾斜杠，避免路径丢失或重定向。关闭带连接票据的访问日志，同时检查 CDN、WAF 和错误日志的脱敏策略。

```nginx
location = /v2/ws {
    proxy_pass http://127.0.0.1:18082;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_connect_timeout 10s;
    proxy_read_timeout 3600s;
    proxy_send_timeout 3600s;
    proxy_buffering off;
    proxy_cache off;
    access_log off;
}
```

`nginx -t` 成功后由宝塔重载。主应用 Gateway URL 只填 HTTPS 根地址。禁止公开 `/internal/*`、`/metrics`、6379、8443、18082 和 19090–19093。域名变化时同时改 DNS、证书、主应用公网地址、Gateway 的 Origin 和 JWKS，验证公钥接口无重定向。

<a id="before"></a>

## 4. 每次变更前

先确认生产服务器、当前目录、配置来源和恢复点。以下为只读盘点。保留结果中的镜像 ID、卷名和挂载点，分享前脱敏。

```bash
cd /www/docker/smai-go || exit 1
docker compose version
docker compose config --quiet && docker compose config --services
docker compose config --images
docker compose ps -a
docker inspect SmallAi smai-fts-search-sync smai-go-worker \
  --format '{{.Name}} {{.Config.Image}} {{.Image}} {{index .Config.Labels "com.docker.compose.project.config_files"}}'
docker inspect my-postgres smai-go-redis SmallAi smai-fts-search-sync \
  --format '{{.Name}} {{range .Mounts}}{{.Source}} -> {{.Destination}} {{end}}'
docker network inspect lobe-network --format '{{range .Containers}}{{println .Name}}{{end}}'
df -h /www/backup /data/postgres17 /var/lib/docker
free -h
docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}'
```

- **先补一份上线后的基线备份**。上次 `docker-config.tar.gz`、`fts-config.tar.gz`、`containers.json` 生成时新服务还没配齐。归档现有主站编排和所有引用文件，特别是仍被引用的 `/root/santa-2026/app.env`。同时保存 Gateway、Upstash、PostgreSQL 的宝塔配置、Go 项目目录、Nginx 站点及代理片段和证书续期设置。宝塔目录可能变化，以容器标签为准。
- 单独记录 FTS 容器创建方式、网络、环境文件、`/opt/smaihub-fts/certs/es-ca.crt`、`/opt/smaihub-fts/fts-sync-timeout.cjs` 及主应用卷 `smaihub-fts-search-reindex-state`。容器检查结果可能包含密钥，不能上传仓库或工单。
- PostgreSQL 选有恢复验证的云备份、物理备份加 WAL，或在空间足够的独立盘上执行逻辑备份。**本次根盘仅余约 27 GB，数据库约 50 GB**。按实际挂载点检查余量，压缩率未知。只备份配置无法恢复消息。迁移前确定备份时间、可接受数据损失和恢复耗时。
- 在隔离目标用同主版本和扩展演练恢复。逻辑备份可用 `pg_dump -Fc`，另存全局角色与权限，先审查再恢复。`pg_restore -l` 只列目录，不能替代实际恢复。物理快照应覆盖 PGDATA、WAL、表空间的一致时间点。不要直接打包运行中的 PGDATA。
- 对象文件、ES、Redis 及任务队列独立于数据库。核实备份可解密、可异地取回。敏感包只放 root 专用目录，立即加密转存，CA 私钥独立保管。禁止公开 `docker inspect` 原文、完整 `docker compose config`、票据、私钥和 `*.env`。
- 维护窗口前暂停新请求、计划任务和其他生产者，等待在途模型请求、工具调用、人工审批、重试和异步回调处理完毕。通过指标、任务状态和日志交叉核对，单次 CPU 为零不等于排空。未能排空时保留旧环境，先确定未结任务的处理方案。

<a id="upgrade"></a>

## 5. 更新镜像和数据库

### 5.1 发布与核验

1. 在 [GitHub Releases](https://github.com/SmallAi-API/smaihub/releases) 选择已验证的 `main` 提交，版本与该提交的 `package.json` 一致。自动发布由发布事件触发。仅推送标签不会启动这两份发布工作流。
2. `Publish Docker Images` 并行构建两个 linux/amd64 镜像。正式版发布版本标签并更新 `latest`，预发布不更新 `latest`。手动运行会推送 `sha-<12位提交>`，同样需要两个仓库的写权限。Go CI 和 Desktop 独立运行，查看各自结果。Docker 成功不代表 Desktop 已发布，也不会自动更新服务器。
3. 两个 Docker Hub 仓库更新并非原子操作。核对 Summary 中两个版本标签的摘要，任一失败都暂停部署。不要用 `latest` 判断版本或依据旧容器的 Compose 标签判断镜像。生产优先按摘要固定，至少保留旧镜像的精确摘要。
4. 在目标服务器按发布记录修改下面三个变量和两个摘要。拉取不重启运行中的服务。本例核对本次发布，未来不能复用这些值。

```bash
(
  set -euo pipefail
  VERSION=2.0.4
  REV=870e8f365fa83d88b7508ad8792dcd1dcf565b22
  ARCH=amd64
  APP_DIGEST=sha256:7b31f4e6c92295042fda927bdeb957d5f6789ca1ebf2c6efb1d8303b1810d9e7
  GO_DIGEST=sha256:593daa4819eef0b368bac1505c91fcd126ce9c4b1e821c2edd19430d5395341d
  for repo in wasskayyy/smaihub wasskayyy/smaihub-runtime; do
    ref="$repo:$VERSION"
    digest="$APP_DIGEST"
    if [[ "$repo" == */smaihub-runtime ]]; then digest="$GO_DIGEST"; fi
    docker pull "$ref"
    docker image inspect "$ref" --format '{{range .RepoDigests}}{{println .}}{{end}}' |
      grep -Fx "$repo@$digest"
    actual=$(docker image inspect "$ref" --format '{{.Architecture}} {{index .Config.Labels "org.opencontainers.image.version"}} {{index .Config.Labels "org.opencontainers.image.revision"}}')
    [[ "$actual" == "$ARCH $VERSION $REV" ]] || { echo "版本不符 $ref"; exit 1; }
    echo "$ref OK"
  done
)
```

若使用镜像代理，仓库前缀可能不同。先核实来源，再比对 Registry 摘要。容器 `.Image` 是本地镜像 ID，与 Registry 的 manifest 摘要含义不同。

### 5.2 判断数据库和协议兼容性

在 Git 工作区比较实际旧版与新版，替换以下示例的两个实际标签。检查双方 Go/TS 调用协议、环境变量、后台脚本、模式变更与授权，不要直接复制旧版权限到新版本。

```bash
git diff --stat 2.0.3 2.0.4 -- packages/database/migrations proto go/Dockerfile Dockerfile \
  go/internal/agentruntime apps/server/src/modules/GoAgentRuntime scripts/migrateServerDB .env.example
git diff 2.0.3 2.0.4 -- go/internal/agentruntime/store/grants.sql
```

本次 `0266` 增加 Agent 创建来源字段，`0267` 添加设备绑定、列、约束和索引，`0268` 增加频道 Webhook 索引。线上已确认最后三个时间戳、目标表、列和索引，**不要再次手动执行迁移**。后续以目标提交的 [迁移清单](../../packages/database/migrations/meta/_journal.json) 为准。大表评估锁等待、WAL、空闲磁盘和索引构建时间；例如 [0268](../../packages/database/migrations/0268_channel_messages_inbound_webhook_op_idx.sql) 建议预建并发索引，须在事务外按目标 SQL 执行并核对索引定义及有效性。

```bash
docker exec -i my-postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d lobehub_staging <<'SQL'
SELECT current_database(), pg_size_pretty(pg_database_size(current_database()));
SELECT id, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at DESC LIMIT 5;
SELECT to_regclass('public.device_workspace_bindings');
SELECT indisvalid, indisready, pg_get_indexdef(indexrelid)
FROM pg_index WHERE indexrelid=to_regclass('public.channel_messages_inbound_webhook_op_idx');
SQL
```

**授权流程。** 角色已存在时不重新创建、不重置密码。首次建立时先确认同名角色未在集群内使用。按本次配置，使用 `docker exec -it my-postgres psql -X -U postgres -d lobehub_staging` 进入交互会话，逐行设置。使用密码管理器生成随机密码，`\password` 在交互提示下输入。不要把口令写进终端历史。

```sql
CREATE ROLE lobehub_agent_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
SET password_encryption = 'scram-sha-256';
\password lobehub_agent_runtime
GRANT CONNECT ON DATABASE lobehub_staging TO lobehub_agent_runtime;
GRANT USAGE ON SCHEMA public TO lobehub_agent_runtime;
```

按发布 SHA 从可信检出提取 [grants.sql](../../go/internal/agentruntime/store/grants.sql)，比对 SHA-256，审查变更后在业务表所有者身份下应用。下例仅限 `2.0.4`，依赖表必须先存在。数据库账号应仅获得业务所需的表、列及 FTS 序列权限。单独审计旧授权、新版不再使用的权限、角色继承和 PUBLIC 权限，重复 GRANT 不会回收旧权限。

```bash
(
  set -euo pipefail
  cd /www/docker/smai-go
  echo '75d973f536488644645c25c2565470f514fd197193e4b98f7a16132b071d4e18  grants.sql' | sha256sum -c -
  docker exec -i my-postgres psql -X -w -U postgres -d lobehub_staging \
    -v ON_ERROR_STOP=1 --single-transaction -c 'SET LOCAL search_path=public' -f - < grants.sql
)
```

在 `store.env` 更新专用连接，保留 Redis 行。通过 `docker run --rm -it --pull=never --network container:smai-go-redis --entrypoint psql "$(docker inspect my-postgres --format '{{.Image}}')" -X -W -h my-postgres -U lobehub_agent_runtime -d lobehub_staging` 交互验证。检查 `SELECT current_user, current_database();`、`SELECT 1 FROM public.agents LIMIT 1;` 及 `SELECT has_sequence_privilege(current_user,'public.fts_search_sync_revision_seq','USAGE');`。登录成功不保证写权限完整，还需实际对话验证。

### 5.3 上线顺序

**常规兼容升级**（同一数据库结构可同时运行新旧服务，且发行说明允许）：

1. 完成第 4 节，暂停新流量并排空。修改 `compose.override.yaml` 所有 Runtime 镜像引用（包括 Watchdog 锚点）和 `release.env` 的 release。保持部署 ID、Redis 卷和网络不变。
2. 项目 [Worker 升级说明](../../go/internal/agentruntime/README.md#durable-execution) 要求 Worker 先于主应用。确认 Gateway 协议兼容后先更新 Go 侧。若有新权限且依赖对象已存在，先应用并验证。下列命令分步执行，每次等对应探针恢复，失败就停止后续步骤。单 Worker 停止时允许完成当前模型请求，勿强杀。

```bash
cd /www/docker/smai-go || exit 1
docker compose config --quiet && docker compose config --images
# 确认镜像与 release 后，依次执行，各步分别检查 /readyz
docker compose up -d --no-deps --pull never --force-recreate runtime-gw
# 19090 就绪后
docker compose up -d --no-deps --pull never --force-recreate worker
# 19091 就绪后
docker compose up -d --no-deps --pull never --force-recreate watchdog-1
# 19092 就绪后
docker compose up -d --no-deps --pull never --force-recreate watchdog-2
```

3. 复核 19090–19093 和内部 RPC。宝塔原项目只更新 `lobe` 的主镜像并重新创建。确认主应用迁移成功，再核对新权限、挂载、DNS、应用和健康状态。同步升级独立 FTS 容器到同一主镜像，核对同步进度，避免两份同步进程并行。完成第 9 节后逐步放流。
4. **若新版需要新表、新权限，或协议不兼容**，先在恢复副本验证迁移与回退，安排停写窗口。排空并停止旧任务生产者、旧 Worker、Watchdog、FTS 和相关写入进程，保持 Redis 数据。使用目标版本支持的迁移入口完成 schema 变更，按目标提交补权。若必须启动新 Host 才能迁移，隔离入口并保持 Worker URL 未设置，确认内部 TLS 后启动兼容的 Go 服务，最后启用 Host 的 Worker URL。不要让旧 Worker 接收新协议任务。未验证兼容性时不要直接滚动升级。

<a id="changes"></a>

## 6. 修改变量、配置或资源时重建谁

Docker 的 `restart` 不会重新加载容器创建时注入的变量。改文件后先校验编排，再用 `up -d --no-deps --force-recreate` 指定对应服务。`--no-recreate` 只适合首次添加缺失服务。Compose 的 `environment` 优先于 `env_file`，多份文件后者覆盖前者。不要在多处保留冲突的同名配置。

| 变更                                     | 处理范围                                       | 重点复核                                            |
| ---------------------------------------- | ---------------------------------------------- | --------------------------------------------------- |
| 主应用变量、镜像、网络、证书路径         | 在宝塔原编排重建 `lobe`                        | 旧网关、QStash、ES、`smai-host`、只读挂载、配置报错 |
| `worker.env`                             | 仅 `worker`                                    | 模型调用、私网策略、主备解密密钥和超时              |
| `gateway.env`                            | 仅 `runtime-gw`                                | 临时断开 WSS，核对公钥、Origin、路由并重连          |
| `store.env`                              | `worker`、`watchdog-1`、`watchdog-2`           | 新旧数据库 / Redis 凭证交接，三者指向同一数据集     |
| `release.env`                            | 全部四个 Go 服务                               | 每个进程日志里的 release 一致。不要随意修改部署 ID  |
| `redis.conf`、Redis 镜像、卷、端口或网络 | `runtime-store` 及三个共享网络的进程           | 先排空，核对备份及持久卷，见下文                    |
| Nginx、公网证书、DNS                     | 检查并重载代理，域名变化还涉及 Host 和 Gateway | `/v2/ws`、Origin、JWKS、公网 HTTPS、旧设备连接      |
| 旧 Gateway、Redis、QStash、S3、ES        | 分别作为独立变更处理                           | 验证依赖方，不随 Go 发布顺带更新浮动标签            |

示例：只修改了 `worker.env`，排空后执行以下操作。

```bash
cd /www/docker/smai-go || exit 1
docker compose config --quiet &&
  docker compose up -d --no-deps --pull never --force-recreate worker
```

**Redis 特例**：先暂停任务并排空，停止 Worker 和两个 Watchdog。确认 Redis 备份、实际卷名和新口令配置一致。重建 Redis 后必须重新创建这三个容器，使其加入新的网络空间。若只修改了单文件挂载的 `redis.conf`，编辑器以替换文件方式保存后也要检查容器是否仍挂着旧文件。

```bash
cd /www/docker/smai-go || exit 1
docker compose stop worker watchdog-1 watchdog-2
# 确认成功停止且维护备份已完成，再执行
docker compose up -d --no-deps --pull never --force-recreate --wait --wait-timeout 90 runtime-store
# 确认健康、卷和 AOF 正确后再执行
docker compose up -d --no-deps --pull never --force-recreate worker watchdog-1 watchdog-2
```

不要执行 `docker compose down -v`、清空 Redis 或清理仍要回退的镜像。Redis 已确认的执行状态可包含消息与工具结果，按敏感数据管理。出现 OOM、磁盘满、AOF 异常时先停止新增任务，保全卷，检查内存峰值、写入延迟和存储空间，禁止用淘汰策略临时腾空间。

<a id="tls"></a>

## 7. 内部证书、密钥和域名

每个服务单独挂载自己的整个证书目录为 `/etc/internal-tls:ro`，目录内有 `ca.crt`、`tls.crt`、`tls.key`。本次 CA 位于服务器 `/root/smai-runtime-ca`，CA 私钥严禁挂入任何容器。新主机优先由受控 CA 签发证书。保持系统时钟同步。

| 子目录        | DNS SAN       | 唯一 URI SAN                                                 | 本次证书目录组 |
| ------------- | ------------- | ------------------------------------------------------------ | -------------- |
| `tls/host`    | `smai-host`   | `spiffe://production.lobehub.internal/lobehub`               | 1001           |
| `tls/worker`  | `smai-worker` | `spiffe://production.lobehub.internal/agent-runtime`         | 65532          |
| `tls/gateway` | `runtime-gw`  | `spiffe://production.lobehub.internal/agent-runtime-gateway` | 65532          |

- 本批叶证书于 **2028-01-01 UTC** 到期。提前 30 天告警。每次换镜像检查实际用户和组，目录 root 所有、`750`，私钥 `440`，公钥和 CA 证书 `444`。不要放宽到私钥全员可读。
- 续签时在安全临时目录生成新私钥和 CSR，沿用对应 DNS、唯一 URI、`serverAuth` 和 `clientAuth`，用原 CA 签发并核对证书与私钥匹配。先备份旧材料，在原挂载目录内更新文件。服务约每分钟重读，等待后用新连接验证，旧连接仍可能使用旧证书。更换整个目录或挂载路径时重建对应容器。
- 更换 CA 时，先让三个服务的 `ca.crt` 同时信任新旧根，全部生效后逐个切换叶证书，双向 RPC 和路由通过后再移除旧根。内部 mTLS 与公网 HTTPS、JWKS 互相独立。
- `KEY_VAULTS_SECRET` 决定历史供应商凭证能否解密。迁机保留原值和回退密钥。轮换时按应用的密钥迁移方案完成重加密，并同步 Host 与 Worker。不要直接生成新值覆盖。更新 JWKS 时按 [项目密钥轮换说明](../../go/README.md) 先发布新公钥并保留旧钥，等验证方刷新后再切换签发，旧票据过期再撤旧钥。曾公开的凭证应单独轮换。
- 主站访问地址改动时检查浏览器实际 origin，例如带 www 与不带 www 是两个来源。新网关地址须写为 HTTPS 根地址，不能填 `wss://` 或附加 `/v2/ws`。内部 RPC 保持私网 HTTPS。

```bash
(
  set -euo pipefail
  cd /www/docker/smai-go
  for pair in host:smai-host worker:smai-worker gateway:runtime-gw; do
    dir="tls/${pair%%:*}"
    dns="${pair#*:}"
    openssl x509 -in "$dir/tls.crt" -noout -dates -ext subjectAltName
    openssl x509 -in "$dir/tls.crt" -checkend 2592000 -noout
    openssl verify -CAfile "$dir/ca.crt" -purpose sslserver -verify_hostname "$dns" "$dir/tls.crt"
    openssl verify -CAfile "$dir/ca.crt" -purpose sslclient "$dir/tls.crt"
  done
)
```

<a id="move"></a>

## 8. 迁移服务器

建议先保持相同版本迁机，稳定后再升级。以下按单机停写迁移编写。跨架构、跨 PostgreSQL 主版本或拆成多机时，先单独验证镜像、数据兼容性、私网连通与 TLS 身份。Docker 同名网络不能跨主机直通。

### 8.1 切换前准备

1. 记录旧机镜像摘要、卷及绑定目录、宝塔项目、反代、域名与旧 DNS 记录、TLS 到期日、计划任务、外部回调和出口 IP 白名单。提前一个旧 TTL 周期降低主站及网关 DNS TTL，考虑 AAAA、CDN 回源地址和长连接。
2. 估算 PostgreSQL、对象存储、ES、Redis、镜像、临时恢复空间和 WAL 增长，核对目标磁盘挂载、时钟、内存、架构、Docker Compose 版本、防火墙以及备份可用性。记录最后可接受的中断时间和回退负责人。
3. 在新机预拉同摘要镜像，按原配置创建外部网络 `lobe-network` 和 `smai-qstash-net`，检查子网冲突。恢复目录、属主和权限。确认 `smai-host`、`smai-worker`、`runtime-gw`、`my-postgres` 的网络别名及相应证书。只开放必要的公网入口。
4. 在隔离环境用数据副本演练。禁止测试环境连回生产 PostgreSQL、Redis、真实消息投递和支付接口。禁用定时任务和回调，使用测试凭证。**不能让两个环境同时处理同一批任务**，仅修改部署 ID 或 DNS 无法隔离写入。

### 8.2 需要迁移的状态

| 对象          | 复制与恢复要点                                                                                                                                                                  | 恢复后核对                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| PostgreSQL    | 保持 PG17 及所需扩展版本，迁入角色、数据库、所有权、授权、序列及表空间。按第 4 节选择一致性备份，追平最后一次写入                                                               | 检查扩展、迁移记录、近期消息、业务表和序列权限。使用应用和 Go 两个角色分别登录      |
| Runtime Redis | 排空并停止三个共享进程，确认 AOF 正常后干净停止 Redis，再复制整个 `smai-go_runtime-data` 卷，保留权限。Redis 7 的分片 AOF 包含 manifest、基础文件和增量文件，不能只复制一个文件 | 确认实际挂载到 `/data` 的卷、启动加载日志、AOF 和数据量，注意 TTL 可能使键数变化    |
| 对象存储      | 迁移 RustFS 或外部 S3 的桶、对象、权限、域名、生命周期与必要版本。若沿用外部服务，核实新机访问权限                                                                              | 用授权账号验证历史附件和测试上传，留意签名地址及 CORS                               |
| 搜索与同步    | 使用 ES 支持的快照恢复，或预留从数据库重建索引的窗口。保留证书、脚本、重建卷及同步进度                                                                                          | 核对索引版本、同步积压和近期消息检索，避免恢复了旧索引却沿用更新的同步进度          |
| 原系统        | 逐项区分旧 Redis、Valkey、QStash 中的缓存、队列和会话。排空或按服务支持的方式迁移任务、计划与回调                                                                               | 检查旧引擎、设备网关、外部回调和未投递任务。不要假定 QStash dev 重启后能恢复队列    |
| 配置与身份    | 加密转移第 3、4、7 节的文件，特别是主备解密密钥、JWKS 签名材料、应用认证密钥、数据库和对象存储凭证                                                                              | 对照配置来源和权限，验证登录、旧凭证解密、票据与双向 mTLS。只比较是否一致，不输出值 |

### 8.3 正式切换

1. 旧机在入口开启维护，暂停新增请求、定时任务和新投递，允许在途任务完成必要回调。确认排空，停止旧机应用、FTS、Worker 和 Watchdog 等写入进程。阻止宝塔守护任务、Docker 重启策略或主机重启再次拉起旧服务。确认没有外部写入者，记录最后写入时间。
2. 完成最终同步和校验，确保数据库、文件、任务状态对应同一停写窗口。保留旧机原始卷和加密备份。目标卷为空或挂载错误时停止，先修正挂载。已有数据迁移不重新生成密钥和数据库角色。
3. 新机先恢复数据服务，再启动原依赖、Runtime Redis 和 Gateway。主站在维护状态下启动并提供内部 RPC，随后启动 Worker 和两个 Watchdog，验证后启用 Worker URL，恢复单份 FTS。阶段性启动命令见附录。恢复期间禁止外部重复消费。
4. 临时指定客户端 hosts 或用 `curl --resolve` 同时验证主站与网关，保留真实域名、SNI 和 Origin。确认新机 Gateway 获取的是预期的主站公钥。通过第 9 节后修改 DNS 或负载均衡回源，先开放测试账号，再逐步恢复生产写入、计划任务和回调。
5. 确认只有新机在写入。旧机保持隔离，监测旧地址残留请求，记录新机首次写入时间。观察期通过再恢复 TTL、核对异地备份并安排旧机下线。**一旦新机发生写入，先按第 10 节处理数据差异再决定切回。**

<a id="verify"></a>

## 9. 变更后验收

### 9.1 容器、健康与数据

```bash
(
  set -euo pipefail
  cd /www/docker/smai-go
  docker compose ps -a
  docker inspect SmallAi smai-fts-search-sync smai-go-gateway smai-go-worker \
    smai-go-watchdog-1 smai-go-watchdog-2 smai-go-redis \
    --format '{{.Name}} {{.Config.Image}} {{.Image}} {{.State.Status}} restarts={{.RestartCount}} oom={{.State.OOMKilled}}'
  for port in 19090 19091 19092 19093; do
    for path in healthz readyz; do
      code=$(curl -sS --noproxy '*' --max-time 5 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/$path")
      echo "$port $path $code"
      [[ "$code" == 200 ]]
    done
  done
  docker exec smai-go-redis sh -ec '
    export REDISCLI_AUTH="$(sed -n "s/^requirepass //p" /etc/runtime.conf)"
    redis-cli ping
    redis-cli CONFIG GET bind appendonly appendfsync maxmemory maxmemory-policy
    redis-cli INFO persistence | grep -E "^(aof_enabled|aof_last_write_status|aof_last_bgrewrite_status):"
    redis-cli INFO memory | grep -E "^(used_memory_human|maxmemory_human):"
  '
  docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}'
)
```

对照第 1 节核对五个服务、实际镜像 ID 和预期版本。八个结果都应为 200，Redis 应为 `PONG`、`127.0.0.1`、`yes`、`always`、`noeviction`，AOF 已启用且写入正常。再查第 5 节数据库结果和 FTS 进度。主站根路径本次返回 302，仍需登录验证。

### 9.2 内部链路

先从宿主机用 Worker 身份查询内部 Gateway。请求保留证书域名，不跳过证书校验。

```bash
(
  set -euo pipefail
  cd /www/docker/smai-go
  GW_IP=$(docker inspect smai-go-gateway --format '{{(index .NetworkSettings.Networks "lobe-network").IPAddress}}')
  test -n "$GW_IP"
  curl -fsS --noproxy '*' --max-time 10 --resolve "runtime-gw:8443:$GW_IP" \
    --cacert tls/worker/ca.crt --cert tls/worker/tls.crt --key tls/worker/tls.key \
    -w '\nHTTP %{http_code}\n' https://runtime-gw:8443/internal/v1/route
)
```

应为 200，`engine=go-v1`、`mode=standalone`、`agentAuthority=go`。本部署使用原设备网关，`deviceAuthority=disabled` 符合预期。

再检查两个方向的内部访问表。第二次使用临时主应用镜像运行 Node，复用 Worker 所在网络和只读身份目录。仅使用已经核验的本地主应用镜像。两个请求都不输出规则正文或证书内容。

```bash
(
  set -euo pipefail
  cd /www/docker/smai-go
  probe=$(cat <<'JS'
const https = require('node:https');
const fs = require('node:fs');
const [host, expected] = process.argv.slice(2);
const read = name => fs.readFileSync('/etc/internal-tls/' + name);
const req = https.request({
  hostname: host, port: 8443, method: 'POST',
  path: '/lobehub.internal.v1.AccessService/GetAccessTable',
  ca: read('ca.crt'), cert: read('tls.crt'), key: read('tls.key'),
  headers: { 'Content-Type': 'application/json', 'Connect-Protocol-Version': '1' },
}, res => {
  let body = '';
  res.on('data', x => body += x);
  res.on('end', () => {
    const data = JSON.parse(body);
    console.log(host, res.statusCode, data.service, data.version, data.rules?.length);
    if (res.statusCode !== 200 || data.service !== expected || !data.rules?.length) process.exitCode = 1;
  });
});
req.setTimeout(10000, () => req.destroy(new Error('timeout')));
req.on('error', e => { console.error(e.message); process.exitCode = 1; });
req.end('{}');
JS
  )
  docker exec -i SmallAi /bin/node - smai-worker agent-runtime <<<"$probe"
  docker run --rm -i --pull=never --network container:smai-go-redis --user 65532:65532 \
    -v "$PWD/tls/worker:/etc/internal-tls:ro" --entrypoint /bin/node \
    "$(docker inspect SmallAi --format '{{.Image}}')" - smai-host lobehub <<<"$probe"
)
```

本次返回 `200 agent-runtime 2.0.4 7` 和 `200 lobehub 2.0.4 8`。未来规则数量可以变化，应核对目标版本与所需权限。此测试直接使用服务名，另须确认 SmallAi 实际加载了正确的开关与地址。

### 9.3 公网和真实对话

```bash
(
  set -euo pipefail
  docker exec SmallAi /bin/node -e '
    const e = process.env;
    for (const k of ["AGENT_RUNTIME_WORKER_URL", "AGENT_RUNTIME_GATEWAY_URL",
      "AGENT_RUNTIME_DEPLOYMENT_ID", "INTERNAL_TLS_DIR", "INTERNAL_TLS_PORT"])
      console.log(k, e[k] || "unset");
  '
  curl -fsS --max-time 10 https://www.smallai.asia/oidc/jwks |
    python3 -c 'import json,sys; keys=json.load(sys.stdin)["keys"]; print("JWKS keys",len(keys)); sys.exit(0 if keys else 1)'
)
```

1. 从外网浏览器打开主站，开发者工具 Network → WS 核对 `wss://go-gateway.smallai.asia/v2/ws`。无票据测试可在主站控制台执行 `new WebSocket('wss://go-gateway.smallai.asia/v2/ws').onclose = e => console.log(e.code)`。本次无票据握手为 101 后关闭 4401。真实已登录会话应成功订阅并收到事件。截图去除查询参数和票据。
2. 用测试账号和私有 Agent 分别创建旧、新引擎话题，核实实际选择。第一轮要求记住随机测试代号，第二轮取回，第三轮切换模型再取回，第四轮使用已部署的只读搜索工具，第五轮综合前文。检查流式回复、停止、刷新后历史、工具结果和多轮记忆。用 Worker 的任务终态与同一时间段日志交叉确认 Go 实际执行。
3. 同时测试旧引擎流式返回、设备、附件和 FTS。检查错误率、延迟、重启和任务积压，放量前确认无异常。商业计费单独在测试环境核对模型用量、重试、取消、工具费用与账单去重，不能凭对话成功认定计费正确。

<a id="rollback"></a>

## 10. 暂停与回退

出现持续请求失败、权限错误、消息缺失、重复执行、费用异常或 AOF 故障时，先暂停新增任务，记录时间、版本、失败范围和脱敏错误。保留数据库、队列与容器状态。按数据是否变化选择恢复动作。

| 情况                           | 操作                                                                                                                                                                                                       |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 仅修改了变量或代理             | 恢复上一份受控配置，按第 6 节重建受影响服务或重载 Nginx，再验收                                                                                                                                            |
| 需要暂停 Go                    | 暂停新 Go 任务，保留 Worker、Gateway、Host 回调、数据库和 Redis 直到任务结束。必要时在主应用移除所有来源的 `AGENT_RUNTIME_WORKER_URL` 并重建，验证新建旧引擎话题。原 Go 任务和话题不能假设会自动转给旧引擎 |
| 新版故障，旧版兼容当前库和任务 | 维护窗口内排空，恢复整套旧配置、镜像摘要及 release。先停止新 Host 发送任务，按旧版兼容要求恢复各进程和 FTS，整体验收后放流                                                                                 |
| 数据库或执行状态已不兼容       | 停止写入，优先评估向前修复。在隔离环境验证恢复点、增量补回方案和数据损失，经负责人确认后切换。不可直接删除迁移记录、表、列或复用不兼容的任务状态                                                           |
| 迁机后需要撤回                 | 若新机从未写入，隔离新机后可切回旧机。已有写入时先冻结新机、备份增量，核对消息、文件、队列、已执行工具和账单，完成反向同步与验证后再切回。禁止让两边同时运行                                               |

从 2.0.4 降到 2.0.3 前要额外检查数据库向后兼容与尚存的 Go 任务。恢复旧镜像不会撤销数据库迁移。外部消息、工具副作用和扣款也不会随快照撤销。恢复后重复第 9 节对应检查，记录时间范围与补偿结果。

<a id="issues"></a>

## 11. 常见现象与日常维护

| 现象                                    | 优先排查                                                                                                                                                                                                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 探针全绿但找不到新版引擎                | 核对运行中 SmallAi 的 Worker URL、用户权限、灰度策略和话题选择。确认修改的是宝塔实际项目且已重新创建                                                                                                                                                                            |
| WSS 301、404、502 或反复断开            | 核对精确路径、`proxy_pass` 尾斜杠、Upgrade、Origin、回环映射、CDN 超时和浏览器证书。已登录请求持续 4401 再查票据、时钟和 JWKS                                                                                                                                                   |
| RPC 证书或连接失败                      | 检查时间、SAN、CA、目录组、只读挂载、网络别名和 8443。若刚重建 Redis，检查三个共享网络容器是否一起重建                                                                                                                                                                          |
| 消息或搜索写入报权限错误                | 检查实际数据库、专用角色、目标版本授权脚本及 `fts_search_sync_revision_seq` 使用权，避免授予超级用户                                                                                                                                                                            |
| `not supported yet: api type smai`      | 核实正在运行的 Worker 镜像提交和提供商适配，检查模型路由与实际 API 类型。先用同一模型对比两个引擎                                                                                                                                                                               |
| 上下文一致性警告                        | 本次五轮均有警告，回复和跨模型记忆正常。[模型请求处理](../../go/internal/agentruntime/engine/model.go) 在对应差异分支使用 Host 提供的消息。仅凭警告无法判定由切换模型引起。若同模型也可复现，比较历史顺序、工具消息、截断和压缩边界。出现丢历史或错误工具调用时暂停扩大使用范围 |
| `AGENT_RUNTIME_S3_BUCKET is not set`    | 本次未开启回合录制，缺少回放材料。若正常对话可保存，可按需求后续配置。主应用附件需另验                                                                                                                                                                                          |
| Redis 内存逼近上限、容器 OOM 或磁盘告警 | 暂停放量，查峰值、等待任务、AOF 重写及磁盘，按资源预算调整容器上限与 Go 内存目标。不要清空状态来消除告警                                                                                                                                                                        |

- 每次发布及发布后首日，关注探针、容器重启、模型首包与完成耗时、任务等待、WSS 重连、错误率、数据库连接、FTS 积压和实际模型用量。指标端点只从受控内网或回环采集。
- 定期检查备份、证书剩余天数、磁盘、AOF 和资源余量。建议每季度在隔离环境演练一次恢复，记录实际耗时。更换服务器、数据库大版本或密钥前另行演练。
- 日志只在受控终端查看，例如 `docker compose logs --since=10m --tail=100 worker runtime-gw watchdog-1 watchdog-2`。分享时去除用户内容、账户标识、连接串和票据。按实际流量评估采样率与保留期。

<a id="record"></a>

## 12. 每次变更的交接记录

复制到内部变更单，保留脱敏结果，配置文件和恢复密钥另行保管。

```text
日期与时区 / 执行人 / 业务影响 / 维护窗口
旧版 → 新版 / 提交 SHA / Actions 链接 / 两个仓库各自的新旧摘要
涉及的服务、变量名、网络、卷、证书到期日和配置备份位置
数据库恢复点、恢复演练时间、迁移编号、授权差异、未完成任务
停止写入时间 / 最后同步时间 / 新环境首次写入时间
探针、RPC、WSS、真实对话、旧引擎、FTS、计费验证结果
回退条件、可恢复版本、数据补偿方案与负责人
未验证事项 / 放量范围 / 下一次复查时间
```

<a id="templates"></a>

## 附录・2.0.4 Go 编排模板

以下为本次部署的两份脱敏编排。仅用于对照或在空目录重建，生产改动先对照现有配置。文件放在同一项目目录。第 3 节中的环境文件、外部网络、证书和 Redis 配置必须另行准备。迁机还要先恢复数据卷。

全新部署时用安全随机生成的 32 字节十六进制口令替换下方占位符，同时写入 `store.env` 中的 Redis URL。不要使用示例占位值启动。用 `docker run --rm --network none --entrypoint id redis:7-alpine -g redis` 查实际 Redis 组。现有环境保留原口令和配置。

### redis.conf

```text
bind 127.0.0.1
port 6379
protected-mode yes
requirepass REPLACE_WITH_RANDOM_HEX
dir /data
save ""
appendonly yes
appendfsync always
auto-aof-rewrite-percentage 100
auto-aof-rewrite-min-size 64mb
maxmemory 256mb
maxmemory-policy noeviction
tcp-backlog 511
tcp-keepalive 60
timeout 0
lazyfree-lazy-expire yes
lazyfree-lazy-server-del yes
lazyfree-lazy-user-del yes
loglevel notice
```

### compose.yaml

```yaml
name: smai-go

services:
  runtime-store:
    image: redis:7-alpine
    container_name: smai-go-redis
    restart: unless-stopped
    mem_limit: 512m

    command:
      - redis-server
      - /etc/runtime.conf

    volumes:
      - runtime-data:/data
      - ./redis.conf:/etc/runtime.conf:ro

    networks:
      backend:
        aliases:
          - smai-worker

    ports:
      - '127.0.0.1:19091:9091'
      - '127.0.0.1:19092:9092'
      - '127.0.0.1:19093:9093'

    healthcheck:
      test:
        - CMD-SHELL
        - REDISCLI_AUTH=$$(sed -n 's/^requirepass //p' /etc/runtime.conf) redis-cli ping | grep -qx PONG
      interval: 5s
      timeout: 3s
      retries: 12
      start_period: 5s

    stop_grace_period: 1m

    logging:
      driver: json-file
      options:
        max-size: '10m'
        max-file: '3'

volumes:
  runtime-data:

networks:
  backend:
    external: true
    name: lobe-network
```

### compose.override.yaml

```yaml
services:
  runtime-gw:
    image: wasskayyy/smaihub-runtime:2.0.4
    container_name: smai-go-gateway
    command: ['/gateway']
    restart: unless-stopped
    read_only: true
    mem_limit: 256m

    security_opt:
      - no-new-privileges:true

    env_file:
      - path: ./release.env
        format: raw
      - path: ./gateway.env
        format: raw

    volumes:
      - ./tls/gateway:/etc/internal-tls:ro

    networks:
      - backend

    ports:
      - '127.0.0.1:18082:8082'
      - '127.0.0.1:19090:9090'

    stop_grace_period: 2m

    logging:
      driver: json-file
      options:
        max-size: '10m'
        max-file: '3'

  worker:
    image: wasskayyy/smaihub-runtime:2.0.4
    container_name: smai-go-worker
    command: ['/worker']
    restart: unless-stopped
    read_only: true
    mem_limit: 1024m

    security_opt:
      - no-new-privileges:true

    network_mode: service:runtime-store

    depends_on:
      runtime-store:
        condition: service_healthy
        restart: true
      runtime-gw:
        condition: service_started

    env_file:
      - path: ./release.env
        format: raw
      - path: ./store.env
        format: raw
      - path: ./worker.env
        format: raw

    volumes:
      - ./tls/worker:/etc/internal-tls:ro

    stop_grace_period: 60m

    logging:
      driver: json-file
      options:
        max-size: '20m'
        max-file: '3'

  watchdog-1: &watchdog
    image: wasskayyy/smaihub-runtime:2.0.4
    container_name: smai-go-watchdog-1
    command: ['/watchdog']
    restart: unless-stopped
    read_only: true
    mem_limit: 128m

    security_opt:
      - no-new-privileges:true

    network_mode: service:runtime-store

    depends_on:
      runtime-store:
        condition: service_healthy
        restart: true

    env_file:
      - path: ./release.env
        format: raw
      - path: ./store.env
        format: raw

    environment:
      AGENT_RUNTIME_METRICS_ADDR: ':9092'
      GOMEMLIMIT: 96MiB

    stop_grace_period: 1m

    logging:
      driver: json-file
      options:
        max-size: '10m'
        max-file: '3'

  watchdog-2:
    <<: *watchdog
    container_name: smai-go-watchdog-2
    environment:
      AGENT_RUNTIME_METRICS_ADDR: ':9093'
      GOMEMLIMIT: 96MiB
```

### 首次分阶段启动

每一阶段分开执行，失败即停止。已有容器变更按第 6 节处理。

```bash
cd /www/docker/smai-go || exit 1
docker compose config --quiet && docker compose config --services
# 确认五个服务、外部网络和数据卷后
docker compose up -d --pull never --wait --wait-timeout 90 runtime-store
# 核验 Redis 后
docker compose up -d --pull never --no-deps runtime-gw
# 确认主应用内部 TLS、数据库权限和网关已就绪后
docker compose up -d --pull never --no-recreate worker watchdog-1 watchdog-2
```
