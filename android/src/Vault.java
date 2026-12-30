package dev.agenthub.mobile;

import android.content.Context;
import android.security.keystore.*;
import android.util.Base64;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.*;
import java.security.cert.X509Certificate;
import java.util.Locale;
import javax.crypto.*;
import javax.crypto.spec.*;
import javax.net.ssl.*;
import org.json.*;

final class Vault {
    private static final Object LOCK = new Object();
    private static final Object DRAFT_LOCK = new Object();
    private static long draftWriteGen = 0L;

    static long currentDraftWriteGen() {
        synchronized (DRAFT_LOCK) {
            return draftWriteGen;
        }
    }

    static SecretKey secretFor(String alias) throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(alias)) return (SecretKey) store.getKey(alias, null);
        KeyGenerator kg = KeyGenerator.getInstance("AES", "AndroidKeyStore");
        kg.init(new KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return kg.generateKey();
    }

    static SecretKey secret() throws Exception {
        return secretFor("AgentHubP1");
    }

    // Opt-in encrypted draft & verify-text store using an independent Android Keystore key (never mixed with pending_ops!)
    // 710-D4b: Distinguish "no file yet" (ok:true, empty:true) from decrypt/IO failure (ok:false, corrupt:true)
    // so read errors NEVER silently return empty {} and let JS overwrite an intact encrypted file!
    static JSONObject loadEncryptedDraftsDetailed(Context ctx) {
        synchronized (DRAFT_LOCK) {
            File f = new File(ctx.getFilesDir(), "drafts_enc.bin");
            File bak = new File(ctx.getFilesDir(), "drafts_enc.bak");
            if (!f.isFile() && bak.isFile()) {
                try { Files.copy(bak.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING); } catch (Exception ignored) {}
                if (!f.isFile()) {
                    JSONObject directBak = tryDecryptDraftFileLocked(bak);
                    if (directBak != null) return directBak;
                    try {
                        return new JSONObject().put("ok", false).put("corrupt", true).put("error", "decrypt_failed").put("writeGen", draftWriteGen);
                    } catch (JSONException ignored) {
                        return new JSONObject();
                    }
                }
            }
            if (!f.isFile()) {
                try {
                    return new JSONObject().put("ok", true).put("empty", true).put("writeGen", draftWriteGen);
                } catch (JSONException ignored) {
                    return new JSONObject();
                }
            }
            JSONObject primary = tryDecryptDraftFileLocked(f);
            if (primary != null) return primary;
            if (bak.isFile()) {
                JSONObject fallback = tryDecryptDraftFileLocked(bak);
                if (fallback != null) {
                    try { Files.copy(bak.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING); } catch (Exception ignored) {}
                    return fallback;
                }
            }
            try {
                return new JSONObject().put("ok", false).put("corrupt", true).put("error", "decrypt_failed").put("writeGen", draftWriteGen);
            } catch (JSONException ignored) {
                return new JSONObject();
            }
        }
    }

    private static JSONObject tryDecryptDraftFileLocked(File f) {
        try {
            byte[] b;
            try (FileInputStream in = new FileInputStream(f); ByteArrayOutputStream os = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) os.write(buf, 0, n);
                b = os.toByteArray();
            }
            if (b.length <= 12) return null;
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, secretFor("AgentHubDraftsV1"), new GCMParameterSpec(128, b, 0, 12));
            JSONObject data = new JSONObject(new String(c.doFinal(b, 12, b.length - 12), StandardCharsets.UTF_8));
            data.put("ok", true).put("empty", false).put("writeGen", draftWriteGen);
            return data;
        } catch (Exception e) {
            return null;
        }
    }

    static JSONObject loadEncryptedDrafts(Context ctx) {
        return loadEncryptedDraftsDetailed(ctx);
    }

    // 710-D4a + 710-D4b: Serialize preference writes under DRAFT_LOCK; check commit() result;
    // ONLY clear encrypted drafts & advance draftWriteGen on true -> false transition, and report clear failure explicitly!
    static JSONObject applyPrefsSerialized(Context ctx, JSONObject params) throws JSONException {
        synchronized (DRAFT_LOCK) {
            boolean wasEnabled = false;
            try {
                String prevRaw = ctx.getSharedPreferences("ui_prefs", 0).getString("json", "{}");
                wasEnabled = new JSONObject(prevRaw).optBoolean("persistDraftsEncrypted", false);
            } catch (Exception ignored) {}
            boolean nowEnabled = params.optBoolean("persistDraftsEncrypted", false);
            boolean committed = ctx.getSharedPreferences("ui_prefs", 0).edit().putString("json", params.toString()).commit();
            if (!committed) {
                return new JSONObject()
                    .put("ok", false)
                    .put("error", "prefs_commit_failed")
                    .put("writeGen", draftWriteGen);
            }
            boolean cleared = false;
            boolean clearFailed = false;
            if (wasEnabled && !nowEnabled) {
                draftWriteGen = Math.max(draftWriteGen + 100000L, 100000L);
                File dst = new File(ctx.getFilesDir(), "drafts_enc.bin");
                File tmp = new File(ctx.getFilesDir(), "drafts_enc.tmp");
                File bak = new File(ctx.getFilesDir(), "drafts_enc.bak");
                try { if (tmp.exists()) tmp.delete(); } catch (Exception ignored) {}
                boolean delDst = !dst.exists() || dst.delete();
                boolean delBak = !bak.exists() || bak.delete();
                if (delDst && delBak && !dst.exists() && !bak.exists()) {
                    cleared = true;
                } else {
                    clearFailed = true;
                }
            }
            JSONObject out = new JSONObject()
                .put("ok", !clearFailed)
                .put("writeGen", draftWriteGen)
                .put("cleared", cleared)
                .put("clearFailed", clearFailed);
            if (clearFailed) out.put("error", "clear_failed");
            return out;
        }
    }

    // 710-D4b: Serialized atomic encrypted persistence checking EVERY write/sync/atomic-move step!
    // NEVER swallows fsync failures and NEVER directly truncates existing readable drafts_enc.bin on rename failure!
    static JSONObject saveEncryptedDraftsDetailed(Context ctx, JSONObject payload, long version) {
        synchronized (DRAFT_LOCK) {
            File tmp = new File(ctx.getFilesDir(), "drafts_enc.tmp");
            File dst = new File(ctx.getFilesDir(), "drafts_enc.bin");
            File bak = new File(ctx.getFilesDir(), "drafts_enc.bak");
            try {
                boolean enabled = false;
                try {
                    String raw = ctx.getSharedPreferences("ui_prefs", 0).getString("json", "{}");
                    enabled = new JSONObject(raw).optBoolean("persistDraftsEncrypted", false);
                } catch (Exception ignored) {}
                if (!enabled) {
                    return new JSONObject().put("ok", false).put("error", "disabled").put("writeGen", draftWriteGen);
                }
                if (draftWriteGen > 0 && version < draftWriteGen) {
                    return new JSONObject().put("ok", false).put("error", "stale_write").put("writeGen", draftWriteGen);
                }
                Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.ENCRYPT_MODE, secretFor("AgentHubDraftsV1"));
                ByteArrayOutputStream os = new ByteArrayOutputStream();
                os.write(c.getIV());
                os.write(c.doFinal(payload.toString().getBytes(StandardCharsets.UTF_8)));
                byte[] cipherBytes = os.toByteArray();
                try (FileOutputStream out = new FileOutputStream(tmp)) {
                    out.write(cipherBytes);
                    out.flush();
                    out.getFD().sync();
                } catch (IOException syncOrWriteErr) {
                    try { tmp.delete(); } catch (Exception ignored) {}
                    return new JSONObject().put("ok", false).put("error", "write_sync_failed").put("writeGen", draftWriteGen);
                }
                boolean moved = false;
                try {
                    Files.move(tmp.toPath(), dst.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
                    moved = true;
                } catch (java.nio.file.AtomicMoveNotSupportedException atomicUnsupported) {
                    // S1 (0.7.11): Stage readable rollback copy BEFORE non-atomic replace; restore on failure!
                    boolean hadPrev = dst.isFile();
                    if (hadPrev) {
                        try {
                            Files.copy(dst.toPath(), bak.toPath(), StandardCopyOption.REPLACE_EXISTING);
                        } catch (Exception backupEx) {
                            try { tmp.delete(); } catch (Exception ignored) {}
                            return new JSONObject().put("ok", false).put("error", "replace_failed").put("writeGen", draftWriteGen);
                        }
                    }
                    try {
                        Files.move(tmp.toPath(), dst.toPath(), StandardCopyOption.REPLACE_EXISTING);
                        moved = true;
                    } catch (Exception moveEx) {
                        if (hadPrev && (!dst.isFile() || dst.length() == 0) && bak.isFile()) {
                            try { Files.copy(bak.toPath(), dst.toPath(), StandardCopyOption.REPLACE_EXISTING); } catch (Exception ignored) {}
                        }
                        moved = false;
                    }
                } catch (Exception moveEx) {
                    moved = false;
                }
                if (!moved) {
                    try { tmp.delete(); } catch (Exception ignored) {}
                    return new JSONObject().put("ok", false).put("error", "replace_failed").put("writeGen", draftWriteGen);
                }
                try { if (bak.exists()) bak.delete(); } catch (Exception ignored) {}
                if (version > draftWriteGen) draftWriteGen = version;
                return new JSONObject().put("ok", true).put("writeGen", draftWriteGen);
            } catch (Exception e) {
                try { if (tmp.exists()) tmp.delete(); } catch (Exception ignored) {}
                try {
                    return new JSONObject().put("ok", false).put("error", "keystore_unavailable").put("writeGen", draftWriteGen);
                } catch (JSONException ignored) {
                    return new JSONObject();
                }
            }
        }
    }

    static boolean saveEncryptedDrafts(Context ctx, JSONObject payload, long version) throws Exception {
        return saveEncryptedDraftsDetailed(ctx, payload, version).optBoolean("ok", false);
    }

    // 710-D4a: Guarded clear for legacy compat — ONLY clears if persistDraftsEncrypted is STILL false AND gen is not stale!
    static JSONObject clearEncryptedDraftsIfDisabled(Context ctx, long expectedGen) throws JSONException {
        synchronized (DRAFT_LOCK) {
            boolean enabled = false;
            try {
                String raw = ctx.getSharedPreferences("ui_prefs", 0).getString("json", "{}");
                enabled = new JSONObject(raw).optBoolean("persistDraftsEncrypted", false);
            } catch (Exception ignored) {}
            if (enabled || (expectedGen > 0 && expectedGen < draftWriteGen)) {
                return new JSONObject().put("ok", true).put("cleared", false).put("skipped", true).put("writeGen", draftWriteGen);
            }
            draftWriteGen = Math.max(draftWriteGen + 100000L, 100000L);
            File dst = new File(ctx.getFilesDir(), "drafts_enc.bin");
            File tmp = new File(ctx.getFilesDir(), "drafts_enc.tmp");
            File bak = new File(ctx.getFilesDir(), "drafts_enc.bak");
            try { if (tmp.exists()) tmp.delete(); } catch (Exception ignored) {}
            boolean delOk = (!dst.exists() || dst.delete()) && (!bak.exists() || bak.delete());
            boolean clean = delOk && !dst.exists() && !bak.exists();
            JSONObject out = new JSONObject().put("ok", clean).put("cleared", clean).put("writeGen", draftWriteGen);
            if (!clean) out.put("error", "clear_failed");
            return out;
        }
    }

    static void clearEncryptedDrafts(Context ctx) {
        synchronized (DRAFT_LOCK) {
            draftWriteGen = Math.max(draftWriteGen + 100000L, 100000L);
            try { new File(ctx.getFilesDir(), "drafts_enc.bin").delete(); } catch (Exception ignored) {}
            try { new File(ctx.getFilesDir(), "drafts_enc.tmp").delete(); } catch (Exception ignored) {}
            try { new File(ctx.getFilesDir(), "drafts_enc.bak").delete(); } catch (Exception ignored) {}
        }
    }

    static JSONObject load(Context ctx) throws Exception {
        synchronized (LOCK) {
            String data = ctx.getSharedPreferences("paired", 0).getString("vault", null);
            if (data == null) return new JSONObject();
            byte[] b = Base64.decode(data, Base64.NO_WRAP);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, secret(), new GCMParameterSpec(128, b, 0, 12));
            return new JSONObject(new String(c.doFinal(b, 12, b.length - 12), StandardCharsets.UTF_8));
        }
    }

    static void save(Context ctx, JSONObject next) throws Exception {
        synchronized (LOCK) {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, secret());
            ByteArrayOutputStream os = new ByteArrayOutputStream();
            os.write(c.getIV());
            os.write(c.doFinal(next.toString().getBytes(StandardCharsets.UTF_8)));
            if (!ctx.getSharedPreferences("paired", 0).edit()
                .putString("vault", Base64.encodeToString(os.toByteArray(), Base64.NO_WRAP)).commit()) {
                throw new IOException("commit failed");
            }
        }
    }

    static String hex(byte[] b) {
        StringBuilder sb = new StringBuilder();
        for (byte x : b) sb.append(String.format(Locale.ROOT, "%02x", x & 255));
        return sb.toString();
    }

    static boolean isTunnel(JSONObject host) {
        return "tunnel".equals(host.optString("mode", "tailscale"));
    }

    static boolean isEasyTier(JSONObject host) {
        return "easytier".equals(host.optString("mode", "tailscale"));
    }

    private static SSLContext pinnedSslContext(final String pin) throws Exception {
        X509TrustManager manager = new X509TrustManager() {
            public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
            public void checkClientTrusted(X509Certificate[] a, String s) throws java.security.cert.CertificateException {
                throw new java.security.cert.CertificateException();
            }
            public void checkServerTrusted(X509Certificate[] certs, String kind) throws java.security.cert.CertificateException {
                if (certs == null || certs.length != 1) throw new java.security.cert.CertificateException();
                certs[0].checkValidity();
                try {
                    if (!hex(MessageDigest.getInstance("SHA-256").digest(certs[0].getEncoded())).equals(pin)) {
                        throw new java.security.cert.CertificateException();
                    }
                } catch (NoSuchAlgorithmException e) {
                    throw new java.security.cert.CertificateException(e);
                }
            }
        };
        SSLContext ctx = SSLContext.getInstance("TLS");
        ctx.init(null, new TrustManager[]{manager}, null);
        return ctx;
    }

    static HttpsURLConnection openConnection(JSONObject host, String api, int readTimeoutMs, String contentType) throws Exception {
        return openConnection(host, api, 10000, readTimeoutMs, contentType);
    }

    static HttpsURLConnection openConnection(JSONObject host, String api, int connectTimeoutMs, int readTimeoutMs, String contentType) throws Exception {
        HttpsURLConnection c;
        if (isTunnel(host)) {
            String domain = host.getString("domain");
            URL url = new URL("https://" + domain + "/" + api);
            c = (HttpsURLConnection) url.openConnection();
        } else if (isEasyTier(host)) {
            final String pin = host.getString("pin");
            int fwdPort = EasyTierTunnel.ensureForwardPort(host, Math.max(connectTimeoutMs, 2000));
            SSLContext ctx = pinnedSslContext(pin);
            URL url = new URL("https://127.0.0.1:" + fwdPort + "/" + api);
            c = (HttpsURLConnection) url.openConnection(Proxy.NO_PROXY);
            c.setSSLSocketFactory(ctx.getSocketFactory());
            c.setHostnameVerifier((hostname, session) -> "127.0.0.1".equals(hostname));
        } else {
            final String pin = host.getString("pin");
            SSLContext ctx = pinnedSslContext(pin);
            URL url = new URL("https://" + host.getString("ip") + ":43726/" + api);
            c = (HttpsURLConnection) url.openConnection(Proxy.NO_PROXY);
            c.setSSLSocketFactory(ctx.getSocketFactory());
        }
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        c.setConnectTimeout(connectTimeoutMs);
        c.setReadTimeout(readTimeoutMs);
        c.setRequestMethod("POST");
        c.setDoOutput(true);
        c.setRequestProperty("Content-Type", contentType == null ? "application/json" : contentType);
        if (host.has("access")) {
            c.setRequestProperty("Authorization", "Bearer " + host.getString("access"));
        }
        return c;
    }

    static JSONObject postJson(JSONObject host, String api, JSONObject body, int readTimeoutMs) throws Exception {
        HttpsURLConnection c = openConnection(host, api, readTimeoutMs, "application/json");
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
                    if (os.size() + n > 10000000) throw new IOException("too large");
                    os.write(buf, 0, n);
                }
                JSONObject obj = new JSONObject(os.toString("UTF-8"));
                obj.put("_httpStatus", code);
                return obj;
            }
        } finally {
            c.disconnect();
        }
    }
}
