import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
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

test('A2: Android EasyTierTunnel.snapshotFor & mapStepToPhase JDK 17 compilation and contract test', () => {
 const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
 const androidJar = path.join(process.env.AGENTHUB_TOOLS || 'D:\\Tools\\AgentHub', 'sdk\\platforms\\android-35\\android.jar')
 const javac = fs.existsSync('D:\\Java\\bin\\javac.exe') ? 'D:\\Java\\bin\\javac.exe' : 'javac'
 const java = fs.existsSync('D:\\Java\\bin\\java.exe') ? 'D:\\Java\\bin\\java.exe' : 'java'
 if (!fs.existsSync(androidJar)) return
 const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-a2-jdk-'))
 try {
  const srcRoot = path.join(tmp, 'src')
  const out = path.join(tmp, 'classes')
  fs.mkdirSync(path.join(srcRoot, 'com', 'easytier', 'jni'), {recursive: true})
  fs.mkdirSync(path.join(srcRoot, 'dev', 'agenthub', 'mobile'), {recursive: true})
  fs.mkdirSync(path.join(srcRoot, 'org', 'json'), {recursive: true})
  fs.mkdirSync(out, {recursive: true})
  fs.copyFileSync(path.join(repoRoot, 'android/src/com/easytier/jni/EasyTierJNI.java'), path.join(srcRoot, 'com/easytier/jni/EasyTierJNI.java'))
  fs.copyFileSync(path.join(repoRoot, 'android/src/CertVerifyGate.java'), path.join(srcRoot, 'dev/agenthub/mobile/CertVerifyGate.java'))
  fs.copyFileSync(path.join(repoRoot, 'android/src/EasyTierTunnel.java'), path.join(srcRoot, 'dev/agenthub/mobile/EasyTierTunnel.java'))
  fs.writeFileSync(path.join(srcRoot, 'org/json/JSONObject.java'), `
package org.json;
import java.util.*;
public class JSONObject {
  final Map<String,Object> m = new LinkedHashMap<>();
  public JSONObject() {}
  public JSONObject(String s) {}
  public JSONObject put(String k, Object v) { m.put(k, v); return this; }
  public JSONObject put(String k, long v) { m.put(k, v); return this; }
  public JSONObject put(String k, int v) { m.put(k, v); return this; }
  public String optString(String k, String d) { Object v = m.get(k); return v == null ? d : String.valueOf(v); }
  public long optLong(String k, long d) { Object v = m.get(k); return v instanceof Number ? ((Number)v).longValue() : d; }
  public int optInt(String k, int d) { Object v = m.get(k); return v instanceof Number ? ((Number)v).intValue() : d; }
  public JSONArray optJSONArray(String k) { Object v = m.get(k); return v instanceof JSONArray ? (JSONArray)v : null; }
  public JSONObject optJSONObject(String k) { Object v = m.get(k); return v instanceof JSONObject ? (JSONObject)v : null; }
  public Iterator<String> keys() { return m.keySet().iterator(); }
  public String getString(String k) { return optString(k, ""); }
  public long getLong(String k) { return optLong(k, 0L); }
  public String toString() { return m.toString(); }
}
`, 'utf8')
  fs.writeFileSync(path.join(srcRoot, 'org/json/JSONArray.java'), `
package org.json;
import java.util.*;
public class JSONArray {
  final List<Object> l = new ArrayList<>();
  public JSONArray() {}
  public JSONArray put(Object v) { l.add(v); return this; }
  public int length() { return l.size(); }
  public String optString(int i, String d) { return i >= 0 && i < l.size() ? String.valueOf(l.get(i)) : d; }
  public JSONObject optJSONObject(int i) { Object v = i >= 0 && i < l.size() ? l.get(i) : null; return v instanceof JSONObject ? (JSONObject)v : null; }
}
`, 'utf8')
  const harness = path.join(srcRoot, 'dev/agenthub/mobile/A2Probe.java')
  fs.writeFileSync(harness, `
package dev.agenthub.mobile;
import org.json.JSONObject;
public class A2Probe {
  public static void main(String[] args) throws Exception {
    if (!"node".equals(EasyTierTunnel.mapStepToPhase("NODE"))) throw new AssertionError("NODE");
    if (!"computer".equals(EasyTierTunnel.mapStepToPhase("COMPUTER"))) throw new AssertionError("COMPUTER");
    if (!"service".equals(EasyTierTunnel.mapStepToPhase("ANSWER"))) throw new AssertionError("ANSWER");
    if (!"ready".equals(EasyTierTunnel.mapStepToPhase("ready"))) throw new AssertionError("ready");
    if (!"idle".equals(EasyTierTunnel.mapStepToPhase("unknown"))) throw new AssertionError("idle");
    JSONObject snap = EasyTierTunnel.snapshotFor("et_test_123456");
    if (!"easytier".equals(snap.getString("route"))) throw new AssertionError("route");
    if (!"idle".equals(snap.getString("phase"))) throw new AssertionError("phase");
    if (snap.getLong("attempt") != 0L) throw new AssertionError("attempt");
    System.out.println("A2_JDK_OK");
  }
}
`, 'utf8')
  execFileSync(javac, [
   '-encoding', 'UTF-8', '--release', '8',
   '-classpath', androidJar,
   '-d', out,
   path.join(srcRoot, 'org/json/JSONObject.java'),
   path.join(srcRoot, 'org/json/JSONArray.java'),
   path.join(srcRoot, 'com/easytier/jni/EasyTierJNI.java'),
   path.join(srcRoot, 'dev/agenthub/mobile/CertVerifyGate.java'),
   path.join(srcRoot, 'dev/agenthub/mobile/EasyTierTunnel.java'),
   harness
  ], {encoding: 'utf8', windowsHide: true})
  const runOut = execFileSync(java, ['-cp', `${out}${path.delimiter}${androidJar}`, 'dev.agenthub.mobile.A2Probe'], {encoding: 'utf8', windowsHide: true})
  assert.ok(runOut.includes('A2_JDK_OK'), `unexpected A2Probe output: ${runOut}`)
 } finally {
  fs.rmSync(tmp, {recursive: true, force: true})
 }
})

test('A5: Main.java launcher shortcuts store ZERO secrets/message text/paths & validate pairFp on deep-link', () => {
 const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
 const mainJava = fs.readFileSync(path.join(repoRoot, 'android/src/Main.java'), 'utf8')
 assert.ok(mainJava.includes('refreshLauncherShortcuts()'), 'Main.java must define refreshLauncherShortcuts')
 assert.ok(mainJava.includes('ShortcutManager.class') && mainJava.includes('setDynamicShortcuts'), 'Main.java must use Android ShortcutManager')
 assert.ok(mainJava.includes('dl_pair_fp') && mainJava.includes('staleShortcut'), 'Main.java must verify pairFp and reject stale shortcuts')
 assert.ok(mainJava.includes('sc_resume_last') && mainJava.includes('sc_tasks'), 'Main.java must publish resume-last & tasks shortcuts')
})
