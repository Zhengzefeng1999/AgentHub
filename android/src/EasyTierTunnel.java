package dev.agenthub.mobile;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.util.Base64;
import com.easytier.jni.EasyTierJNI;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * In-process EasyTier P2P tunnel (no_tun = true, zero VPN slot, zero root).
 * Single-flight handshake deduplication per hostId, monotonic networkEpoch & hostGen
 * to prevent thundering herds, self-killing storms, and unpair/network-switch resurrection.
 */
final class EasyTierTunnel {
    static final String COMPUTER_IP = "10.177.170.1";
    static final long COMPUTER_ADDR_NUM = 0x0AB1AA01L; // 10.177.170.1
    private static final int MAX_WARM_LINKS = 3;
    private static final long RACE_SECOND_MS = 3500L;

    private static final SecureRandom RNG = new SecureRandom();
    private static final AtomicInteger INSTANCE_SEQ = new AtomicInteger(0);
    private static final java.util.concurrent.atomic.AtomicLong ATTEMPT_SEQ = new java.util.concurrent.atomic.AtomicLong(0L);
    private static final ExecutorService CLEANUP_IO = Executors.newCachedThreadPool();
    private static final Object LOCK = new Object();
    private static final LinkedHashMap<String, Link> LINKS = new LinkedHashMap<>(8, 0.75f, true);
    private static final Map<String, Long> HOST_GEN = new HashMap<>();
    private static final Map<String, Handshake> INFLIGHT = new HashMap<>();
    private static final Map<String, JSONObject> LAST_SNAPSHOT = new HashMap<>();

    interface NetworkListener {
        void onNetworkSwitched(long epoch);
    }

    private static volatile NetworkListener netListener = null;
    private static volatile boolean initialized = false;
    private static boolean hasInitialNetwork = false;
    private static volatile Network currentNetwork = null;
    private static long networkEpoch = 0L;

    static void setNetworkListener(NetworkListener l) {
        netListener = l;
    }

    static String mapStepToPhase(String step) {
        if ("NODE".equals(step)) return "node";
        if ("COMPUTER".equals(step)) return "computer";
        if ("ANSWER".equals(step)) return "service";
        if ("ready".equals(step) || "failed".equals(step) || "reconnecting".equals(step)) return step;
        return "idle";
    }

    private static void recordSnapshotLocked(String hostId, long attempt, String phase, String reason) {
        if (hostId == null || hostId.isEmpty()) return;
        try {
            JSONObject prev = LAST_SNAPSHOT.get(hostId);
            if (prev != null && attempt < prev.optLong("attempt", 0L)) return;
            JSONObject snap = new JSONObject()
                .put("route", "easytier")
                .put("attempt", attempt)
                .put("phase", phase == null ? "idle" : phase)
                .put("observedAt", System.currentTimeMillis())
                .put("reason", reason == null ? "" : reason);
            LAST_SNAPSHOT.put(hostId, snap);
        } catch (Throwable ignored) {}
    }

    static JSONObject snapshotFor(String hostId) {
        try {
            if (hostId == null || hostId.isEmpty()) {
                return new JSONObject().put("route", "easytier").put("attempt", 0L).put("phase", "idle").put("observedAt", System.currentTimeMillis()).put("reason", "");
            }
            synchronized (LOCK) {
                JSONObject snap = LAST_SNAPSHOT.get(hostId);
                if (snap != null) return new JSONObject(snap.toString());
                return new JSONObject().put("route", "easytier").put("attempt", 0L).put("phase", "idle").put("observedAt", System.currentTimeMillis()).put("reason", "");
            }
        } catch (Throwable t) {
            return new JSONObject();
        }
    }

    static final class Link {
        final String hostId;
        final String configSig;
        final String instanceName;
        final int forwardPort;
        final long epoch;
        final long gen;
        volatile boolean ready = false;
        volatile String lastStep = "NODE";

        Link(String hostId, String configSig, String instanceName, int forwardPort, long epoch, long gen) {
            this.hostId = hostId;
            this.configSig = configSig;
            this.instanceName = instanceName;
            this.forwardPort = forwardPort;
            this.epoch = epoch;
            this.gen = gen;
        }
    }

    private static final class Handshake {
        final String configSig;
        final long epoch;
        final long gen;
        boolean done = false;
        int port = 0;
        IOException error = null;

        Handshake(String configSig, long epoch, long gen) {
            this.configSig = configSig;
            this.epoch = epoch;
            this.gen = gen;
        }
    }

    static void init(Context ctx) {
        if (initialized || ctx == null) return;
        synchronized (LOCK) {
            if (initialized) return;
            initialized = true;
            try {
                ConnectivityManager cm = (ConnectivityManager) ctx.getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null) {
                    cm.registerDefaultNetworkCallback(new ConnectivityManager.NetworkCallback() {
                        @Override
                        public void onAvailable(Network next) {
                            boolean changed;
                            long newEpoch;
                            synchronized (LOCK) {
                                changed = hasInitialNetwork && (currentNetwork == null || !currentNetwork.equals(next));
                                hasInitialNetwork = true;
                                currentNetwork = next;
                                if (changed) {
                                    newEpoch = CertVerifyGate.advanceNetworkEpoch();
                                    networkEpoch = newEpoch;
                                    for (Map.Entry<String, Link> e : LINKS.entrySet()) {
                                        deleteInstanceAsync(e.getValue().instanceName);
                                        recordSnapshotLocked(e.getKey(), ATTEMPT_SEQ.incrementAndGet(), "reconnecting", "network_changed");
                                    }
                                    LINKS.clear();
                                    LOCK.notifyAll();
                                } else {
                                    networkEpoch = CertVerifyGate.currentEpoch();
                                    newEpoch = networkEpoch;
                                }
                            }
                            if (changed) {
                                NetworkListener l = netListener;
                                if (l != null) {
                                    try { l.onNetworkSwitched(newEpoch); } catch (Throwable ignored) {}
                                }
                            }
                        }

                        @Override
                        public void onLost(Network lost) {
                            boolean lostActive = false;
                            long newEpoch = 0L;
                            synchronized (LOCK) {
                                if (currentNetwork != null && currentNetwork.equals(lost)) {
                                    lostActive = true;
                                    currentNetwork = null;
                                    newEpoch = CertVerifyGate.advanceNetworkEpoch();
                                    networkEpoch = newEpoch;
                                    for (Map.Entry<String, Link> e : LINKS.entrySet()) {
                                        deleteInstanceAsync(e.getValue().instanceName);
                                        recordSnapshotLocked(e.getKey(), ATTEMPT_SEQ.incrementAndGet(), "reconnecting", "network_lost");
                                    }
                                    LINKS.clear();
                                    LOCK.notifyAll();
                                }
                            }
                            if (lostActive) {
                                NetworkListener l = netListener;
                                if (l != null) {
                                    try { l.onNetworkSwitched(newEpoch); } catch (Throwable ignored) {}
                                }
                            }
                        }
                    });
                }
            } catch (Throwable ignored) {}
        }
    }

    static JSONObject parseAh3Code(String raw) {
        if (raw == null) return null;
        String s = raw.trim();
        if (!s.startsWith("AH3-")) return null;
        try {
            String b64 = s.substring(4);
            byte[] decoded = Base64.decode(b64, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
            JSONObject obj = new JSONObject(new String(decoded, StandardCharsets.UTF_8));
            if (obj.optInt("v", 0) != 3) return null;
            String id = obj.optString("id", "");
            String net = obj.optString("net", "");
            String key = obj.optString("key", "");
            int port = obj.optInt("port", 0);
            String fp = obj.optString("fp", "").toLowerCase(Locale.ROOT);
            String sec = obj.optString("sec", "").toLowerCase(Locale.ROOT);
            JSONArray nodesArr = obj.optJSONArray("nodes");
            if (!id.matches("^et_[0-9a-f]{12,24}$")) return null;
            if (net.length() < 8 || net.length() > 128) return null;
            if (key.length() < 16 || key.length() > 128) return null;
            if (port < 1024 || port > 65535) return null;
            if (!fp.matches("^[a-f0-9]{64}$")) return null;
            if (!sec.matches("^[a-f0-9]{64}$")) return null;
            if (nodesArr == null || nodesArr.length() == 0) return null;
            JSONArray cleanNodes = new JSONArray();
            for (int i = 0; i < Math.min(nodesArr.length(), 6); i++) {
                String u = nodesArr.optString(i, "").trim();
                if (!u.matches("^(tcp|udp|wg|ws|wss)://[A-Za-z0-9.\\[\\]:-]{1,180}:[0-9]{1,5}$")) return null;
                cleanNodes.put(u);
            }
            if (cleanNodes.length() == 0) return null;
            return new JSONObject()
                .put("v", 3)
                .put("id", id)
                .put("net", net)
                .put("key", key)
                .put("port", port)
                .put("fp", fp)
                .put("sec", sec)
                .put("nodes", cleanNodes);
        } catch (Throwable t) {
            return null;
        }
    }

    private static String tomlQuote(String s) {
        StringBuilder sb = new StringBuilder(s.length() + 2);
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\\') sb.append("\\\\");
            else if (c == '"') sb.append("\\\"");
            else if (c == '\n') sb.append("\\n");
            else if (c == '\r') sb.append("\\r");
            else if (c == '\t') sb.append("\\t");
            else sb.append(c);
        }
        sb.append('"');
        return sb.toString();
    }

    static String randomPhoneIpv4() {
        int octet3 = RNG.nextInt(170);
        int octet4 = 1 + RNG.nextInt(254);
        return "10.177." + octet3 + "." + octet4;
    }

    static String buildPhoneConfig(String instanceName, String netName, String netSecret, List<String> nodes,
                                   int localForwardPort, int desktopPort, String phoneIpv4) {
        StringBuilder peerList = new StringBuilder();
        peerList.append('[');
        for (int i = 0; i < nodes.size(); i++) {
            if (i > 0) peerList.append(", ");
            peerList.append("{ uri = ").append(tomlQuote(nodes.get(i))).append(" }");
        }
        peerList.append(']');
        StringBuilder sb = new StringBuilder();
        sb.append("instance_name = ").append(tomlQuote(instanceName)).append('\n');
        sb.append("hostname = \"phone\"\n");
        sb.append("ipv4 = ").append(tomlQuote(phoneIpv4 + "/16")).append('\n');
        sb.append("dhcp = false\n");
        sb.append("listeners = []\n");
        sb.append("tcp_whitelist = [\"0\"]\n");
        sb.append("udp_whitelist = [\"0\"]\n");
        sb.append("peer = ").append(peerList).append("\n\n");
        sb.append("[network_identity]\n");
        sb.append("network_name = ").append(tomlQuote(netName)).append('\n');
        sb.append("network_secret = ").append(tomlQuote(netSecret)).append("\n\n");
        sb.append("[flags]\n");
        sb.append("no_tun = true\n");
        sb.append("private_mode = true\n");
        sb.append("relay_network_whitelist = \"\"\n\n");
        sb.append("[[port_forward]]\n");
        sb.append("proto = \"tcp\"\n");
        sb.append("bind_addr = ").append(tomlQuote("127.0.0.1:" + localForwardPort)).append('\n');
        sb.append("dst_addr = ").append(tomlQuote(COMPUTER_IP + ":" + desktopPort)).append('\n');
        return sb.toString();
    }

    static String parseStepFromInfo(JSONObject info) {
        if (info == null) return "NODE";
        JSONArray routes = info.optJSONArray("routes");
        if (routes != null) {
            for (int i = 0; i < routes.length(); i++) {
                JSONObject r = routes.optJSONObject(i);
                if (r == null) continue;
                JSONObject v4 = r.optJSONObject("ipv4_addr");
                JSONObject addr = v4 != null ? v4.optJSONObject("address") : null;
                if (addr != null && addr.optLong("addr", 0L) == COMPUTER_ADDR_NUM) {
                    return "ANSWER";
                }
            }
        }
        String raw = info.toString();
        if (raw.contains("\"conn_id\"")) return "COMPUTER";
        return "NODE";
    }

    private static String queryStep(String instanceName) {
        try {
            String json = EasyTierJNI.collectNetworkInfos(64);
            if (json == null || json.isEmpty()) return "NODE";
            JSONObject root = new JSONObject(json);
            JSONObject map = root.optJSONObject("map");
            if (map == null) return "NODE";
            return parseStepFromInfo(map.optJSONObject(instanceName));
        } catch (Throwable t) {
            return "NODE";
        }
    }

    private static int findFreeLoopbackPort() throws IOException {
        try (ServerSocket ss = new ServerSocket(0)) {
            ss.setReuseAddress(true);
            return ss.getLocalPort();
        }
    }

    private static boolean probeLocalTcp(int port, int timeoutMs) {
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress("127.0.0.1", port), timeoutMs);
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private static void deleteInstanceAsync(final String instanceName) {
        if (instanceName == null || instanceName.isEmpty()) return;
        CLEANUP_IO.execute(() -> {
            try {
                if (EasyTierJNI.isLoaded()) EasyTierJNI.deleteNetworkInstance(instanceName);
            } catch (Throwable ignored) {}
        });
    }

    private static long currentGenLocked(String hostId) {
        Long g = HOST_GEN.get(hostId);
        return g == null ? 0L : g;
    }

    private static Link spawnLink(String hostId, String sig, String netName, String netSecret, List<String> nodes,
                                  int desktopPort, long epoch, long gen) throws IOException {
        int forwardPort = findFreeLoopbackPort();
        String instName = "ah-et-" + INSTANCE_SEQ.incrementAndGet();
        String toml = buildPhoneConfig(instName, netName, netSecret, nodes, forwardPort, desktopPort, randomPhoneIpv4());
        int rc = EasyTierJNI.runNetworkInstance(toml);
        if (rc != 0) {
            String err = EasyTierJNI.getLastError();
            throw new IOException("et_start_failed:" + (err != null ? err : rc));
        }
        return new Link(hostId, sig, instName, forwardPort, epoch, gen);
    }

    static boolean isAvailable() {
        return EasyTierJNI.ensureLoaded();
    }

    // Non-destructive warm-port check for fast diagnostics: NEVER destroys an in-flight cold-start handshake!
    static int getReadyForwardPort(JSONObject host) {
        if (host == null || !EasyTierJNI.ensureLoaded()) return 0;
        String hostId = host.optString("id", "");
        String netName = host.optString("net", "");
        String netSecret = host.optString("key", "");
        int desktopPort = host.optInt("port", 43729);
        JSONArray nodesArr = host.optJSONArray("nodes");
        List<String> nodes = new ArrayList<>();
        if (nodesArr != null) {
            for (int i = 0; i < nodesArr.length(); i++) {
                String u = nodesArr.optString(i, "").trim();
                if (!u.isEmpty()) nodes.add(u);
            }
        }
        if (hostId.isEmpty() || netName.isEmpty() || netSecret.isEmpty() || nodes.isEmpty()) return 0;
        String sig = netName + "|" + netSecret + "|" + desktopPort + "|" + nodes.toString();
        Link warm = null;
        synchronized (LOCK) {
            Link cur = LINKS.get(hostId);
            if (cur != null && cur.ready && sig.equals(cur.configSig)
                && cur.epoch == networkEpoch && cur.gen == currentGenLocked(hostId)) {
                warm = cur;
            }
        }
        if (warm != null && "ANSWER".equals(queryStep(warm.instanceName))) {
            warm.lastStep = "ANSWER";
            return warm.forwardPort;
        }
        return 0;
    }

    static int ensureForwardPort(JSONObject host, int timeoutMs) throws IOException {
        if (!EasyTierJNI.ensureLoaded()) {
            throw new IOException("easytier_unavailable");
        }
        String hostId = host.optString("id", "");
        String netName = host.optString("net", "");
        String netSecret = host.optString("key", "");
        int desktopPort = host.optInt("port", 43729);
        JSONArray nodesArr = host.optJSONArray("nodes");
        List<String> nodes = new ArrayList<>();
        if (nodesArr != null) {
            for (int i = 0; i < nodesArr.length(); i++) {
                String u = nodesArr.optString(i, "").trim();
                if (!u.isEmpty()) nodes.add(u);
            }
        }
        if (hostId.isEmpty() || netName.isEmpty() || netSecret.isEmpty() || nodes.isEmpty()) {
            throw new IOException("et_invalid_config");
        }
        String sig = netName + "|" + netSecret + "|" + desktopPort + "|" + nodes.toString();

        // Single-flight deduplication per hostId: concurrent callers share one handshake instead of spawning storms!
        Handshake myHandshake = null;
        Link warmCandidate = null;
        long startEpoch;
        long startGen;

        synchronized (LOCK) {
            startEpoch = networkEpoch;
            startGen = currentGenLocked(hostId);
            Link cur = LINKS.get(hostId);
            if (cur != null) {
                if (sig.equals(cur.configSig) && cur.epoch == startEpoch && cur.gen == startGen && cur.ready) {
                    warmCandidate = cur;
                } else {
                    LINKS.remove(hostId);
                    deleteInstanceAsync(cur.instanceName);
                }
            }
        }

        if (warmCandidate != null && "ANSWER".equals(queryStep(warmCandidate.instanceName))) {
            warmCandidate.lastStep = "ANSWER";
            return warmCandidate.forwardPort;
        }

        while (true) {
            Handshake waitOn = null;
            synchronized (LOCK) {
                startEpoch = networkEpoch;
                startGen = currentGenLocked(hostId);
                Link cur = LINKS.get(hostId);
                if (cur != null && cur != warmCandidate && sig.equals(cur.configSig)
                    && cur.epoch == startEpoch && cur.gen == startGen && cur.ready) {
                    return cur.forwardPort;
                }
                Handshake active = INFLIGHT.get(hostId);
                if (active != null && !active.done) {
                    waitOn = active;
                } else {
                    myHandshake = new Handshake(sig, startEpoch, startGen);
                    INFLIGHT.put(hostId, myHandshake);
                    break;
                }
            }
            // Wait for leader handshake to finish
            synchronized (LOCK) {
                while (!waitOn.done) {
                    try {
                        LOCK.wait(250);
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        throw new IOException("et_interrupted");
                    }
                }
            }
            if (waitOn.port > 0 && sig.equals(waitOn.configSig)) {
                synchronized (LOCK) {
                    if (networkEpoch == waitOn.epoch && currentGenLocked(hostId) == waitOn.gen) {
                        return waitOn.port;
                    }
                }
                // Stale because network or hostGen changed while waiting — loop to start a fresh attempt
                warmCandidate = null;
                continue;
            }
            if (waitOn.error != null) throw waitOn.error;
            warmCandidate = null;
        }

        // Leader executes handshake outside LOCK
        long attemptId = ATTEMPT_SEQ.incrementAndGet();
        synchronized (LOCK) { recordSnapshotLocked(hostId, attemptId, "node", ""); }
        List<Link> tries = new ArrayList<>();
        Link winner = null;
        IOException failure = null;
        try {
            if (warmCandidate != null) tries.add(warmCandidate);
            long deadline = System.currentTimeMillis() + Math.max(4000, timeoutMs);
            long startAt = System.currentTimeMillis();
            Link firstNew = spawnLink(hostId, sig, netName, netSecret, nodes, desktopPort, startEpoch, startGen);
            tries.add(firstNew);
            boolean spawnedSecond = false;
            String bestStep = "NODE";

            while (System.currentTimeMillis() < deadline && winner == null) {
                synchronized (LOCK) {
                    if (networkEpoch != startEpoch || currentGenLocked(hostId) != startGen) {
                        failure = new IOException("et_stale");
                        break;
                    }
                }
                for (Link cand : tries) {
                    String st = queryStep(cand.instanceName);
                    cand.lastStep = st;
                    if ("ANSWER".equals(st)) {
                        if (probeLocalTcp(cand.forwardPort, 900)) {
                            cand.ready = true;
                            winner = cand;
                            break;
                        }
                        if (!"ANSWER".equals(bestStep)) {
                            bestStep = "ANSWER";
                            synchronized (LOCK) { recordSnapshotLocked(hostId, attemptId, "service", ""); }
                        }
                    } else if ("COMPUTER".equals(st) && "NODE".equals(bestStep)) {
                        bestStep = "COMPUTER";
                        synchronized (LOCK) { recordSnapshotLocked(hostId, attemptId, "computer", ""); }
                    }
                }
                if (winner != null) break;
                if (!spawnedSecond && System.currentTimeMillis() - startAt >= RACE_SECOND_MS) {
                    spawnedSecond = true;
                    try {
                        tries.add(spawnLink(hostId, sig, netName, netSecret, nodes, desktopPort, startEpoch, startGen));
                    } catch (Throwable ignored) {}
                }
                try {
                    Thread.sleep(150);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    failure = new IOException("et_interrupted");
                    break;
                }
            }

            if (winner == null && failure == null) {
                failure = new IOException("NODE".equals(bestStep) ? "et_no_node" : "et_no_computer");
            }
        } catch (IOException ioe) {
            failure = ioe;
        } finally {
            synchronized (LOCK) {
                boolean valid = winner != null && networkEpoch == startEpoch && currentGenLocked(hostId) == startGen;
                if (valid) {
                    for (Link cand : tries) {
                        if (cand != winner) deleteInstanceAsync(cand.instanceName);
                    }
                    Link prev = LINKS.put(hostId, winner);
                    if (prev != null && prev != winner) {
                        deleteInstanceAsync(prev.instanceName);
                    }
                    while (LINKS.size() > MAX_WARM_LINKS) {
                        Iterator<Map.Entry<String, Link>> it = LINKS.entrySet().iterator();
                        if (!it.hasNext()) break;
                        Map.Entry<String, Link> eldest = it.next();
                        if (eldest.getValue() == winner) {
                            if (!it.hasNext()) break;
                            eldest = it.next();
                        }
                        it.remove();
                        deleteInstanceAsync(eldest.getValue().instanceName);
                    }
                    myHandshake.port = winner.forwardPort;
                    recordSnapshotLocked(hostId, attemptId, "ready", "");
                } else {
                    for (Link cand : tries) {
                        deleteInstanceAsync(cand.instanceName);
                    }
                    if (failure == null) failure = new IOException("et_stale");
                    myHandshake.error = failure;
                    String fm = failure.getMessage() != null ? failure.getMessage() : "et_no_computer";
                    String reason = fm.contains("et_no_node") ? "etNoNode" : (fm.contains("easytier_unavailable") ? "etUnavailable" : (fm.contains("et_stale") ? "etStale" : "etNoComputer"));
                    recordSnapshotLocked(hostId, attemptId, "failed", reason);
                }
                myHandshake.done = true;
                if (INFLIGHT.get(hostId) == myHandshake) {
                    INFLIGHT.remove(hostId);
                }
                LOCK.notifyAll();
            }
        }
        if (myHandshake.port > 0) return myHandshake.port;
        throw myHandshake.error != null ? myHandshake.error : new IOException("et_no_computer");
    }

    static void remove(String hostId) {
        if (hostId == null || hostId.isEmpty()) return;
        Link old;
        synchronized (LOCK) {
            HOST_GEN.put(hostId, currentGenLocked(hostId) + 1L);
            old = LINKS.remove(hostId);
            LAST_SNAPSHOT.remove(hostId);
            LOCK.notifyAll();
        }
        if (old != null) deleteInstanceAsync(old.instanceName);
    }

    /**
     * Invalidate only if the cached link is still using the specific port that failed,
     * so a late failure on an old port never kills a newly established tunnel.
     */
    static void invalidateHostIfPort(String hostId, int failedPort) {
        if (hostId == null || hostId.isEmpty() || failedPort <= 0) return;
        Link old = null;
        synchronized (LOCK) {
            Link cur = LINKS.get(hostId);
            if (cur != null && cur.forwardPort == failedPort) {
                HOST_GEN.put(hostId, currentGenLocked(hostId) + 1L);
                old = LINKS.remove(hostId);
                recordSnapshotLocked(hostId, ATTEMPT_SEQ.incrementAndGet(), "reconnecting", "port_invalidated");
                LOCK.notifyAll();
            }
        }
        if (old != null) deleteInstanceAsync(old.instanceName);
    }

    static String statusFor(String hostId) {
        if (hostId == null || hostId.isEmpty()) return "idle";
        synchronized (LOCK) {
            Handshake h = INFLIGHT.get(hostId);
            if (h != null && !h.done) return "connecting";
            for (Map.Entry<String, Link> e : LINKS.entrySet()) {
                if (hostId.equals(e.getKey())) {
                    return e.getValue().ready ? "connected" : "connecting";
                }
            }
        }
        return "idle";
    }

    static void prewarmAll(JSONObject hosts) {
        if (hosts == null || !EasyTierJNI.ensureLoaded()) return;
        int started = 0;
        Iterator<String> it = hosts.keys();
        while (it.hasNext() && started < MAX_WARM_LINKS) {
            String k = it.next();
            JSONObject h = hosts.optJSONObject(k);
            if (h == null || !"easytier".equals(h.optString("mode", ""))) continue;
            started++;
            final JSONObject copy;
            try { copy = new JSONObject(h.toString()); } catch (Exception e) { continue; }
            CLEANUP_IO.execute(() -> {
                try { ensureForwardPort(copy, 18000); } catch (Throwable ignored) {}
            });
        }
    }
}
