package dev.agenthub.mobile;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;

/**
 * Pure-Java network-generation & certificate-revalidation gate shared by
 * EasyTierTunnel, Main, and TaskSyncService.
 *
 * Guarantees:
 * 1. Monotonic native networkEpoch increments on every network switch or active network loss.
 * 2. TaskSyncService HostWorker waits on an exact WaitHandle instance bound to (hostKey, pairFp).
 * 3. Wakeup succeeds ONLY when verification began and completed on the current networkEpoch
 *    for the exact (hostKey, pairFp) without intervening network switch, unpair, or re-pair.
 * 4. Stopping watch, removing a host, or re-pairing immediately cancels & releases parked waiters.
 */
final class CertVerifyGate {
    private static final Object LOCK = new Object();
    private static long networkEpoch = 0L;
    private static long handleSeq = 0L;
    private static final Map<String, WaitHandle> waits = new HashMap<>();

    private CertVerifyGate() {}

    static final class WaitHandle {
        final long id;
        final String hostKey;
        final String pairFp;
        final long registeredEpoch;
        private final CountDownLatch latch = new CountDownLatch(1);
        private volatile boolean verified = false;
        private volatile boolean cancelled = false;

        WaitHandle(long id, String hostKey, String pairFp, long registeredEpoch) {
            this.id = id;
            this.hostKey = hostKey;
            this.pairFp = pairFp;
            this.registeredEpoch = registeredEpoch;
        }

        boolean awaitVerification() throws InterruptedException {
            latch.await();
            return verified && !cancelled;
        }

        void wakeVerified() {
            verified = true;
            latch.countDown();
        }

        void cancel() {
            cancelled = true;
            latch.countDown();
        }

        boolean isCancelled() {
            return cancelled;
        }

        boolean isVerified() {
            return verified;
        }
    }

    static final class ConfirmResult {
        final boolean epochMatched;
        final boolean wokeWaiter;
        final long currentEpoch;
        final String reason;

        ConfirmResult(boolean epochMatched, boolean wokeWaiter, long currentEpoch, String reason) {
            this.epochMatched = epochMatched;
            this.wokeWaiter = wokeWaiter;
            this.currentEpoch = currentEpoch;
            this.reason = reason;
        }
    }

    private static String keyOf(String hostKey, String pairFp) {
        return hostKey + "/" + pairFp;
    }

    static long currentEpoch() {
        synchronized (LOCK) {
            return networkEpoch;
        }
    }

    static long advanceNetworkEpoch() {
        synchronized (LOCK) {
            networkEpoch++;
            return networkEpoch;
        }
    }

    static WaitHandle registerWait(String hostKey, String pairFp) {
        if (hostKey == null || hostKey.isEmpty() || pairFp == null || pairFp.isEmpty()) {
            WaitHandle dummy = new WaitHandle(0L, "", "", 0L);
            dummy.cancel();
            return dummy;
        }
        WaitHandle prev;
        WaitHandle next;
        synchronized (LOCK) {
            String key = keyOf(hostKey, pairFp);
            prev = waits.get(key);
            next = new WaitHandle(++handleSeq, hostKey, pairFp, networkEpoch);
            waits.put(key, next);
        }
        if (prev != null) prev.cancel();
        return next;
    }

    static void clearWait(WaitHandle handle) {
        if (handle == null || handle.hostKey.isEmpty()) return;
        synchronized (LOCK) {
            String key = keyOf(handle.hostKey, handle.pairFp);
            if (waits.get(key) == handle) {
                waits.remove(key);
            }
        }
    }

    static WaitHandle peekWait(String hostKey, String pairFp) {
        if (hostKey == null || hostKey.isEmpty() || pairFp == null || pairFp.isEmpty()) return null;
        synchronized (LOCK) {
            WaitHandle w = waits.get(keyOf(hostKey, pairFp));
            return (w != null && !w.isCancelled()) ? w : null;
        }
    }

    static ConfirmResult confirm(String hostKey, String pairFp, long expectedEpoch) {
        WaitHandle toWake = null;
        long cur;
        synchronized (LOCK) {
            cur = networkEpoch;
            if (hostKey == null || hostKey.isEmpty() || pairFp == null || pairFp.isEmpty()) {
                return new ConfirmResult(false, false, cur, "invalid_target");
            }
            if (expectedEpoch != cur) {
                return new ConfirmResult(false, false, cur, "network_changed");
            }
            String key = keyOf(hostKey, pairFp);
            WaitHandle w = waits.get(key);
            if (w != null && !w.isCancelled() && w.registeredEpoch <= cur) {
                waits.remove(key);
                toWake = w;
            }
        }
        if (toWake != null) {
            toWake.wakeVerified();
            return new ConfirmResult(true, true, cur, "");
        }
        return new ConfirmResult(true, false, cur, "");
    }

    static int cancelHost(String hostKey) {
        if (hostKey == null || hostKey.isEmpty()) return 0;
        List<WaitHandle> cancelled = new ArrayList<>();
        synchronized (LOCK) {
            List<String> keys = new ArrayList<>(waits.keySet());
            for (String k : keys) {
                WaitHandle w = waits.get(k);
                if (w != null && hostKey.equals(w.hostKey)) {
                    waits.remove(k);
                    cancelled.add(w);
                }
            }
        }
        for (WaitHandle w : cancelled) w.cancel();
        return cancelled.size();
    }

    static int cancelAll() {
        List<WaitHandle> cancelled;
        synchronized (LOCK) {
            cancelled = new ArrayList<>(waits.values());
            waits.clear();
        }
        for (WaitHandle w : cancelled) w.cancel();
        return cancelled.size();
    }

    static int activeWaitCount() {
        synchronized (LOCK) {
            return waits.size();
        }
    }

    static void resetForTests() {
        cancelAll();
        synchronized (LOCK) {
            networkEpoch = 0L;
            handleSeq = 0L;
        }
    }
}
