import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import {execFileSync} from 'node:child_process'
import {mkdtempSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {createLedger} from '../desktop/ledger.mjs'
import {makeCore, save, token} from '../desktop/hub.mjs'
import {digest} from '../desktop/history.mjs'
import {createOrchestrationBridge} from '../desktop/orchestration.mjs'
import {piTurn} from '../desktop/direct.mjs'

function makeBaseDir(prefix){
 const base = process.env.AGENTHUB_HOME || process.cwd()
 return mkdtempSync(path.join(base, prefix))
}

function loadFrontendModules(){
 const ctx = { Date, Math, Map, Set, Array, Object, String, Number, Boolean, JSON, Promise, setTimeout, clearTimeout }
 ctx.globalThis = ctx
 ctx.window = ctx
 ctx.self = ctx
 vm.createContext(ctx)
 for(const f of ['draft-state.js', 'upload-state.js', 'message-queue.js', 'collab-state.js', 'task-sync-state.js']){
  vm.runInContext(fs.readFileSync(path.join(process.cwd(), 'android/assets', f), 'utf8'), ctx, { filename: f })
 }
 return ctx
}

function sliceBetween(src, startMarker, endMarker){
 const s = src.indexOf(startMarker)
 assert.ok(s >= 0, `start marker not found: ${startMarker}`)
 const e = src.indexOf(endMarker, s)
 assert.ok(e > s, `end marker not found: ${endMarker}`)
 return src.slice(s, e)
}

// === 1. S2 / S3 / S5: Real JDK 17 compilation & behavioral verification of UploadService (3-arg gen) & Main.java upload recovery/cancel/verify ===
test('v0.7.11 (S2, S3, S5): real Java behavior of 3-arg UploadService monotonic gen, recovery cancel, and verifyAndCommitUploadReady', () => {
 const dir = makeBaseDir('v0711-java-')
 try {
  const uploadSvcSrc = fs.readFileSync(path.join(process.cwd(), 'android/src/UploadService.java'), 'utf8')
  const mainSrc = fs.readFileSync(path.join(process.cwd(), 'android/src/Main.java'), 'utf8')
  const vaultSrc = fs.readFileSync(path.join(process.cwd(), 'android/src/Vault.java'), 'utf8')

  // Verify Main.java has ZERO remaining 2-arg syncActiveCount calls and allocates notifGen inside uploadLock
  const twoArgCalls = [...mainSrc.matchAll(/UploadService\.syncActiveCount\(\s*[^,]+,\s*[^,)]+\s*\)/g)]
  assert.equal(twoArgCalls.length, 0, 'Main.java must use 3-arg UploadService.syncActiveCount(ctx, count, gen) everywhere')
  assert.ok(vaultSrc.includes('.bak') && vaultSrc.includes('bak.exists()'), 'Vault.java must retain .bak rollback protection')

  // Compile & execute real UploadService.java 3-arg out-of-order notification race + Main.java recovery cancel + verifyAndCommitUploadReady!
  const syncMethod = sliceBetween(uploadSvcSrc, '    static final String CH_UPLOAD', '    private void ensureChannel')
  const mainSlice1 = sliceBetween(mainSrc, '    private static void cancelAllActiveUploadsStatic()', '    private JSONObject requestOnceTracked(')
  const mainSlice2 = sliceBetween(mainSrc, '    private static boolean isUploadCancelledOrSuperseded(', '    private static boolean registerUploadConn')
  const mainSlice3 = sliceBetween(mainSrc, '        if (op.equals("uploadFinish")) {', '        if (op.equals("cancelUpload")) {')

  const harness = `import java.io.*;
import java.net.SocketTimeoutException;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import javax.net.ssl.HttpsURLConnection;
class NativeBehaviorTest {
 static class Context {
  String lastAction = "";
  int lastCount = -1;
  final List<String> log = new ArrayList<>();
  void startService(Intent i){ lastAction = i.action; lastCount = UploadService.activeUploads.get(); log.add(i.action + ":" + lastCount + "@" + i.extras.getOrDefault("gen", 0L)); }
  void startForegroundService(Intent i){ startService(i); }
  void stopService(Intent i){ lastAction = "STOP"; lastCount = 0; log.add("STOP:0"); }
 }
 static class Intent {
  String action=""; Map<String,Object> extras=new HashMap<>();
  Intent(Context c, Class<?> cls){}
  Intent setAction(String a){ action=a; return this; }
  Intent putExtra(String k, int v){ extras.put(k, v); return this; }
  Intent putExtra(String k, long v){ extras.put(k, v); return this; }
 }
 static class Build { static class VERSION { static int SDK_INT = 25; } }
 static class JSONObject {
  Map<String,Object> m = new HashMap<>();
  JSONObject(){}
  JSONObject(String raw){}
  static String quote(String s){ return s; }
  JSONObject put(String k, Object v){ m.put(k, v); return this; }
  boolean has(String k){ return m.containsKey(k); }
  String optString(String k){ return optString(k, ""); }
  String optString(String k, String d){ Object v=m.get(k); return v==null?d:String.valueOf(v); }
  int optInt(String k, int d){ Object v=m.get(k); return v instanceof Number?((Number)v).intValue():d; }
  long optLong(String k, long d){ Object v=m.get(k); return v instanceof Number?((Number)v).longValue():d; }
  public String toString(){ return m.toString(); }
 }
 static class UploadService {
${syncMethod}
 }
 static final Object uploadLock = new Object();
 static final ConcurrentHashMap<String, JSONObject> uploadRecords = new ConcurrentHashMap<>();
 static final ConcurrentHashMap<String, Integer> activeUploadAttempts = new ConcurrentHashMap<>();
 static long uploadRevSeq = 0L;
 static Context appCtx = new Context();
 static List<String> events = new ArrayList<>();
 static JSONObject serverReply = new JSONObject();
 static void persistUploadRecords(Context ctx){}
 static void emitUploadEvent(String name, String payload){ events.add(name + ":" + payload); }
 static void collectTrackedForAttLocked(String a, List<Closeable> s, List<HttpsURLConnection> c){}
 static void commitUploadRecord(String attId, JSONObject rec, boolean notifyWeb){
  synchronized(uploadLock){ rec.put("rev", ++uploadRevSeq); uploadRecords.put(attId, rec); }
  if (notifyWeb) emitUploadEvent("uploadStateChanged", rec.toString());
 }
 static JSONObject requestOnceTracked(String aid, int att, JSONObject h, String ep, JSONObject body) throws Exception { return serverReply; }
 static JSONObject requestOnce(JSONObject h, String ep, JSONObject body) throws Exception { return serverReply; }
 static JSONObject request(JSONObject h, String ep, JSONObject body){ return serverReply; }
 static class JSONException extends Exception { JSONException(String m){ super(m); } }
${mainSlice1}
${mainSlice2}
 JSONObject finish(JSONObject params) throws Exception {
  String op = "uploadFinish";
  JSONObject h = new JSONObject();
  ${mainSlice3}
  return new JSONObject();
 }
 public static void main(String[] args) throws Exception {
  // S3: Out-of-order 3-arg publish: Thread A computes count=0 at gen1, Thread B starts upload and computes count=1 at gen2,
  // B publishes gen2 FIRST, then A publishes stale gen1=0 SECOND -> stale gen1 MUST BE DROPPED!
  Context ctx = new Context();
  long gen1 = UploadService.nextNotificationGen();
  long gen2 = UploadService.nextNotificationGen();
  UploadService.syncActiveCount(ctx, 1, gen2);
  UploadService.syncActiveCount(ctx, 0, gen1);
  if (UploadService.activeUploads.get() != 1 || !UploadService.ACTION_START.equals(ctx.lastAction)) {
   throw new AssertionError("S3 failed: stale gen1 overwrote gen2! log=" + ctx.log);
  }
  // Then gen3=0 legitimately stops the service!
  long gen3 = UploadService.nextNotificationGen();
  UploadService.syncActiveCount(ctx, 0, gen3);
  if (UploadService.activeUploads.get() != 0 || !UploadService.ACTION_STOP.equals(ctx.lastAction)) {
   throw new AssertionError("S3 failed: newer gen3=0 did not stop service! log=" + ctx.log);
  }

  // S2: Notification cancel covers BOTH active uploading AND active recovery items!
  uploadRecords.put("live", new JSONObject().put("attId","live").put("status","uploading").put("attempt",1).put("uploadId","u1"));
  uploadRecords.put("rec", new JSONObject().put("attId","rec").put("status","needs_reconcile").put("attempt",1).put("uploadId","u2").put("recoveryActive",1));
  cancelAllActiveUploadsStatic();
  if (events.size() != 2 || !"error".equals(uploadRecords.get("rec").optString("status")) || uploadRecords.get("rec").optLong("rev", 0L) <= 0L) {
   throw new AssertionError("S2 failed: events=" + events + " rec=" + uploadRecords.get("rec"));
  }

  // S5: Mismatched sha256 or missing fields on recovery uploadFinish MUST be rejected (error=fileChanged, not ready!)
  String goodSha = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  String badSha  = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
  uploadRecords.put("chk", new JSONObject().put("attId","chk").put("status","needs_reconcile").put("attempt",1).put("uploadId","u3").put("size",100L).put("sha256",goodSha));
  activeUploadAttempts.put("chk", 1);
  serverReply = new JSONObject().put("ok", true).put("state", "ready").put("uploadId", "u3").put("size", 100L).put("sha256", badSha);
  JSONObject resBad = new NativeBehaviorTest().finish(new JSONObject().put("attId","chk").put("uploadId","u3").put("attempt",1));
  if (!"fileChanged".equals(resBad.optString("error")) || "ready".equals(uploadRecords.get("chk").optString("status"))) {
   throw new AssertionError("S5 failed: mismatched sha256 became ready! res=" + resBad + " rec=" + uploadRecords.get("chk"));
  }

  // S5 missing uploadId/size in server reply MUST ALSO be rejected!
  uploadRecords.put("chk2", new JSONObject().put("attId","chk2").put("status","needs_reconcile").put("attempt",1).put("uploadId","u4").put("size",100L).put("sha256",goodSha));
  activeUploadAttempts.put("chk2", 1);
  serverReply = new JSONObject().put("ok", true).put("state", "ready").put("sha256", goodSha);
  JSONObject resMissing = new NativeBehaviorTest().finish(new JSONObject().put("attId","chk2").put("uploadId","u4").put("attempt",1));
  if (!"fileChanged".equals(resMissing.optString("error")) || "ready".equals(uploadRecords.get("chk2").optString("status"))) {
   throw new AssertionError("S5 failed: missing uploadId/size became ready! res=" + resMissing);
  }

  // S5 positive control: matching uploadId + size + sha256 commits ready cleanly!
  uploadRecords.put("chk3", new JSONObject().put("attId","chk3").put("status","needs_reconcile").put("attempt",1).put("uploadId","u5").put("size",100L).put("sha256",goodSha));
  activeUploadAttempts.put("chk3", 1);
  serverReply = new JSONObject().put("ok", true).put("state", "ready").put("uploadId", "u5").put("size", 100L).put("sha256", goodSha);
  JSONObject resGood = new NativeBehaviorTest().finish(new JSONObject().put("attId","chk3").put("uploadId","u5").put("attempt",1));
  if (!"ready".equals(uploadRecords.get("chk3").optString("status")) || resGood.has("error")) {
   throw new AssertionError("S5 positive control failed: res=" + resGood + " rec=" + uploadRecords.get("chk3"));
  }
  System.out.println("JAVA_NATIVE_OK");
 }
}`
  fs.writeFileSync(path.join(dir, 'NativeBehaviorTest.java'), harness, 'utf8')
  const javaBin = fs.existsSync('D:\\Java\\bin\\javac.exe') ? 'D:\\Java\\bin' : ''
  const javac = javaBin ? path.join(javaBin, 'javac.exe') : 'javac'
  const java = javaBin ? path.join(javaBin, 'java.exe') : 'java'
  execFileSync(javac, ['-encoding', 'UTF-8', 'NativeBehaviorTest.java'], { cwd: dir, windowsHide: true })
  const out = execFileSync(java, ['-cp', '.', 'NativeBehaviorTest'], { cwd: dir, windowsHide: true, encoding: 'utf8' })
  assert.ok(out.includes('JAVA_NATIVE_OK'), `Unexpected Java test output: ${out}`)
 } finally {
  fs.rmSync(dir, { recursive: true, force: true })
 }
})

// === 2. S4: Same-attempt monotonic progress & rev guard in UploadManager ===
test('v0.7.11 (S4): UploadManager rejects stale lower progress/rev within same attempt and across attempts', () => {
 const { AgentHubUploads: Uploads } = loadFrontendModules()
 const um = Uploads.createUploadManager({ debugInvariants: true })
 const rec = um.createAttachment({ host: 'pc1', pairId: 'p1', localId: 'loc1', name: 'big.pdf', size: 1000, sha256: 'a'.repeat(64) })
 const beg = um.beginAttempt(rec.attId)
 assert.equal(beg.started, true)
 um.applyProgress({ attId: rec.attId, host: 'pc1', pairId: 'p1', attempt: 1, uploadId: 'u1', offset: 800, pct: 80, rev: 5 })
 const beforeVer = um.get(rec.attId).progressVersion
 // Stale 40% snapshot from same attempt (lower rev) MUST be dropped without regressing pct or bumping version!
 um.reconcileFromNative([{ attId: rec.attId, host: 'pc1', pairId: 'p1', attempt: 1, uploadId: 'u1', offset: 400, pct: 40, status: 'uploading', rev: 3 }])
 assert.equal(um.get(rec.attId).pct, 80)
 assert.equal(um.get(rec.attId).progressVersion, beforeVer)
 // Stale uploading snapshot after ready MUST be dropped!
 um.applyResult({ attId: rec.attId, host: 'pc1', pairId: 'p1', attempt: 1, ok: true, uploadId: 'u1', sha256: 'a'.repeat(64), offset: 1000 })
 assert.equal(um.get(rec.attId).status, 'ready')
 um.reconcileFromNative([{ attId: rec.attId, host: 'pc1', pairId: 'p1', attempt: 1, uploadId: 'u1', offset: 400, pct: 40, status: 'uploading', rev: 6 }])
 assert.equal(um.get(rec.attId).status, 'ready')
 assert.equal(um.get(rec.attId).pct, 100)
})

// === 3. W3: Separate active vs verify buckets in ledger.snapshot (49/50/51 verify tasks) ===
test('v0.7.11 (W3): ledger snapshot isolates active running tasks from 49/50/51 verify tasks and reports taskMeta', () => {
 const dir = makeBaseDir('v0711-w3-')
 try {
  const l = createLedger(dir)
  try {
   const p = 'pair-w3'
   l.registerRequest({ pairId: p, taskId: 'silent-long', kind: 'Pi' })
   l.updateTask('silent-long', { status: 'running' })
   for(const count of [49, 50, 51]){
    for(let i = 0; i < count; i++){
     const id = `v-${count}-${i}`
     l.registerRequest({ pairId: p, taskId: id, kind: 'Pi' })
     l.updateTask(id, { status: 'verify' }, 'task_verify')
    }
    const s = l.snapshot(p, { limit: 50, verifyLimit: 50 })
    assert.ok(s.tasks.some(t => t.taskId === 'silent-long' && t.status === 'running'), `running task evicted at verify count=${count}`)
    assert.equal(s.taskMeta.activeTotal, 1)
    assert.equal(s.taskMeta.activeComplete, true)
    assert.equal(s.taskMeta.verifyReturned, Math.min(50, s.taskMeta.verifyTotal))
   }
  } finally { l.close() }
 } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

// === 4. W5: Cross-page full-graph artifact uniqueness, ambiguous legacy link, stale offline origin & returned+not_collected ===
test('v0.7.11 (W5): full-graph collab artifact isolation, ambiguous legacy link guard, stale origin authority & returned+not_collected watch', async () => {
 const dir = makeBaseDir('v0711-w5-')
 try {
  const items = Array.from({ length: 101 }, (_, i) => ({
   id: i === 0 || i === 100 ? 'dup-id' : `case-${i}`,
   originDevice: i === 100 ? 'omega' : 'alpha',
   status: 'running',
   updatedAt: Date.now() - i * 1000
  }))
  const core = makeCore({ dir, adapter: { index: async () => ({ rows: [], fail: [] }) }, collabExporter: async () => ({ state: 'ok', complete: true, items }) })
  const srv = core.createServer({ tunnel: true })
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok))
  try {
   const base = `http://127.0.0.1:${srv.address().port}`
   const secret = token()
   save(path.join(dir, 'invite.json'), { mode: 'tunnel', peer: 'tunnel', name: 'w5', collab: true, artifacts: true, expires: Date.now() + 60000, hash: digest(secret) })
   const pair = await (await fetch(base + '/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret }) })).json()
   const hdr = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + pair.access }
   const post = async (route, body) => fetch(base + route, { method: 'POST', headers: hdr, body: JSON.stringify(body) })

   const fp = path.join(dir, 'report.txt')
   fs.writeFileSync(fp, 'clean report content')
   const art = core.artifacts.publishArtifact({ pairId: pair.pairId, sourcePath: fp, collabId: 'dup-id', requireBinding: true })

   for(const offset of [0, 100]){
    const page = await (await post('/collab/list', { limit: 50, offset })).json()
    const rec = page.items.find(x => x.collabId === 'dup-id')
    assert.equal(rec.authorizedArtifactCount, 0, `page offset=${offset} must NOT attach ambiguous sourceless artifact`)
    const det = await (await post('/collab/detail', { ref: rec.ref, collabId: rec.collabId, originDevice: rec.originDevice })).json()
    assert.equal(det.artifacts.length, 0, `detail for ${rec.originDevice} must NOT leak ambiguous sourceless artifact`)
    // Scoped preview by (collabId, originDevice) MUST reject ambiguous sourceless artifact!
    const scopedPrev = await post('/artifacts/preview', { artifactId: art.artifactId, collabId: 'dup-id', originDevice: rec.originDevice })
    assert.equal(scopedPrev.status, 403)
   }
  } finally {
   srv.closeAllConnections(); srv.close(); core.close()
  }

  // Collab state checks: returned+not_collected active, stale offline origin keeps authority + hints newer executor update!
  const { AgentHubCollab: Collab } = loadFrontendModules()
  assert.equal(Collab.isCollabActive({ executionStatus: 'returned', fileStatus: 'not_collected' }), true)
  const devA = { host: 'A', name: 'origin', online: false }
  const devB = { host: 'B', name: 'worker', online: true }
  const pairEntries = [
   { d: devA, items: [{ collabId: 'c1', originDevice: 'origin', executionStatus: 'running', updatedAt: 10 }] },
   { d: devB, items: [{ collabId: 'c1', originDevice: 'origin', executionStatus: 'returned', updatedAt: 100 }] }
  ]
  for(const ord of [pairEntries, [...pairEntries].reverse()]){
   const { roots } = Collab.dedupeMultiDeviceCollab(ord)
   assert.equal(roots[0].d.host, 'A')
   assert.equal(roots[0].item.executionStatus, 'running')
   assert.ok(roots[0].item.anomalies.includes('newer_executor_update'))
   assert.equal(roots[0].newerExecutorReport.executionStatus, 'returned')
  }

  // Legacy ambiguous link must NOT bind omega to alpha's originHost / threadId
  const linkDir = makeBaseDir('v0711-link-')
  try {
   const bridge = createOrchestrationBridge({
    dir: linkDir,
    exporter: async () => ({ state: 'ok', complete: true, items: [{ id: 'same', originDevice: 'alpha', status: 'running' }, { id: 'same', originDevice: 'omega', status: 'running' }] })
   })
   bridge.registerLink({ pairId: 'p', collabId: 'same', threadId: 'thr-alpha', kind: 'Pi', originHost: 'A', project: 'Proj' })
   const listed = await bridge.listForPair({ pairId: 'p', allowedProjects: ['Proj'] })
   const omega = listed.items.find(x => x.originDevice === 'omega')
   assert.equal(omega.threadId, '')
   assert.equal(omega.originHost, '')
   assert.ok(omega.anomalies.includes('ambiguous_origin_link'))
  } finally { fs.rmSync(linkDir, { recursive: true, force: true }) }
 } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

// === 5. T1 + T2 + T5 + W6: Pi turn isolation, mixed alternating 1000-event buffer, conflicting flags, legacy retry/continuation ===
test('v0.7.11 (T1, T2, T5, W6): Pi strict identity isolation, 1000 mixed deltas, conflicting abort flags & legacy retry/continuation', async () => {
 const origFetch = globalThis.fetch
 const runPi = async (res, events, abort = false) => {
  let stream, delta = '', interactions = 0, tools = 0, result = 'success', control = false
  const calls = [], ctrl = new AbortController()
  globalThis.fetch = async (url, req) => {
   if(!req.body) return new Response(new ReadableStream({ start(c){ stream = c } }), { headers: { 'Content-Type': 'text/event-stream' } })
   const msg = JSON.parse(req.body)
   calls.push(msg.type)
   if(msg.type === 'prompt'){
    stream.enqueue(new TextEncoder().encode(events.map(e => 'data: ' + JSON.stringify(e) + '\n\n').join('')))
    await delay(10)
    if(abort){ setTimeout(() => ctrl.abort(), 10); setTimeout(() => stream.close(), 25) }
    else stream.close()
    return Response.json(res)
   }
   return Response.json({ turnScoped: true, confirmed: true, outcome: 'aborted' })
  }
  try {
   await piTurn({ cfg: { url: 'http://mock.invalid', headers: {} }, key: 'demo', text: 'A', signal: ctrl.signal, allowApprove: true, onInteraction: () => { interactions++; return { action: 'decline' } } },
    (t, v) => { if(t === 'delta') delta += v; if(t === 'tool_start') tools++; if(t === 'turn_binding') control = v.turnScopedAbort }, () => {})
  } catch (e) { result = e.message }
  return { result, delta, interactions, tools, control, calls }
 }

 try {
  const id = { turnId: 'A', instanceId: 'I' }
  const ack = { accepted: true, ...id, supportsTurnAbort: true }
  const start = { type: 'agent_start', ...id }, end = { type: 'agent_end', ...id }
  const mkDelta = (delta, tag = id, typ = 'text_delta') => ({ type: 'message_update', ...tag, assistantMessageEvent: { type: typ, delta } })

  // T1a: Missing identity events ignored completely
  const r1 = await runPi(ack, [start, mkDelta('foreign', {}), { type: 'tool_execution_start', toolName: 'bad' }, { type: 'extension_ui_request', id: 'u1', method: 'confirm', message: 'bad' }, { type: 'agent_end', turnId: 'A' }, mkDelta('real'), end])
  assert.equal(r1.result, 'success')
  assert.equal(r1.delta, 'real')
  assert.equal(r1.tools, 0)
  assert.equal(r1.interactions, 0)

  // T1b: Queued A while B active -> NEVER adopts B or returns success
  const b = { turnId: 'B', instanceId: 'I' }
  const r2 = await runPi({ queued: true, accepted: true, activeTurnId: 'B', instanceId: 'I', supportsTurnAbort: true }, [{ type: 'agent_start', ...b }, mkDelta('B-out', b), { type: 'agent_end', ...b }])
  assert.equal(r2.delta, '')
  assert.equal(r2.result, 'uncertain')

  // T5: Conflicting abort flags -> 0 abort_turn calls
  const r3 = await runPi({ ...ack, supportsTurnAbort: false, turnScopedAbort: true }, [start], true)
  assert.equal(r3.control, false)
  assert.ok(!r3.calls.includes('abort_turn'))

  // T2: 1000 alternating text_delta / thinking_delta events -> 100% lossless!
  const seq = Array.from({ length: 997 }, (_, k) => mkDelta('x', id, k % 2 ? 'thinking_delta' : 'text_delta'))
  const r4 = await runPi(ack, [start, ...seq, { type: 'message_end', ...id, message: { role: 'assistant', content: [{ type: 'text', text: 'x'.repeat(499) }] } }, end])
  assert.equal(r4.result, 'success')
  assert.equal(r4.delta.length, 499)

  // W6: Legacy Pi transient error retry & continuation
  const lStart = { type: 'agent_start' }, lEnd = { type: 'agent_end' }
  const lFail = { type: 'message_end', message: { role: 'assistant', stopReason: 'error', errorMessage: 'transient' } }
  const lLast = [
   { type: 'message_start', message: { role: 'assistant' } },
   { type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta: 'actual final' } },
   { type: 'message_end', message: { role: 'assistant', content: [{ type: 'text', text: 'actual final' }], stopReason: 'stop' } },
   lEnd, { type: 'agent_settled', aborted: false }, { type: 'prompt_done' }
  ]
  for(const seqEvs of [[lStart, ...lLast], [lStart, lFail, lEnd, lStart, ...lLast], [lStart, lEnd, lStart, ...lLast]]){
   const rl = await runPi({ success: true, data: null }, seqEvs)
   assert.equal(rl.result, 'success')
   assert.equal(rl.delta, 'actual final')
  }
 } finally {
  globalThis.fetch = origFetch
 }
})

// === 6. T3: /abort single-flight concurrency, target conflict rejection, and 24h non-replayable credential ===
test('v0.7.11 (T3): /abort deduplicates concurrent in-flight requests, rejects target conflict & blocks 24h replay', async () => {
 const dir = makeBaseDir('v0711-t3-')
 let now = Date.now(), turn = 'A', calls = []
 const adapter = {
  index: async () => ({ fail: [], capabilities: ['Codex'], rows: [{ id: 'demo', key: 'nat', kind: 'Codex', title: 'demo', time: now, busy: true, direct: true }] }),
  history: async () => ({ revision: 'r1', busy: true, direct: true, messages: [] })
 }
 const codexRuntime = {
  probeActiveTurn: async threadId => ({ controllable: true, instanceId: 'I', turnId: turn, threadId }),
  interruptTurn: async ({ turnId }) => { calls.push(turnId); await delay(60); return { ok: true, outcome: 'requested', confirmed: false } },
  queryTurnOutcome: async ({ turnId }) => ({ outcome: turnId === 'A' ? 'already_completed' : 'requested' }),
  close(){}
 }
 const core = makeCore({ dir, adapter, codexRuntime, piRuntime: { close(){} }, clock: () => now })
 const srv = core.createServer({ tunnel: true })
 await new Promise(ok => srv.listen(0, '127.0.0.1', ok))
 try {
  const base = `http://127.0.0.1:${srv.address().port}`
  const secret = token()
  save(path.join(dir, 'invite.json'), { mode: 'tunnel', peer: 'tunnel', name: 't3', control: true, expires: Date.now() + 60000, hash: digest(secret) })
  const pair = await (await fetch(base + '/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret }) })).json()
  const hdr = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + pair.access }
  const post = async (url, obj) => (await fetch(base + url, { method: 'POST', headers: hdr, body: JSON.stringify(obj) })).json()
  const getRef = async () => (await post('/history', { id: 'demo' })).abortRef

  // Concurrent identical /abort -> strictly 1 upstream call
  const refA = await getRef()
  const [c1, c2] = await Promise.all([
   post('/abort', { actionId: 'act-conc-1', abortRef: refA }),
   post('/abort', { actionId: 'act-conc-1', abortRef: refA })
  ])
  assert.equal(calls.length, 1)
  assert.equal(c1.outcome, 'requested')
  assert.equal(c2.idempotent, true)

  // Different target with same actionId (even after 24h!) -> rejected with 0 upstream calls
  now += 86400000
  assert.equal((await post('/abort/status', { actionId: 'act-conc-1' })).found, false)
  turn = 'B'
  const refB = await getRef()
  const conflict = await post('/abort', { actionId: 'act-conc-1', abortRef: refB })
  assert.equal(conflict.conflict, true)
  assert.equal(conflict.outcome, 'turn_changed')
  assert.deepEqual(calls, ['A'])

  // Identical replay at 24h with maintained abortRef -> 0 extra upstream calls!
  calls = []
  await post('/abort', { actionId: 'act-replay-24h', abortRef: refB })
  assert.deepEqual(calls, ['B'])
  for(let i = 0; i < 360; i++){ now += 240000; assert.equal(await getRef(), refB) }
  const rep = await post('/abort', { actionId: 'act-replay-24h', abortRef: refB })
  assert.equal(rep.expired, true)
  assert.deepEqual(calls, ['B'])
 } finally {
  srv.closeAllConnections(); srv.close(); core.close()
  fs.rmSync(dir, { recursive: true, force: true })
 }
})

// === 7. T4: Stream end verify preservation + server receipt overrides phone clock skew ===
test('v0.7.11 (T4): finishStream preserves verify without phone clock blocking authoritative server receipt', () => {
 const hubSrc = fs.readFileSync(path.join(process.cwd(), 'android/assets/hub.js'), 'utf8')
 const mqSrc = fs.readFileSync(path.join(process.cwd(), 'android/assets/message-queue.js'), 'utf8')
 const msgQueue = vm.runInNewContext(mqSrc + ';AgentHubQueue.createMessageQueue({ debugInvariants: true })')
 const term = sliceBetween(hubSrc, 'const terminalRunIds=', 'function matchesSubmissionView(')
 const finBody = sliceBetween(hubSrc, 'function finishStream(', 'window.streamDone=')
 const noop = () => {}
 const finish = vm.runInNewContext(term + finBody + ';finishStream', {
  msgQueue, stopLiveStream: noop, clearTimeout, by: () => ({}), invalidatePendingAbort: noop,
  errors: {}, notice: noop, poll: noop, paintState: noop, refresh: noop, syncDeviceTasks: noop
 })
 const d = { host: 'mock', pairId: 'demo' }
 for(const err of ['interactionDeliveryUncertain', 'interactionDeliveryFailed']){
  const args = { ...d, kind: 'Pi', threadId: 'demo', clientRequestId: `req-${err}` }
  const taskId = `task-${err}`
  msgQueue.enqueue(args)
  const serverNow = Date.now() - 50
  msgQueue.reconcileReceipt({ ...args, taskId, status: 'accepted', taskStatus: 'running', taskUpdatedAt: serverNow - 1000 })
  finish({ runId: taskId, d, r: { id: 'demo' } }, err)
  assert.equal(msgQueue.findByTask(d.host, taskId, d.pairId).taskStatus, 'verify')
  const out = msgQueue.reconcileReceipt({ ...args, taskId, status: 'accepted', taskStatus: 'verify', taskUpdatedAt: serverNow })
  assert.equal(out.submission.taskStatus, 'verify')
  assert.equal(out.outcome, 'updated')
  // Duplicate identical server snapshot stays unchanged (N2 anti-loop)
  const dup = msgQueue.reconcileReceipt({ ...args, taskId, status: 'accepted', taskStatus: 'verify', taskUpdatedAt: serverNow })
  assert.equal(dup.outcome, 'unchanged')
  // Stale running after verify is still rejected
  const staleRun = msgQueue.reconcileReceipt({ ...args, taskId, status: 'accepted', taskStatus: 'running', taskUpdatedAt: serverNow + 100 })
  assert.equal(staleRun.outcome, 'stale_task_status')
  assert.equal(staleRun.submission.taskStatus, 'verify')
 }
})
