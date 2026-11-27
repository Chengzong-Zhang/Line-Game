# 第四轮先手保护：Python 与房间字段复核

2026-10-29，依据历史提交 `e0940042b1427aa5827cf935382848918a358072`，将保护版本最小语义移入当前已有修改的文件，未覆盖其它功能。独立 Pygame 三角双人局新局默认 `duel-first-unprotected-v1`：实际先手的起点邻域对后手不受保护，后手起点邻域仍受保护。初始玩家和初始 Superko 哈希一致；显式 `symmetric-v1` 与无保护字段的旧对象保留对称保护。

服务端普通棋盘房间对显式有效 `protectionRule` 验证并保留；缺失、未知或非法类型回退为 `symmetric-v1`。切换先手使用现有房间设置，其它字段保留。拓扑房间仍由既有拓扑设置真源处理，不因传入该普通规则而改变保护语义。服务端只传递设置，不能据此宣称新增服务端正式棋规裁决。

验证：

```powershell
cd 'C:/coding/py/line game/core algorithm'
& 'C:/Users/zcz/anaconda3/python.exe' -m unittest 'test_start_protection_round4.py'
cd 'C:/coding/py/line game'
& 'C:/Users/zcz/anaconda3/python.exe' -m unittest web.tests.test_start_protection_round4 web.tests.test_online_start_undo web.tests.test_topology_settings
```

独立 Pygame 两项测试通过：BLACK/WHITE 两种先手下，测试真实合法落子与对称旧规则阻止同一步、后手保护、初始历史及非法配置。服务端 22 项测试通过，包含字段缺失/非法、双方先手、客户端加入与切换先手、拓扑设置、原有悔棋/拓扑回归。Windows 受限环境的异步 socketpair 阻塞，本机回环放行后完成；未访问远程服务。未做真实 Pygame 视觉交互或线上发布。

本次测试输入 SHA-256：

- `triangular_game.py`: `F07AC5FB7E907E2357648F43C9B19B79273A573FD7A059BA235A05DBDE14E07D`
- `server.py`: `1D7C72EF0BDE23105063C348367F664A9787701B77F289F6BC449DCB7D99B55C`
- `test_start_protection_round4.py`（独立端）: `FFC596C9B40BBD811DC81DA216C50FE1709589C40491C90074EC2FA3C22898AE`
- `test_start_protection_round4.py`（服务端）: `89061E952E517125867E73214145D824A8EEE2EAB8710AE294FE3647371B9DEF`

如集成时再改文件，以上哈希仅代表本次验证版本，需重新记录。
