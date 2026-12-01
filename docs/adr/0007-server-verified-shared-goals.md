# ADR-0007：破冰任务由服务端依证据完成，禁止玩家自报

- 状态：已采纳
- 日期：2026-12-02
- 关联：FR-7（友情破冰扩展模块）、[ADR-0003](0003-deterministic-game-engine-and-ai-narrator.md)、[ADR-0006](0006-current-party-room-and-authoritative-games.md)

## 背景

现场没有中立裁判，且任务“完成”不能交给玩家自己点，否则任何人都可以乱点加分。上一版把五个共同目标都做成同一个“我参与了”按钮，等于仍是自报，只是改成“全员都点才算”；倒计时目标没有倒计时；有玩家离开房间后目标永远凑不齐。

## 决策

1. 目标分五种 `kind`：`photo_cover`、`photo_trio`、`text_wish`、`text_word`、`ready_countdown`，声明在 `data/games/missions.json`（schemaVersion 3，加载时由 zod 校验）。
2. **唯一的完成点是纯函数 `reconcileMissions`**（`server/features/party-games/domain/casual.ts`）：依“证据”重新推导所有目标；任何玩家动作都不能直接把目标置为完成。
3. 证据来源：
   - 照片：上传时勾选的同框玩家（`photos.participants_json`，服务端校验必须是房间成员）；经 `MissionEvidencePort` 注入，game feature 不依赖 photo-wall 内部。
   - 文本：任务卡内提交的英文单词/祝福（校验、每人一次、大小写不敏感去重）。
   - 倒计时：全员“准备好了”后服务端写入 `countdownEndsAt = now + 5s`；有人取消或离座则回退；到点由 sweep 自动完成。
4. 积分：目标完成时快照 `awardedTo`（当时入座的全部玩家）；迟到者不追溯。旧快照（无 `kind`）仍可读取，并保留其原有的“全员点击”行为。
5. 任务动作彼此独立、可并发，因此不做 `seq` 过期检查。
6. 移除 `mission_toggle` 自助领分动作。

## 后果

- 已声明的信任边界：系统可验证“谁被勾选 / 谁提交了文字”，不能验证照片内容真的有这些人。缓解：勾选只对房间成员有效，且上传者本人不会因自勾获得额外覆盖。
- 新增一列（expand-only），回滚到旧版本时旧版本忽略该列。
- 变更影响矩阵：`MissionsState`、`MissionsView`、`GameAction`、`locales/*`、教学脚本与 `tests/unit/party-games/missions.test.ts`、`tests/integration/party-games/missionEvidence.test.ts` 已同步。
