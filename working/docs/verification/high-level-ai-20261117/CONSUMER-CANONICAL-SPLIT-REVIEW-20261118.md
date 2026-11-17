# 数据消费者 split 判重修复：独立静态复核

复核范围仅为消费者 `checkDefensiveSplits` 的改动、回归设计和对 B 训练缓存身份的影响；未运行模型、教师或测试。审阅时 HEAD 为 `a0065ab25ad3e5a5e72bdc7bc700258543493ec4`，未提交的 fitter SHA-256 为 `b129e86cd01980918c59e2c293acd8de0c2d43f8bbac41960f0955b20f90f78f`，回归文件 SHA-256 为 `e12bdff7a33f5fbaf0a9d12e8d4ff45cadd32239a63202f8027583ebc90d2731`；`defensive-neural-prepare-v1.mjs` SHA-256 为 `556b404c97ef9a15c21635431e7af073f34b923b6f21ba44818b10931b36ae91`。

## 结论

该改动用完整 `sourceState` 的递归对象键排序副本生成 split 比较指纹，仍保留数组顺序；同一内容仅改变对象键顺序、分别放入 train/validation 时会被拒绝。相同 split 的重复仍按此前规则允许。排序构造新对象，不更改原 `sourceState`、`sourceStateHash`、标签、样本或 manifest 内容；原始证据 hash、封口及 source-bound 校验规则未被替换。未发现此小修本身对样本编码或教师资格造成的静态阻断。

**已有 B 运行不能直接切换到新 fitter 继续。** fitter 自身文件 hash 已纳入 neural `sources`，继而纳入 config 和 preparation/progress identity；线性分支也绑定 fitter hash。因此修改前 checkpoint 和缓存的来源身份与新代码不同，正常身份检查应拒绝跨版本原地恢复。这是按现有冻结身份工作的结果，并非样本字节被该改动覆盖。应保留旧运行证据，以新源码身份建立独立运行；不应为复用缓存改写旧 identity 或旧样本。准备流程在检查 split 前仍有原有临时文件隔离行为，不代表会重写已提交单元。

测试脚本通过实际 `loadDefensiveDataset` 构造相同 train state、键顺序变换后的 validation，并分别核验原始顺序 hash 不同及对象语义相同；读取现有回执，`case-MxxgCa` 记录旧版接受，`case-xqQ2Ud` 记录新版按 split 检查拒绝。回执是已有执行证据，本次没有复跑。拟针对新 fitter 进行的 neural 准备、干净拟合及真实中断回归，其结果应以对应新执行回执为准；旧 `a0065ab2` 证据不能直接代表新源码。

此去重只消除 JSON 对象键顺序差异；诸如 history、边或网格条目中集合型数组的不同顺序是否代表同一规则状态，未在本次修复中规范化或证明。不能将其称为对所有语义等价状态的完整去重。
