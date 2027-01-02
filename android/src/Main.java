package dev.agenthub.mobile;

import android.app.*;
import android.os.*;
import android.content.*;
import android.content.pm.*;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.view.*;
import android.webkit.*;
import android.util.Base64;
import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import javax.net.ssl.*;
import org.json.*;

public final class Main extends Activity {
    private static final int REQ_CAMERA = 5;
    private static final int REQ_NOTIF = 6;
    private static final int REQ_SCAN = 7;
    private static final int REQ_PICK_IMAGES = 8;
    private static final int REQ_PICK_FILES = 9;
    private static final int REQ_SAVE_ARTIFACT = 10;
    private static final int CHUNK_SIZE = 512 * 1024;
    private static final long MAX_FILE_BYTES = 10L * 1024 * 1024;

    static final class PickedFile {
        final String localId;
        final Uri uri;
        final String name;
        final String mime;
        final long size;
        final boolean isImage;
        final String preview;
        PickedFile(String localId, Uri uri, String name, String mime, long size, boolean isImage, String preview) {
            this.localId = localId;
            this.uri = uri;
            this.name = name;
            this.mime = mime;
            this.size = size;
            this.isImage = isImage;
            this.preview = preview;
        }
    }

    // U1 (0.7.8): Process-wide upload state & cancel registry so notification cancel works even after Activity destruction!
    private static final ConcurrentHashMap<String, JSONObject> uploadRecords = new ConcurrentHashMap<>();
    private static final ConcurrentHashMap<String, HttpsURLConnection> activeUploadConns = new ConcurrentHashMap<>();
    private static final ConcurrentHashMap<String, Closeable> activeUploadStreams = new ConcurrentHashMap<>();
    private static final ConcurrentHashMap<String, Integer> activeUploadAttempts = new ConcurrentHashMap<>();
    private static final Set<String> activeUploadThreads = Collections.newSetFromMap(new ConcurrentHashMap<>());
    private static final Object uploadLock = new Object();
    private static long uploadRevSeq = 0L;
    private static volatile boolean uploadsHydrated = false;
    private static volatile Context appCtx = null;
    private static volatile Main currentInstance = null;

    WebView web;
    View rootView;
    final ExecutorService io = Executors.newFixedThreadPool(8);
    final ExecutorService streamIo = Executors.newCachedThreadPool();
    final ConcurrentHashMap<Integer, HttpsURLConnection> streams = new ConcurrentHashMap<>();
    final ConcurrentHashMap<String, HttpsURLConnection> activeHealthConns = new ConcurrentHashMap<>();
    final ConcurrentHashMap<String, Integer> activeHealthSeq = new ConcurrentHashMap<>();
    final ConcurrentHashMap<String, PickedFile> pickedFiles = new ConcurrentHashMap<>();
    final String base = "https://app.agenthub.invalid/";
    volatile boolean webReady = false;
    volatile int pendingPickCallbackId = 0;
    volatile JSONObject pendingDeepLink = null;
    JSONObject hosts;

    private static String hostPairFingerprint(JSONObject hostObj) {
        if (hostObj == null) return "";
        String acc = hostObj.optString("access", "");
        if (acc.isEmpty()) return "";
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return Vault.hex(md.digest(acc.getBytes(StandardCharsets.UTF_8))).substring(0, 16);
        } catch (Exception e) {
            return "";
        }
    }

    private void saveLastShortcutRef(String host, String threadId, String kind) {
        if (host == null || host.isEmpty() || threadId == null || threadId.isEmpty()) return;
        String fp;
        synchronized (this) {
            fp = hostPairFingerprint(hosts != null ? hosts.optJSONObject(host) : null);
        }
        if (fp.isEmpty()) return;
        try {
            JSONObject ref = new JSONObject()
                .put("host", host)
                .put("pairFp", fp)
                .put("threadId", threadId)
                .put("kind", kind == null ? "" : kind);
            getSharedPreferences("launcher_shortcuts", 0).edit().putString("last_ref", ref.toString()).apply();
            refreshLauncherShortcuts();
        } catch (Exception ignored) {}
    }

    // A5: Publish revocable local launcher shortcuts (Resume Last / New on Computer / Tasks) with ZERO secrets, message text, or paths.
    private void refreshLauncherShortcuts() {
        if (Build.VERSION.SDK_INT < 25) return;
        try {
            ShortcutManager sm = getSystemService(ShortcutManager.class);
            if (sm == null) return;
            JSONObject snap;
            synchronized (this) {
                snap = hosts != null ? new JSONObject(hosts.toString()) : new JSONObject();
            }
            List<ShortcutInfo> list = new ArrayList<>();
            int iconRes = getResources().getIdentifier("icon", "drawable", getPackageName());
            android.graphics.drawable.Icon appIcon = iconRes != 0 ? android.graphics.drawable.Icon.createWithResource(this, iconRes) : null;

            // 1. Validate & clear stale last_ref if host was unpaired or re-paired
            int maxShortcuts = 4;
            try {
                int reported = sm.getMaxShortcutCountPerActivity();
                if (reported > 0) maxShortcuts = reported;
            } catch (Throwable ignored) {}
            String rawLast = getSharedPreferences("launcher_shortcuts", 0).getString("last_ref", "");
            if (!rawLast.isEmpty() && list.size() < maxShortcuts) {
                try {
                    JSONObject ref = new JSONObject(rawLast);
                    String lh = ref.optString("host", "");
                    String lfp = ref.optString("pairFp", "");
                    String ltid = ref.optString("threadId", "");
                    String lkind = ref.optString("kind", "");
                    JSONObject live = snap.optJSONObject(lh);
                    String liveFp = hostPairFingerprint(live);
                    if (live != null && !liveFp.isEmpty() && liveFp.equals(lfp) && !ltid.isEmpty()) {
                        Intent ri = new Intent(this, Main.class);
                        ri.setAction(Intent.ACTION_VIEW);
                        ri.putExtra("dl_action", "resume");
                        ri.putExtra("dl_host", lh);
                        ri.putExtra("dl_pair_fp", liveFp);
                        ri.putExtra("dl_threadId", ltid);
                        if (!lkind.isEmpty()) ri.putExtra("dl_kind", lkind);
                        ShortcutInfo.Builder sb = new ShortcutInfo.Builder(this, "sc_resume_last")
                            .setShortLabel("继续上次")
                            .setLongLabel("继续上次会话")
                            .setIntent(ri);
                        if (appIcon != null) sb.setIcon(appIcon);
                        list.add(sb.build());
                    } else {
                        getSharedPreferences("launcher_shortcuts", 0).edit().remove("last_ref").apply();
                    }
                } catch (Exception ignored) {
                    getSharedPreferences("launcher_shortcuts", 0).edit().remove("last_ref").apply();
                }
            }

            // 2. Reserve 1 slot for "查看任务" when snap is non-empty and maxShortcuts >= 2, fill up to 2 "新建·电脑"
            int reserveTasks = (snap.length() > 0 && maxShortcuts >= 2) ? 1 : 0;
            int maxNewHosts = Math.max(0, Math.min(2, maxShortcuts - list.size() - reserveTasks));
            int addedHosts = 0;
            Iterator<String> it = snap.keys();
            while (it.hasNext() && addedHosts < maxNewHosts) {
                String k = it.next();
                JSONObject ho = snap.optJSONObject(k);
                String fp = hostPairFingerprint(ho);
                if (ho == null || fp.isEmpty()) continue;
                String name = ho.optString("name", "电脑");
                if (name.length() > 10) name = name.substring(0, 10);
                Intent ni = new Intent(this, Main.class);
                ni.setAction(Intent.ACTION_VIEW);
                ni.putExtra("dl_action", "new");
                ni.putExtra("dl_host", k);
                ni.putExtra("dl_pair_fp", fp);
                String sid = "sc_new_" + fp.substring(0, 8);
                ShortcutInfo.Builder nb = new ShortcutInfo.Builder(this, sid)
                    .setShortLabel("新建·" + name)
                    .setLongLabel("在「" + name + "」新建会话")
                    .setIntent(ni);
                if (appIcon != null) nb.setIcon(appIcon);
                list.add(nb.build());
                addedHosts++;
            }

            // 3. Always include "查看任务" when at least one computer is paired and slots remain
            if (snap.length() > 0 && list.size() < maxShortcuts) {
                Intent ti = new Intent(this, Main.class);
                ti.setAction(Intent.ACTION_VIEW);
                ti.putExtra("dl_tab", "tasks");
                ShortcutInfo.Builder tb = new ShortcutInfo.Builder(this, "sc_tasks")
                    .setShortLabel("查看任务")
                    .setLongLabel("查看多设备任务")
                    .setIntent(ti);
                if (appIcon != null) tb.setIcon(appIcon);
                list.add(tb.build());
            }

            if (list.size() > maxShortcuts) {
                list = new ArrayList<>(list.subList(0, maxShortcuts));
            }
            sm.setDynamicShortcuts(list);
        } catch (Throwable ignored) {}
    }

    private synchronized void saveHosts(JSONObject next) throws Exception {
        JSONObject prev = hosts;
        Vault.save(this, next);
        hosts = next;
        if (prev != null) {
            Iterator<String> it = prev.keys();
            while (it.hasNext()) {
                String hk = it.next();
                JSONObject oldCfg = prev.optJSONObject(hk);
                JSONObject newCfg = next != null ? next.optJSONObject(hk) : null;
                if (newCfg == null || !hostPairFingerprint(oldCfg).equals(hostPairFingerprint(newCfg))) {
                    CertVerifyGate.cancelHost(hk);
                    clearPendingOpsForHost(hk);
                }
            }
        }
        TaskSyncService.reloadHosts(this);
        refreshLauncherShortcuts();
    }

    private HttpsURLConnection openConnection(JSONObject host, String api, int readTimeoutMs) throws Exception {
        return Vault.openConnection(host, api, readTimeoutMs, "application/json");
    }

    private JSONObject requestOnce(JSONObject host, String api, JSONObject body) throws Exception {
        long t0 = System.currentTimeMillis();
        int timeout = (api.equals("send") || api.equals("create") || api.equals("interactions/resolve")) ? 45000 : 24000;
        HttpsURLConnection c = openConnection(host, api, timeout);
        byte[] raw = body.toString().getBytes(StandardCharsets.UTF_8);
        c.setFixedLengthStreamingMode(raw.length);
        try {
            try (OutputStream out = c.getOutputStream()) { out.write(raw); }
            int code = c.getResponseCode();
            try (InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream()) {
                if (in == null) throw new IOException("empty response " + code);
                ByteArrayOutputStream os = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) != -1) {
                    if (os.size() + n > 10000000) throw new IOException();
                    os.write(buf, 0, n);
                }
                JSONObject obj = new JSONObject(os.toString("UTF-8"));
                if (api.equals("list")) obj.put("latencyMs", System.currentTimeMillis() - t0);
                return obj;
            }
        } finally {
            c.disconnect();
        }
    }

    private JSONObject request(JSONObject host, String api, JSONObject body) throws Exception {
        boolean retryable = api.equals("list") || api.equals("history") || api.equals("options")
            || api.equals("version") || api.equals("tasks/snapshot") || api.equals("tasks/lookup") || api.equals("quota")
            || api.equals("files/roots") || api.equals("files/list") || api.equals("files/read")
            || api.equals("files/stat") || api.equals("files/preview")
            || api.equals("files/git/summary") || api.equals("files/git/diff")
            || api.equals("search/messages") || api.equals("history/context")
            || api.equals("queue/status");
        int usedEtPort = 0;
        if (Vault.isEasyTier(host)) {
            usedEtPort = EasyTierTunnel.ensureForwardPort(host, 20000);
        }
        try {
            return requestOnce(host, api, body);
        } catch (Exception e) {
            if (!retryable || isCertVerificationException(e)) throw e;
            if (Vault.isEasyTier(host) && usedEtPort > 0) {
                EasyTierTunnel.invalidateHostIfPort(host.optString("id", ""), usedEtPort);
            }
            try { Thread.sleep(600); } catch (InterruptedException ignored) {}
            return requestOnce(host, api, body);
        }
    }

    private JSONObject downloadAndInstall(JSONObject host, String expectedSha) throws Exception {
        HttpsURLConnection c = openConnection(host, "apk", 60000);
        byte[] raw = "{}".getBytes(StandardCharsets.UTF_8);
        c.setFixedLengthStreamingMode(raw.length);
        File tmp = new File(getCacheDir(), "update.tmp");
        File dest = new File(getCacheDir(), "update.apk");
        try {
            try (OutputStream out = c.getOutputStream()) { out.write(raw); }
            int code = c.getResponseCode();
            if (code == 401) return new JSONObject().put("error", "unauthorized");
            if (code != 200) return new JSONObject().put("error", "unavailable");
            if (expectedSha == null || !expectedSha.matches("[0-9a-fA-F]{64}")) return new JSONObject().put("error", "checksum");
            String wantSha = expectedSha.toLowerCase(Locale.ROOT);
            long total = c.getContentLengthLong();
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            long done = 0;
            int lastPct = -1;
            try (InputStream in = c.getInputStream(); FileOutputStream fos = new FileOutputStream(tmp)) {
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) != -1) {
                    fos.write(buf, 0, n);
                    md.update(buf, 0, n);
                    done += n;
                    if (done > 60000000) throw new IOException("apk too large");
                    if (total > 0) {
                        int pct = (int) ((done * 100) / total);
                        if (pct != lastPct && (pct % 5 == 0 || pct == 100)) {
                            lastPct = pct;
                            event("updateProgress", String.valueOf(pct));
                        }
                    }
                }
            }
            String actualSha = Vault.hex(md.digest());
            if (!actualSha.equals(wantSha)) {
                tmp.delete();
                return new JSONObject().put("error", "checksum");
            }
            if (dest.exists()) dest.delete();
            if (!tmp.renameTo(dest)) throw new IOException("rename failed");
        } catch (Exception e) {
            tmp.delete();
            throw e;
        } finally {
            c.disconnect();
        }

        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            runOnUiThread(() -> {
                try {
                    Intent perm = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                    perm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(perm);
                } catch (Exception ignored) {}
            });
            return new JSONObject().put("ok", true).put("needPermission", true);
        }
        launchInstaller();
        return new JSONObject().put("ok", true);
    }

    private void launchInstaller() {
        runOnUiThread(() -> {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(ApkProvider.UPDATE_URI, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (Exception e) {
                event("notice", JSONObject.quote("无法调起系统安装器，请检查安装权限"));
            }
        });
    }

    private void runStream(int streamId, String endpoint, JSONObject params) {
        HttpsURLConnection conn = null;
        String reason = "eof";
        try {
            String id = params.getString("host");
            JSONObject h;
            synchronized (this) { h = hosts.getJSONObject(id); }
            JSONObject body = new JSONObject();
            if ("stream".equals(endpoint)) {
                body.put("runId", params.getString("runId")).put("afterSeq", params.optInt("afterSeq", 0));
            } else {
                body.put("generation", params.optString("generation", "")).put("afterCursor", params.optLong("afterCursor", 0))
                    .put("liveMetrics", params.optBoolean("liveMetrics", false));
            }
            conn = openConnection(h, endpoint, 45000);
            conn.setRequestProperty("Accept", "text/event-stream");
            conn.setRequestProperty("Accept-Encoding", "identity");
            conn.setRequestProperty("Cache-Control", "no-cache");
            streams.put(streamId, conn);
            byte[] raw = body.toString().getBytes(StandardCharsets.UTF_8);
            conn.setFixedLengthStreamingMode(raw.length);
            try (OutputStream out = conn.getOutputStream()) { out.write(raw); }
            int code = conn.getResponseCode();
            if (code == 401) { reason = "unauthorized"; return; }
            if (code == 404) { reason = "missing"; return; }
            if (code >= 400) { reason = "offline"; return; }
            try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8), 512)) {
                String line;
                while ((line = br.readLine()) != null) {
                    if (line.startsWith("data:")) {
                        String payload = line.substring(5).trim();
                        if (!payload.isEmpty()) {
                            event("streamData", streamId + "," + JSONObject.quote(payload));
                        }
                    }
                }
            }
        } catch (Exception e) {
            String failure = TlsFailure.classify(e);
            reason = !streams.containsKey(streamId) ? "aborted" : failure != null ? failure : "offline";
        } finally {
            HttpsURLConnection removed = streams.remove(streamId);
            if (removed != null) { try { removed.disconnect(); } catch (Exception ignored) {} }
            else if (conn != null) { try { conn.disconnect(); } catch (Exception ignored) {} }
            event("streamDone", streamId + "," + JSONObject.quote(reason));
        }
    }

    private static void emitUploadEvent(String fn, String json) {
        Main inst = currentInstance;
        if (inst != null) inst.event(fn, json);
    }

    private static void persistUploadRecords(Context ctx) {
        if (ctx == null) return;
        synchronized (uploadLock) {
            try {
                JSONArray arr = new JSONArray();
                for (JSONObject r : uploadRecords.values()) {
                    if (!"removed".equals(r.optString("status"))) arr.put(r);
                }
                ctx.getSharedPreferences("uploads_meta", 0).edit().putString("list", arr.toString()).commit();
            } catch (Exception ignored) {}
        }
    }

    private void persistUploadRecords() {
        persistUploadRecords(appCtx != null ? appCtx : this);
    }

    private void loadPersistedUploadRecords() {
        synchronized (uploadLock) {
            if (uploadsHydrated) return;
            uploadsHydrated = true;
            uploadRecords.clear();
            try {
                String raw = getSharedPreferences("uploads_meta", 0).getString("list", "[]");
                JSONArray arr = new JSONArray(raw);
                long now = System.currentTimeMillis();
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject r = arr.optJSONObject(i);
                    if (r == null) continue;
                    String aid = r.optString("attId", "");
                    if (aid.isEmpty()) continue;
                    String st = r.optString("status", "");
                    if ("removed".equals(st)) continue;
                    // S4 (0.7.7/0.7.8): Process restarted — mark interrupted uploading/verifying records as 'needs_reconcile'
                    // WITHOUT setting reselectRequired=true, so the app queries PC /uploads/status FIRST!
                    if ("uploading".equals(st) || "verifying".equals(st)) {
                        r.put("status", "needs_reconcile");
                        r.put("error", "");
                        r.put("reselectRequired", false);
                    } else if ("ready".equals(st) && r.optLong("expiresAt", 0) > 0 && r.optLong("expiresAt", 0) <= now) {
                        r.put("status", "needs_reconcile");
                        r.put("error", "expired");
                        r.put("reselectRequired", false);
                    }
                    r.put("recoveryActive", 0);
                    uploadRecords.put(aid, r);
                }
                persistUploadRecords();
            } catch (Exception ignored) {}
        }
    }

    private static void commitUploadRecord(String attId, JSONObject rec, boolean notifyWeb) {
        synchronized (uploadLock) {
            try { rec.put("rev", ++uploadRevSeq); } catch (Exception ignored) {}
            uploadRecords.put(attId, rec);
            persistUploadRecords(appCtx != null ? appCtx : currentInstance);
        }
        if (notifyWeb) {
            emitUploadEvent("uploadStateChanged", JSONObject.quote(rec.toString()));
        }
    }

    private static boolean isUploadCancelledOrSuperseded(String attId, int attempt) {
        if (attId == null || attId.isEmpty()) return false;
        synchronized (uploadLock) {
            return isUploadCancelledOrSupersededLocked(attId, attempt);
        }
    }

    private static int countActiveUploadsLocked() {
        int n = 0;
        for (JSONObject r : uploadRecords.values()) {
            if ("submission".equals(r.optString("ownerType", "draft"))) continue;
            String st = r.optString("status", "");
            if ("uploading".equals(st) || "verifying".equals(st) || r.optInt("recoveryActive", 0) == 1) n++;
        }
        return n;
    }

    private static String attemptKey(String attId, int attempt) {
        return attId + "#" + attempt;
    }

    private static boolean isUploadCancelledOrSupersededLocked(String attId, int attempt) {
        JSONObject cur = uploadRecords.get(attId);
        if (cur == null || "removed".equals(cur.optString("status"))) return true;
        String st = cur.optString("status", "");
        if ("error".equals(st) && "aborted".equals(cur.optString("error", ""))) return true;
        Integer curAtt = activeUploadAttempts.get(attId);
        return curAtt != null && attempt > 0 && curAtt != attempt;
    }

    // S5 (0.7.11): Unified verification & ready-commit gate shared by BOTH ordinary upload completion AND recovery uploadFinish!
    private static JSONObject verifyAndCommitUploadReady(String attId, int attempt, String expectedUid, long expectedSize, String expectedSha, JSONObject fin, boolean notifyWeb) {
        synchronized (uploadLock) {
            try {
                JSONObject cur = uploadRecords.get(attId);
                if (cur == null || isUploadCancelledOrSupersededLocked(attId, attempt)) {
                    return new JSONObject().put("ok", false).put("error", "aborted").put("aborted", 1).put("attId", attId).put("attempt", attempt);
                }
                int curAtt = cur.optInt("attempt", -1);
                if (attempt > 0 && curAtt > 0 && curAtt != attempt) {
                    return new JSONObject().put("ok", false).put("error", "aborted").put("aborted", 1).put("attId", attId).put("attempt", attempt);
                }
                String curSt = cur.optString("status", "");
                if (!"verifying".equals(curSt) && !"needs_reconcile".equals(curSt) && !"uploading".equals(curSt)) {
                    return new JSONObject().put("ok", false).put("error", "aborted").put("aborted", 1).put("attId", attId).put("attempt", attempt);
                }
                if (fin == null || fin.has("error")) {
                    String err = fin != null ? fin.optString("error", "failed") : "offline";
                    boolean expErr = "expired".equals(err) || "missing".equals(err);
                    cur.put("status", expErr ? "expired" : "error")
                       .put("error", expErr ? "expired" : err)
                       .put("recoveryActive", 0)
                       .put("updatedAt", System.currentTimeMillis());
                    if (expErr) cur.put("uploadId", "").put("offset", 0).put("pct", 0);
                    commitUploadRecord(attId, cur, notifyWeb);
                    return new JSONObject().put("ok", false).put("error", expErr ? "expired" : err).put("attId", attId).put("attempt", attempt);
                }
                String knownUid = (expectedUid != null && !expectedUid.isEmpty()) ? expectedUid : cur.optString("uploadId", "");
                long knownSize = expectedSize > 0 ? expectedSize : cur.optLong("size", 0L);
                String knownSha = (expectedSha != null && !expectedSha.isEmpty()) ? expectedSha : cur.optString("sha256", "");
                String gotUid = fin.has("uploadId") ? fin.optString("uploadId", "") : "";
                String gotSha = fin.optString("sha256", "");
                long gotSize = fin.has("size") ? fin.optLong("size", -1L) : -1L;

                boolean uidOk = !knownUid.isEmpty() && knownUid.equals(gotUid);
                boolean shaHexOk = gotSha.matches("^[0-9a-fA-F]{64}$");
                boolean shaOk = shaHexOk && (knownSha.isEmpty() || knownSha.equalsIgnoreCase(gotSha));
                boolean sizeOk = gotSize > 0 && (knownSize <= 0 || gotSize == knownSize);
                if (!uidOk || !shaOk || !sizeOk) {
                    cur.put("status", "error")
                       .put("error", "fileChanged")
                       .put("uploadId", "")
                       .put("offset", 0)
                       .put("pct", 0)
                       .put("reselectRequired", true)
                       .put("recoveryActive", 0)
                       .put("updatedAt", System.currentTimeMillis());
                    commitUploadRecord(attId, cur, notifyWeb);
                    return new JSONObject().put("ok", false).put("error", "fileChanged").put("reselectRequired", true).put("mismatch", true).put("attId", attId).put("attempt", attempt);
                }
                long exp = fin.optLong("expiresAt", System.currentTimeMillis() + 30L * 60L * 1000L);
                long finalSize = knownSize > 0 ? knownSize : gotSize;
                boolean committedReady = false;
                cur.put("uploadId", knownUid)
                   .put("sha256", gotSha)
                   .put("offset", finalSize)
                   .put("pct", 100)
                   .put("status", "ready")
                   .put("error", "")
                   .put("expiresAt", exp)
                   .put("reselectRequired", false)
                   .put("recoveryActive", 0)
                   .put("updatedAt", System.currentTimeMillis());
                commitUploadRecord(attId, cur, notifyWeb);
                committedReady = true;
                return new JSONObject()
                    .put("ok", committedReady)
                    .put("okState", 1)
                    .put("state", "ready")
                    .put("attId", attId)
                    .put("attempt", attempt)
                    .put("uploadId", knownUid)
                    .put("sha256", gotSha)
                    .put("size", finalSize)
                    .put("expiresAt", exp);
            } catch (Exception e) {
                return new JSONObject();
            }
        }
    }

    private static boolean registerUploadConn(String attId, int attempt, HttpsURLConnection c) {
        synchronized (uploadLock) {
            if (isUploadCancelledOrSupersededLocked(attId, attempt)) return false;
            activeUploadConns.put(attemptKey(attId, attempt), c);
            return true;
        }
    }

    private static boolean registerUploadStream(String attId, int attempt, Closeable s) {
        synchronized (uploadLock) {
            if (isUploadCancelledOrSupersededLocked(attId, attempt)) return false;
            activeUploadStreams.put(attemptKey(attId, attempt), s);
            return true;
        }
    }

    private static void collectTrackedForAttLocked(String attId, List<Closeable> streamsOut, List<HttpsURLConnection> connsOut) {
        String prefix = attId + "#";
        for (String k : new ArrayList<>(activeUploadStreams.keySet())) {
            if (k.equals(attId) || k.startsWith(prefix)) {
                Closeable s = activeUploadStreams.remove(k);
                if (s != null) streamsOut.add(s);
            }
        }
        for (String k : new ArrayList<>(activeUploadConns.keySet())) {
            if (k.equals(attId) || k.startsWith(prefix)) {
                HttpsURLConnection c = activeUploadConns.remove(k);
                if (c != null) connsOut.add(c);
            }
        }
    }

    // S3 + U1 + S2 (0.7.11): Process-wide cancel handler covering live uploads AND active/pending draft recoveries!
    private static void cancelAllActiveUploadsStatic() {
        Context ctx = appCtx;
        List<JSONObject> notifications = new ArrayList<>();
        List<Closeable> streamsToClose = new ArrayList<>();
        List<HttpsURLConnection> connsToClose = new ArrayList<>();
        int remaining = 0;
        long notifGen = 0L;
        synchronized (uploadLock) {
            for (Map.Entry<String, JSONObject> e : uploadRecords.entrySet()) {
                String aid = e.getKey();
                JSONObject rec = e.getValue();
                if (rec == null) continue;
                if ("submission".equals(rec.optString("ownerType", "draft"))) continue;
                String st = rec.optString("status", "");
                boolean activeOrRecovering = "uploading".equals(st)
                    || "verifying".equals(st)
                    || "needs_reconcile".equals(st)
                    || rec.optInt("recoveryActive", 0) == 1;
                if (!activeOrRecovering) continue;
                try {
                    int prevAtt = Math.max(rec.optInt("attempt", 0), activeUploadAttempts.getOrDefault(aid, 0));
                    int nextAtt = prevAtt + 1;
                    activeUploadAttempts.put(aid, nextAtt);
                    rec.put("attempt", nextAtt).put("status", "error").put("error", "aborted").put("recoveryActive", 0).put("updatedAt", System.currentTimeMillis());
                    commitUploadRecord(aid, rec, false);
                    JSONObject evObj = new JSONObject(rec.toString());
                    evObj.put("cancelled", true).put("cancelledAttempt", prevAtt);
                    notifications.add(evObj);
                } catch (Exception ignored) {}
                collectTrackedForAttLocked(aid, streamsToClose, connsToClose);
            }
            persistUploadRecords(ctx);
            remaining = countActiveUploadsLocked();
            notifGen = UploadService.nextNotificationGen();
        }
        for (Closeable s : streamsToClose) { try { s.close(); } catch (Exception ignored) {} }
        for (HttpsURLConnection c : connsToClose) { try { c.disconnect(); } catch (Exception ignored) {} }
        for (JSONObject rec : notifications) {
            emitUploadEvent("uploadStateChanged", JSONObject.quote(rec.toString()));
        }
        if (ctx != null) UploadService.syncActiveCount(ctx, remaining, notifGen);
    }

    private JSONObject requestOnceTracked(String attId, int attempt, JSONObject host, String api, JSONObject body) throws Exception {
        int timeout = 24000;
        HttpsURLConnection c = openConnection(host, api, timeout);
        byte[] raw = body.toString().getBytes(StandardCharsets.UTF_8);
        c.setFixedLengthStreamingMode(raw.length);
        if (!registerUploadConn(attId, attempt, c)) {
            c.disconnect();
            return new JSONObject().put("error", "aborted");
        }
        String key = attemptKey(attId, attempt);
        try {
            try (OutputStream out = c.getOutputStream()) { out.write(raw); }
            int code = c.getResponseCode();
            try (InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream()) {
                if (in == null) throw new IOException("empty response " + code);
                ByteArrayOutputStream os = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) != -1) {
                    if (os.size() + n > 10000000) throw new IOException();
                    os.write(buf, 0, n);
                }
                return new JSONObject(os.toString("UTF-8"));
            }
        } finally {
            activeUploadConns.remove(key, c);
            c.disconnect();
        }
    }

    // Native chunked binary upload (512 KiB chunks + full SHA-256 + resume + page-independent native registry)
    private JSONObject uploadAttachment(String hostId, JSONObject host, JSONObject params) throws Exception {
        String localId = params.getString("localId");
        String resumeUploadId = params.optString("uploadId", "");
        String attId = params.optString("attId", localId);
        int attempt = params.optInt("attempt", 1);
        String pairId = params.optString("pairId", "");
        String ownerType = params.optString("ownerType", "draft");
        String ownerId = params.optString("ownerId", "");

        PickedFile pf = pickedFiles.get(localId);
        if (pf == null) {
            JSONObject err = new JSONObject().put("error", "missing").put("attId", attId).put("attempt", attempt).put("reselectRequired", true);
            return err;
        }
        if (pf.size <= 0 || pf.size > MAX_FILE_BYTES) {
            return new JSONObject().put("error", "fileTooLarge").put("attId", attId).put("attempt", attempt);
        }

        // Prevent two concurrent uploads for the same attId (across ALL phases, not just chunk transfer!)
        int activeCount = 0;
        long startNotifGen = 0L;
        synchronized (uploadLock) {
            JSONObject existing = uploadRecords.get(attId);
            if (existing != null && ("uploading".equals(existing.optString("status")) || "verifying".equals(existing.optString("status")))) {
                return new JSONObject().put("error", "alreadyUploading").put("attId", attId).put("attempt", attempt);
            }
            activeUploadAttempts.put(attId, attempt);
            JSONObject initRec = new JSONObject()
                .put("attId", attId)
                .put("localId", localId)
                .put("host", hostId)
                .put("pairId", pairId)
                .put("ownerType", ownerType)
                .put("ownerId", ownerId)
                .put("name", pf.name)
                .put("mimeType", pf.mime)
                .put("size", pf.size)
                .put("isImage", pf.isImage)
                .put("uploadId", resumeUploadId)
                .put("attempt", attempt)
                .put("offset", 0)
                .put("pct", 0)
                .put("status", "uploading")
                .put("error", "")
                .put("updatedAt", System.currentTimeMillis());
            commitUploadRecord(attId, initRec, false);
            activeUploadThreads.add(attId);
            activeCount = countActiveUploadsLocked();
            startNotifGen = UploadService.nextNotificationGen();
        }

        UploadService.syncActiveCount(appCtx != null ? appCtx : this, activeCount, startNotifGen);
        String attAttemptKey = attemptKey(attId, attempt);
        try {
            // 1. Compute full SHA-256 and exact byte length via ContentResolver stream (tracked for immediate S3 cancel!)
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            long exactSize = 0;
            byte[] buf = new byte[65536];
            try (InputStream in = getContentResolver().openInputStream(pf.uri)) {
                if (in == null) {
                    return finishUploadError(attId, hostId, pairId, localId, pf, "", attempt, 0, 0, "missing", true);
                }
                if (!registerUploadStream(attId, attempt, in)) {
                    return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                }
                try {
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        if (isUploadCancelledOrSuperseded(attId, attempt)) {
                            return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                        }
                        md.update(buf, 0, n);
                        exactSize += n;
                        if (exactSize > MAX_FILE_BYTES) {
                            return finishUploadError(attId, hostId, pairId, localId, pf, "", attempt, 0, 0, "fileTooLarge", false);
                        }
                    }
                } finally {
                    activeUploadStreams.remove(attAttemptKey, in);
                }
            } catch (SecurityException se) {
                return finishUploadError(attId, hostId, pairId, localId, pf, "", attempt, 0, 0, "permissionDenied", true);
            } catch (IOException ioe) {
                if (isUploadCancelledOrSuperseded(attId, attempt)) {
                    return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                }
                throw ioe;
            }
            if (isUploadCancelledOrSuperseded(attId, attempt)) {
                return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
            }
            String sha256 = Vault.hex(md.digest());

            String uploadId = resumeUploadId != null ? resumeUploadId : "";
            long offset = 0;
            boolean alreadyReady = false;
            if (!uploadId.isEmpty()) {
                JSONObject st;
                try {
                    st = requestOnceTracked(attId, attempt, host, "uploads/status", new JSONObject().put("uploadId", uploadId));
                } catch (SocketTimeoutException e) {
                    if (isUploadCancelledOrSuperseded(attId, attempt)) return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                    return finishUploadError(attId, hostId, pairId, localId, pf, uploadId, attempt, 0, 0, "timeout", false);
                } catch (Exception e) {
                    if (isUploadCancelledOrSuperseded(attId, attempt)) return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                    return finishUploadError(attId, hostId, pairId, localId, pf, uploadId, attempt, 0, 0, "offline", false);
                }
                if ("aborted".equals(st.optString("error", "")) || isUploadCancelledOrSuperseded(attId, attempt)) {
                    return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                }
                String stErr = st.optString("error", "");
                if (stErr.isEmpty()) {
                    String state = st.optString("state", "");
                    String serverSha = st.optString("sha256", "");
                    boolean sizeMatch = st.optLong("size", -1) == exactSize;
                    boolean shaKnown = !serverSha.isEmpty();
                    boolean sameFile = sizeMatch && shaKnown && sha256.equalsIgnoreCase(serverSha);
                    if (sameFile && "uploading".equals(state)) {
                        offset = st.optLong("offset", 0);
                    } else if (sameFile && "ready".equals(state)) {
                        offset = exactSize;
                        alreadyReady = true;
                    } else if (("uploading".equals(state) || "ready".equals(state)) && (!sizeMatch || (shaKnown && !sha256.equalsIgnoreCase(serverSha)))) {
                        return finishUploadError(attId, hostId, pairId, localId, pf, "", attempt, 0, 0, "fileChanged", true);
                    } else {
                        uploadId = "";
                        offset = 0;
                    }
                } else if ("missing".equals(stErr) || "expired".equals(stErr)) {
                    uploadId = "";
                    offset = 0;
                } else {
                    return finishUploadError(attId, hostId, pairId, localId, pf, uploadId, attempt, 0, 0, stErr, false);
                }
            }
            if (isUploadCancelledOrSuperseded(attId, attempt)) {
                return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
            }
            if (uploadId.isEmpty()) {
                JSONObject initBody = new JSONObject()
                    .put("filename", pf.name)
                    .put("mimeType", pf.mime)
                    .put("size", exactSize)
                    .put("sha256", sha256);
                JSONObject initRes;
                try {
                    initRes = requestOnceTracked(attId, attempt, host, "uploads/init", initBody);
                } catch (SocketTimeoutException e) {
                    if (isUploadCancelledOrSuperseded(attId, attempt)) return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                    return finishUploadError(attId, hostId, pairId, localId, pf, "", attempt, 0, 0, "timeout", false);
                } catch (Exception e) {
                    if (isUploadCancelledOrSuperseded(attId, attempt)) return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                    return finishUploadError(attId, hostId, pairId, localId, pf, "", attempt, 0, 0, "offline", false);
                }
                if ("aborted".equals(initRes.optString("error", "")) || isUploadCancelledOrSuperseded(attId, attempt)) {
                    String lateUid = initRes.optString("uploadId", "");
                    if (!lateUid.isEmpty()) {
                        try { requestOnce(host, "uploads/cancel", new JSONObject().put("uploadId", lateUid)); } catch (Exception ignored) {}
                    }
                    return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                }
                if (initRes.has("error")) {
                    return finishUploadError(attId, hostId, pairId, localId, pf, "", attempt, 0, 0, initRes.optString("error", "failed"), false);
                }
                uploadId = initRes.getString("uploadId");
                offset = initRes.optLong("offset", 0);
                // S4 + U1: Persist uploadId + sha256 + size atomically under uploadLock only if attempt still active!
                synchronized (uploadLock) {
                    JSONObject cur = uploadRecords.get(attId);
                    if (cur != null && cur.optInt("attempt", -1) == attempt && !isUploadCancelledOrSupersededLocked(attId, attempt)) {
                        cur.put("uploadId", uploadId).put("sha256", sha256).put("size", exactSize).put("offset", offset).put("updatedAt", System.currentTimeMillis());
                        persistUploadRecords();
                    }
                }
            }

            // 2. Stream binary chunks of CHUNK_SIZE bytes
            if (!alreadyReady && offset < exactSize) {
                byte[] chunkBuf = new byte[CHUNK_SIZE];
                try (InputStream in = getContentResolver().openInputStream(pf.uri)) {
                    if (in == null) return finishUploadError(attId, hostId, pairId, localId, pf, uploadId, attempt, offset, 0, "missing", true);
                    if (!registerUploadStream(attId, attempt, in)) {
                        return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                    }
                    try {
                        long skipped = 0;
                        while (skipped < offset) {
                            long s = in.skip(offset - skipped);
                            if (s <= 0) break;
                            skipped += s;
                        }
                        while (offset < exactSize) {
                            if (isUploadCancelledOrSuperseded(attId, attempt)) {
                                return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                            }
                            int want = (int) Math.min(CHUNK_SIZE, exactSize - offset);
                            int read = 0;
                            while (read < want) {
                                int r = in.read(chunkBuf, read, want - read);
                                if (r < 0) break;
                                read += r;
                            }
                            if (read <= 0) break;

                            HttpsURLConnection c = Vault.openConnection(host, "uploads/chunk", 30000, "application/octet-stream");
                            c.setRequestProperty("X-Upload-Id", uploadId);
                            c.setRequestProperty("X-Upload-Offset", String.valueOf(offset));
                            c.setFixedLengthStreamingMode(read);
                            if (!registerUploadConn(attId, attempt, c)) {
                                c.disconnect();
                                return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                            }
                            JSONObject chunkResp;
                            try {
                                try (OutputStream out = c.getOutputStream()) { out.write(chunkBuf, 0, read); }
                                int code = c.getResponseCode();
                                try (InputStream respIn = code >= 400 ? c.getErrorStream() : c.getInputStream()) {
                                    ByteArrayOutputStream os = new ByteArrayOutputStream();
                                    byte[] rb = new byte[4096];
                                    int rn;
                                    while (respIn != null && (rn = respIn.read(rb)) != -1) os.write(rb, 0, rn);
                                    chunkResp = new JSONObject(os.toString("UTF-8"));
                                }
                            } finally {
                                activeUploadConns.remove(attAttemptKey, c);
                                c.disconnect();
                            }
                            if (isUploadCancelledOrSuperseded(attId, attempt)) {
                                return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                            }
                            if (chunkResp.has("error")) {
                                return finishUploadError(attId, hostId, pairId, localId, pf, uploadId, attempt, offset, (int) Math.min(99, (offset * 100) / Math.max(1, exactSize)), chunkResp.optString("error", "failed"), false);
                            }
                            offset = chunkResp.optLong("offset", offset + read);
                            int pct = (int) Math.min(99, (offset * 100) / Math.max(1, exactSize));
                            long progRev = 0L;
                            synchronized (uploadLock) {
                                JSONObject cur = uploadRecords.get(attId);
                                if (cur != null && cur.optInt("attempt", -1) == attempt && "uploading".equals(cur.optString("status")) && !isUploadCancelledOrSupersededLocked(attId, attempt)) {
                                    progRev = ++uploadRevSeq;
                                    cur.put("uploadId", uploadId).put("sha256", sha256).put("offset", offset).put("pct", pct).put("rev", progRev).put("updatedAt", System.currentTimeMillis());
                                    persistUploadRecords();
                                }
                            }
                            if (progRev > 0L) {
                                event("uploadProgress", JSONObject.quote(new JSONObject()
                                    .put("attId", attId).put("localId", localId).put("host", hostId).put("pairId", pairId)
                                    .put("attempt", attempt).put("uploadId", uploadId).put("offset", offset).put("pct", pct).put("rev", progRev).put("phase", "uploading").toString()));
                            }
                        }
                    } finally {
                        activeUploadStreams.remove(attAttemptKey, in);
                    }
                } catch (Exception e) {
                    if (isUploadCancelledOrSuperseded(attId, attempt)) {
                        return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                    }
                    int pct = (int) Math.min(99, (offset * 100) / Math.max(1, exactSize));
                    return finishUploadError(attId, hostId, pairId, localId, pf, uploadId, attempt, offset, pct, "offline", false);
                }
            }

            // 2.5 U1 (0.7.9): Atomically verify attId, attempt, status=='uploading' & !cancelled INSIDE uploadLock
            // before transitioning to 'verifying' — eliminates the cancel-before-verify race window completely!
            boolean enteredVerifying = false;
            long verifyRev = 0L;
            synchronized (uploadLock) {
                JSONObject cur = uploadRecords.get(attId);
                if (cur != null
                    && cur.optInt("attempt", -1) == attempt
                    && "uploading".equals(cur.optString("status"))
                    && !isUploadCancelledOrSupersededLocked(attId, attempt)) {
                    verifyRev = ++uploadRevSeq;
                    cur.put("uploadId", uploadId).put("sha256", sha256).put("offset", exactSize).put("pct", 100)
                       .put("status", "verifying").put("rev", verifyRev).put("updatedAt", System.currentTimeMillis());
                    persistUploadRecords();
                    enteredVerifying = true;
                }
            }
            if (!enteredVerifying) {
                return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
            }
            event("uploadProgress", JSONObject.quote(new JSONObject()
                .put("attId", attId).put("localId", localId).put("host", hostId).put("pairId", pairId)
                .put("attempt", attempt).put("uploadId", uploadId).put("offset", exactSize).put("pct", 100).put("rev", verifyRev).put("phase", "verifying").toString()));

            // 3. Finalize & verify SHA-256 on PC (tracked with attId#attempt inside uploadLock!)
            JSONObject fin;
            try {
                fin = requestOnceTracked(attId, attempt, host, "uploads/finish", new JSONObject().put("uploadId", uploadId));
            } catch (SocketTimeoutException e) {
                if (isUploadCancelledOrSuperseded(attId, attempt)) return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                return finishUploadError(attId, hostId, pairId, localId, pf, uploadId, attempt, exactSize, 100, "timeout", false);
            } catch (Exception e) {
                if (isUploadCancelledOrSuperseded(attId, attempt)) return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                return finishUploadError(attId, hostId, pairId, localId, pf, uploadId, attempt, exactSize, 100, "offline", false);
            }
            if ("aborted".equals(fin.optString("error", "")) || isUploadCancelledOrSuperseded(attId, attempt)) {
                try { requestOnce(host, "uploads/cancel", new JSONObject().put("uploadId", uploadId)); } catch (Exception ignored) {}
                return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
            }
            if (!fin.has("error")) {
                if (fin.has("uploadId") && !uploadId.equals(fin.optString("uploadId", ""))) {
                    return finishUploadError(attId, hostId, pairId, localId, pf, "", attempt, 0, 0, "fileChanged", true);
                }
                if (!fin.has("size")) fin.put("size", exactSize);
                JSONObject verRes = verifyAndCommitUploadReady(attId, attempt, uploadId, exactSize, sha256, fin, true);
                if (verRes.optInt("okState", 0) == 1) {
                    verRes.put("localId", localId).put("host", hostId).put("pairId", pairId);
                    return verRes;
                }
                if (verRes.optInt("aborted", 0) == 1) {
                    try { requestOnce(host, "uploads/cancel", new JSONObject().put("uploadId", uploadId)); } catch (Exception ignored) {}
                    return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
                }
                return verRes;
            }
            return finishUploadError(attId, hostId, pairId, localId, pf, uploadId, attempt, offset, 99, fin.optString("error", "failed"), false);
        } catch (Exception e) {
            // U1 (0.7.8): Catch ANY unexpected exception so the record NEVER stays stuck in 'uploading' (blocking retry with alreadyUploading)!
            if (isUploadCancelledOrSuperseded(attId, attempt)) {
                return new JSONObject().put("error", "aborted").put("attId", attId).put("attempt", attempt);
            }
            String errCode = (e instanceof SocketTimeoutException) ? "timeout" : "offline";
            return finishUploadError(attId, hostId, pairId, localId, pf, resumeUploadId, attempt, 0, 0, errCode, false);
        } finally {
            int remaining;
            long endNotifGen;
            synchronized (uploadLock) {
                activeUploadThreads.remove(attId);
                remaining = countActiveUploadsLocked();
                endNotifGen = UploadService.nextNotificationGen();
            }
            UploadService.syncActiveCount(appCtx != null ? appCtx : this, remaining, endNotifGen);
        }
    }

    private JSONObject finishUploadError(String attId, String hostId, String pairId, String localId, PickedFile pf, String uploadId, int attempt, long offset, int pct, String error, boolean reselect) throws JSONException {
        JSONObject out = new JSONObject()
            .put("ok", false)
            .put("error", error)
            .put("attId", attId)
            .put("localId", localId)
            .put("host", hostId)
            .put("pairId", pairId)
            .put("attempt", attempt)
            .put("uploadId", uploadId == null ? "" : uploadId)
            .put("offset", offset)
            .put("reselectRequired", reselect);
        synchronized (uploadLock) {
            JSONObject cur = uploadRecords.get(attId);
            if (cur != null && !"removed".equals(cur.optString("status")) && !isUploadCancelledOrSuperseded(attId, attempt)) {
                cur.put("status", "expired".equals(error) ? "expired" : "error")
                   .put("error", error)
                   .put("uploadId", reselect ? "" : (uploadId == null ? "" : uploadId))
                   .put("offset", reselect ? 0 : offset)
                   .put("pct", reselect ? 0 : pct)
                   .put("reselectRequired", reselect)
                   .put("updatedAt", System.currentTimeMillis());
                commitUploadRecord(attId, cur, true);
            }
        }
        return out;
    }

    private PickedFile inspectUri(Uri uri) {
        String name = "file";
        long size = 0;
        String mime = getContentResolver().getType(uri);
        try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int ni = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                int si = c.getColumnIndex(OpenableColumns.SIZE);
                if (ni >= 0 && !c.isNull(ni)) name = c.getString(ni);
                if (si >= 0 && !c.isNull(si)) size = c.getLong(si);
            }
        } catch (Exception ignored) {}
        if (mime == null || mime.isEmpty() || "application/octet-stream".equals(mime)) {
            String low = name.toLowerCase(Locale.ROOT);
            if (low.endsWith(".png")) mime = "image/png";
            else if (low.endsWith(".jpg") || low.endsWith(".jpeg")) mime = "image/jpeg";
            else if (low.endsWith(".webp")) mime = "image/webp";
            else if (low.endsWith(".pdf")) mime = "application/pdf";
            else if (low.endsWith(".md") || low.endsWith(".markdown")) mime = "text/markdown";
            else if (low.endsWith(".json") || low.endsWith(".jsonl")) mime = "application/json";
            else if (low.endsWith(".csv") || low.endsWith(".tsv")) mime = "text/csv";
            else if (low.endsWith(".html") || low.endsWith(".htm")) mime = "text/html";
            else if (low.endsWith(".xml")) mime = "application/xml";
            else if (low.endsWith(".yaml") || low.endsWith(".yml")) mime = "application/yaml";
            else if (low.endsWith(".py")) mime = "text/x-python";
            else if (low.endsWith(".js") || low.endsWith(".mjs") || low.endsWith(".cjs")) mime = "text/javascript";
            else if (low.endsWith(".ts") || low.endsWith(".tsx") || low.endsWith(".jsx")) mime = "text/typescript";
            else if (low.endsWith(".css") || low.endsWith(".scss")) mime = "text/css";
            else if (low.endsWith(".sql")) mime = "application/sql";
            else if (low.endsWith(".txt") || low.endsWith(".log") || low.endsWith(".ini") || low.endsWith(".cfg") || low.endsWith(".conf") || low.endsWith(".toml")) mime = "text/plain";
            else if (low.endsWith(".docx")) mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
            else if (low.endsWith(".xlsx")) mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            else if (low.endsWith(".pptx")) mime = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
            else if (low.endsWith(".zip")) mime = "application/zip";
            else mime = "application/octet-stream";
        }
        if (size <= 0) {
            try (android.content.res.AssetFileDescriptor afd = getContentResolver().openAssetFileDescriptor(uri, "r")) {
                if (afd != null && afd.getLength() > 0) size = afd.getLength();
            } catch (Exception ignored) {}
            if (size <= 0) {
                try (InputStream in = getContentResolver().openInputStream(uri)) {
                    if (in != null) {
                        byte[] tmp = new byte[16384];
                        long counted = 0;
                        int n;
                        while ((n = in.read(tmp)) != -1) {
                            counted += n;
                            if (counted > MAX_FILE_BYTES) break;
                        }
                        size = counted;
                    }
                } catch (Exception ignored) {}
            }
        }
        boolean isImage = mime.startsWith("image/");
        String preview = "";
        if (isImage) {
            try (InputStream in = getContentResolver().openInputStream(uri)) {
                if (in != null) {
                    BitmapFactory.Options opts = new BitmapFactory.Options();
                    opts.inSampleSize = 4;
                    Bitmap bmp = BitmapFactory.decodeStream(in, null, opts);
                    if (bmp != null) {
                        int max = 120;
                        float scale = Math.min(1f, (float) max / Math.max(bmp.getWidth(), bmp.getHeight()));
                        Bitmap thumb = Bitmap.createScaledBitmap(bmp, Math.max(1, Math.round(bmp.getWidth() * scale)), Math.max(1, Math.round(bmp.getHeight() * scale)), true);
                        ByteArrayOutputStream baos = new ByteArrayOutputStream();
                        thumb.compress(Bitmap.CompressFormat.JPEG, 70, baos);
                        preview = "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
                        if (thumb != bmp) thumb.recycle();
                        bmp.recycle();
                    }
                }
            } catch (Exception ignored) {}
        }
        String localId = "loc_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        return new PickedFile(localId, uri, name, mime, size, isImage, preview);
    }

    private boolean isNetworkAvailable() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            Network net = cm.getActiveNetwork();
            if (net == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(net);
            if (caps == null) return false;
            return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Throwable ignored) {
            return true;
        }
    }

    private void cancelHealthForHost(String hostKey) {
        if (hostKey == null || hostKey.isEmpty()) return;
        activeHealthSeq.merge(hostKey, 1, Integer::sum);
        HttpsURLConnection prev = activeHealthConns.remove(hostKey);
        if (prev != null) {
            streamIo.submit(() -> { try { prev.disconnect(); } catch (Exception ignored) {} });
        }
    }

    private static boolean isCertVerificationException(Throwable t) {
        return "certificate".equals(TlsFailure.classify(t));
    }

    private JSONObject healthProbe(String hostKey, JSONObject host, JSONObject params) {
        long t0 = android.os.SystemClock.elapsedRealtime();
        String mode = host.optString("mode", "unknown");
        if (!"easytier".equals(mode) && !"tunnel".equals(mode) && !"tailscale".equals(mode)) mode = "unknown";
        boolean netOk = isNetworkAvailable();
        if (!netOk) {
            try {
                return new JSONObject()
                    .put("ok", false)
                    .put("error", "noNetwork")
                    .put("networkAvailable", false)
                    .put("transport", mode)
                    .put("latencyMs", 0L);
            } catch (Exception ignored) { return new JSONObject(); }
        }
        int budgetMs = Math.max(1000, Math.min(params != null ? params.optInt("timeoutMs", 3000) : 3000, 6000));
        int mySeq = activeHealthSeq.merge(hostKey, 1, Integer::sum);
        HttpsURLConnection oldConn = activeHealthConns.remove(hostKey);
        if (oldConn != null) {
            streamIo.submit(() -> { try { oldConn.disconnect(); } catch (Exception ignored) {} });
        }
        int usedEtPort = 0;
        JSONObject etSnap = null;
        if (Vault.isEasyTier(host)) {
            if (!EasyTierTunnel.isAvailable()) {
                try {
                    return new JSONObject()
                        .put("ok", false)
                        .put("error", "etUnavailable")
                        .put("networkAvailable", true)
                        .put("transport", "easytier")
                        .put("latencyMs", Math.max(0L, android.os.SystemClock.elapsedRealtime() - t0));
                } catch (Exception ignored) { return new JSONObject(); }
            }
            String etId = host.optString("id", "");
            usedEtPort = EasyTierTunnel.getReadyForwardPort(host);
            if (usedEtPort <= 0) {
                // Non-destructive EasyTier cold-start: kick/join the full 20s single-flight handshake asynchronously
                // and observe progress up to budgetMs WITHOUT killing the tunnel at 3s!
                streamIo.submit(() -> {
                    try { EasyTierTunnel.ensureForwardPort(host, 20000); } catch (Exception ignored) {}
                });
                long waitEnd = android.os.SystemClock.elapsedRealtime() + budgetMs;
                while (usedEtPort <= 0 && android.os.SystemClock.elapsedRealtime() < waitEnd) {
                    if (activeHealthSeq.getOrDefault(hostKey, 0) != mySeq) {
                        try { return new JSONObject().put("ok", false).put("error", "cancelled").put("cancelled", true); } catch (Exception ignored) { return new JSONObject(); }
                    }
                    try { Thread.sleep(100); } catch (InterruptedException ie) { Thread.currentThread().interrupt(); break; }
                    usedEtPort = EasyTierTunnel.getReadyForwardPort(host);
                    etSnap = EasyTierTunnel.snapshotFor(etId);
                    if (usedEtPort <= 0 && etSnap != null && "failed".equals(etSnap.optString("phase", ""))) {
                        String reason = etSnap.optString("reason", "");
                        if ("etNoNode".equals(reason) || "etNoComputer".equals(reason) || "etUnavailable".equals(reason)) {
                            try {
                                return new JSONObject()
                                    .put("ok", false)
                                    .put("error", reason)
                                    .put("networkAvailable", true)
                                    .put("transport", "easytier")
                                    .put("etPhase", "failed")
                                    .put("connSnapshot", etSnap)
                                    .put("latencyMs", Math.max(0L, android.os.SystemClock.elapsedRealtime() - t0));
                            } catch (Exception ignored) { return new JSONObject(); }
                        }
                    }
                }
            }
            etSnap = EasyTierTunnel.snapshotFor(etId);
            if (usedEtPort <= 0) {
                String phase = etSnap != null ? etSnap.optString("phase", "connecting") : "connecting";
                String reason = etSnap != null ? etSnap.optString("reason", "") : "";
                String errCode = "etConnecting";
                if ("failed".equals(phase) && ("etNoNode".equals(reason) || "etNoComputer".equals(reason) || "etUnavailable".equals(reason))) {
                    errCode = reason;
                }
                try {
                    JSONObject out = new JSONObject()
                        .put("ok", false)
                        .put("error", errCode)
                        .put("networkAvailable", true)
                        .put("transport", "easytier")
                        .put("etPhase", phase)
                        .put("latencyMs", Math.max(0L, android.os.SystemClock.elapsedRealtime() - t0));
                    if (etSnap != null) out.put("connSnapshot", etSnap);
                    return out;
                } catch (Exception ignored) { return new JSONObject(); }
            }
        }
        if (activeHealthSeq.getOrDefault(hostKey, 0) != mySeq) {
            try { return new JSONObject().put("ok", false).put("error", "cancelled").put("cancelled", true); } catch (Exception ignored) { return new JSONObject(); }
        }
        HttpsURLConnection c = null;
        try {
            c = Vault.openConnection(host, "health", budgetMs, budgetMs, "application/json");
            activeHealthConns.put(hostKey, c);
            if (activeHealthSeq.getOrDefault(hostKey, 0) != mySeq) {
                try { c.disconnect(); } catch (Exception ignored) {}
                return new JSONObject().put("ok", false).put("error", "cancelled").put("cancelled", true);
            }
            byte[] raw = "{}".getBytes(StandardCharsets.UTF_8);
            c.setFixedLengthStreamingMode(raw.length);
            try (OutputStream out = c.getOutputStream()) { out.write(raw); }
            int code = c.getResponseCode();
            long elapsed = Math.max(0L, android.os.SystemClock.elapsedRealtime() - t0);
            if (activeHealthSeq.getOrDefault(hostKey, 0) != mySeq) {
                return new JSONObject().put("ok", false).put("error", "cancelled").put("cancelled", true);
            }
            String respText = "";
            try (InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream()) {
                if (in != null) {
                    ByteArrayOutputStream os = new ByteArrayOutputStream();
                    byte[] buf = new byte[4096];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        if (os.size() + n > 262144) break;
                        os.write(buf, 0, n);
                    }
                    respText = os.toString("UTF-8");
                }
            }
            if (code == 200) {
                JSONObject obj = respText.isEmpty() ? new JSONObject() : new JSONObject(respText);
                obj.put("ok", true);
                obj.put("httpStatus", 200);
                obj.put("networkAvailable", true);
                obj.put("latencyMs", elapsed);
                if (!obj.has("transport") || obj.optString("transport", "").isEmpty()) obj.put("transport", mode);
                if (etSnap != null) obj.put("connSnapshot", etSnap);
                return obj;
            }
            String errCode = "offline";
            if (code == 401) errCode = "unauthorized";
            else if (code == 403) errCode = "forbidden";
            else if (code == 404) errCode = "unsupported";
            else if (code == 502 || code == 503 || code == 504 || (code >= 520 && code <= 530)) errCode = "gatewayError";
            JSONObject out = new JSONObject()
                .put("ok", false)
                .put("error", errCode)
                .put("httpStatus", code)
                .put("networkAvailable", true)
                .put("transport", mode)
                .put("latencyMs", elapsed);
            if (etSnap != null) out.put("connSnapshot", etSnap);
            return out;
        } catch (SSLException e) {
            if (activeHealthSeq.getOrDefault(hostKey, 0) != mySeq) {
                try { return new JSONObject().put("ok", false).put("error", "cancelled").put("cancelled", true); } catch (Exception ignored) { return new JSONObject(); }
            }
            if (isCertVerificationException(e)) {
                try {
                    return new JSONObject().put("ok", false).put("error", "certificate").put("networkAvailable", true).put("transport", mode)
                        .put("latencyMs", Math.max(0L, android.os.SystemClock.elapsedRealtime() - t0));
                } catch (Exception ignored) { return new JSONObject(); }
            }
            if (Vault.isEasyTier(host) && usedEtPort > 0) {
                EasyTierTunnel.invalidateHostIfPort(host.optString("id", ""), usedEtPort);
            }
            try {
                return new JSONObject().put("ok", false).put("error", TlsFailure.classify(e)).put("networkAvailable", isNetworkAvailable()).put("transport", mode)
                    .put("latencyMs", Math.max(0L, android.os.SystemClock.elapsedRealtime() - t0));
            } catch (Exception ignored) { return new JSONObject(); }
        } catch (UnknownHostException e) {
            if (activeHealthSeq.getOrDefault(hostKey, 0) != mySeq) {
                try { return new JSONObject().put("ok", false).put("error", "cancelled").put("cancelled", true); } catch (Exception ignored) { return new JSONObject(); }
            }
            try {
                return new JSONObject().put("ok", false).put("error", "dns").put("networkAvailable", true).put("transport", mode)
                    .put("latencyMs", Math.max(0L, android.os.SystemClock.elapsedRealtime() - t0));
            } catch (Exception ignored) { return new JSONObject(); }
        } catch (SocketTimeoutException e) {
            if (activeHealthSeq.getOrDefault(hostKey, 0) != mySeq) {
                try { return new JSONObject().put("ok", false).put("error", "cancelled").put("cancelled", true); } catch (Exception ignored) { return new JSONObject(); }
            }
            try {
                return new JSONObject().put("ok", false).put("error", "timeout").put("networkAvailable", true).put("transport", mode)
                    .put("latencyMs", Math.max(0L, android.os.SystemClock.elapsedRealtime() - t0));
            } catch (Exception ignored) { return new JSONObject(); }
        } catch (Exception e) {
            if (activeHealthSeq.getOrDefault(hostKey, 0) != mySeq) {
                try { return new JSONObject().put("ok", false).put("error", "cancelled").put("cancelled", true); } catch (Exception ignored) { return new JSONObject(); }
            }
            String failure = TlsFailure.classify(e);
            if (failure != null) {
                try {
                    return new JSONObject().put("ok", false).put("error", failure).put("transport", mode)
                        .put("networkAvailable", isNetworkAvailable())
                        .put("latencyMs", Math.max(0L, android.os.SystemClock.elapsedRealtime() - t0));
                } catch (Exception ignored) { return new JSONObject(); }
            }
            if (Vault.isEasyTier(host) && usedEtPort > 0) {
                EasyTierTunnel.invalidateHostIfPort(host.optString("id", ""), usedEtPort);
            }
            String msg = e.getMessage() != null ? e.getMessage() : "";
            String errCode = "offline";
            if (msg.contains("et_no_node")) errCode = "etNoNode";
            else if (msg.contains("et_no_computer")) errCode = "etNoComputer";
            else if (msg.contains("easytier_unavailable")) errCode = "etUnavailable";
            try {
                return new JSONObject().put("ok", false).put("error", errCode).put("networkAvailable", isNetworkAvailable()).put("transport", mode)
                    .put("latencyMs", Math.max(0L, android.os.SystemClock.elapsedRealtime() - t0));
            } catch (Exception ignored) { return new JSONObject(); }
        } finally {
            if (c != null) {
                activeHealthConns.remove(hostKey, c);
                try { c.disconnect(); } catch (Exception ignored) {}
            }
        }
    }

    private synchronized JSONObject devices() throws Exception {
        JSONArray list = new JSONArray();
        Iterator<String> iter = hosts.keys();
        while (iter.hasNext()) {
            String k = iter.next();
            JSONObject o = hosts.getJSONObject(k);
            String mode = o.optString("mode", "tailscale");
            String addr = "tunnel".equals(mode)
                ? o.optString("domain", k)
                : ("easytier".equals(mode) ? ("P2P · " + o.optString("id", k)) : o.optString("ip", k));
            JSONObject item = new JSONObject()
                .put("host", k)
                .put("name", o.getString("name"))
                .put("ip", addr)
                .put("mode", mode)
                .put("pairId", hostPairFingerprint(o));
            if ("easytier".equals(mode)) {
                String etId = o.optString("id", "");
                item.put("etState", EasyTierTunnel.statusFor(etId));
                item.put("connSnapshot", EasyTierTunnel.snapshotFor(etId));
            } else {
                item.put("connSnapshot", new JSONObject()
                    .put("route", mode)
                    .put("attempt", 0L)
                    .put("phase", "idle")
                    .put("observedAt", System.currentTimeMillis())
                    .put("reason", ""));
            }
            list.put(item);
        }
        return new JSONObject().put("devices", list).put("networkAvailable", isNetworkAvailable());
    }

    private JSONObject watchInfo() throws Exception {
        boolean granted = TaskSyncService.hasNotificationPermission(this);
        boolean batteryUnrestricted = true;
        try {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null) batteryUnrestricted = pm.isIgnoringBatteryOptimizations(getPackageName());
        } catch (Exception ignored) {}
        return new JSONObject()
            .put("watching", TaskSyncService.isWatching())
            .put("stopReason", TaskSyncService.getStopReason())
            .put("notifGranted", granted)
            .put("batteryUnrestricted", batteryUnrestricted)
            .put("sdkInt", Build.VERSION.SDK_INT);
    }

    private JSONObject appInfo() throws Exception {
        PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
        int code = Build.VERSION.SDK_INT >= 28 ? (int) pi.getLongVersionCode() : pi.versionCode;
        boolean canInstall = Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls();
        File cached = new File(getCacheDir(), "update.apk");
        return new JSONObject()
            .put("versionName", pi.versionName)
            .put("versionCode", code)
            .put("canInstall", canInstall)
            .put("hasCachedApk", cached.isFile())
            .put("notifGranted", TaskSyncService.hasNotificationPermission(this))
            .put("watching", TaskSyncService.isWatching());
    }

    private void applySystemBarTheme(boolean dark) {
        runOnUiThread(() -> {
            Window win = getWindow();
            int bg = dark ? Color.rgb(36, 36, 36) : Color.rgb(245, 245, 245);
            int nav = dark ? Color.rgb(36, 36, 36) : Color.rgb(245, 245, 245);
            win.setStatusBarColor(bg);
            win.setNavigationBarColor(nav);
            if (rootView != null) rootView.setBackgroundColor(bg);
            int flags = dark ? 0 : (View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
            win.getDecorView().setSystemUiVisibility(flags);
        });
    }

    // R3 + N4: Multi-device persisted pending submission queue (keyed by host|clientRequestId, NO prompt text stored!)
    private synchronized JSONObject readPendingQueue() {
        String raw = getSharedPreferences("pending_ops", 0).getString("queue", "{}");
        try {
            JSONObject q = new JSONObject(raw);
            long cutoff = System.currentTimeMillis() - 24L * 3600L * 1000L;
            List<String> drop = new ArrayList<>();
            boolean mutated = false;
            Iterator<String> it = q.keys();
            while (it.hasNext()) {
                String k = it.next();
                JSONObject v = q.optJSONObject(k);
                if (v == null || v.optLong("at", 0) < cutoff) {
                    drop.add(k);
                } else if (v.has("title")) {
                    v.remove("title");
                    mutated = true;
                }
            }
            for (String k : drop) { q.remove(k); mutated = true; }
            if (mutated) {
                getSharedPreferences("pending_ops", 0).edit().putString("queue", q.toString()).commit();
            }
            return q;
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private synchronized void putPendingOp(String host, String cid, JSONObject meta) {
        try {
            JSONObject q = readPendingQueue();
            q.put(host + "|" + cid, meta);
            while (q.length() > 40) {
                String oldestKey = null;
                long oldestAt = Long.MAX_VALUE;
                Iterator<String> it = q.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    long at = q.optJSONObject(k) != null ? q.optJSONObject(k).optLong("at", 0) : 0;
                    if (at < oldestAt) { oldestAt = at; oldestKey = k; }
                }
                if (oldestKey == null) break;
                q.remove(oldestKey);
            }
            getSharedPreferences("pending_ops", 0).edit().putString("queue", q.toString()).commit();
        } catch (Exception ignored) {}
    }

    private synchronized void removePendingOp(String host, String cid) {
        try {
            JSONObject q = readPendingQueue();
            if (q.remove(host + "|" + cid) != null) {
                getSharedPreferences("pending_ops", 0).edit().putString("queue", q.toString()).commit();
            }
        } catch (Exception ignored) {}
    }

    private synchronized void clearPendingOpsForHost(String host) {
        if (host == null || host.isEmpty()) return;
        try {
            JSONObject q = readPendingQueue();
            String prefix = host + "|";
            List<String> rm = new ArrayList<>();
            Iterator<String> it = q.keys();
            while (it.hasNext()) {
                String k = it.next();
                if (k.startsWith(prefix)) rm.add(k);
            }
            if (!rm.isEmpty()) {
                for (String k : rm) q.remove(k);
                getSharedPreferences("pending_ops", 0).edit().putString("queue", q.toString()).commit();
            }
        } catch (Exception ignored) {}
    }

    JSONObject run(String op, JSONObject params) throws Exception {
        if (op.equals("devices")) return devices();
        if (op.equals("connStatus")) return devices();
        if (op.equals("cancelHealth")) {
            cancelHealthForHost(params.optString("host", ""));
            return new JSONObject().put("ok", true);
        }
        if (op.equals("appInfo")) return appInfo();
        if (op.equals("watchState")) return watchInfo();
        if (op.equals("getPendingOps")) {
            JSONObject q = readPendingQueue();
            JSONArray items = new JSONArray();
            Iterator<String> it = q.keys();
            while (it.hasNext()) {
                JSONObject v = q.optJSONObject(it.next());
                if (v != null) items.put(v);
            }
            return new JSONObject().put("items", items);
        }
        if (op.equals("clearPendingOp")) {
            removePendingOp(params.optString("host", ""), params.optString("clientRequestId", ""));
            return new JSONObject().put("ok", true);
        }
        if (op.equals("getPrefs")) {
            String raw = getSharedPreferences("ui_prefs", 0).getString("json", "{}");
            try { return new JSONObject(raw); } catch (Exception e) { return new JSONObject(); }
        }
        if (op.equals("setPrefs")) {
            return Vault.applyPrefsSerialized(this, params);
        }
        if (op.equals("getUploads")) {
            JSONArray items = new JSONArray();
            synchronized (uploadLock) {
                for (JSONObject r : uploadRecords.values()) {
                    if (!"removed".equals(r.optString("status"))) {
                        try {
                            JSONObject copy = new JSONObject(r.toString());
                            copy.put("inFlight", activeUploadThreads.contains(r.optString("attId", "")));
                            items.put(copy);
                        } catch (Exception ignored) {
                            items.put(r);
                        }
                    }
                }
            }
            return new JSONObject().put("items", items);
        }
        if (op.equals("loadEncryptedDrafts")) {
            return Vault.loadEncryptedDraftsDetailed(this);
        }
        if (op.equals("saveEncryptedDrafts")) {
            long ver = params.optLong("writeVersion", params.optLong("version", 0L));
            return Vault.saveEncryptedDraftsDetailed(this, params, ver);
        }
        if (op.equals("hasLocalFile")) {
            String lid = params.optString("localId", "");
            PickedFile pf = pickedFiles.get(lid);
            boolean ok = false;
            if (pf != null) {
                try (InputStream in = getContentResolver().openInputStream(pf.uri)) { ok = (in != null); } catch (Exception ignored) {}
            }
            return new JSONObject().put("ok", ok).put("exists", ok);
        }
        if (op.equals("clearEncryptedDrafts")) {
            return Vault.clearEncryptedDraftsIfDisabled(this, params.optLong("writeGen", 0L));
        }
        if (op.equals("setTheme")) {
            applySystemBarTheme("dark".equals(params.optString("mode")));
            return new JSONObject().put("ok", true);
        }
        if (op.equals("setActiveChat")) {
            String hKey = params.optString("host", "");
            String tid = params.optString("threadId", "");
            String knd = params.optString("kind", "");
            TaskSyncService.setActiveChat(hKey, tid);
            if (!hKey.isEmpty() && !tid.isEmpty()) {
                saveLastShortcutRef(hKey, tid, knd);
            }
            return new JSONObject().put("ok", true);
        }
        if (op.equals("setCollabWatch")) {
            String hostKey = params.optString("host", "");
            String ref = params.optString("ref", "");
            boolean watched = params.optBoolean("watched", false);
            TaskSyncService.setWatchedCollab(hostKey, ref, watched);
            return new JSONObject().put("ok", true).put("watchedCount", TaskSyncService.getWatchedCollabCount());
        }
        if (op.equals("syncWatchedCollabs")) {
            TaskSyncService.replaceWatchedCollabs(params.optJSONArray("items"));
            return new JSONObject().put("ok", true).put("watchedCount", TaskSyncService.getWatchedCollabCount());
        }
        if (op.equals("startWatch")) {
            boolean ok = TaskSyncService.startWatch(this);
            if (!ok) {
                return watchInfo().put("ok", false).put("watching", false).put("error", "watchStartFailed");
            }
            for (int i = 0; i < 24 && !TaskSyncService.isWatching(); i++) {
                try { Thread.sleep(50); } catch (InterruptedException ignored) { break; }
            }
            boolean liveWatch = TaskSyncService.isWatching();
            JSONObject out = watchInfo().put("ok", liveWatch);
            if (!liveWatch) out.put("error", "watchStartFailed");
            return out;
        }
        if (op.equals("stopWatch")) {
            TaskSyncService.stopWatch(this, "user");
            return watchInfo().put("watching", false);
        }
        if (op.equals("openNotifSettings")) {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    i.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(i);
                } catch (Exception ignored) {}
            });
            return new JSONObject().put("ok", true);
        }
        if (op.equals("openBatterySettings")) {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(i);
                } catch (Exception ignored) {}
            });
            return new JSONObject().put("ok", true);
        }
        if (op.equals("clearPicked")) {
            String lid = params.optString("localId", "");
            if (lid.isEmpty()) pickedFiles.clear();
            else pickedFiles.remove(lid);
            return new JSONObject().put("ok", true);
        }
        if (op.equals("installCached")) {
            File cached = new File(getCacheDir(), "update.apk");
            if (!cached.isFile()) return new JSONObject().put("error", "missing");
            launchInstaller();
            return new JSONObject().put("ok", true);
        }
        if (op.equals("pair")) {
            String val = params.getString("value").trim();
            if (val.startsWith("AH3-")) {
                JSONObject parsed = EasyTierTunnel.parseAh3Code(val);
                if (parsed == null) return new JSONObject().put("error", "invalidPair");
                String etId = parsed.getString("id");
                String hostKey = "et:" + etId;
                JSONObject h = new JSONObject()
                    .put("mode", "easytier")
                    .put("id", etId)
                    .put("net", parsed.getString("net"))
                    .put("key", parsed.getString("key"))
                    .put("port", parsed.getInt("port"))
                    .put("pin", parsed.getString("fp"))
                    .put("nodes", parsed.getJSONArray("nodes"));
                boolean pairedOk = false;
                try {
                    JSONObject r = request(h, "pair", new JSONObject().put("secret", parsed.getString("sec")));
                    if (r.has("error")) return new JSONObject().put("error", r.optString("error", "invalidPair"));
                    h.put("access", r.getString("access")).put("name", r.getString("name"));
                    synchronized (this) { saveHosts(new JSONObject(hosts.toString()).put(hostKey, h)); }
                    pairedOk = true;
                    return devices();
                } finally {
                    if (!pairedOk) {
                        boolean alreadyPaired;
                        synchronized (this) { alreadyPaired = hosts != null && hosts.has(hostKey); }
                        if (!alreadyPaired) EasyTierTunnel.remove(etId);
                    }
                }
            }
            if (val.startsWith("AH2-")) {
                int last = val.lastIndexOf('-');
                if (last <= 4) return new JSONObject().put("error", "invalidPair");
                String domain = val.substring(4, last).toLowerCase(Locale.ROOT);
                String secret = val.substring(last + 1);
                if (!domain.matches("^[a-z0-9](?:[a-z0-9.-]{1,120})[a-z0-9]$") || !domain.contains(".") || !secret.matches("[a-f0-9]{64}"))
                    return new JSONObject().put("error", "invalidPair");
                JSONObject h = new JSONObject().put("mode", "tunnel").put("domain", domain);
                JSONObject r = request(h, "pair", new JSONObject().put("secret", secret));
                if (r.has("error")) return new JSONObject().put("error", r.optString("error", "invalidPair"));
                h.put("access", r.getString("access")).put("name", r.getString("name"));
                synchronized (this) { saveHosts(new JSONObject(hosts.toString()).put("cf:" + domain, h)); }
                return devices();
            }
            String[] a = val.split("-");
            if (a.length != 4 || !a[0].equals("AH1") || !a[1].matches("100\\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\\.[0-9]{1,3}\\.[0-9]{1,3}") || !a[2].matches("[a-f0-9]{64}") || !a[3].matches("[a-f0-9]{64}"))
                return new JSONObject().put("error", "invalidPair");
            for (String x : a[1].split("\\.")) if (Integer.parseInt(x) > 255) return new JSONObject().put("error", "invalidPair");
            JSONObject h = new JSONObject().put("mode", "tailscale").put("ip", a[1]).put("pin", a[2]);
            JSONObject r = request(h, "pair", new JSONObject().put("secret", a[3]));
            if (r.has("error")) return new JSONObject().put("error", r.optString("error", "invalidPair"));
            h.put("access", r.getString("access")).put("name", r.getString("name"));
            synchronized (this) { saveHosts(new JSONObject(hosts.toString()).put(a[1], h)); }
            return devices();
        }
        String id = params.getString("host");
        JSONObject h;
        synchronized (this) { h = hosts.getJSONObject(id); }
        if (op.equals("health")) {
            return healthProbe(id, h, params);
        }
        if (op.equals("confirmCertVerified")) {
            String pair = hostPairFingerprint(h);
            String expectedPair = params.optString("pairId", "");
            if (pair.isEmpty() || (!expectedPair.isEmpty() && !pair.equals(expectedPair))) {
                return new JSONObject().put("ok", false).put("error", "pair_changed")
                    .put("nativeNetEpoch", CertVerifyGate.currentEpoch());
            }
            if (!params.has("nativeNetEpoch") || params.isNull("nativeNetEpoch")) {
                return new JSONObject().put("ok", false).put("error", "missing_epoch")
                    .put("nativeNetEpoch", CertVerifyGate.currentEpoch());
            }
            long expectedEpoch = params.optLong("nativeNetEpoch", -1L);
            CertVerifyGate.ConfirmResult cr = CertVerifyGate.confirm(id, pair, expectedEpoch);
            return new JSONObject()
                .put("ok", cr.epochMatched)
                .put("error", cr.epochMatched ? "" : "network_changed")
                .put("wokeWatch", cr.wokeWaiter)
                .put("nativeNetEpoch", cr.currentEpoch);
        }
        if (op.equals("downloadUpdate")) {
            return downloadAndInstall(h, params.optString("sha256", ""));
        }
        if (op.equals("uploadAttachment")) {
            return uploadAttachment(id, h, params);
        }
        if (op.equals("uploadStatus")) {
            String uid = params.optString("uploadId", "");
            String aid = params.optString("attId", "");
            int attempt = params.optInt("attempt", 0);
            if (!aid.isEmpty()) {
                int effAtt = Math.max(1, attempt);
                int startRem = 0;
                long startGen = 0L;
                boolean trackedRecovery = false;
                synchronized (uploadLock) {
                    if (isUploadCancelledOrSupersededLocked(aid, attempt)) {
                        return new JSONObject().put("ok", false).put("error", "aborted").put("attId", aid).put("attempt", attempt);
                    }
                    JSONObject cur = uploadRecords.get(aid);
                    if (cur != null && !"submission".equals(cur.optString("ownerType", "draft"))) {
                        cur.put("recoveryActive", 1);
                        activeUploadAttempts.putIfAbsent(aid, Math.max(1, cur.optInt("attempt", effAtt)));
                        trackedRecovery = true;
                        startRem = countActiveUploadsLocked();
                        startGen = UploadService.nextNotificationGen();
                    }
                }
                if (trackedRecovery) UploadService.syncActiveCount(appCtx != null ? appCtx : this, startRem, startGen);
                try {
                    JSONObject stRes = requestOnceTracked(aid, effAtt, h, "uploads/status", new JSONObject().put("uploadId", uid));
                    if ("aborted".equals(stRes.optString("error", "")) || isUploadCancelledOrSuperseded(aid, attempt)) {
                        return new JSONObject().put("ok", false).put("error", "aborted").put("attId", aid).put("attempt", attempt);
                    }
                    return stRes;
                } finally {
                    if (trackedRecovery) {
                        int endRem;
                        long endGen;
                        synchronized (uploadLock) {
                            JSONObject cur = uploadRecords.get(aid);
                            if (cur != null) cur.put("recoveryActive", 0);
                            endRem = countActiveUploadsLocked();
                            endGen = UploadService.nextNotificationGen();
                        }
                        UploadService.syncActiveCount(appCtx != null ? appCtx : this, endRem, endGen);
                    }
                }
            }
            return request(h, "uploads/status", new JSONObject().put("uploadId", uid));
        }
        if (op.equals("uploadFinish")) {
            String uid = params.optString("uploadId", "");
            String aid = params.optString("attId", "");
            int attempt = params.optInt("attempt", 0);
            if (!aid.isEmpty()) {
                int effAtt = Math.max(1, attempt);
                int startRem = 0;
                long startGen = 0L;
                boolean trackedRecovery = false;
                // 710-U1: Recovery /uploads/finish registers active recovery & passes through unified verifyAndCommitUploadReady!
                synchronized (uploadLock) {
                    if (isUploadCancelledOrSupersededLocked(aid, attempt)) {
                        return new JSONObject().put("ok", false).put("error", "aborted").put("attId", aid).put("attempt", attempt);
                    }
                    JSONObject cur = uploadRecords.get(aid);
                    if (cur != null && !"submission".equals(cur.optString("ownerType", "draft"))) {
                        cur.put("recoveryActive", 1);
                        if (!activeUploadAttempts.containsKey(aid) && cur.optInt("attempt", 0) > 0) {
                            activeUploadAttempts.put(aid, cur.optInt("attempt", effAtt));
                        }
                        trackedRecovery = true;
                        startRem = countActiveUploadsLocked();
                        startGen = UploadService.nextNotificationGen();
                    }
                }
                if (trackedRecovery && appCtx != null) UploadService.syncActiveCount(appCtx, startRem, startGen);
                try {
                    JSONObject fin;
                    try {
                        fin = requestOnceTracked(aid, effAtt, h, "uploads/finish", new JSONObject().put("uploadId", uid));
                    } catch (SocketTimeoutException e) {
                        if (isUploadCancelledOrSuperseded(aid, attempt)) return new JSONObject().put("ok", false).put("error", "aborted").put("attId", aid).put("attempt", attempt);
                        return new JSONObject().put("ok", false).put("error", "timeout").put("attId", aid).put("attempt", attempt);
                    } catch (Exception e) {
                        if (isUploadCancelledOrSuperseded(aid, attempt)) return new JSONObject().put("ok", false).put("error", "aborted").put("attId", aid).put("attempt", attempt);
                        return new JSONObject().put("ok", false).put("error", "offline").put("attId", aid).put("attempt", attempt);
                    }
                    if (fin != null && "aborted".equals(fin.optString("error", "")) || isUploadCancelledOrSuperseded(aid, attempt)) {
                        try { requestOnce(h, "uploads/cancel", new JSONObject().put("uploadId", uid)); } catch (Exception ignored) {}
                        return new JSONObject().put("ok", false).put("error", "aborted").put("attId", aid).put("attempt", attempt);
                    }
                    JSONObject verRes = verifyAndCommitUploadReady(aid, attempt, uid, 0L, "", fin, false);
                    if (verRes.optInt("aborted", 0) == 1) {
                        try { requestOnce(h, "uploads/cancel", new JSONObject().put("uploadId", uid)); } catch (Exception ignored) {}
                        return new JSONObject().put("ok", false).put("error", "aborted").put("attId", aid).put("attempt", attempt);
                    }
                    return verRes;
                } finally {
                    if (trackedRecovery) {
                        int endRem;
                        long endGen;
                        synchronized (uploadLock) {
                            JSONObject cur = uploadRecords.get(aid);
                            if (cur != null) cur.put("recoveryActive", 0);
                            endRem = countActiveUploadsLocked();
                            endGen = UploadService.nextNotificationGen();
                        }
                        if (appCtx != null) UploadService.syncActiveCount(appCtx, endRem, endGen);
                    }
                }
            }
            return request(h, "uploads/finish", new JSONObject().put("uploadId", uid));
        }
        if (op.equals("cancelUpload")) {
            String aid = params.optString("attId", "");
            String uid = params.optString("uploadId", "");
            List<Closeable> streamsToClose = new ArrayList<>();
            List<HttpsURLConnection> connsToClose = new ArrayList<>();
            int remaining = 0;
            long cancelGen = 0L;
            if (!aid.isEmpty()) {
                synchronized (uploadLock) {
                    JSONObject cur = uploadRecords.remove(aid);
                    if (cur != null && uid.isEmpty()) uid = cur.optString("uploadId", "");
                    activeUploadAttempts.put(aid, activeUploadAttempts.getOrDefault(aid, 0) + 1);
                    collectTrackedForAttLocked(aid, streamsToClose, connsToClose);
                    persistUploadRecords();
                    remaining = countActiveUploadsLocked();
                    cancelGen = UploadService.nextNotificationGen();
                }
                for (Closeable s : streamsToClose) { try { s.close(); } catch (Exception ignored) {} }
                for (HttpsURLConnection c : connsToClose) { try { c.disconnect(); } catch (Exception ignored) {} }
                UploadService.syncActiveCount(appCtx != null ? appCtx : this, remaining, cancelGen);
            }
            if (uid.isEmpty()) return new JSONObject().put("ok", true);
            return request(h, "uploads/cancel", new JSONObject().put("uploadId", uid));
        }
        if (op.equals("forget")) {
            cancelHealthForHost(id);
            boolean remote = false;
            try { remote = request(h, op, new JSONObject()).optBoolean("ok"); } catch (Exception ignored) {}
            ArtifactDownloader.clearForHost(this, id);
            TaskSyncService.clearWatchedCollabForHost(id);
            List<Closeable> streamsToClose = new ArrayList<>();
            List<HttpsURLConnection> connsToClose = new ArrayList<>();
            int remaining = 0;
            long notifGen = 0L;
            synchronized (uploadLock) {
                for (String aid : new ArrayList<>(uploadRecords.keySet())) {
                    JSONObject rec = uploadRecords.get(aid);
                    if (rec != null && id.equals(rec.optString("host"))) {
                        uploadRecords.remove(aid);
                        activeUploadAttempts.put(aid, activeUploadAttempts.getOrDefault(aid, 0) + 1);
                        collectTrackedForAttLocked(aid, streamsToClose, connsToClose);
                    }
                }
                persistUploadRecords();
                remaining = countActiveUploadsLocked();
                notifGen = UploadService.nextNotificationGen();
            }
            for (Closeable s : streamsToClose) { try { s.close(); } catch (Exception ignored) {} }
            for (HttpsURLConnection c : connsToClose) { try { c.disconnect(); } catch (Exception ignored) {} }
            UploadService.syncActiveCount(appCtx != null ? appCtx : this, remaining, notifGen);
            synchronized (this) { JSONObject copy = new JSONObject(hosts.toString()); copy.remove(id); saveHosts(copy); }
            // Tear down EasyTier instance AFTER saveHosts stops TaskSyncService worker so it cannot respawn!
            if ("easytier".equals(h.optString("mode", ""))) {
                EasyTierTunnel.remove(h.optString("id", ""));
            }
            return devices().put("remote", remote);
        }
        if (op.equals("downloadArtifact")) {
            String aid = params.optString("artifactId", "");
            int ver = params.optInt("version", 1);
            String sha = params.optString("sha256", "");
            long sz = params.optLong("size", 0L);
            String tid = params.optString("taskId", "");
            String cid = params.optString("collabId", "");
            return ArtifactDownloader.download(this, id, h, aid, ver, sha, sz, tid, cid, pct -> {
                try {
                    String payload = new JSONObject().put("artifactId", aid).put("pct", pct).toString();
                    event("artifactProgress", JSONObject.quote(payload));
                } catch (Exception ignored) {}
            });
        }
        String api = op;
        if (op.equals("tasksSnapshot")) api = "tasks/snapshot";
        else if (op.equals("tasksLookup")) api = "tasks/lookup";
        else if (op.equals("resolveInteraction")) api = "interactions/resolve";
        else if (op.equals("collabList")) api = "collab/list";
        else if (op.equals("collabDetail")) api = "collab/detail";
        else if (op.equals("artifactsList")) api = "artifacts/list";
        else if (op.equals("artifactPreview")) api = "artifacts/preview";
        else if (op.equals("diagnostics")) api = "diagnostics";
        else if (op.equals("abortStatus")) api = "abort/status";
        else if (op.equals("filesRoots")) api = "files/roots";
        else if (op.equals("filesList")) api = "files/list";
        else if (op.equals("filesRead")) api = "files/read";
        else if (op.equals("filesStat")) api = "files/stat";
        else if (op.equals("filesPreview")) api = "files/preview";
        else if (op.equals("filesSaveUpload")) api = "files/save-upload";
        else if (op.equals("filesGitSummary")) api = "files/git/summary";
        else if (op.equals("filesGitDiff")) api = "files/git/diff";
        else if (op.equals("searchMessages")) api = "search/messages";
        else if (op.equals("historyContext")) api = "history/context";
        else if (op.equals("queueEnqueue")) api = "queue/enqueue";
        else if (op.equals("queueStatus")) api = "queue/status";
        else if (op.equals("queueCancel")) api = "queue/cancel";
        else if (op.equals("steerTurn")) api = "steer";
        else if (!Arrays.asList("list", "history", "send", "options", "create", "version", "abort", "quota", "stats", "branch", "compact").contains(op)) {
            throw new JSONException("operation");
        }
        if (op.equals("send") || op.equals("create")) {
            // S2 (0.7.11): Mark submitted attachments as ownerType="submission" in native uploadRecords so draft notification cancel ignores them!
            JSONArray subAtts = params.optJSONArray("attachments");
            if (subAtts != null && subAtts.length() > 0) {
                Set<String> subUids = new HashSet<>();
                for (int i = 0; i < subAtts.length(); i++) {
                    String u = subAtts.optString(i, "");
                    if (!u.isEmpty()) subUids.add(u);
                }
                if (!subUids.isEmpty()) {
                    synchronized (uploadLock) {
                        boolean changed = false;
                        for (JSONObject rec : uploadRecords.values()) {
                            if (rec != null && subUids.contains(rec.optString("uploadId", ""))) {
                                try { rec.put("ownerType", "submission").put("recoveryActive", 0); changed = true; } catch (Exception ignored) {}
                            }
                        }
                        if (changed) persistUploadRecords();
                    }
                }
            }
            // R1 + R3: Always use standard UUID v4 compatible with BOTH 0.5.1 `request` and 0.6.x `clientRequestId`!
            String cid = params.optString("clientRequestId", "");
            if (!cid.matches("^[a-f0-9-]{32,40}$")) cid = UUID.randomUUID().toString();
            params.put("clientRequestId", cid);
            params.put("request", cid);
            // N4: Store ONLY minimal routing & idempotency metadata — NEVER persist user prompt text on disk!
            putPendingOp(id, cid, new JSONObject()
                .put("host", id)
                .put("pairId", hostPairFingerprint(h))
                .put("clientRequestId", cid)
                .put("op", op)
                .put("kind", params.optString("kind", ""))
                .put("threadId", params.optString("id", ""))
                .put("at", System.currentTimeMillis()));
            JSONObject resp = request(h, api, params);
            // Clear pending queue entry on confirmed ok OR deterministic non-uncertain rejection
            String err = resp.optString("error", "");
            if (resp.optBoolean("ok", false) || (!err.isEmpty() && !"uncertain".equals(err) && !"timeout".equals(err) && !"offline".equals(err))) {
                removePendingOp(id, cid);
            }
            return resp;
        }
        if (op.equals("list")) {
            long startNetEpoch = CertVerifyGate.currentEpoch();
            JSONObject result = request(h, api, params);
            long endNetEpoch = CertVerifyGate.currentEpoch();
            result.put("nativeNetEpoch", startNetEpoch);
            result.put("nativeNetSwitched", startNetEpoch != endNetEpoch);
            return result;
        }
        return request(h, api, params);
    }

    void event(String fn, String json) {
        runOnUiThread(() -> {
            if (!isDestroyed() && web != null) {
                web.evaluateJavascript("window." + fn + "&&window." + fn + "(" + json + ")", null);
            }
        });
    }

    class Bridge {
        @JavascriptInterface
        public void invoke(int id, String cmd, String input) {
            if (cmd.equals("scan")) { runOnUiThread(() -> scan()); return; }
            if (cmd.equals("requestNotifPermission")) {
                runOnUiThread(() -> requestNotifPerm(id));
                return;
            }
            if (cmd.equals("pickImages")) {
                runOnUiThread(() -> launchImagePicker(id));
                return;
            }
            if (cmd.equals("pickFiles")) {
                runOnUiThread(() -> launchFilePicker(id));
                return;
            }
            if (cmd.equals("saveArtifact")) {
                runOnUiThread(() -> launchSaveArtifact(id, input));
                return;
            }
            if (cmd.equals("copy")) {
                runOnUiThread(() -> {
                    try {
                        String text = new JSONObject(input).optString("text", "");
                        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                        if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("AgentHub", text));
                        event("reply", id + ",{\"ok\":true}");
                    } catch (Exception e) {
                        event("reply", id + ",{\"ok\":false}");
                    }
                });
                return;
            }
            if (cmd.equals("stream") || cmd.equals("taskStream")) {
                final String ep = cmd.equals("stream") ? "stream" : "tasks/events";
                streamIo.submit(() -> {
                    try { runStream(id, ep, new JSONObject(input)); }
                    catch (Exception e) { event("streamDone", id + ",\"offline\""); }
                });
                return;
            }
            if (cmd.equals("stopStream")) {
                try {
                    int target = new JSONObject(input).optInt("streamId", 0);
                    HttpsURLConnection c = streams.remove(target);
                    if (c != null) streamIo.submit(() -> { try { c.disconnect(); } catch (Exception ignored) {} });
                } catch (Exception ignored) {}
                return;
            }
            if (cmd.equals("cancelHealth")) {
                streamIo.submit(() -> {
                    String reply;
                    try { reply = run(cmd, new JSONObject(input)).toString(); }
                    catch (Exception e) { reply = "{\"ok\":false}"; }
                    event("reply", id + "," + JSONObject.quote(reply));
                });
                return;
            }
            if (cmd.equals("health")) {
                streamIo.submit(() -> {
                    String reply;
                    try { reply = run(cmd, new JSONObject(input)).toString(); }
                    catch (Exception e) { reply = "{\"ok\":false,\"error\":\"offline\"}"; }
                    event("reply", id + "," + JSONObject.quote(reply));
                });
                return;
            }
            io.submit(() -> {
                String reply;
                try { reply = run(cmd, new JSONObject(input)).toString(); }
                catch (SocketTimeoutException e) { reply = (cmd.equals("send") || cmd.equals("create")) ? "{\"error\":\"uncertain\"}" : "{\"error\":\"timeout\"}"; }
                catch (UnknownHostException e) { reply = "{\"error\":\"dns\"}"; }
                catch (IOException e) {
                    String m = e.getMessage() != null ? e.getMessage() : "";
                    String failure = TlsFailure.classify(e);
                    if (failure != null) reply = "{\"error\":" + JSONObject.quote(TlsFailure.requestError(cmd, failure)) + "}";
                    else if (m.contains("et_no_node")) reply = "{\"error\":\"etNoNode\"}";
                    else if (m.contains("et_no_computer")) reply = "{\"error\":\"etNoComputer\"}";
                    else if (m.contains("easytier_unavailable")) reply = "{\"error\":\"etUnavailable\"}";
                    else reply = (cmd.equals("send") || cmd.equals("create")) ? "{\"error\":\"uncertain\"}" : "{\"error\":\"offline\"}";
                }
                catch (Exception e) { reply = (cmd.equals("send") || cmd.equals("create")) ? "{\"error\":\"uncertain\"}" : "{\"error\":\"offline\"}"; }
                event("reply", id + "," + JSONObject.quote(reply));
            });
        }
    }

    private volatile int pendingNotifCallbackId = 0;
    void requestNotifPerm(int callbackId) {
        if (Build.VERSION.SDK_INT < 33 || TaskSyncService.hasNotificationPermission(this)) {
            event("reply", callbackId + ",{\"granted\":true}");
            return;
        }
        pendingNotifCallbackId = callbackId;
        requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
    }

    void launchImagePicker(int callbackId) {
        pendingPickCallbackId = callbackId;
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= 33) {
                intent = new Intent(MediaStore.ACTION_PICK_IMAGES);
                intent.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, 5);
                intent.setType("image/*");
            } else {
                intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("image/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }
            startActivityForResult(intent, REQ_PICK_IMAGES);
        } catch (Exception e) {
            pendingPickCallbackId = 0;
            event("reply", callbackId + ",{\"files\":[],\"error\":\"unavailable\"}");
        }
    }

    void launchFilePicker(int callbackId) {
        pendingPickCallbackId = callbackId;
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            startActivityForResult(intent, REQ_PICK_FILES);
        } catch (Exception e) {
            pendingPickCallbackId = 0;
            event("reply", callbackId + ",{\"files\":[],\"error\":\"unavailable\"}");
        }
    }

    private volatile int pendingSaveCallbackId = 0;
    private volatile File pendingSaveFile = null;
    private volatile String pendingSaveHost = "";
    private volatile String pendingSaveArtifactId = "";
    private volatile int pendingSaveVersion = 1;
    private volatile String pendingSaveSha = "";
    private volatile String pendingSaveTaskId = "";
    private volatile String pendingSaveCollabId = "";

    void launchSaveArtifact(int callbackId, String rawInput) {
        try {
            JSONObject p = new JSONObject(rawInput);
            String host = p.getString("host");
            String aid = p.getString("artifactId");
            int ver = p.optInt("version", 1);
            String sha = p.optString("sha256", "");
            String tid = p.optString("taskId", "");
            String cid = p.optString("collabId", "");
            String name = p.optString("displayName", "artifact.txt");
            String mime = p.optString("mimeType", "application/octet-stream");
            File cached = ArtifactDownloader.cachedArtifactFile(this, host, aid, ver);
            if (!cached.isFile()) {
                event("reply", callbackId + ",{\"error\":\"missing\"}");
                return;
            }
            pendingSaveCallbackId = callbackId;
            pendingSaveFile = cached;
            pendingSaveHost = host;
            pendingSaveArtifactId = aid;
            pendingSaveVersion = ver;
            pendingSaveSha = sha;
            pendingSaveTaskId = tid;
            pendingSaveCollabId = cid;
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(mime);
            intent.putExtra(Intent.EXTRA_TITLE, name);
            startActivityForResult(intent, REQ_SAVE_ARTIFACT);
        } catch (Exception e) {
            pendingSaveCallbackId = 0;
            pendingSaveFile = null;
            pendingSaveHost = "";
            pendingSaveArtifactId = "";
            pendingSaveSha = "";
            pendingSaveTaskId = "";
            pendingSaveCollabId = "";
            event("reply", callbackId + ",{\"error\":\"unavailable\"}");
        }
    }

    void scan() {
        if (checkSelfPermission(android.Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{android.Manifest.permission.CAMERA}, REQ_CAMERA);
        else startActivityForResult(new Intent(this, Scan.class), REQ_SCAN);
    }

    public void onRequestPermissionsResult(int req, String[] p, int[] g) {
        super.onRequestPermissionsResult(req, p, g);
        boolean ok = g.length > 0 && g[0] == PackageManager.PERMISSION_GRANTED;
        if (req == REQ_CAMERA) {
            if (ok) scan();
            else event("notice", JSONObject.quote("未开启相机，可粘贴电脑端配对码"));
        } else if (req == REQ_NOTIF) {
            int cb = pendingNotifCallbackId;
            pendingNotifCallbackId = 0;
            if (cb != 0) event("reply", cb + ",{\"granted\":" + ok + "}");
            if (!ok) event("notice", JSONObject.quote("通知权限未开启，锁屏提醒受限"));
        }
    }

    protected void onActivityResult(int req, int result, Intent data) {
        super.onActivityResult(req, result, data);
        if (req == REQ_SCAN && result == RESULT_OK && data != null) {
            event("pairWith", JSONObject.quote(data.getStringExtra("code")));
            return;
        }
        if (req == REQ_SAVE_ARTIFACT) {
            final int cb = pendingSaveCallbackId;
            final File src = pendingSaveFile;
            final String host = pendingSaveHost;
            final String aid = pendingSaveArtifactId;
            final int ver = pendingSaveVersion;
            final String sha = pendingSaveSha;
            final String tid = pendingSaveTaskId;
            final String cid = pendingSaveCollabId;
            pendingSaveCallbackId = 0;
            pendingSaveFile = null;
            pendingSaveHost = "";
            pendingSaveArtifactId = "";
            pendingSaveSha = "";
            pendingSaveTaskId = "";
            pendingSaveCollabId = "";
            if (cb == 0) return;
            if (result != RESULT_OK || data == null || data.getData() == null || src == null) {
                event("reply", cb + ",{\"cancelled\":true}");
                return;
            }
            final Uri dest = data.getData();
            io.submit(() -> {
                try {
                    JSONObject hostCfg;
                    synchronized (this) { hostCfg = hosts.optJSONObject(host); }
                    JSONObject res = ArtifactDownloader.verifyAndSaveToUri(
                        this, host, hostCfg, aid, ver, src, sha, tid, cid, dest
                    );
                    if (!res.optBoolean("ok", false)) {
                        // Clean up the empty SAF document placeholder if authorization was revoked or offline!
                        try { android.provider.DocumentsContract.deleteDocument(getContentResolver(), dest); } catch (Exception ignored) {}
                    }
                    event("reply", cb + "," + JSONObject.quote(res.toString()));
                } catch (Exception e) {
                    try { android.provider.DocumentsContract.deleteDocument(getContentResolver(), dest); } catch (Exception ignored) {}
                    event("reply", cb + ",{\"error\":\"unavailable\"}");
                }
            });
            return;
        }
        if (req == REQ_PICK_IMAGES || req == REQ_PICK_FILES) {
            final int cb = pendingPickCallbackId;
            pendingPickCallbackId = 0;
            if (cb == 0) return;
            if (result != RESULT_OK || data == null) {
                event("reply", cb + ",{\"files\":[]}");
                return;
            }
            final List<Uri> uris = new ArrayList<>();
            if (data.getClipData() != null) {
                ClipData cd = data.getClipData();
                for (int i = 0; i < Math.min(cd.getItemCount(), 5); i++) {
                    Uri u = cd.getItemAt(i).getUri();
                    if (u != null) uris.add(u);
                }
            } else if (data.getData() != null) {
                uris.add(data.getData());
            }
            io.submit(() -> {
                JSONArray arr = new JSONArray();
                for (Uri u : uris) {
                    try {
                        PickedFile pf = inspectUri(u);
                        pickedFiles.put(pf.localId, pf);
                        arr.put(new JSONObject()
                            .put("localId", pf.localId)
                            .put("name", pf.name)
                            .put("mime", pf.mime)
                            .put("size", pf.size)
                            .put("isImage", pf.isImage)
                            .put("preview", pf.preview));
                    } catch (Exception ignored) {}
                }
                try {
                    event("reply", cb + "," + JSONObject.quote(new JSONObject().put("files", arr).toString()));
                } catch (Exception ignored) {}
            });
        }
    }

    private void captureDeepLink(Intent intent) {
        if (intent == null) return;
        String host = intent.getStringExtra("dl_host");
        String tab = intent.getStringExtra("dl_tab");
        String action = intent.getStringExtra("dl_action");
        String reqPairFp = intent.getStringExtra("dl_pair_fp");
        if (host == null && tab == null && action == null) return;
        try {
            // A5: Verify shortcut pairing fingerprint on cold/warm launch; stale/re-paired shortcuts MUST NOT jump to old target!
            if (reqPairFp != null && !reqPairFp.isEmpty()) {
                String liveFp;
                synchronized (this) {
                    liveFp = hostPairFingerprint(hosts != null && host != null ? hosts.optJSONObject(host) : null);
                }
                if (liveFp.isEmpty() || !liveFp.equals(reqPairFp)) {
                    boolean isNotif = "notification".equals(intent.getStringExtra("dl_source"));
                    pendingDeepLink = new JSONObject()
                        .put("tab", "devices")
                        .put(isNotif ? "staleNotification" : "staleShortcut", true);
                    if (webReady) flushDeepLink();
                    return;
                }
            }
            JSONObject dl = new JSONObject();
            if (tab != null) dl.put("tab", tab);
            if (host != null) dl.put("host", host);
            if (action != null) dl.put("action", action);
            String tid = intent.getStringExtra("dl_threadId");
            String kind = intent.getStringExtra("dl_kind");
            String taskId = intent.getStringExtra("dl_taskId");
            String iid = intent.getStringExtra("dl_interactionId");
            String collabRef = intent.getStringExtra("dl_collabRef");
            String collabId = intent.getStringExtra("dl_collabId");
            String collabOrigin = intent.getStringExtra("dl_collabOrigin");
            if (tid != null) dl.put("threadId", tid);
            if (kind != null) dl.put("kind", kind);
            if (taskId != null) dl.put("taskId", taskId);
            if (iid != null) dl.put("interactionId", iid);
            if (collabRef != null) dl.put("collabRef", collabRef);
            if (collabId != null) dl.put("collabId", collabId);
            if (collabOrigin != null) dl.put("collabOrigin", collabOrigin);
            pendingDeepLink = dl;
            if (webReady) flushDeepLink();
        } catch (Exception ignored) {}
    }

    private void flushDeepLink() {
        JSONObject dl = pendingDeepLink;
        if (dl == null) return;
        pendingDeepLink = null;
        event("openDeepLink", JSONObject.quote(dl.toString()));
    }

    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureDeepLink(intent);
    }

    static View safeContent(Activity activity, View content) {
        Window win = activity.getWindow();
        int background = Color.rgb(245, 245, 245);
        win.setStatusBarColor(background);
        win.setNavigationBarColor(background);
        win.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        if (Build.VERSION.SDK_INT < 30) { activity.setContentView(content); return content; }
        win.setDecorFitsSystemWindows(false);
        android.widget.FrameLayout root = new android.widget.FrameLayout(activity);
        root.setBackgroundColor(background);
        root.addView(content, new android.widget.FrameLayout.LayoutParams(-1, -1));
        final boolean[] lastImeOpen = new boolean[]{false};
        root.setOnApplyWindowInsetsListener((v, i) -> {
            android.graphics.Insets bars = i.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            android.graphics.Insets ime = i.getInsets(WindowInsets.Type.ime() | WindowInsets.Type.mandatorySystemGestures());
            v.setPadding(Math.max(bars.left, ime.left), Math.max(bars.top, ime.top),
                         Math.max(bars.right, ime.right), Math.max(bars.bottom, ime.bottom));
            boolean imeOpen = i.isVisible(WindowInsets.Type.ime()) || (ime.bottom > bars.bottom + 80);
            if (imeOpen != lastImeOpen[0]) {
                lastImeOpen[0] = imeOpen;
                if (activity instanceof Main) {
                    ((Main) activity).event("keyboardChanged", imeOpen ? "true" : "false");
                }
            }
            return WindowInsets.CONSUMED;
        });
        activity.setContentView(root);
        root.requestApplyInsets();
        return root;
    }

    protected void onCreate(Bundle state) {
        super.onCreate(state);
        appCtx = getApplicationContext();
        currentInstance = this;
        try { hosts = Vault.load(this); }
        catch (Exception e) { hosts = new JSONObject(); android.widget.Toast.makeText(this, "本机凭据无法读取，请重新配对", 1).show(); }
        EasyTierTunnel.init(getApplicationContext());
        EasyTierTunnel.setNetworkListener(epoch -> event("onNetworkChanged", String.valueOf(epoch)));
        EasyTierTunnel.prewarmAll(hosts);
        refreshLauncherShortcuts();
        loadPersistedUploadRecords();
        UploadService.setCancelCallback(Main::cancelAllActiveUploadsStatic);
        web = new WebView(this);
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        rootView = safeContent(this, web);
        web.requestFocus();
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setDomStorageEnabled(false);
        web.setWebViewClient(new WebViewClient() {
            public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { return true; }
            public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) {
                String u = r.getUrl().toString();
                for (String name : new String[]{"index.html", "hub.js", "style.css", "task-sync-state.js", "collab-state.js", "draft-state.js", "upload-state.js", "message-queue.js", "quote-state.js", "queue-state.js", "diag-state.js", "workbench-state.js", "reading-position.js"}) {
                    if (u.equals(base + name)) {
                        try {
                            return new WebResourceResponse(name.endsWith("html") ? "text/html" : name.endsWith("css") ? "text/css" : "application/javascript", "UTF-8", getAssets().open(name));
                        } catch (IOException ignored) {}
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
            }
            public void onPageFinished(WebView view, String url) {
                webReady = true;
                flushDeepLink();
            }
        });
        web.addJavascriptInterface(new Bridge(), "Hub");
        TaskSyncService.setListener(new TaskSyncService.Listener() {
            public void onTaskEvent(String host, JSONObject payload) {
                try {
                    JSONObject wrapped = new JSONObject().put("host", host).put("event", payload);
                    event("onNativeTaskEvent", JSONObject.quote(wrapped.toString()));
                } catch (Exception ignored) {}
            }
            public void onWatchStateChanged(boolean isWatching, String reason) {
                try {
                    JSONObject st = new JSONObject().put("watching", isWatching).put("stopReason", reason == null ? "" : reason);
                    event("onWatchChanged", JSONObject.quote(st.toString()));
                } catch (Exception ignored) {}
            }
        });
        captureDeepLink(getIntent());
        web.loadUrl(base + "index.html");
    }

    public void onBackPressed() {
        web.evaluateJavascript("window.back&&window.back()", v -> { if (!"true".equals(v)) moveTaskToBack(true); });
    }

    protected void onPause() {
        super.onPause();
        TaskSyncService.setAppForeground(false);
        if (web != null) { event("foreground", "false"); web.onPause(); }
    }

    protected void onResume() {
        super.onResume();
        TaskSyncService.setAppForeground(true);
        if (web != null) {
            web.onResume();
            web.requestFocus();
            if (rootView != null) rootView.requestApplyInsets();
            event("foreground", "true");
        }
    }

    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && web != null) {
            web.requestFocus();
        }
    }

    protected void onDestroy() {
        if (currentInstance == this) currentInstance = null;
        EasyTierTunnel.setNetworkListener(null);
        TaskSyncService.setListener(null);
        TaskSyncService.setActiveChat("", "");
        // U1 (0.7.8): Do NOT clear UploadService cancelCallback or kill active uploads on Activity destroy,
        // so notification cancellation continues working cleanly!
        for (HttpsURLConnection c : streams.values()) { try { c.disconnect(); } catch (Exception ignored) {} }
        streams.clear();
        io.shutdownNow();
        streamIo.shutdownNow();
        web.destroy();
        super.onDestroy();
    }
}
