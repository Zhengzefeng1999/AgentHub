package dev.agenthub.mobile;

import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

public final class TaskSyncService extends Service {
    public static final String ACTION_START_WATCH = "dev.agenthub.mobile.START_WATCH";
    public static final String ACTION_STOP_WATCH = "dev.agenthub.mobile.STOP_WATCH";
    public static final String ACTION_RELOAD_HOSTS = "dev.agenthub.mobile.RELOAD_HOSTS";

    static final String CH_SYNC = "agenthub_sync";
    static final String CH_ALERTS = "agenthub_alerts";
    static final int NOTIF_ONGOING_ID = 1001;
    private static final long MAX_WATCH_MS = 2L * 3600L * 1000L; // 2h hard time cap
    private static final long ALL_DONE_GRACE_MS = 15000L;

    interface Listener {
        void onTaskEvent(String host, JSONObject payload);
        void onWatchStateChanged(boolean watching, String reason);
    }

    private static volatile Listener listener;
    private static volatile boolean watching = false;
    private static volatile String lastStopReason = "";
    private static volatile boolean appForeground = false;
    private static volatile String activeHost = "";
    private static volatile String activeThreadId = "";
    // F11: Explicit user-selected collaboration refs per host watched by background TaskSyncService
    private static final ConcurrentHashMap<String, Set<String>> watchedCollabRefsByHost = new ConcurrentHashMap<>();

    private final ConcurrentHashMap<String, HostWorker> workers = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Integer> activeNotifIds = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Long> activeNotifExpiresAt = new ConcurrentHashMap<>();
    // C4: Bounded FIFO dedup map keyed by (host, taskId, event) — evicts oldest instead of clearing all!
    private final LinkedHashMap<String, Long> seenAlerts = new LinkedHashMap<String, Long>(256, 0.75f, false) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Long> eldest) {
            return size() > 600;
        }
    };
    private final Set<String> trackedTaskKeys = Collections.newSetFromMap(new ConcurrentHashMap<String, Boolean>());
    private final Random rng = new Random();
    private final ScheduledExecutorService watchdog = Executors.newSingleThreadScheduledExecutor();
    private final ExecutorService collabPoller = Executors.newSingleThreadExecutor();
    private volatile long watchStartedAt = 0;
    private volatile long allDoneSince = 0;
    private volatile boolean destroyed = false;

    static void setListener(Listener l) { listener = l; }
    // A failed worker stays paused until a new authenticated list read confirms this host and pair.
    // Stopping the service or changing the host interrupts the worker and unregisters its own latch.
    private static final ConcurrentHashMap<String, CountDownLatch> certWaits = new ConcurrentHashMap<>();
    static CountDownLatch pendingVerification(String host, String pair) {
        return pair.isEmpty() ? null : certWaits.get(host + "/" + pair);
    }

    static boolean isWatching() { return watching; }
    static String getStopReason() { return lastStopReason; }
    static void setAppForeground(boolean fg) { appForeground = fg; }
    static void setActiveChat(String host, String threadId) {
        activeHost = host == null ? "" : host;
        activeThreadId = threadId == null ? "" : threadId;
    }

    static void setWatchedCollab(String hostKey, String ref, boolean watched) {
        if (hostKey == null || hostKey.isEmpty() || ref == null || ref.isEmpty()) return;
        if (watched) {
            Set<String> set = watchedCollabRefsByHost.computeIfAbsent(hostKey,
                k -> Collections.newSetFromMap(new ConcurrentHashMap<String, Boolean>()));
            if (set.size() < 20) set.add(ref);
        } else {
            Set<String> set = watchedCollabRefsByHost.get(hostKey);
            if (set != null) {
                set.remove(ref);
                if (set.isEmpty()) watchedCollabRefsByHost.remove(hostKey);
            }
        }
    }

    static void replaceWatchedCollabs(JSONArray items) {
        watchedCollabRefsByHost.clear();
        if (items == null) return;
        for (int i = 0; i < items.length(); i++) {
            JSONObject it = items.optJSONObject(i);
            if (it == null) continue;
            setWatchedCollab(it.optString("host", ""), it.optString("ref", ""), true);
        }
    }

    static void clearWatchedCollabForHost(String hostKey) {
        if (hostKey != null && !hostKey.isEmpty()) watchedCollabRefsByHost.remove(hostKey);
    }

    static int getWatchedCollabCount() {
        int n = 0;
        for (Set<String> s : watchedCollabRefsByHost.values()) n += s.size();
        return n;
    }

    static boolean hasNotificationPermission(Context ctx) {
        if (Build.VERSION.SDK_INT < 33) return true;
        return ctx.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    static boolean startWatch(Context ctx) {
        try {
            Intent i = new Intent(ctx, TaskSyncService.class);
            i.setAction(ACTION_START_WATCH);
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i);
            else ctx.startService(i);
            return true;
        } catch (Exception e) {
            watching = false;
            lastStopReason = "start_failed";
            notifyWatchChanged(false, "start_failed");
            return false;
        }
    }

    static void stopWatch(Context ctx, String reason) {
        lastStopReason = reason == null ? "user" : reason;
        Intent i = new Intent(ctx, TaskSyncService.class);
        i.setAction(ACTION_STOP_WATCH);
        i.putExtra("reason", lastStopReason);
        try { ctx.startService(i); } catch (Exception ignored) {
            watching = false;
            notifyWatchChanged(false, lastStopReason);
        }
    }

    static void reloadHosts(Context ctx) {
        if (!watching) return;
        Intent i = new Intent(ctx, TaskSyncService.class);
        i.setAction(ACTION_RELOAD_HOSTS);
        try { ctx.startService(i); } catch (Exception ignored) {}
    }

    private static void notifyWatchChanged(boolean isOn, String reason) {
        Listener l = listener;
        if (l != null) {
            try { l.onWatchStateChanged(isOn, reason); } catch (Exception ignored) {}
        }
    }

    public IBinder onBind(Intent intent) { return null; }

    public void onCreate() {
        super.onCreate();
        EasyTierTunnel.init(getApplicationContext());
        ensureChannels();
        watchdog.scheduleWithFixedDelay(this::watchdogTick, 5, 5, TimeUnit.SECONDS);
    }

    public int onStartCommand(Intent intent, int flags, int startId) {
        String act = intent != null ? intent.getAction() : ACTION_START_WATCH;
        if (ACTION_STOP_WATCH.equals(act)) {
            String reason = intent != null && intent.hasExtra("reason") ? intent.getStringExtra("reason") : "user";
            shutdownWatch(reason);
            return START_NOT_STICKY;
        }
        if (ACTION_RELOAD_HOSTS.equals(act)) {
            if (watching) syncWorkers();
            return START_NOT_STICKY;
        }
        try {
            Notification ongoing = buildOngoingNotification("正在连接已配对电脑并关注任务…");
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIF_ONGOING_ID, ongoing, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            } else {
                startForeground(NOTIF_ONGOING_ID, ongoing);
            }
            watching = true;
            lastStopReason = "";
            watchStartedAt = System.currentTimeMillis();
            allDoneSince = 0;
            trackedTaskKeys.clear();
            notifyWatchChanged(true, "");
            syncWorkers();
        } catch (Exception e) {
            shutdownWatch("start_failed");
        }
        return START_NOT_STICKY;
    }

    // Android 15 (API 35) foreground dataSync 6h/24h timeout hook: stop gracefully, never cancel PC tasks.
    public void onTimeout(int startId, int fgsType) {
        shutdownWatch("system_timeout");
    }

    public void onDestroy() {
        destroyed = true;
        watching = false;
        watchdog.shutdownNow();
        collabPoller.shutdownNow();
        stopAllWorkers();
        notifyWatchChanged(false, lastStopReason.isEmpty() ? "stopped" : lastStopReason);
        super.onDestroy();
    }

    private void shutdownWatch(String reason) {
        watching = false;
        lastStopReason = reason == null ? "user" : reason;
        expireStaleAlerts();
        stopAllWorkers();
        try { stopForeground(true); } catch (Exception ignored) {}
        notifyWatchChanged(false, lastStopReason);
        stopSelf();
    }

    // R4 + A1 + F11: Periodically expire stale approval notifications, poll watched collab tasks, and check auto-stop condition.
    private void watchdogTick() {
        if (!watching || destroyed) return;
        expireStaleAlerts();
        scheduleWatchedCollabPoll();
        checkAutoStop();
    }

    private void scheduleWatchedCollabPoll() {
        if (!watching || destroyed || watchedCollabRefsByHost.isEmpty()) return;
        long now = System.currentTimeMillis();
        for (HostWorker w : workers.values()) {
            Set<String> refs = watchedCollabRefsByHost.get(w.hostKey);
            if (refs == null || refs.isEmpty()) {
                w.activeCollabCount = 0;
                continue;
            }
            if (!w.online || w.collabPolling) continue;
            if (now - w.lastCollabPollAt < 15000L) continue;
            w.collabPolling = true;
            w.lastCollabPollAt = now;
            final List<String> snapshotRefs = new ArrayList<>(refs);
            try {
                collabPoller.execute(() -> {
                    try {
                        w.pollWatchedCollabs(snapshotRefs);
                    } finally {
                        w.collabPolling = false;
                    }
                });
            } catch (Exception e) {
                w.collabPolling = false;
            }
        }
    }

    private void expireStaleAlerts() {
        long now = System.currentTimeMillis();
        boolean changed = false;
        for (Map.Entry<String, Long> e : new ArrayList<>(activeNotifExpiresAt.entrySet())) {
            Long exp = e.getValue();
            if (exp != null && exp > 0 && exp <= now) {
                cancelAlertByKey(e.getKey());
                changed = true;
            }
        }
        for (HostWorker w : workers.values()) {
            for (Map.Entry<String, JSONObject> pe : new ArrayList<>(w.pendingMap.entrySet())) {
                JSONObject inter = pe.getValue();
                if (inter != null && inter.optLong("expiresAt", 0) <= w.serverNow()) {
                    w.pendingMap.remove(pe.getKey());
                    cancelAlertByKey(w.hostKey + ":int:" + pe.getKey());
                    changed = true;
                }
            }
            w.pendingCount = w.pendingMap.size();
        }
        if (changed) updateOngoingSummary();
    }

    // A1: Auto-stop after hard time limit OR once all tracked tasks have completed (with 15s grace period).
    // Offline devices that never synced within 30s and have no tracked tasks will NOT block auto-stop!
    private void checkAutoStop() {
        if (!watching || destroyed) return;
        long now = System.currentTimeMillis();
        if (watchStartedAt > 0 && now - watchStartedAt >= MAX_WATCH_MS) {
            shutdownWatch("watch_limit");
            return;
        }
        if (workers.isEmpty()) return;
        boolean readyToEvaluate = true;
        int totalActive = 0, totalPending = 0, totalActiveCollab = 0;
        for (HostWorker w : workers.values()) {
            if (!w.initialSynced) {
                boolean offlineTooLong = !w.online && (now - w.createdAt >= 30000L);
                if (!offlineTooLong) readyToEvaluate = false;
            }
            // M0 (v0.6.8): NEVER auto-stop watch while a device's pending interaction pages are incomplete!
            if (w.online && !w.pendingComplete) {
                readyToEvaluate = false;
            }
            // F11: Keep watch alive if a watched collab ref hasn't been polled yet or is still active!
            Set<String> wRefs = watchedCollabRefsByHost.get(w.hostKey);
            if (wRefs != null && !wRefs.isEmpty()) {
                if (w.online && w.lastCollabPollAt == 0L) readyToEvaluate = false;
                totalActiveCollab += w.activeCollabCount;
            }
            totalActive += w.activeCount;
            totalPending += w.pendingCount;
        }
        if (readyToEvaluate && !trackedTaskKeys.isEmpty() && totalActive == 0 && totalPending == 0 && totalActiveCollab == 0) {
            if (allDoneSince == 0) allDoneSince = now;
            else if (now - allDoneSince >= ALL_DONE_GRACE_MS) {
                shutdownWatch("all_done");
            }
        } else {
            allDoneSince = 0;
        }
    }

    private void ensureChannels() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel sync = new NotificationChannel(CH_SYNC, "任务关注同步", NotificationManager.IMPORTANCE_LOW);
        sync.setDescription("主动开启「关注至任务结束」时的常驻同步状态，停止关注不会中止电脑任务");
        sync.setShowBadge(false);
        nm.createNotificationChannel(sync);

        NotificationChannel alerts = new NotificationChannel(CH_ALERTS, "审批与任务结果提醒", NotificationManager.IMPORTANCE_HIGH);
        alerts.setDescription("电脑端待确认操作、提问、完成或失败提醒（锁屏隐藏敏感详情）");
        alerts.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        nm.createNotificationChannel(alerts);
    }

    private Notification buildOngoingNotification(String text) {
        Intent openIntent = new Intent(this, Main.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra("dl_tab", "tasks");
        PendingIntent openPi = PendingIntent.getActivity(this, 10, openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Intent stopIntent = new Intent(this, TaskSyncService.class);
        stopIntent.setAction(ACTION_STOP_WATCH);
        stopIntent.putExtra("reason", "user");
        PendingIntent stopPi = PendingIntent.getService(this, 11, stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder b = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CH_SYNC)
            : new Notification.Builder(this);
        b.setSmallIcon(android.R.drawable.stat_notify_sync)
         .setContentTitle("AgentHub 正在关注任务")
         .setContentText(text)
         .setOngoing(true)
         .setOnlyAlertOnce(true)
         .setVisibility(Notification.VISIBILITY_PUBLIC)
         .setContentIntent(openPi)
         .addAction(new Notification.Action.Builder(null, "停止关注", stopPi).build());
        return b.build();
    }

    private void updateOngoingSummary() {
        if (!watching || destroyed) return;
        int total = workers.size();
        int online = 0, running = 0, pending = 0;
        for (HostWorker w : workers.values()) {
            if (w.online) online++;
            running += w.activeCount + w.activeCollabCount;
            pending += w.pendingCount;
        }
        String summary;
        if (pending > 0) summary = pending + " 项待确认 · " + running + " 项运行中（" + online + "/" + total + " 台在线）";
        else if (running > 0) summary = running + " 项任务运行中（" + online + "/" + total + " 台在线）";
        else summary = online + "/" + total + " 台电脑在线 · 等待任务结束或新动态";
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) {
            try { nm.notify(NOTIF_ONGOING_ID, buildOngoingNotification(summary)); } catch (Exception ignored) {}
        }
    }

    private void cancelAlertByKey(String dedupKey) {
        activeNotifExpiresAt.remove(dedupKey);
        Integer id = activeNotifIds.remove(dedupKey);
        if (id == null) return;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) {
            try { nm.cancel(id); } catch (Exception ignored) {}
        }
    }

    private static String computePairFp(JSONObject hostCfg) {
        if (hostCfg == null) return "";
        String acc = hostCfg.optString("access", "");
        if (acc.isEmpty()) return "";
        try {
            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
            return Vault.hex(md.digest(acc.getBytes(StandardCharsets.UTF_8))).substring(0, 16);
        } catch (Exception e) {
            return "";
        }
    }

    private void postSafeAlert(String dedupKey, String host, String pairFp, String deviceName, String kind, String threadId, String taskId,
                               String interactionId, String publicText, String unlockedTitle, String unlockedText, long expiresAt) {
        postSafeAlert(dedupKey, host, pairFp, deviceName, kind, threadId, taskId, interactionId, "", "", "", publicText, unlockedTitle, unlockedText, expiresAt);
    }

    // Lock-screen safe alert: NEVER shows commands, file contents, or prompts on lock screen, NEVER adds approve button.
    // C4: Strictly deduplicates by (host, taskId, event) and stamps pairFp so tapping after unpair/re-pair fails closed!
    private void postSafeAlert(String dedupKey, String host, String pairFp, String deviceName, String kind, String threadId, String taskId,
                               String interactionId, String collabRef, String collabId, String collabOrigin,
                               String publicText, String unlockedTitle, String unlockedText, long expiresAt) {
        if (!hasNotificationPermission(this)) return;
        if (expiresAt > 0 && expiresAt <= System.currentTimeMillis()) return;
        if (dedupKey != null) {
            synchronized (seenAlerts) {
                if (seenAlerts.containsKey(dedupKey)) return;
                seenAlerts.put(dedupKey, System.currentTimeMillis());
            }
        }
        if (appForeground && host.equals(activeHost) && threadId != null && !threadId.isEmpty() && threadId.equals(activeThreadId)) {
            return;
        }
        Intent open = new Intent(this, Main.class);
        open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        open.putExtra("dl_source", "notification");
        open.putExtra("dl_host", host);
        if (pairFp != null && !pairFp.isEmpty()) open.putExtra("dl_pair_fp", pairFp);
        if (kind != null && !kind.isEmpty()) open.putExtra("dl_kind", kind);
        if (threadId != null && !threadId.isEmpty()) open.putExtra("dl_threadId", threadId);
        if (taskId != null && !taskId.isEmpty()) open.putExtra("dl_taskId", taskId);
        if (interactionId != null && !interactionId.isEmpty()) open.putExtra("dl_interactionId", interactionId);
        if (collabRef != null && !collabRef.isEmpty()) {
            open.putExtra("dl_tab", "tasks");
            open.putExtra("dl_collabRef", collabRef);
        }
        if (collabId != null && !collabId.isEmpty()) open.putExtra("dl_collabId", collabId);
        if (collabOrigin != null && !collabOrigin.isEmpty()) open.putExtra("dl_collabOrigin", collabOrigin);
        int reqCode = Math.abs((dedupKey != null ? dedupKey : (host + taskId)).hashCode()) % 50000 + 2000;
        PendingIntent pi = PendingIntent.getActivity(this, reqCode, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        long remainMs = expiresAt > 0 ? (expiresAt - System.currentTimeMillis()) : 0L;
        if (expiresAt > 0 && remainMs <= 0) return;

        Notification.Builder pub = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CH_ALERTS)
            : new Notification.Builder(this);
        pub.setSmallIcon(android.R.drawable.ic_dialog_info)
           .setContentTitle("AgentHub")
           .setContentText(publicText)
           .setAutoCancel(true);
        if (Build.VERSION.SDK_INT >= 26 && remainMs > 0) {
            pub.setTimeoutAfter(remainMs);
        }

        Notification.Builder priv = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CH_ALERTS)
            : new Notification.Builder(this);
        priv.setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(unlockedTitle)
            .setContentText(unlockedText)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setPublicVersion(pub.build())
            .setAutoCancel(true)
            .setContentIntent(pi);
        // R4: OS-level notification expiration ensures expired approvals disappear even if watch stops early or process dies!
        if (Build.VERSION.SDK_INT >= 26 && remainMs > 0) {
            priv.setTimeoutAfter(remainMs);
        }

        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) {
            try {
                nm.notify(reqCode, priv.build());
                if (dedupKey != null) {
                    activeNotifIds.put(dedupKey, reqCode);
                    if (expiresAt > 0) activeNotifExpiresAt.put(dedupKey, expiresAt);
                }
            } catch (Exception ignored) {}
        }
    }

    private void cancelAlertsForHost(String hostKey) {
        if (hostKey == null || hostKey.isEmpty()) return;
        String prefix = hostKey + ":";
        for (String key : new ArrayList<>(activeNotifIds.keySet())) {
            if (key.startsWith(prefix)) cancelAlertByKey(key);
        }
    }

    private void syncWorkers() {
        JSONObject hosts;
        try { hosts = Vault.load(this); } catch (Exception e) { return; }
        Set<String> keep = new HashSet<>();
        Iterator<String> it = hosts.keys();
        while (it.hasNext()) {
            String hostKey = it.next();
            keep.add(hostKey);
            JSONObject cfg = hosts.optJSONObject(hostKey);
            if (cfg == null) continue;
            HostWorker existing = workers.get(hostKey);
            if (existing == null || !existing.sameConfig(cfg)) {
                if (existing != null) existing.stop();
                HostWorker w = new HostWorker(hostKey, cfg);
                workers.put(hostKey, w);
                w.start();
            }
        }
        for (String old : new ArrayList<>(workers.keySet())) {
            if (!keep.contains(old)) {
                HostWorker w = workers.remove(old);
                if (w != null) w.stop();
                // L4: Clear already-posted tray notifications for unpaired host!
                cancelAlertsForHost(old);
            }
        }
        updateOngoingSummary();
    }

    private void stopAllWorkers() {
        for (HostWorker w : workers.values()) w.stop();
        workers.clear();
    }

    private final class HostWorker implements Runnable {
        final String hostKey;
        final JSONObject cfg;
        final String pairFp;
        final String deviceName;
        private volatile long serverOffset;
        private long serverNow() { return System.currentTimeMillis() + serverOffset; }
        final long createdAt = System.currentTimeMillis();
        final ConcurrentHashMap<String, JSONObject> pendingMap = new ConcurrentHashMap<>();
        final ConcurrentHashMap<String, Integer> terminalInteractionVersions = new ConcurrentHashMap<>();
        final Set<String> activeTaskIds = Collections.newSetFromMap(new ConcurrentHashMap<String, Boolean>());
        final Set<String> watchedTaskIds = Collections.newSetFromMap(new ConcurrentHashMap<String, Boolean>());
        final ConcurrentHashMap<String, String> notifiedTaskStates = new ConcurrentHashMap<>();
        volatile boolean stopped = false, online = false, pendingComplete = true;
        volatile int activeCount = 0;
        volatile int activeCollabCount = 0;
        volatile int pendingCount = 0;
        volatile long lastCollabPollAt = 0L;
        volatile boolean collabPolling = false;
        final ConcurrentHashMap<String, String> lastCollabState = new ConcurrentHashMap<>();
        final ConcurrentHashMap<String, Boolean> collabActiveByRef = new ConcurrentHashMap<>();
        volatile HttpsURLConnection activeConn;
        Thread thread;
        String generation = "";
        long cursor = 0;
        volatile boolean initialSynced = false;
        int backoffMs = 2000;

        HostWorker(String hostKey, JSONObject cfg) {
            this.hostKey = hostKey;
            this.cfg = cfg;
            this.pairFp = computePairFp(cfg);
            this.deviceName = cfg.optString("name", hostKey);
        }

        boolean sameConfig(JSONObject other) {
            return cfg.optString("mode", "tailscale").equals(other.optString("mode", "tailscale"))
                && cfg.optString("access", "").equals(other.optString("access", ""))
                && cfg.optString("domain", "").equals(other.optString("domain", ""))
                && cfg.optString("ip", "").equals(other.optString("ip", ""))
                && cfg.optString("id", "").equals(other.optString("id", ""))
                && cfg.optString("net", "").equals(other.optString("net", ""))
                && cfg.optString("pin", "").equals(other.optString("pin", ""));
        }

        void start() {
            thread = new Thread(this, "ah-sync-" + hostKey.hashCode());
            thread.setDaemon(true);
            thread.start();
        }

        void stop() {
            stopped = true;
            HttpsURLConnection c = activeConn;
            if (c != null) { try { c.disconnect(); } catch (Exception ignored) {} }
            Thread t = thread;
            if (t != null) t.interrupt();
        }

        public void run() {
            while (!stopped && !destroyed && watching) {
                try {
                    if (!initialSynced || !pendingComplete || generation.isEmpty()) {
                        fetchSnapshot();
                    }
                    if (stopped || destroyed || !watching) break;
                    streamEvents();
                } catch (AuthFailedException e) {
                    online = false;
                    emitToUi("sync_error", "unauthorized");
                    updateOngoingSummary();
                    break;
                } catch (UnsupportedV1Exception e) {
                    online = true;
                    initialSynced = true;
                    updateOngoingSummary();
                    sleepQuiet(30000);
                } catch (Exception e) {
                    online = false;
                    if ("certificate".equals(TlsFailure.classify(e))) {
                        if (stopped || destroyed || !watching) break;
                        String key = hostKey + "/" + pairFp;
                        CountDownLatch verified = new CountDownLatch(1);
                        certWaits.put(key, verified);
                        try {
                            emitToUi("sync_error", "certificate");
                            updateOngoingSummary();
                            verified.await();
                            initialSynced = false;
                        } catch (InterruptedException interrupted) {
                            Thread.currentThread().interrupt();
                            break;
                        } finally {
                            certWaits.remove(key, verified);
                        }
                        continue;
                    }
                    if (Vault.isEasyTier(cfg) && activeConn != null && activeConn.getURL() != null) {
                        EasyTierTunnel.invalidateHostIfPort(cfg.optString("id", ""), activeConn.getURL().getPort());
                    }
                    updateOngoingSummary();
                    int jitter = rng.nextInt(900);
                    sleepQuiet(backoffMs + jitter);
                    backoffMs = Math.min(30000, backoffMs * 2);
                }
            }
        }

        private boolean isActiveStatus(String st) {
            return "accepted".equals(st) || "running".equals(st) || "waiting_approval".equals(st)
                || "waiting_input".equals(st) || "aborting".equals(st);
        }

        private void fetchSnapshot() throws Exception {
            fetchSnapshotAttempt(0);
        }

        private void fetchSnapshotAttempt(int attempt) throws Exception {
            JSONObject firstReq = new JSONObject()
                .put("limit", 50)
                .put("pendingLimit", 50)
                .put("verifyLimit", 50);
            JSONObject snap = Vault.postJson(cfg, "tasks/snapshot", firstReq, 18000);
            int code = snap.optInt("_httpStatus", 200);
            if (code == 401 || code == 403) throw new AuthFailedException();
            if (code == 404) throw new UnsupportedV1Exception();
            if (snap.has("error")) throw new IOException(snap.optString("error"));
            serverOffset = snap.has("serverTime") ? snap.optLong("serverTime") - System.currentTimeMillis() : 0L;
            online = true;
            backoffMs = 2000;
            String snapGen = snap.optString("generation", "");
            long snapCur = snap.optLong("cursor", 0);
            if (!snapGen.equals(generation)) {
                terminalInteractionVersions.clear();
            }
            generation = snapGen;
            cursor = snapCur;

            Set<String> prevActive = new HashSet<>(activeTaskIds), seenTaskIds = new HashSet<>();
            JSONArray tasks = snap.optJSONArray("tasks");
            activeTaskIds.clear();
            if (tasks != null) {
                for (int i = 0; i < tasks.length(); i++) {
                    JSONObject tk = tasks.optJSONObject(i);
                    String tid = tk != null ? tk.optString("taskId", "") : "", st = tk != null ? tk.optString("status", "") : "";
                    if (tid.isEmpty()) continue;
                    seenTaskIds.add(tid);
                    if (isActiveStatus(st)) { activeTaskIds.add(tid); watchedTaskIds.add(tid); trackedTaskKeys.add(hostKey + "|" + tid); }
                    else if (watchedTaskIds.contains(tid)) { notifyTaskTerminalOnce(tk, st); }
                }
            }
            reconcileMissingWatchedTasks(snap, prevActive, seenTaskIds);

            long now = serverNow();
            JSONObject meta = snap.optJSONObject("interactionMeta");
            boolean hasSplit = snap.has("pendingInteractions") || snap.has("verifyInteractions");
            JSONArray firstPending = hasSplit ? snap.optJSONArray("pendingInteractions") : snap.optJSONArray("interactions");
            JSONArray firstVerify = hasSplit ? snap.optJSONArray("verifyInteractions") : null;

            Set<String> stillPending = new HashSet<>();
            Map<String, JSONObject> mergedAll = new LinkedHashMap<>();

            // Immediately ingest page-1 active pending items so user/service sees urgent prompts right away
            ingestSnapshotArray(firstPending, stillPending, mergedAll, now);
            ingestSnapshotArray(firstVerify, stillPending, mergedAll, now);
            pendingCount = pendingMap.size();
            boolean hasMorePending = meta != null && meta.optBoolean("pendingHasMore", false);
            pendingComplete = !hasMorePending;
            updateOngoingSummary();

            // M0 (v0.6.8) + S01: Fetch remaining pending pages pinned to the same generation + snapshotCursor (max 30 pages, matching JS).
            // Never cancel unverified notifications or stop watch while pending pages are incomplete!
            String remainingPendingCur = hasMorePending ? meta.optString("pendingNextCursor", "") : "";
            if (hasMorePending) {
                String nextCur = remainingPendingCur;
                int guard = 0;
                while (nextCur != null && !nextCur.isEmpty() && !"null".equals(nextCur) && guard < 30 && !stopped && !destroyed) {
                    guard++;
                    JSONObject pageReq = new JSONObject()
                        .put("snapshotGeneration", snapGen)
                        .put("snapshotCursor", snapCur)
                        .put("interactionBucket", "pending")
                        .put("interactionCursor", nextCur)
                        .put("pageLimit", 50);
                    JSONObject pg = Vault.postJson(cfg, "tasks/snapshot", pageReq, 18000);
                    int pCode = pg.optInt("_httpStatus", 200);
                    if (pCode == 401 || pCode == 403) throw new AuthFailedException();
                    if (pg.has("error")) throw new IOException(pg.optString("error"));
                    if (pg.optBoolean("snapshotExpired", false)) {
                        if (attempt < 2) {
                            fetchSnapshotAttempt(attempt + 1);
                            return;
                        }
                        throw new IOException("snapshotExpired");
                    }
                    ingestSnapshotArray(pg.optJSONArray("items"), stillPending, mergedAll, serverNow());
                    pendingCount = pendingMap.size();
                    updateOngoingSummary();
                    nextCur = pg.optBoolean("hasMore", false) ? pg.optString("nextCursor", "") : "";
                }
                remainingPendingCur = (nextCur == null || "null".equals(nextCur)) ? "" : nextCur;
                // F02: Only mark pendingComplete when pagination actually drained to end (not stopped by loop guard)!
                pendingComplete = remainingPendingCur.isEmpty();
            }

            // Also fetch remaining verify pages for UI completeness (S01: same 30-page guard as JS; failures don't invalidate pending completeness)
            boolean hasMoreVerify = meta != null && meta.optBoolean("verifyHasMore", false);
            boolean verifyComplete = !hasMoreVerify;
            String remainingVerifyCur = hasMoreVerify ? meta.optString("verifyNextCursor", "") : "";
            if (hasMoreVerify) {
                String nextCur = remainingVerifyCur;
                int guard = 0;
                boolean verFailed = false;
                while (nextCur != null && !nextCur.isEmpty() && !"null".equals(nextCur) && guard < 30 && !stopped && !destroyed) {
                    guard++;
                    JSONObject pageReq = new JSONObject()
                        .put("snapshotGeneration", snapGen)
                        .put("snapshotCursor", snapCur)
                        .put("interactionBucket", "verify")
                        .put("interactionCursor", nextCur)
                        .put("pageLimit", 50);
                    JSONObject pg = Vault.postJson(cfg, "tasks/snapshot", pageReq, 18000);
                    if (pg.optInt("_httpStatus", 200) >= 400 || pg.has("error")) { verFailed = true; break; }
                    if (pg.optBoolean("snapshotExpired", false)) {
                        if (attempt < 2) {
                            fetchSnapshotAttempt(attempt + 1);
                            return;
                        }
                        verFailed = true;
                        break;
                    }
                    ingestSnapshotArray(pg.optJSONArray("items"), stillPending, mergedAll, serverNow());
                    nextCur = pg.optBoolean("hasMore", false) ? pg.optString("nextCursor", "") : "";
                }
                remainingVerifyCur = (nextCur == null || "null".equals(nextCur)) ? "" : nextCur;
                verifyComplete = !verFailed && remainingVerifyCur.isEmpty();
            }

            // Reconcile & cancel resolved/expired notifications ONLY after all pending pages are complete!
            if (pendingComplete) {
                for (String oldIid : new ArrayList<>(pendingMap.keySet())) {
                    if (!stillPending.contains(oldIid)) {
                        pendingMap.remove(oldIid);
                        cancelAlertByKey(hostKey + ":int:" + oldIid);
                    }
                }
            }
            pendingCount = pendingMap.size();

            // On reconnect (after initial sync), alert only for still-pending unexpired interactions
            long nowAfter = serverNow();
            if (initialSynced) {
                for (JSONObject inter : pendingMap.values()) {
                    if (inter.optLong("expiresAt", 0) > nowAfter) notifyInteraction(inter);
                }
            }
            initialSynced = true;
            updateOngoingSummary();

            // Forward merged snapshot to WebView listener if attached
            if (meta != null && !mergedAll.isEmpty()) {
                JSONArray allArr = new JSONArray();
                for (JSONObject it : mergedAll.values()) allArr.put(it);
                snap.put("interactions", allArr);
                snap.remove("pendingInteractions");
                snap.remove("verifyInteractions");
                meta.put("pendingHasMore", !pendingComplete).put("verifyHasMore", !verifyComplete)
                    .put("pendingNextCursor", remainingPendingCur.isEmpty() ? JSONObject.NULL : remainingPendingCur)
                    .put("verifyNextCursor", remainingVerifyCur.isEmpty() ? JSONObject.NULL : remainingVerifyCur)
                    .put("pendingComplete", pendingComplete).put("verifyComplete", verifyComplete)
                    .put("complete", pendingComplete && verifyComplete);
            }
            Listener l = listener;
            if (l != null) {
                try { l.onTaskEvent(hostKey, new JSONObject().put("type", "snapshot").put("snapshot", snap)); } catch (Exception ignored) {}
            }
        }

        private void ingestSnapshotArray(JSONArray arr, Set<String> stillPending, Map<String, JSONObject> mergedAll, long now) {
            if (arr == null) return;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject inter = arr.optJSONObject(i);
                if (inter == null) continue;
                String iid = inter.optString("interactionId", "");
                if (iid.isEmpty()) continue;
                int ver = inter.optInt("version", 1);
                Integer termVer = terminalInteractionVersions.get(iid);
                String st = inter.optString("status", "");
                if (termVer != null && ver <= termVer && ("pending".equals(st) || "verify".equals(st))) {
                    continue;
                }
                JSONObject prev = mergedAll.get(iid);
                if (prev != null && prev.optInt("version", 1) > ver) continue;
                mergedAll.put(iid, inter);
                if ("pending".equals(st) && inter.optLong("expiresAt", 0) > now) {
                    stillPending.add(iid);
                    JSONObject curPend = pendingMap.get(iid);
                    if (curPend == null || ver >= curPend.optInt("version", 1)) {
                        pendingMap.put(iid, inter);
                    }
                }
            }
        }

        private void streamEvents() throws Exception {
            HttpsURLConnection c = Vault.openConnection(cfg, "tasks/events", 45000, "application/json");
            c.setRequestProperty("Accept", "text/event-stream");
            c.setRequestProperty("Accept-Encoding", "identity");
            c.setRequestProperty("Cache-Control", "no-cache");
            activeConn = c;
            JSONObject body = new JSONObject().put("generation", generation).put("afterCursor", cursor).put("liveMetrics", true);
            byte[] raw = body.toString().getBytes(StandardCharsets.UTF_8);
            c.setFixedLengthStreamingMode(raw.length);
            try {
                try (OutputStream out = c.getOutputStream()) { out.write(raw); }
                int code = c.getResponseCode();
                if (code == 401 || code == 403) throw new AuthFailedException();
                if (code == 404) throw new UnsupportedV1Exception();
                if (code >= 400) throw new IOException("http " + code);
                online = true;
                backoffMs = 2000;
                updateOngoingSummary();
                try (BufferedReader br = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8), 512)) {
                    String line;
                    while (!stopped && !destroyed && watching && (line = br.readLine()) != null) {
                        if (!line.startsWith("data:")) continue;
                        String json = line.substring(5).trim();
                        if (json.isEmpty()) continue;
                        JSONObject ev = new JSONObject(json);
                        String type = ev.optString("type", "");
                        if ("task_metrics".equals(type)) {
                            // Never advance the durable cursor or rebuild notifications for a sample.
                            Listener l = listener;
                            if (l != null) { try { l.onTaskEvent(hostKey, ev); } catch (Exception ignored) {} }
                            continue;
                        }
                        if ("cursor_expired".equals(type)) {
                            generation = "";
                            return;
                        }
                        if ("replay_done".equals(type)) {
                            // R4: Only notify interactions that are STILL pending & unexpired AFTER replay finishes!
                            long now = serverNow();
                            for (JSONObject inter : pendingMap.values()) {
                                if ("pending".equals(inter.optString("status")) && inter.optLong("expiresAt", 0) > now) {
                                    notifyInteraction(inter);
                                }
                            }
                            updateOngoingSummary();
                            continue;
                        }
                        long cur = ev.optLong("cursor", 0);
                        if (cur > 0) {
                            if (cur <= cursor) continue;
                            cursor = cur;
                        }
                        handleEvent(ev);
                    }
                }
            } finally {
                activeConn = null;
                try { c.disconnect(); } catch (Exception ignored) {}
            }
        }

        private void handleEvent(JSONObject ev) {
            String type = ev.optString("type", "");
            boolean isReplay = ev.optBoolean("replay", false);
            JSONObject payload = ev.optJSONObject("payload");
            long cur = ev.optLong("cursor", 0);
            if (payload != null) {
                if ("interaction_created".equals(type)) {
                    JSONObject inter = payload.optJSONObject("interaction");
                    if (inter != null) {
                        String iid = inter.optString("interactionId", "");
                        int ver = inter.optInt("version", 1);
                        Integer termVer = terminalInteractionVersions.get(iid);
                        if (termVer == null || ver > termVer) {
                            JSONObject prev = pendingMap.get(iid);
                            if (prev == null || ver >= prev.optInt("version", 1)) {
                                pendingMap.put(iid, inter);
                                pendingCount = pendingMap.size();
                                // R4: Defer notification during replay until replay_done confirms it wasn't resolved/expired!
                                if (!isReplay && inter.optLong("expiresAt", 0) > serverNow()) {
                                    notifyInteraction(inter);
                                }
                            }
                        }
                    }
                } else if ("interaction_resolved".equals(type)) {
                    JSONObject inter = payload.optJSONObject("interaction");
                    if (inter != null) {
                        String iid = inter.optString("interactionId", "");
                        int ver = inter.optInt("version", 1);
                        Integer prevTerm = terminalInteractionVersions.get(iid);
                        if (prevTerm == null || ver > prevTerm) {
                            terminalInteractionVersions.put(iid, ver);
                        }
                        pendingMap.remove(iid);
                        pendingCount = pendingMap.size();
                        cancelAlertByKey(hostKey + ":int:" + iid);
                    }
                } else if ("task_finished".equals(type)) {
                    JSONObject tk = payload.optJSONObject("task");
                    if (tk != null) notifyTaskTerminalOnce(tk, tk.optString("status", ""));
                } else if ("task_verify".equals(type)) {
                    JSONObject tk = payload.optJSONObject("task");
                    if (tk != null) notifyTaskTerminalOnce(tk, "verify");
                } else if ("task_updated".equals(type) || "task_created".equals(type)) {
                    JSONObject tk = payload.optJSONObject("task");
                    if (tk != null) {
                        String taskId = tk.optString("taskId", ""), st = tk.optString("status", "accepted");
                        if (!taskId.isEmpty() && isActiveStatus(st)) {
                            notifiedTaskStates.remove(taskId);
                            activeTaskIds.add(taskId); watchedTaskIds.add(taskId);
                            trackedTaskKeys.add(hostKey + "|" + taskId); activeCount = activeTaskIds.size();
                        } else if (!taskId.isEmpty() && watchedTaskIds.contains(taskId)) {
                            notifyTaskTerminalOnce(tk, st);
                        }
                    }
                }
            }
            updateOngoingSummary();
            Listener l = listener;
            if (l != null) { try { l.onTaskEvent(hostKey, ev); } catch (Exception ignored) {} }
        }
        private void notifyTaskTerminalOnce(JSONObject tk, String st) {
            String taskId = tk.optString("taskId", ""), threadId = tk.optString("threadId", ""), kind = tk.optString("kind", "");
            if (taskId.isEmpty() || st == null || st.isEmpty()) return;
            activeTaskIds.remove(taskId); watchedTaskIds.remove(taskId); activeCount = activeTaskIds.size();
            if (st.equals(notifiedTaskStates.put(taskId, st))) return;
            if ("succeeded".equals(st)) {
                postSafeAlert(hostKey + ":fin:" + taskId, hostKey, pairFp, deviceName, kind, threadId, taskId, "",
                    deviceName + " 任务已完成", deviceName + " · 任务已完成", kind + " 已完成，点击回到原会话查看结果", 0L);
            } else if ("failed".equals(st)) {
                postSafeAlert(hostKey + ":fail:" + taskId, hostKey, pairFp, deviceName, kind, threadId, taskId, "",
                    deviceName + " 任务执行失败", deviceName + " · 任务执行失败", kind + " 未能完成，点击查看详情", 0L);
            } else if ("verify".equals(st)) {
                postSafeAlert(hostKey + ":ver:" + taskId, hostKey, pairFp, deviceName, kind, threadId, taskId, "",
                    deviceName + " 有任务待核实", deviceName + " · 任务结果待核实", "服务曾中断或重启，请打开原会话核对结果", 0L);
            }
        }
        private void reconcileMissingWatchedTasks(JSONObject snap, Set<String> prevActive, Set<String> seenIds) {
            JSONObject tm = snap.optJSONObject("taskMeta");
            boolean complete = tm == null || tm.optBoolean("activeComplete", true);
            Set<String> checkIds = new HashSet<>(prevActive); checkIds.addAll(watchedTaskIds); for (String missed : checkIds) {
                if (seenIds.contains(missed)) continue;
                try { JSONObject lk = Vault.postJson(cfg, "tasks/lookup", new JSONObject().put("taskId", missed), 10000);
                    JSONObject mtk = lk != null ? lk.optJSONObject("task") : null;
                    if (mtk != null) { String mst = mtk.optString("status", ""); if (isActiveStatus(mst)) activeTaskIds.add(missed); else notifyTaskTerminalOnce(mtk, mst); continue; }
                } catch (Exception ignored) {}
                if (!complete) activeTaskIds.add(missed); } activeCount = activeTaskIds.size(); }

        private void notifyInteraction(JSONObject inter) {
            String iid = inter.optString("interactionId", "");
            String taskId = inter.optString("taskId", "");
            String threadId = inter.optString("threadId", "");
            String kind = inter.optString("kind", "");
            String itype = inter.optString("type", "");
            boolean isInput = "user_input".equals(itype);
            String pubText = isInput ? (deviceName + " 需要你的回答") : (deviceName + " 有一项待确认操作");
            String title = isInput ? (deviceName + " · Agent 提问") : (deviceName + " · 待审批操作");
            String body = isInput ? "解锁后查看选项并回复（锁屏已隐藏详情）" : "解锁后查看详情并决定允许或拒绝（锁屏已隐藏详情）";
            long exp = inter.optLong("expiresAt", 0L);
            if (exp > 0) exp -= serverOffset; // Android schedules notifications on the local clock.
            postSafeAlert(hostKey + ":int:" + iid, hostKey, pairFp, deviceName, kind, threadId, taskId, iid, pubText, title, body, exp);
        }

        // F11: Treat queued/running/waiting_resource/unknown, verifying, AND returned+not_collected as active
        // so background watch NEVER stops before the originating device collects and verifies the result!
        private boolean isCollabStatusActive(String execSt, String fileSt) {
            if ("queued".equals(execSt) || "running".equals(execSt)
                || "waiting_resource".equals(execSt) || "unknown".equals(execSt)) return true;
            if ("verifying".equals(fileSt)) return true;
            if ("returned".equals(execSt) && "not_collected".equals(fileSt)) return true;
            return false;
        }

        // F11: Poll explicitly watched collaboration refs with per-ref state retention:
        // - Transient timeouts, network errors, 5xx, and temporary 404s NEVER count as completed and NEVER drop watch!
        // - Only explicit auth/permission revocation (401/403) or confirmed terminal status ends active tracking.
        // - Notifications carry exact collabRef/collabId/originDevice for precise deep-link navigation.
        void pollWatchedCollabs(List<String> refs) {
            if (stopped || destroyed || !watching) return;
            Set<String> refSet = new HashSet<>(refs);
            for (String stale : new ArrayList<>(collabActiveByRef.keySet())) {
                if (!refSet.contains(stale)) collabActiveByRef.remove(stale);
            }
            boolean changed = false;
            for (String ref : refs) {
                if (stopped || destroyed || !watching) break;
                trackedTaskKeys.add(hostKey + "|collab:" + ref);
                if (!collabActiveByRef.containsKey(ref)) collabActiveByRef.put(ref, Boolean.TRUE);
                try {
                    JSONObject body = new JSONObject().put("ref", ref).put("force", true);
                    JSONObject res = Vault.postJson(cfg, "collab/detail", body, 12000);
                    int code = res.optInt("_httpStatus", 200);
                    if (code == 401 || code == 403) {
                        // Explicit pairing/permission revocation -> stop watching this ref
                        collabActiveByRef.remove(ref);
                        setWatchedCollab(hostKey, ref, false);
                        continue;
                    }
                    if (code == 404 || code >= 500 || res.has("error")) {
                        // F11: Temporary missing summary or server error MUST retain last known active state!
                        continue;
                    }
                    JSONObject item = res.optJSONObject("item");
                    if (item == null) continue;
                    String execSt = item.optString("executionStatus", "unknown");
                    String fileSt = item.optString("fileStatus", "not_collected");
                    String collabId = item.optString("collabId", ref);
                    String originDev = item.optString("originDevice", "");
                    boolean stillActive = isCollabStatusActive(execSt, fileSt);
                    collabActiveByRef.put(ref, stillActive);
                    String stateSig = execSt + "|" + fileSt;
                    String prevSig = lastCollabState.put(ref, stateSig);
                    if (prevSig != null && !prevSig.equals(stateSig)) {
                        changed = true;
                        // Post strictly redacted lock-screen alert carrying exact collab ref for direct jump
                        if ("returned".equals(execSt) && "verified".equals(fileSt)) {
                            postSafeAlert(hostKey + ":collab:" + ref + ":done:" + stateSig, hostKey, pairFp, deviceName,
                                "", "", "", "", ref, collabId, originDev,
                                deviceName + " 协作任务结果已校验",
                                deviceName + " · 协作任务已完成校验",
                                "协作结果已取回并通过文件校验，点击查看详情与交付物", 0L);
                        } else if ("failed".equals(execSt) || "verify_failed".equals(fileSt)) {
                            postSafeAlert(hostKey + ":collab:" + ref + ":fail:" + stateSig, hostKey, pairFp, deviceName,
                                "", "", "", "", ref, collabId, originDev,
                                deviceName + " 协作任务异常",
                                deviceName + " · 协作任务执行或校验失败",
                                "请打开任务页查看协作状态详情", 0L);
                        } else if ("waiting_resource".equals(execSt)) {
                            postSafeAlert(hostKey + ":collab:" + ref + ":wait:" + stateSig, hostKey, pairFp, deviceName,
                                "", "", "", "", ref, collabId, originDev,
                                deviceName + " 协作任务等待资源",
                                deviceName + " · 协作任务正在等待资源",
                                "目标设备资源繁忙，正在排队等待（不会自动切换服务）", 0L);
                        }
                        Listener l = listener;
                        if (l != null) {
                            try {
                                l.onTaskEvent(hostKey, new JSONObject()
                                    .put("type", "collab_updated")
                                    .put("ref", ref)
                                    .put("collabId", collabId));
                            } catch (Exception ignored) {}
                        }
                    }
                } catch (Exception ignored) {
                    // Network / timeout error: retain last known active state (default true) so watch does not stop prematurely!
                }
            }
            int activeCollab = 0;
            for (Boolean act : collabActiveByRef.values()) {
                if (Boolean.TRUE.equals(act)) activeCollab++;
            }
            activeCollabCount = activeCollab;
            if (changed) updateOngoingSummary();
        }

        private void emitToUi(String type, String error) {
            Listener l = listener;
            if (l != null) {
                try { l.onTaskEvent(hostKey, new JSONObject().put("type", type).put("error", error).put("pairId", pairFp)); } catch (Exception ignored) {}
            }
        }

        private void sleepQuiet(long ms) {
            try { Thread.sleep(ms); } catch (InterruptedException ignored) {}
        }
    }

    private static final class AuthFailedException extends Exception {}
    private static final class UnsupportedV1Exception extends Exception {}
}
