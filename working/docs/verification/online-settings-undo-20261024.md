# Web 联机设置与悔棋本地验证（2026-10-24）

- 范围：本地 FastAPI 服务、两个浏览器页面；未推送或部署。
- 房主创建双人六边形房间，选随机起点和悔棋额度 3；加入者收到相同棋盘和起点。
- 房主把起点改为自定义坐标后，加入者的设置面板显示相同坐标且不可编辑。
- 开局后蓝方跳过，红方发起悔棋、蓝方同意：双方回到蓝方回合，额度 3→2；刷新重连后额度仍为 2。
- 再次发起悔棋并被拒绝：回合与额度保持不变。无动作时按钮禁用，出现动作后可用。
- 自动回归：`node --unhandled-rejections=strict web/web前端/tests/verify-online-start-undo.mjs`；`node --unhandled-rejections=strict web/web前端/tests/verify-local-undo.mjs`；`node --unhandled-rejections=strict web/web前端/tests/verify-online-recovery.mjs`；`uv run --no-project --with fastapi --with 'uvicorn[standard]' --with websockets --with sqlalchemy --with PyJWT --with bcrypt python -m unittest discover -s web/tests -p test_online_start_undo.py`。本次均退出码 0。
- 联机悔棋规则：所有真人玩家确认后只撤回服务端动作日志中的最近一步；投票期间动作被拒绝，拒绝或掉线会清除投票。未覆盖公网、移动设备和生产版本。
