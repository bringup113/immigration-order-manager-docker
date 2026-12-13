# 服务器内外网与 Cloudflare Tunnel 配置

维护日期：2026-11-30。本文适用于 Mac、NAS 或其他服务器。文件保留原名，避免已有链接失效。

```mermaid
flowchart LR
  A[局域网浏览器] -->|内网 HTTP| M[MIGRA 应用]
  B[公网浏览器] -->|公网 HTTPS| T[Cloudflare Tunnel]
  T -->|源站 HTTP| M
  M --> D[(PostgreSQL)]
  M --> R[MRZ sidecar]
```

## 基础 Compose 的 `.env`

保留现有数据库账号、随机密码、UID/GID 和 MFA 密钥，只修改目标环境的访问参数。例如服务器固定 IP 为 `192.168.1.100`：

```dotenv
APP_BIND_ADDRESS=192.168.1.100
APP_PORT=3000
APP_ORIGIN=https://order.example.com
PUBLIC_DEPLOYMENT=1
REQUIRE_PRIVILEGED_MFA=1
```

| 配置 | 填写内容 | 作用 |
| --- | --- | --- |
| `APP_BIND_ADDRESS` | 服务器固定局域网 IP | 基础 Compose 的应用监听地址；默认 `127.0.0.1` |
| `APP_PORT` | 应用宿主机端口，如 `3000` | 与内网入口及 Tunnel 源站端口一致 |
| `APP_ORIGIN` | 一个完整公网 HTTPS origin | 公网来源校验；有非标准端口时填写端口，不包含路径 |
| `PUBLIC_DEPLOYMENT` | `1` | 启用公网安全策略，要求系统所有者 MFA |
| `REQUIRE_PRIVILEGED_MFA` | `1` | 保留的兼容开关；当前同样只强制系统所有者 |

正确 origin 是“协议 + 域名 + 可选端口”，例如 `https://order.example.com` 或 `https://order.example.com:8443`。不要填裸域名、带 `/login` 的 URL、局域网 HTTP 地址或 `0.0.0.0`。公网地址改变时同时更新 `.env` 与 Tunnel，再重新创建应用容器使环境变量生效。

```bash
docker compose up -d --build
# 只修改来源或安全开关时，重新创建应用即可
docker compose up -d --force-recreate --no-deps migra
```

选择具体 `APP_BIND_ADDRESS` 时，该 IP 必须属于服务器网卡；固定 IP 应避免与路由器 DHCP 地址池冲突。没有局域网访问需求时可保留回环监听，并让本机连接器访问可达的源站。

绑定固定地址时应确保网卡已就绪。监听全部 IPv4 网卡会扩大访问范围，请按需限制访问。

## 可选 NAS 覆盖文件

NAS 仍可使用 `docker-compose.nas.yml`，但当前生产实例已迁到 Mac。使用该覆盖文件时，监听地址由 **`NAS_BIND_ADDRESS`** 决定，会覆盖基础文件的 `APP_BIND_ADDRESS`：

```dotenv
NAS_BIND_ADDRESS=192.168.1.100
```

```bash
docker compose -f docker-compose.yml -f docker-compose.nas.yml up -d --build
docker compose -f docker-compose.yml -f docker-compose.nas.yml ps
```

Mac 当前使用基础 Compose，不需要 NAS 覆盖文件。后续更新、查看日志和重建时，要沿用该实例实际使用的同一组 Compose 文件。

## 内网为何不需要加入 `APP_ORIGIN`

登录和业务写入的来源校验遵循[账号安全规则](agent-instructions/security.md)：浏览器明确标记为第三方跨站时先拒绝；来源与正式 `APP_ORIGIN` 一致，或与当前请求 `Host`／可信代理的 `X-Forwarded-Host` 同源时允许。没有 Origin 的非浏览器请求仍需会话和权限，不能借此绕过授权。

内网用户直接打开 `http://192.168.1.100:3000` 即可使用已授权功能，不把它并入 `APP_ORIGIN`。内网 IP 和公网域名分别保存 Cookie，首次切换入口时需要各自登录。

## Cloudflare Tunnel

在 Cloudflare 的 Tunnel 路由中设置公开主机名，源站必须能从运行 `cloudflared` 的环境访问：

| 项目 | 示例 |
| --- | --- |
| 公开主机名 | `order.example.com` |
| 服务类型 | HTTP |
| 源站地址 | `http://192.168.1.100:3000`（拆分输入框填写 `192.168.1.100:3000`） |
| 公网浏览器地址 | `https://order.example.com` |

使用托管 Tunnel 时，迁移后需在 Cloudflare 核对源站地址。

Tunnel 主动连接 Cloudflare，不需要把 3000 映射到公网路由器。不要公开 PostgreSQL 或 MRZ；无需恢复旧 Lucky 8888 代理规则。代理保留外部 Host 和 HTTPS 信息，避免来源校验、Cookie 或跳转异常。

## 验收与排错

先确认 `.env` 和 Compose 对应目标实例，再检查登录页及业务 API。将以下示例替换为实际地址：

```bash
curl -I http://192.168.1.100:3000/api/auth/login
curl -I https://order.example.com/api/auth/login
curl -i 'http://192.168.1.100:3000/api/data/orders?page=1'
```

未登录的业务 API 应返回 JSON 401；如果返回 HTML 404，检查源码是否完整、数据路由是否进入镜像。登录页 200 或容器健康不能代替登录后的首页、订单、搜索和附件验收。

| 现象 | 检查方向 |
| --- | --- |
| 内网拒绝来源 | 浏览器访问 IP／端口、监听地址、Host 与 Origin 是否一致 |
| 公网拒绝来源 | `APP_ORIGIN` 是否与浏览器的协议、域名、端口完全一致；代理 Host 是否保留 |
| Tunnel 1033 | 当前连接器状态、日志、出站网络、源站配置；确认旧机器没有误启动 |
| 登录正常但业务请求 HTML 404 | 同步是否误排除 `app/api/data/`；构建与运行镜像是否来自完整同一版本 |

公网模式下，系统所有者未启用 MFA 可以登录并进入个人安全设置，但业务读取和写入都会被拦截，且不能关闭 MFA。其他账号按需启用；已启用的账号仍需动态码登录。

返回[文档目录](README.md)；备份和恢复命令见[部署与运维](OPERATIONS.md)。
