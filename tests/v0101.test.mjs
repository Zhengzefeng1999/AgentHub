import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {rootIdFor,listWorkspaceRoots} from '../desktop/workspace-files.mjs'

// === G0 Fixed Synthetic Regression Fixture (Section 2.3) ===
// 3 virtual computers, 2 same-name projects, 2 same-name files, same-name cross-device sessions,
// readonly & revoked pairings, 1 pending approval + 1 running task, 150+ messages, unconfirmed upload draft.
export function buildG0SyntheticWorld(){
 const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-g0-world-'))
 const dirs = {
  lapProjA: path.join(base, 'laptop', 'clientA', 'app'),
  lapProjB: path.join(base, 'laptop', 'clientB', 'app'),
  offProjA: path.join(base, 'office', 'clientA', 'app'),
  gpuProj:  path.join(base, 'gpubox', 'render-lab')
 }
 for (const d of Object.values(dirs)) fs.mkdirSync(d, {recursive: true})
 fs.writeFileSync(path.join(dirs.lapProjA, 'README.md'), '# Laptop Client A app\n', 'utf8')
 fs.writeFileSync(path.join(dirs.lapProjB, 'README.md'), '# Laptop Client B app\n', 'utf8')
 fs.writeFileSync(path.join(dirs.offProjA, 'README.md'), '# Office Client A app\n', 'utf8')
 fs.writeFileSync(path.join(dirs.gpuProj,  'README.md'), '# GPU Render Lab\n', 'utf8')

 const longHistory = Array.from({length: 155}, (_, i) => ({
  role: i % 2 === 0 ? 'user' : 'assistant',
  text: i === 2 || i === 50 || i === 148
   ? `重复验证段落 marker-repeat-${i}`
   : `合成对话消息 #${i + 1}：测试长历史与跨页定位`
 }))

 const now = 1_800_000_000_000
 const devices = [
  {
   host: 'et:laptop', name: '笔记本', mode: 'easytier', pairId: 'pair_lap_1',
   online: true, control: true, approve: true, upload: true,
   roots: [
    {id: rootIdFor(dirs.lapProjA), name: 'clientA / app', dir: dirs.lapProjA},
    {id: rootIdFor(dirs.lapProjB), name: 'clientB / app', dir: dirs.lapProjB}
   ],
   sessions: [
    {id: 'sess-shared-name-lap', kind: 'Codex', title: '防洪评价复核', workspace: 'app', rootId: rootIdFor(dirs.lapProjA), time: now - 10000},
    {id: 'sess-missing-root-lap', kind: 'Pi', title: '旧版无根会话', workspace: 'app', rootId: '', time: now - 20000}
   ],
   pendingApproval: {interactionId: 'int_g0_1', taskId: 'tsk_g0_run', title: '确认执行测试命令', expiresAt: now + 120000},
   runningTask: {taskId: 'tsk_g0_run', threadId: 'sess-shared-name-lap', status: 'running', kind: 'Codex'}
  },
  {
   host: 'cf:office', name: '办公机', mode: 'tunnel', pairId: 'pair_off_ro',
   online: true, control: false, approve: false, upload: false, // Readonly pairing
   roots: [{id: rootIdFor(dirs.offProjA), name: 'app', dir: dirs.offProjA}],
   sessions: [
    {id: 'sess-shared-name-off', kind: 'Pi', title: '防洪评价复核', workspace: 'app', rootId: rootIdFor(dirs.offProjA), time: now - 15000}
   ]
  },
  {
   host: 'et:gpubox', name: 'GPU-box', mode: 'easytier', pairId: 'pair_gpu_revoked',
   online: false, control: true, approve: false, upload: true, revoked: true,
   roots: [{id: rootIdFor(dirs.gpuProj), name: 'render-lab', dir: dirs.gpuProj}],
   sessions: []
  }
 ]

 const unconfirmedDraft = {
  host: 'et:laptop', pairId: 'pair_lap_1', kind: 'Codex', threadId: 'sess-shared-name-lap',
  text: '带未确认上传的草稿正文',
  attachments: [{attId: 'att_g0_1', name: 'shot.png', status: 'verifying', pct: 100, attempt: 1}]
 }

 return {
  base, dirs, devices, longHistory, unconfirmedDraft,
  cleanup(){ fs.rmSync(base, {recursive: true, force: true}) }
 }
}

test('G0 fixed synthetic regression fixture integrity (3 PCs, colliding projects/files, readonly & revoked pairings, 155-msg history)', () => {
 const w = buildG0SyntheticWorld()
 try {
  assert.equal(w.devices.length, 3)
  assert.equal(w.devices[0].roots.length, 2)
  assert.notEqual(w.devices[0].roots[0].id, w.devices[0].roots[1].id, 'same-name projects under distinct parents must have distinct rootIds')
  assert.notEqual(w.devices[0].roots[0].id, w.devices[1].roots[0].id, 'same-name projects on distinct computers must have distinct rootIds')
  assert.equal(w.devices[1].control, false, 'office fixture covers readonly pairing')
  assert.equal(w.devices[2].revoked, true, 'gpubox fixture covers revoked pairing')
  assert.ok(w.longHistory.length >= 150)
  assert.equal(w.unconfirmedDraft.attachments[0].status, 'verifying')
 } finally {
  w.cleanup()
 }
})

test('A1: listWorkspaceRoots exposes projectIds & distinct rootIds for same-name projects across parents', () => {
 const w = buildG0SyntheticWorld()
 try {
  const roots = listWorkspaceRoots([
   {dir: w.dirs.lapProjA, projectIds: ['pid-lap-a']},
   {dir: w.dirs.lapProjB, projectIds: ['pid-lap-b']}
  ])
  assert.equal(roots.length, 2)
  assert.notEqual(roots[0].id, roots[1].id)
  const rA = roots.find(r => r.projectIds.includes('pid-lap-a'))
  const rB = roots.find(r => r.projectIds.includes('pid-lap-b'))
  assert.ok(rA && rB && rA.id !== rB.id)
 } finally {
  w.cleanup()
 }
})
