# MIGRA 部署与运维

维护日期：2026-11-30。本文收纳 [README](../README.md) 首次启动之后的部署、备份、恢复和资源配置细节。命令在目标实例的运行目录执行；先确认目录和 `.env` 对应哪套服务。

## 容器与启动顺序

基础 Compose 包含四个常驻服务：`migra`（Next.js）、`postgres`（PostgreSQL 17）、`postgres_backup`（自动备份）和 `mrzscanner_poc`（Docsaid CPU 识别）。`postgres_migrate` 是一次性任务，数据库健康后执行所有未应用迁移，正常退出码为 0，然后应用启动。覆盖部署时仍用同一套当前源码和 Compose 文件，不混用新前端与旧 API。

```bash
docker compose ps
docker compose logs --tail=100 postgres_migrate
docker compose logs --tail=100 migra
docker compose logs --tail=100 mrzscanner_poc
docker stats --no-stream migra-order-manager migra-postgres migra-postgres-backup migra-mrzscanner
```

首次准备要求 Node.js `22.13+` 和 npm。`npm run docker:prepare` 根据运行它的宿主机用户生成 `APP_UID` / `APP_GID`，并创建可写的 `data/files/`、`backups/postgres/`；不要在 UID 不同的临时容器里替代执行。另一台机器缺 npm 时，先安装符合版本的 Node.js/npm，再运行准备命令。准备脚本不会覆盖已有随机密码；如目录归属不符，会报错让管理员处理，不会静默放宽权限。

## 选择访问方式

| 场景 | Compose 文件 | 浏览器地址 | 重要配置 |
| --- | --- | --- | --- |
| 本机使用 | `docker-compose.yml` | `http://127.0.0.1:3000` | 默认绑定本机；需要局域网访问时在 `.env` 填固定 `APP_BIND_ADDRESS` |
| 普通服务器 + Tunnel | `docker-compose.yml`，连接器独立运行 | 局域网 HTTP、Tunnel 域名的 HTTPS | `APP_BIND_ADDRESS`、`APP_PORT`、`APP_ORIGIN`、`PUBLIC_DEPLOYMENT=1` |
| 可选 NAS + Tunnel | 基础文件 + `docker-compose.nas.yml` | 同上 | 覆盖文件使用 `NAS_BIND_ADDRESS`，替代基础文件的监听地址 |
| 自带 Caddy | 基础文件 + `docker-compose.public.yml` | 正式域名的 HTTPS | 设置 `MIGRA_DOMAIN`，由 Caddy 提供 80/443、证书与代理 |

不使用 Cloudflare Tunnel、改由项目自带 Caddy 时的启动示例：

```bash
export MIGRA_DOMAIN=order.example.com
docker compose -f docker-compose.yml -f docker-compose.public.yml up -d --build
```

正式公网部署应使用有效 HTTPS、正式 Origin、独立强密码和系统所有者 MFA。不要对公网暴露 PostgreSQL 或 MRZ 容器端口。`docker-compose.public.yml` 会移除主应用和 PostgreSQL 的宿主机端口；Tunnel 的参数、内网同源规则和验收见[内外网配置](NAS_ACCESS.md)。


## 更新已有实例

保留 `.env`、数据库卷、`data/`、`backups/` 和身份密钥；同步同一版本的完整源码后，在原运行目录使用原 Compose 文件组合执行 `docker compose up -d --build`。迁移任务自动运行新增迁移，不删除旧迁移，不执行 `down -v`。

源码同步的排除项必须限定根目录，不能把 `app/api/data/` 一起排除。更新后确认迁移退出码 0、应用与 sidecar 状态，并使用已授权账号核对首页、订单、搜索及附件；容器健康与登录页 200 只能证明部分入口正常。

## 本地公司 Logo

需要定制时，将可信的方形 SVG 放到**运行目录**的 `data/brand/logo.svg`，不超过 2 MiB。使用 Docker Compose 时，已有的 `./data:/app/data` 挂载即可。直接运行时，使用 `DATA_DIRECTORY` 指定的数据目录，默认是工作目录下的 `data`。

登录页、侧栏和手机图标共用此配置。应用只对外提供固定尺寸的 PNG，访客也可看到公司标识。删除文件、文件不可读或无法解析时会使用内置 MIGRA 图标。更换后刷新页面即可，不用重新构建。手机系统可能缓存已安装的图标，必要时重新添加桌面快捷方式。

`data/` 已从 Git 和 Docker 构建中排除。更新代码请保留整个数据目录。迁机时单独备份 `data/brand/`，数据库备份不含 Logo。

## 数据在哪里

| 内容 | 位置 | 备份与恢复规则 |
| --- | --- | --- |
| 订单、用户、日志、附件记录 | Docker 卷 `migra-postgres-data` | 每日 PostgreSQL custom 备份，默认保留 30 天 |
| 上传文件 | 宿主机 `data/files/orders/` | **不进入数据库备份**；使用者另行保留原件 |
| 备份文件 | 宿主机 `backups/postgres/` | `.dump` 文件应加密复制到另一位置 |
| MFA 加密密钥 | `.env` 的 `APP_AUTH_SECRET`，或 `data/.auth-secret` | 必须单独保存在密码管理器，迁移服务器时与数据库配套恢复 |

自动备份使用 `pg_dump -Fc`，先写临时文件，检查最小大小和 `pg_restore --list`，成功后才发布正式 `.dump`。自动备份、手动备份和正式恢复共用同一把跨进程锁；脚本只在自己成功持锁时释放锁。备份失败看 `docker compose logs --tail=100 postgres_backup`。

```bash
# 手动备份并校验
./scripts/backup-postgres.sh
./scripts/verify-postgres-backup.sh backups/postgres/migra-YYYYMMDD-HHMMSS.dump

# 在临时数据库恢复、运行迁移并检查文件一致性；结束后删除临时数据库
./scripts/restore-drill-postgres.sh backups/postgres/migra-YYYYMMDD-HHMMSS.dump
```

正式恢复会覆盖当前数据库，需要显式确认：

```bash
CONFIRM_RESTORE=YES ./scripts/restore-postgres.sh backups/postgres/migra-YYYYMMDD-HHMMSS.dump
```

脚本先校验备份并停应用，然后用单事务恢复数据库，重新运行迁移和数据库权限设置，检查附件一致性，最后启动应用。数据库恢复或迁移失败时应用保持停止；有效文件或被替换的历史版本缺失、出现孤儿文件、缺校验值、大小或哈希不一致时，数据库不会回滚，应用会启动，但脚本返回非零状态并保留 `data/file-integrity-report.json`。已作废记录只保留审计元数据，不要求实体文件存在。检查不会自动删除或修改附件。**仅有数据库备份无法找回丢失的文件内容**。

## 低资源配置

搜索使用 PostgreSQL 持久化增量队列，业务变更先入队，后台单执行器处理；查询仍按用户权限和 `ALL` / `OWN` 订单范围校验。索引积压时搜索结果可能暂时落后，界面显示同步提示。列表由服务端分页，详情按模块和历史页读取；上传采用流式写入并计算 SHA-256，单文件最大 20 MiB。

主应用默认数据库连接池为 5，连接等待 3 秒，SQL 默认超时 15 秒。低资源覆盖文件将应用限制在 768 MiB、数据库 640 MiB、备份 128 MiB，连接池降到 4；MRZ 继续使用基础 Compose 的 1536 MiB 内存上限、CPU 不限额。四个容器上限合计约 3 GiB，**上限不是常驻占用，也不代表完整系统通过 2 GiB 验证**。建议从 4 GiB 机器开始，在目标硬件上测峰值内存、磁盘和实际 MRZ 排队时间。

超过 `DB_SLOW_QUERY_MS` 的数据库操作会记录稳定的 `queryId`、耗时、操作类型和连接等待数，不记录 SQL 参数或业务内容。可按 `queryId` 聚合日志定位重复慢查询；Docker 或直接部署的隔离压测方法见[性能基线](../tests/performance/README.md)。

```bash
docker compose -f docker-compose.yml -f docker-compose.low-resource.yml up -d
# 仅 NAS 部署叠加 docker-compose.nas.yml；Caddy 部署叠加 docker-compose.public.yml。
```

MRZ 单 worker 顺序处理，默认最多 3 个等待任务，单文件 20 MiB，等待文件合计 100 MiB，请求等待 60 秒；中心裁切与后处理关闭。图片由 sidecar 识别；PDF 在浏览器中逐页临时渲染。服务故障只影响识别功能，人工录入仍可进行。参数与验证边界见 [MRZ 服务说明](MRZ_SERVICE.md)。

## 发布前验证

测试命令、隔离要求和 CI 顺序统一维护在[验证与发布门禁](agent-instructions/verification.md)，已执行的结果见[验证记录](CODE_QUALITY.md)。浏览器和集成测试会修改夹具，不能对生产实例执行；模拟压测同样使用独立应用、数据库和存储。

CI 只有 verify 任务通过才发布主应用 GHCR 镜像。MRZ 镜像仍由部署端从源码构建，不能把主应用镜像当作整套系统镜像。每次发布前完成隔离恢复演练；部署后再核对目标入口。旧 NAS 或 Docker Desktop 数字不能代表目标机器的性能。

返回[文档目录](README.md)。
