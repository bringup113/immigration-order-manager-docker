# 验证与发布门禁

修改测试、CI、部署或准备发布时，先读本文；测试结果维护在[验证记录](../CODE_QUALITY.md)，不要把旧结果当作当前提交已经通过。以下代码路径均相对项目根目录。

## CI 与发布门禁

- CI 固定顺序为：安装锁定依赖 → lint → 权限/审计及领域单测 → 备份失败测试 → 全新挂载目录准备测试 → Docker 构建启动 → 创建确定性测试夹具 → PostgreSQL 与业务全链路集成测试 → MRZ 流式传输边界测试 → 浏览器搜索回归 → 当前订单流程及提醒分组浏览器回归 → 手机真实夹具浏览器回归 → 会话安全测试 → 删除测试数据 → 容器和数据库权限验证 → 隔离恢复演练。
- 镜像发布任务必须 `needs: verify`；任一检查失败时不得登录镜像仓库或发布标签。
- `test:integration` 必须明确提供隔离应用地址、隔离数据库和临时账号；启动脚本发现缺少环境变量时直接失败。订单生命周期、本人订单范围、材料文件、收付款、结案、日期联动、分阶段申请人、排序、提醒和审计完整性不得以跳过代表通过。
- MRZ 传输测试必须设置 `MIGRA_MRZ_TRANSFER_TEST=1`，并把测试应用的 sidecar 地址指向同一隔离网络中的受控测试容器；不得对生产识别服务执行超限和并发占位测试。
- 数据库专项测试优先使用连接级临时表；需要写业务表时必须使用可重复清理的随机数据或固定夹具，并在 `finally` 或 CI 的 `always()` 阶段清理。
- CI 创建的临时账号密码只写入 Runner 临时文件；密码先通过 GitHub Actions `add-mask` 注册，再注入后续测试步骤。固定测试夹具与账号必须在备份恢复演练前删除，失败清理步骤再次兜底，避免测试资料进入备份。

## 本地检查入口

要求 Node.js `22.13+` 与 npm。使用 `npm ci` 按锁文件安装；镜像与 CI 的实际 Node 版本以 `Dockerfile` 和 `.github/workflows/docker-image.yml` 为准。

| 命令 | 用途 | 执行条件 |
| --- | --- | --- |
| `npm test` | ESLint、Docker 目标生产构建、单元与策略测试 | 可编辑源码目录；不连接业务数据库 |
| `npm run test:backup` | 备份失败、锁与附件检查脚本 | 使用测试脚本创建的隔离夹具 |
| `npm run test:prepare` | 新挂载目录、权限与凭据准备 | 使用测试脚本创建的临时目录 |
| `npm run test:integration` | PostgreSQL 与订单业务回归 | 独立应用、数据库、存储和临时账号 |
| `npm run test:mrz-transfer` | 主应用到假 sidecar 的传输边界 | 受控测试 sidecar；不得连接正式识别服务 |
| `npm run test:browser` | 搜索同步与刷新 | 隔离应用、测试凭据与 Playwright Chromium |
| `npm run test:browser:current` | 当前订单流程与桌面交互 | 隔离应用、确定性夹具与 Playwright Chromium |
| `npm run test:browser:reminders` | 两端提醒分组、折叠、分页、日期与计划日期取消 | 隔离应用、数据库、确定性夹具、临时账号及 `MIGRA_ALLOW_TEST_FIXTURES=1` |
| `npm run test:browser:mobile:real` | 手机真实业务夹具回归 | 隔离应用、确定性夹具与 Playwright Chromium |
| `npm run test:browser:mobile` | 手机展示层模拟回归 | 模拟接口；不能代替真实夹具回归 |
| `node --test tests/auth-security.test.mjs` | 会话、MFA、限流与角色安全 | 隔离应用、数据库和临时账号 |
| `npm run deployment:verify` | 容器与数据库最小权限 | 明确确认 Compose 对应的目标实例 |
| `bash scripts/restore-drill-postgres.sh <备份.dump>` | 备份成套恢复验证 | 确认目标配置，恢复到脚本创建的临时数据库 |

集成测试必须提供 `MIGRA_BASE_URL`、`MIGRA_DATABASE_URL`、`MIGRA_TEST_USERNAME`、`MIGRA_TEST_PASSWORD`。浏览器脚本的凭据传递与 Playwright 安装方式以工作流为准；使用临时凭据文件，不能把明文密码提交到 Git。只有配置完整、测试实际执行且结果通过才可记为通过；跳过要明确标记未验证。

测试和压测必须另建端口、数据库、卷与文件目录，不挂载生产 `data/`。性能测试方法见[隔离性能说明](../../tests/performance/README.md)；真实手机安装、相机与文件选择器不能用视口模拟替代。

## 记录与交付

纯文档修改检查相对链接、源码路径、命令是否存在、Markdown 格式和 `git diff --check`；不用运行会创建业务夹具的测试。代码修改按受影响行为验证，发布仍需完成上述完整门禁。

将测试日期、源码提交、环境、通过与未验证项记录到[验证记录](../CODE_QUALITY.md)。性能报告同时保存脚本输出和主机／资源参数，不把一张图片或模拟订单结果当作生产容量承诺。

返回[开发约束入口](../DEVELOPMENT.md)。
