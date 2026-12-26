package dev.agenthub.mobile;

import android.content.Context;
import android.security.keystore.*;
import android.util.Base64;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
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
    static JSONObject loadEncryptedDrafts(Context ctx) {
        synchronized (DRAFT_LOCK) {
            try {
                File f = new File(ctx.getFilesDir(), "drafts_enc.bin");
                if (!f.isFile()) return new JSONObject();
                byte[] b;
                try (FileInputStream in = new FileInputStream(f); ByteArrayOutputStream os = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = in.read(buf)) != -1) os.write(buf, 0, n);
                    b = os.toByteArray();
                }
                if (b.length <= 12) return new JSONObject();
                Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.DECRYPT_MODE, secretFor("AgentHubDraftsV1"), new GCMParameterSpec(128, b, 0, 12));
                return new JSONObject(new String(c.doFinal(b, 12, b.length - 12), StandardCharsets.UTF_8));
            } catch (Exception e) {
                return new JSONObject();
            }
        }
    }

    // D4 (0.7.9): Serialize preference writes under DRAFT_LOCK; ONLY clear encrypted drafts & advance draftWriteGen
    // when persistDraftsEncrypted actually transitions from true -> false (never on ordinary theme/watch edits!).
    static JSONObject applyPrefsSerialized(Context ctx, JSONObject params) throws JSONException {
        synchronized (DRAFT_LOCK) {
            boolean wasEnabled = false;
            try {
                String prevRaw = ctx.getSharedPreferences("ui_prefs", 0).getString("json", "{}");
                wasEnabled = new JSONObject(prevRaw).optBoolean("persistDraftsEncrypted", false);
            } catch (Exception ignored) {}
            boolean nowEnabled = params.optBoolean("persistDraftsEncrypted", false);
            ctx.getSharedPreferences("ui_prefs", 0).edit().putString("json", params.toString()).commit();
            boolean cleared = false;
            if (wasEnabled && !nowEnabled) {
                draftWriteGen = Math.max(draftWriteGen + 100000L, 100000L);
                try { new File(ctx.getFilesDir(), "drafts_enc.bin").delete(); } catch (Exception ignored) {}
                try { new File(ctx.getFilesDir(), "drafts_enc.tmp").delete(); } catch (Exception ignored) {}
                cleared = true;
            }
            return new JSONObject()
                .put("ok", true)
                .put("writeGen", draftWriteGen)
                .put("cleared", cleared);
        }
    }

    // R3 + D4 (0.7.9): Serialized atomic encrypted persistence with monotonic version guard & explicit error reasons.
    static JSONObject saveEncryptedDraftsDetailed(Context ctx, JSONObject payload, long version) {
        synchronized (DRAFT_LOCK) {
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
                File tmp = new File(ctx.getFilesDir(), "drafts_enc.tmp");
                File dst = new File(ctx.getFilesDir(), "drafts_enc.bin");
                try (FileOutputStream out = new FileOutputStream(tmp)) {
                    out.write(cipherBytes);
                    out.flush();
                    try { out.getFD().sync(); } catch (Exception ignored) {}
                }
                if (!tmp.renameTo(dst)) {
                    try (FileOutputStream out = new FileOutputStream(dst)) {
                        out.write(cipherBytes);
                        out.flush();
                        try { out.getFD().sync(); } catch (Exception ignored) {}
                    }
                    tmp.delete();
                }
                if (version > draftWriteGen) draftWriteGen = version;
                return new JSONObject().put("ok", true).put("writeGen", draftWriteGen);
            } catch (Exception e) {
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

    static void clearEncryptedDrafts(Context ctx) {
        synchronized (DRAFT_LOCK) {
            draftWriteGen = Math.max(draftWriteGen + 100000L, 100000L); // Invalidate any in-flight older save callbacks!
            try { new File(ctx.getFilesDir(), "drafts_enc.bin").delete(); } catch (Exception ignored) {}
            try { new File(ctx.getFilesDir(), "drafts_enc.tmp").delete(); } catch (Exception ignored) {}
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

    static HttpsURLConnection openConnection(JSONObject host, String api, int readTimeoutMs, String contentType) throws Exception {
        HttpsURLConnection c;
        if (isTunnel(host)) {
            String domain = host.getString("domain");
            URL url = new URL("https://" + domain + "/" + api);
            c = (HttpsURLConnection) url.openConnection();
        } else {
            final String pin = host.getString("pin");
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
            URL url = new URL("https://" + host.getString("ip") + ":43726/" + api);
            c = (HttpsURLConnection) url.openConnection(Proxy.NO_PROXY);
            c.setSSLSocketFactory(ctx.getSocketFactory());
        }
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        c.setConnectTimeout(10000);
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
