# MIGRA 开发入口

本项目是 Next.js + PostgreSQL 的移民订单系统。电脑端完成完整业务，手机端是 `/m` 移动工作台；两端复用 `lib/` 的业务、权限、搜索和审计规则。

## 开始修改前

- 先检查工作区差异，保留用户已有修改。本文中的路径相对项目根目录。
- 不要把“本机 Docker”当作测试环境。集成、浏览器、压测和恢复演练必须使用独立应用、数据库、存储和临时账号。
- 业务写入、权限、订单 `ALL` / `OWN` 范围与成功审计必须一起交付；桌面和手机不得各自复制业务规则。
- 不删除历史迁移、许可文件或未经核对的附件；不提交 `.env`、数据库、附件、MFA 密钥、Lucky 配置或测试凭据。

## 按改动范围阅读

| 改动 | 必须阅读 |
| --- | --- |
| 页面结构、接口类型、模块、依赖、文档 | [代码结构与文档维护](docs/agent-instructions/architecture.md) |
| 订单、申请人、流程、收支、材料交互、结案 | [订单业务规则](docs/agent-instructions/business-rules.md) |
| 业务入口、权限、订单范围、登录、MFA、内外网代理 | [权限与账号安全](docs/agent-instructions/security.md) |
| 输入、数据库、事务、审计、文件、备份恢复 | [数据与文件一致性](docs/agent-instructions/data-integrity.md) |
| 测试、CI、部署、发布 | [验证与发布门禁](docs/agent-instructions/verification.md) |

涉及业务写入时同时阅读业务规则、权限与数据一致性，不能只阅读展示层规范。需要部署参数、移动端边界或历史测试证据时，从[文档目录](docs/README.md)进入对应说明。

## 交付检查

- 源码检查入口是 `npm test`；其余门禁与隔离环境要求见[验证说明](docs/agent-instructions/verification.md)。业务变更按影响范围运行验证，发布前完成完整门禁。
- 文档改动核对源码、命令、相对链接和 `git diff --check`；无需为纯文档整理写业务测试。
- 说明实际修改、已运行的检查和未验证的边界。部署、提交或推送按用户授权执行，不把整理文档当作部署授权。

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
