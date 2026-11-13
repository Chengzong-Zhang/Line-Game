# 本地后端集成验收

## 结果与范围

现有七个作用域测试文件共 44 项通过，新增 movement-v3/v4 兼容测试四项通过，合计 48 项。解释器为 `C:/Users/zcz/anaconda3/python.exe`，Python 3.13.5、pytest 8.3.4、FastAPI 0.135.3。

`LINE_GAME_DB_PATH` 绑定 `working/tmp/player-feedback-20261112/backend/test-game.db`，贡献目录也绑定该任务目录。房间与重连使用每项独立的内存 `ConnectionManager`，入口测试通过脚本化 WebSocket 对象调用实际 `/ws` 处理函数。旧 Worker 路由检查使用临时文件和替身 reload 函数。

本批验证覆盖以下内容。

- 棋盘定义规范化、稳定哈希、资源边界、接缝与根集合校验。
- 拓扑能力协商、建房、加入、重连、规范顶点动作与地图哈希绑定。
- 普通棋盘坐标动作、起点保护、菱形设置和悔棋投票合同。
- 旧 Worker 路由候选闭包、文件与资源防篡改、配置回滚及并行编辑保护。
- 当前 JavaScript 创建的 v3/v4 合成棋谱初态进入 Python 后端，规范定义、起点、movement 版本及 boardHash 均保持一致。

## v3/v4 兼容核验

新增 `web/tests/test_player_feedback_topology_versions.py` 直接读取交付的三份可导入棋谱定义。圆柱 v3、圆柱 v4 和环面 v4 的 Python 规范化哈希与 JavaScript 文档完全一致。原始输入通过深拷贝对照验证。

同一真实房间处理入口分别建立 v3 与 v4 房间，再加入另一席、记录并转发规范顶点动作、重连恢复。恢复后的定义、movement 版本、哈希和完整行动日志与创建时一致。

本次验收沿当前 WebSocket 房间入口执行，其职责覆盖设置约束、能力协商、行动记录及转发。拓扑战术合法性与正式计分由相应规则引擎检查，规则裁决和真实双客户端网络验收由主控分别记录。

## 可重跑命令

在候选项目根目录运行。

```powershell
$env:LINE_GAME_DB_PATH = Join-Path (Get-Location) 'working/tmp/player-feedback-20261112/backend/test-game.db'
$env:LIFELINE_CONTRIBUTIONS_DIR = Join-Path (Get-Location) 'working/tmp/player-feedback-20261112/backend/contributions'
& 'C:/Users/zcz/anaconda3/python.exe' -m pytest -q -p no:cacheprovider web/tests/test_topology_settings.py web/tests/test_topology_server_integration.py web/tests/test_topology_websocket_protocol.py web/tests/test_legacy_worker_routing.py web/tests/test_online_start_undo.py web/tests/test_start_protection_settings.py web/tests/test_diamond_room_settings.py web/tests/test_player_feedback_topology_versions.py
```

既有测试批为 `44 passed, 4 warnings in 10.52s`，新增版本批为 `4 passed, 4 warnings in 2.79s`。两批的四条警告均指向现有 FastAPI `on_event` 生命周期弃用提示。后端源码沿当前版本验证，本次新增四项兼容回归。

紧凑结果和源码哈希见 `backend-verification.json`，完整输出保存在 `working/tmp/player-feedback-20261112/backend/`。
