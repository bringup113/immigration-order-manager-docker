# 隔离性能测试方法

维护日期：2026-10-04。这些脚本只用于可销毁的模拟环境，不能直接指向现有业务数据库、文件目录或默认 MRZ 服务。HTTP 压测本身不依赖 Docker，可测试独立的容器部署或直接部署实例。

## 准备隔离数据

以下名称是既有脚本约定，不是自动创建环境的命令：

| 项目 | 约定 |
| --- | --- |
| 数据库容器／库名 | `migra-loadtest-db` / `loadtest`；`seed.sql` 会检查库名 |
| 应用容器／HTTP 地址 | `migra-loadtest-app` / `http://127.0.0.1:3310` |
| 资源比较基线 | 应用 1 CPU / 768 MiB，数据库 1 CPU / 640 MiB，`DB_POOL_MAX=5` |
| 存储 | 独立临时卷、网络与文件目录，不挂载生产 `data/` |
| 运行顺序 | 新库运行全部迁移 → 应用创建初始测试账号 → 执行一次种子 SQL |

使用 Node.js `22.13+`，安装当前锁定依赖。容器测试还需 Docker。2026-10-01 测试库使用 owner 连接，该结果不证明生产 runtime 最小权限；权限验证仍属于[发布门禁](../../docs/agent-instructions/verification.md)。

只在全新的 `loadtest` 库执行一次：

```bash
docker exec -i migra-loadtest-db psql -U postgres -d loadtest -v ON_ERROR_STOP=1 < tests/performance/seed.sql
```

种子生成 3,000 订单、300 代理、10 项目、3,000 申请人、30,000 材料、30,000 进度、15,000 步骤和 3,000 费用计划。脚本的搜索词和 `LOAD-002999` 详情请求依赖这些夹具；连接任意空实例不能得到等价基线。

## 查询与索引基线：`load.mjs`

先在当前终端安全设置以下环境变量，不提交凭据：

| 变量 | 含义 |
| --- | --- |
| `MIGRA_BASE_URL` | 隔离应用地址；默认 `http://127.0.0.1:3310` |
| `MIGRA_TEST_USERNAME` / `MIGRA_TEST_PASSWORD` | 该隔离实例的临时账号 |
| `MIGRA_DATABASE_URL` | 可选；隔离数据库连接，用于记录积压与等待索引追平 |
| `MIGRA_PERF_OUTPUT` | JSON 输出路径；默认 `docs/performance-results.json` |
| `MIGRA_PERF_DOCKER_CONTAINERS` | 可选；采样容器名称，逗号分隔 |

配置凭据后，例如：

```bash
MIGRA_BASE_URL=http://127.0.0.1:3310 \
MIGRA_PERF_OUTPUT=/tmp/migra-performance-results.json \
MIGRA_PERF_DOCKER_CONTAINERS=migra-loadtest-app,migra-loadtest-db \
node tests/performance/load.mjs
```

脚本执行无思考时间的闭环并发，覆盖桌面／手机列表、精确／常见中文／拼音搜索、流程／收支／申请人页签、桌面工作台和跳过重复统计的手机提醒分页。提供数据库 URL 时记录搜索积压并等待追平；省略时仍可运行 HTTP 基线，但不能报告索引追平情况。

直接部署时省略 `MIGRA_PERF_DOCKER_CONTAINERS`，使用服务器监控记录 CPU、峰值内存和磁盘 I/O。现有脚本的周期资源采样不能代替峰值监控；HTTP 200 及耗时统计也不能代替业务内容正确性测试。

## 写入测试：`writes.mjs` 的限制

这是历史并发建单脚本，固定访问 **`http://127.0.0.1:3310`**，不会读取 `MIGRA_BASE_URL`；依赖种子中的 `lc1` 与 `lp1`，以及临时账号环境变量。它以 5 并发创建 100 个订单，检查返回状态和订单号唯一性，输出固定为 `docs/PERFORMANCE_WRITES_2026-09-11.json`。

不要把它与通用 HTTP 压测作为可直接连续复制的命令。运行前先确认 3310 确实对应可销毁夹具，核对其请求结构与当前接口一致，再单独执行 `node tests/performance/writes.mjs`。旧文件名中的日期不是实际执行日期；该脚本不是当前 CI 的完整业务门禁。

## MRZ 同时运行的影响

MRZ 测试也必须使用隔离 sidecar 与脱敏图片。在另一终端显式指定隔离地址，例如：

```bash
npm run mrz:sidecar:bench -- http://127.0.0.1:18090 /tmp/deidentified-passport.jpg --runs 5 --parallel 1
```

这里的 18090 与图片路径是待准备的示例。不要省略地址而落到生产 8090。同时运行 `load.mjs`，比较普通查询基线与识别期间 P95、错误、资源峰值和队列；如需比较不同 CPU／内存档位，只修改隔离实例配置，记录每个档位的参数。

## 保存结果与清理

保存运行日期、Git 提交、主机与运行时、资源限制、种子规模、脚本 JSON、样本范围、错误数和未覆盖场景。临时路径输出应在清理前复制到合适的报告位置；不能把模拟结果换算为人数容量或真实模型准确率。

测试结束销毁自己创建的应用、数据库、网络和临时卷，清理测试账号、文件与会话；不能执行生产 Compose 的 `down -v`。最近保留的汇总是[2026-10-01 性能基线](../../docs/PERFORMANCE_BASELINE.md)，不是新的 OrbStack 实测。

返回[文档目录](../../docs/README.md)。
