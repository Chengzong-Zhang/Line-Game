# 原生终局搜索：实际校准与否决边界

最终修后module 29c23ef0152e8ff566520611df5a6d9e4b6845ac3c51a9dd181c6e8e7a6cf332、fixture 0451da6603e7eaef99661da39ec5fdc4c4666a4589d21a8e79500c6d105039e7 已实际执行`node web/web前端/tests/verify-native-terminal-search-policy-v1.mjs`，exit0。旧e9e9源码的短fixture也曾通过，但发现活动_moveProbeUndo Map内容可能被改的边界后，首版改为入口拒绝活动probe并新增空/非空Map深比较负例，重新在最终字节执行。两版stdout恰好相同，SHA 7657d5682f6aa94086318b14150aea414cf1087cc15ae50443a041a7b929a73d；不能只凭相同stdout把旧测试转给新源码。

最终原型使用所有合法根含PASS，真实actor选择、根视角自然终局回传；UNKNOWN不计completed N/valueSum，零completed边用q=0排序先验，未当观测平局。选择探索用attempts，policy用completed访问归一化；它不是标准AlphaZero或神经价值搜索。finally恢复完整规则state、缓存/revision、BFS scratch及batch标志的相应fixture通过。共享原生引擎和受控异常不代表独立规则证明或全部输入场景。

确切校准命令`node working/task/high-level-ai-20261117/calibrate-native-terminal-search-20261118.mjs`，exit0。预先冻结5个原生重建开发状态、250/1000ms、每项maxAttempts64/rollout200/seed20261118；源及Node字节哈希、全部state hash在运行前协议中。10/10完成，原始摘要SHA 3a3cd52bc1f29ef103485ae719d7873cbd8a841167e7515ac18dc46f6e22af51，协议SHA f76fa105adcf4a74b0b558de9e0440e958a0ca0a60a79c0300b25757ead0f875，搜索循环含重建/来源复核等约8929.17ms，worker汇总前约10354.06ms。45秒外部单child上限只经历正常退出，没有硬杀/恢复演练。

| 状态 | 预算ms | 尝试/完成终局 | 合法根 | PASS尝试/完成 | 零完成根 | 调用wall ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| fresh-genesis | 250 | 1/0 | 19 | 0/0 | 19 | 269.4 |
| fresh-genesis | 1000 | 2/1 | 19 | 0/0 | 18 | 1006.9 |
| c-opening-2 | 250 | 2/1 | 23 | 0/0 | 22 | 256.0 |
| c-opening-2 | 1000 | 5/4 | 23 | 0/0 | 19 | 1005.2 |
| long-after-20 | 250 | 2/1 | 13 | 0/0 | 12 | 251.4 |
| long-after-20 | 1000 | 6/5 | 13 | 0/0 | 8 | 1000.9 |
| long-before-last-5 | 250 | 12/11 | 9 | 1/1 | 0 | 251.7 |
| long-before-last-5 | 1000 | 64/64 | 9 | 7/7 | 0 | 937.7 |
| short-before-final-pass | 250 | 4/3 | 42 | 0/0 | 39 | 252.7 |
| short-before-final-pass | 1000 | 19/18 | 42 | 0/0 | 24 | 1001.2 |

这些是每条件单次本机开发校准，不作公平性能统计或手机十秒保证。首例250ms实际约269.4ms；截止是合作式，单次原生操作、枚举和恢复可超时，timedOut=false也不是硬墙钟证明。

## 已被实际反例否决的直接用法

标准新局1秒只有1个完成终局，19根中18个零完成。短局末步PASS前有42根，1秒仅19次尝试/18次完成，PASS尝试0。该state hash与已独立原生重放的开发对局最后一步before完全相同，真实actor BLACK，原生PASS立即19:2获胜。因此序号最后的PASS未被有限预算访问，不能把归一化后的零PASS概率当成合适训练目标。校准不证明所有终局rollout无用或C整体失败，但足以否决把此原型稀疏访问直接扩为高水平产品训练。

π、Q与WDL受可完成终局/截断/动作顺序偏差影响；PASS最后、未访问先按索引，预算小于根数会重复同一偏差。即使某条件π(PASS)=1，也不证明最优。近终局9根覆盖良好，仍只有一个状态，不可外推开局吞吐或强度。

原始10报告留working/tmp/high-level-ai-20261117/native-search-calibration-c002fb87-f8f8-4922-9cec-9d6d708fd101/，Git仅紧凑协议、计数、哈希和本结论。下一阶段先做可证明的即时终局根检查、学习价值及受控策略改进/数据资格，不能用把PASS简单调到最前或对未知根填平局解决全部问题。新的独立采样/消费、双头训练、恢复和棋力验证仍未完成。

提交时发现校准器为已执行的CRLF字节，普通Git文本规则会转换成LF并改变其协议绑定hash。按仓库既有冻结输入约定，仅为该日期校准器增加精确路径的字节保留属性；执行源SHA `448c1f0d8898ff4d9f2bb738062e2044fa367e93f102b9c995648b145b2082c2` 原样进入Git，没有改写收据或重跑校准来掩盖差异。
