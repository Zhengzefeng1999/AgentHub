import test from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

test('Android CertVerifyGate enforces native networkEpoch, exact WaitHandle wakeup, and clean release on stopWatch/unpair/re-pair',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'agenthub-certgate-'))
 const src=fileURLToPath(new URL('../android/src/CertVerifyGate.java',import.meta.url))
 const bin=fs.existsSync('D:/Java/bin/javac.exe')?'D:/Java/bin/':''
 try{
  fs.writeFileSync(path.join(dir,'TestCertVerifyGate.java'),`
package dev.agenthub.mobile;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;

public class TestCertVerifyGate {
 static void assertTrue(boolean cond, String msg){
  if(!cond) throw new AssertionError(msg);
 }
 static void eq(Object expected, Object actual){
  if(!Objects.equals(expected, actual)) throw new AssertionError("Expected " + expected + " != " + actual);
 }

 public static void main(String[] args) throws Exception {
  // 1. Same-epoch matching pair wakes exact WaitHandle once
  CertVerifyGate.resetForTests();
  eq(0L, CertVerifyGate.currentEpoch());
  CertVerifyGate.WaitHandle w1 = CertVerifyGate.registerWait("cf:office", "pair_1");
  eq(1, CertVerifyGate.activeWaitCount());
  AtomicBoolean res1 = new AtomicBoolean(false);
  CountDownLatch started1 = new CountDownLatch(1);
  CountDownLatch done1 = new CountDownLatch(1);
  Thread t1 = new Thread(() -> {
   try {
    started1.countDown();
    res1.set(w1.awaitVerification());
   } catch (InterruptedException ignored) {
   } finally {
    CertVerifyGate.clearWait(w1);
    done1.countDown();
   }
  });
  t1.start();
  started1.await(2, TimeUnit.SECONDS);

  // Wrong pairFp MUST NOT wake w1
  CertVerifyGate.ConfirmResult wrongPair = CertVerifyGate.confirm("cf:office", "pair_other", 0L);
  assertTrue(wrongPair.epochMatched && !wrongPair.wokeWaiter, "wrong pair must not wake waiter");
  assertTrue(!done1.await(30, TimeUnit.MILLISECONDS), "waiter must remain parked after wrong pair");

  // Matching host + pair + epoch wakes w1 cleanly
  CertVerifyGate.ConfirmResult ok1 = CertVerifyGate.confirm("cf:office", "pair_1", 0L);
  assertTrue(ok1.epochMatched && ok1.wokeWaiter, "matching confirm must wake waiter");
  assertTrue(done1.await(2, TimeUnit.SECONDS), "worker thread must finish");
  assertTrue(res1.get(), "awaitVerification must return true on verified wakeup");
  eq(0, CertVerifyGate.activeWaitCount());

  // 2. Network switch mid-flight: stale epoch confirm MUST fail AND leave waiter parked until new-epoch confirm!
  CertVerifyGate.resetForTests();
  CertVerifyGate.WaitHandle w2 = CertVerifyGate.registerWait("cf:office", "pair_1");
  long listStartEpoch = CertVerifyGate.currentEpoch(); // 0
  long switchedEpoch = CertVerifyGate.advanceNetworkEpoch(); // 1
  eq(1L, switchedEpoch);

  AtomicReference<Boolean> res2 = new AtomicReference<>(null);
  CountDownLatch done2 = new CountDownLatch(1);
  Thread t2 = new Thread(() -> {
   try {
    res2.set(w2.awaitVerification());
   } catch (InterruptedException ignored) {
   } finally {
    CertVerifyGate.clearWait(w2);
    done2.countDown();
   }
  });
  t2.start();

  // Late response from epoch 0 arrives on epoch 1 -> rejected!
  CertVerifyGate.ConfirmResult stale = CertVerifyGate.confirm("cf:office", "pair_1", listStartEpoch);
  assertTrue(!stale.epochMatched && !stale.wokeWaiter, "stale epoch must be rejected");
  eq("network_changed", stale.reason);
  assertTrue(!done2.await(40, TimeUnit.MILLISECONDS), "waiter must remain parked after stale epoch");
  eq(1, CertVerifyGate.activeWaitCount());

  // Fresh verification on epoch 1 -> wakes w2!
  CertVerifyGate.ConfirmResult fresh = CertVerifyGate.confirm("cf:office", "pair_1", switchedEpoch);
  assertTrue(fresh.epochMatched && fresh.wokeWaiter, "fresh epoch confirm must wake waiter");
  assertTrue(done2.await(2, TimeUnit.SECONDS), "worker must wake on fresh epoch");
  eq(Boolean.TRUE, res2.get());
  eq(0, CertVerifyGate.activeWaitCount());

  // 3. Re-pair / unpair (cancelHost) and stopWatch (cancelAll) immediately release parked waiters with false!
  CertVerifyGate.resetForTests();
  CertVerifyGate.WaitHandle wHostA = CertVerifyGate.registerWait("cf:a", "pair_a");
  CertVerifyGate.WaitHandle wHostB = CertVerifyGate.registerWait("cf:b", "pair_b");
  AtomicReference<Boolean> outA = new AtomicReference<>(null);
  AtomicReference<Boolean> outB = new AtomicReference<>(null);
  CountDownLatch doneA = new CountDownLatch(1);
  CountDownLatch doneB = new CountDownLatch(1);
  new Thread(() -> { try { outA.set(wHostA.awaitVerification()); } catch (Exception ignored) {} finally { doneA.countDown(); } }).start();
  new Thread(() -> { try { outB.set(wHostB.awaitVerification()); } catch (Exception ignored) {} finally { doneB.countDown(); } }).start();

  eq(1, CertVerifyGate.cancelHost("cf:a"));
  assertTrue(doneA.await(2, TimeUnit.SECONDS), "cancelHost must immediately unblock host A");
  eq(Boolean.FALSE, outA.get());
  eq(1, CertVerifyGate.activeWaitCount());

  eq(1, CertVerifyGate.cancelAll());
  assertTrue(doneB.await(2, TimeUnit.SECONDS), "cancelAll (stopWatch) must immediately unblock all remaining hosts");
  eq(Boolean.FALSE, outB.get());
  eq(0, CertVerifyGate.activeWaitCount());

  // 4. Replacing wait on same (host, pair) cancels previous instance so old worker never leaks
  CertVerifyGate.resetForTests();
  CertVerifyGate.WaitHandle first = CertVerifyGate.registerWait("cf:dup", "pair_d");
  CertVerifyGate.WaitHandle second = CertVerifyGate.registerWait("cf:dup", "pair_d");
  assertTrue(first.isCancelled() && !second.isCancelled(), "replacing wait must cancel previous handle");
  CertVerifyGate.clearWait(first); // clearing old handle MUST NOT remove second!
  assertTrue(CertVerifyGate.peekWait("cf:dup", "pair_d") == second, "clearWait must check handle identity");
  CertVerifyGate.cancelAll();

  // 5. Concurrent race stress: 300 rounds of racing advanceNetworkEpoch() vs confirm()
  for (int r = 0; r < 300; r++) {
   CertVerifyGate.resetForTests();
   final long e0 = CertVerifyGate.currentEpoch();
   final CertVerifyGate.WaitHandle wh = CertVerifyGate.registerWait("cf:race", "pair_r");
   CyclicBarrier barrier = new CyclicBarrier(2);
   AtomicReference<CertVerifyGate.ConfirmResult> crRef = new AtomicReference<>();
   Thread switcher = new Thread(() -> {
    try { barrier.await(); CertVerifyGate.advanceNetworkEpoch(); } catch (Exception ignored) {}
   });
   Thread confirmer = new Thread(() -> {
    try { barrier.await(); crRef.set(CertVerifyGate.confirm("cf:race", "pair_r", e0)); } catch (Exception ignored) {}
   });
   switcher.start(); confirmer.start();
   switcher.join(); confirmer.join();
   CertVerifyGate.ConfirmResult cr = crRef.get();
   // Invariant: wokeWaiter is true IFF confirm won the lock BEFORE advanceNetworkEpoch()!
   if (cr.epochMatched) {
    assertTrue(cr.wokeWaiter && wh.isVerified(), "if confirm won before switch, waiter must be verified");
   } else {
    assertTrue(!cr.wokeWaiter && !wh.isVerified(), "if switch won before confirm, waiter MUST NOT wake");
    eq(1, CertVerifyGate.activeWaitCount());
   }
   CertVerifyGate.cancelAll();
  }
 }
}
`)
  fs.copyFileSync(src,path.join(dir,'CertVerifyGate.java'))
  const opts={cwd:dir,windowsHide:true}
  execFileSync(bin+'javac',['-encoding','UTF-8','--release','8','-d','.','CertVerifyGate.java','TestCertVerifyGate.java'],opts)
  execFileSync(bin+'java',['-cp','.','dev.agenthub.mobile.TestCertVerifyGate'],opts)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})
