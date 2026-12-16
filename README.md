# MIGRA 移民订单管理系统

MIGRA 帮助小团队从签约到结案管理移民订单：项目模板、申请人、办理流程、材料、订单收付款、提醒和查询都围绕同一张订单展开。电脑端用于完整办公；手机端是可添加到桌面的移动工作台，方便外出时查看进度和处理简短事项。

> 包版本为 `1.1.0`。部署前请以实际检出的提交、[验证记录](docs/CODE_QUALITY.md)和该提交的 CI 结果为准。

[查看 v1.1.0 更新与升级说明](docs/RELEASE-1.1.0.md)。本版支持按协商金额核销跨币种收付款、登记退款和收回付款，并可按计划币种与核销金额搜索。

## 先看系统怎么工作

```mermaid
flowchart LR
  A[配置项目模板<br/>流程 · 收付款计划 · 材料] --> B[新建订单<br/>选择项目、填写签约日期]
  B --> C[复制模板到订单<br/>流程日期从签约日期计算]
  C --> D[办理订单<br/>申请人 · 流程 · 材料 · 实际收付]
  D --> E[工作台提醒与全局搜索]
  D --> F[结案与历史记录]
```

项目模板修改后不会改动已经创建的订单。新建订单只要求申请人的**系统显示名称**；护照资料和护照首页可以后补。收付款记录支持原币、USD 本位币和汇率联动，关联计划时可带入阶段说明，计划不设置到期日期，实际收付保存真实日期；工作台以当前流程提醒为主，同订单合并，跟进与手动待办可折叠，收付款与材料不再单独提醒。搜索覆盖订单及关联的申请人、代理、项目、流程、收付款、材料等已索引字段；写入后索引异步更新，界面会提示“索引同步中”。搜索不读取 PDF 正文或图片文字。

订单编号由项目简称、签约日期和当日序号组成，例如 `SLLA_GFG-2026090701`。所有金额以整数最小货币单位保存，汇率以固定精度快照保存。

| 模块 | 主要能力 |
| --- | --- |
| 项目与材料模板 | 配置流程、应收/应付计划、材料清单；项目可导入/导出，订单保存创建时的模板快照 |
| 订单与申请人 | 按签约日期排序；申请人资料可分阶段补齐；流程完成后自动启动下一步 |
| 文件与 MRZ | 按订单/申请人/材料归档；图片、PDF 可预览；护照识别结果必须人工确认 |
| 财务 | 只登记订单实际收付；计划结清、作废/恢复和汇率快照均保留业务历史 |
| 团队与安全 | 系统所有者、管理员、只读和自定义角色；订单 `ALL`/`OWN` 范围、操作日志、设备会话和双重验证 |

## 页面与使用场景

| 工作台 | 订单 | 办理 | 收支 | 修改流水 |
| --- | --- | --- | --- | --- |
| ![工作台](docs/design/mobile/preview/home.png) | ![订单](docs/design/mobile/preview/orders.png) | ![办理](docs/design/mobile/preview/workflow.png) | ![收支](docs/design/mobile/preview/finance.png) | ![修改流水](docs/design/mobile/preview/edit.png) |

*以上为设计副本在 390 像素宽度下的浏览器截图，使用隔离测试库的示例订单。*

| 场景 | 电脑端 | 手机端 `/m` |
| --- | --- | --- |
| 看提醒、查订单、全局搜索 | 完整视图与管理入口 | 工作台、订单、搜索三个独立入口 |
| 办理订单 | 完整编辑、计划与配置 | 四个模块：办理与跟进、订单收支、申请人与材料、合同与付款 |
| 外出时处理事项 | 完整操作 | 完成当前步骤、新增跟进、登记收款、付款和退款，修改未退款的有效流水、上传与预览材料 |
| 护照资料 | 上传并人工确认 MRZ | 拍照或选文件，识别后仍须人工确认 |
| 新建订单、项目模板、角色、备份恢复 | 在电脑端完成 | “我的”中可主动切换到桌面版 |

手机工作台提供最近跟进，列表以细线分隔订单，收款和付款仅显示已结清标识。手机端普通订单默认进入**办理与跟进**；工作台提醒和搜索结果会打开对应的订单模块。手机端主导航始终是工作台、订单、搜索、我的，只有在“我的”中主动点击“切换到桌面版”才离开手机页面。安装到手机桌面需使用正式 HTTPS 地址；离线时只显示通用提示，订单、财务、附件和登录数据不会被离线缓存。详细范围和真机验收状态见[移动工作台说明](docs/MOBILE_PWA_DEVELOPMENT_PLAN.md)。

### 新版桌面操作

- 在工作台点击办理队列的任意普通单元格即可切换订单速览，左侧蓝线标记当前选择。点击「打开办理」进入订单详情，点击「跟进与手动待办」展开或收起该行。
- 将鼠标移到右上角个人菜单，可进入个人资料与安全、系统设置，或选择「切换到手机版」「退出登录」。系统设置按权限显示。触屏可点按，键盘可用 Enter 打开、Esc 关闭。
- 订单详情的办理进度条随窗口和侧栏宽度伸缩，右侧保留已完成步数和「订单设置与备注」。
- 顶栏左侧按钮可收起或展开侧边栏，浏览器会记住选择。收起后悬停在图标上可查看入口名称。
- 建单时在列表底部追加附属申请人、流程、应收、应付或材料。新增行需填好名称，计划还需填写正金额。点击下一步或右侧步骤时会定位到第一处遗漏，可以返回前一步修改。模板摘要中的客户系统名称取自主申请人。
- [实际流水的退款操作](docs/MOBILE_PWA_DEVELOPMENT_PLAN.md#登记退款)支持退给客户和收回已付款项。支持跨币种和分次退款，保留原流水。每次退回单独登记，按实际入账的美元金额统计和控制可退余额。
- 详情页顶部可切换订单状态、记录跟进和登记收付款。展开「订单设置与备注」可更换负责人和代理来源、修改签约日期、保存备注、正式结案或重新开启，具体操作按权限和订单状态显示。
- 代理来源下拉列表只提供启用中的代理。原代理停用后，订单摘要仍保留其名称。代理来源、负责人、签约日期和备注共用一个「保存」按钮，只提交改动的字段。保存设置不会更改订单编号、流程和收支。
- 项目模板摘要统计流程步数、收款计划项数、材料总数和必需材料数。币种仍在项目基本信息中维护。

## 首次启动独立实例

需要 Docker Compose，以及 Node.js `22.13+` 与 npm（用于准备环境和源码检查；应用运行在容器中）。以下步骤用于新实例，不能在现有生产目录覆盖 `.env`：

```bash
cp .env.example .env
# 在 .env 中设置随机、足够长的 POSTGRES_PASSWORD
npm run docker:prepare
docker compose up -d --build
docker compose ps
```

打开 `http://127.0.0.1:3000`。空数据库第一次进入时，在登录页创建系统所有者；系统不生成默认账号或密码。移动工作台地址为 `http://127.0.0.1:3000/m`。`postgres_migrate` 会在应用启动前自动执行尚未运行的迁移，正常完成后退出；升级时不要删除旧迁移文件。

`docker:prepare` 会给 migrator、runtime、backup 生成独立随机密码，收紧 `.env` 权限，并检查 `data/files/` 与 `backups/postgres/` 的挂载权限。MRZ 服务也会由 Compose 启动；其镜像为 amd64，在 Apple Silicon 上需要兼容运行环境；x86_64 上原生运行。首次构建 MRZ 镜像可能较慢。

```bash
# 查看应用或 MRZ 日志
docker compose logs --tail=100 migra
docker compose logs --tail=100 mrzscanner_poc

# 用同一份源码重建并更新服务
docker compose up -d --build
```

## 局域网与 Cloudflare Tunnel 公网

同一套服务器容器可同时提供内网 HTTP 和 Cloudflare Tunnel 公网 HTTPS。`cloudflared` 可由 Lucky 或独立服务运行，访问规则不依赖 NAS：

```mermaid
flowchart LR
  I[内网浏览器] -->|内网 HTTP| M[MIGRA 应用]
  P[公网浏览器] -->|公网 HTTPS| L[Cloudflare Tunnel]
  L -->|内网 HTTP| M
  M --> DB[(PostgreSQL)]
  M --> MRZ[MRZ 服务]
```

在 `.env` 中按实际环境填写；以下 IP 和域名只是示例，请按实际网络替换：

```dotenv
APP_BIND_ADDRESS=192.168.1.100
APP_PORT=3000
APP_ORIGIN=https://order.example.com
PUBLIC_DEPLOYMENT=1
REQUIRE_PRIVILEGED_MFA=1
```

`APP_ORIGIN` 是**公网浏览器地址的完整 origin**：带 `https://`，非标准端口才写端口，不带路径。内网 IP 不填进 `APP_ORIGIN`；直接打开 `http://服务器内网IP:3000` 仍可登录和使用已授权功能。Tunnel 的公开主机名指向同一应用的内网 HTTP 地址，公网 TLS 由 Cloudflare 提供。公网模式要求系统所有者启用双重验证；内网和公网首次切换时需分别登录。

```bash
docker compose up -d --build
docker compose ps
```

具体参数、Tunnel 设置、可选 NAS 覆盖文件和排错见[内外网访问配置](docs/NAS_ACCESS.md)。如果改由项目自带 Caddy 提供 HTTPS，见[部署与运维说明](docs/OPERATIONS.md)。

## 数据与备份

PostgreSQL 保存在 Docker 持久卷，附件保存在宿主机 `data/files/orders/`。自动备份和 `./scripts/backup-postgres.sh` **只备份数据库，不备份附件**；原始上传文件需要由使用者另行留档。启用双重验证后，还要单独保存 `APP_AUTH_SECRET` 或 `data/.auth-secret`，迁移服务器时与数据库配套恢复。

```bash
./scripts/backup-postgres.sh
./scripts/verify-postgres-backup.sh backups/postgres/migra-YYYYMMDD-HHMMSS.dump
./scripts/restore-drill-postgres.sh backups/postgres/migra-YYYYMMDD-HHMMSS.dump
```

正式恢复会停止应用，恢复后自动运行迁移并检查附件缺失、孤儿文件、大小和哈希；报告写入 `data/file-integrity-report.json`，不会自动删除附件。正式恢复命令、失败处理和备份锁说明见[部署与运维说明](docs/OPERATIONS.md)。

## 低资源运行与验证

搜索使用 PostgreSQL 的增量索引队列，不需要 Redis。默认数据库连接池为 5；列表和详情由服务端分页，文件上传与校验采用流式处理。MRZ 是独立 CPU 服务，可能成为整机内存的主要消耗。建议从 **4 GiB 内存**的完整系统开始在目标设备实测；低资源 Compose 只限制应用、数据库和备份容器，不保证 2 GiB 机器能稳定运行完整系统。

```bash
# 可选的容器资源上限
docker compose -f docker-compose.yml -f docker-compose.low-resource.yml up -d

# 本地源码检查：ESLint、生产构建、单元与策略测试
npm test
```

隔离集成、浏览器、备份恢复和 MRZ 验收的条件见[验证与发布门禁](docs/agent-instructions/verification.md)。测试另建独立应用和数据库。任何容量判断都应在目标服务器和真实数据规模下重新测量，历史数字见[2026-10-01 性能基线](docs/PERFORMANCE_BASELINE.md)。

## 文档入口

| 文档 | 适合什么时候看 |
| --- | --- |
| [移动工作台说明](docs/MOBILE_PWA_DEVELOPMENT_PLAN.md) | 手机页面、操作范围、PWA 与真机验收 |
| [部署与运维说明](docs/OPERATIONS.md) | 内外网、备份恢复、资源配置和运维命令 |
| [开发约束](docs/DEVELOPMENT.md) | 修改业务代码时的权限、事务、审计和 CI 规则 |
| [验证记录](docs/CODE_QUALITY.md) | 带日期的测试证据、未验证项和已知边界 |
| [完整文档目录](docs/README.md) | MRZ、性能测试、图稿、开发主题与历史记录 |
