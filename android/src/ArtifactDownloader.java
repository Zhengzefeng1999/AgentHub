package dev.agenthub.mobile;

import android.content.Context;
import android.net.Uri;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import javax.net.ssl.*;
import org.json.*;

final class ArtifactDownloader {
    private static final int CHUNK_SIZE = 512 * 1024;
    private static final long MAX_ARTIFACT_BYTES = 20L * 1024 * 1024;

    interface ProgressListener {
        void onProgress(int pct);
    }

    private static String hostBucket(String hostKey) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        return Vault.hex(md.digest((hostKey == null ? "" : hostKey).getBytes(StandardCharsets.UTF_8))).substring(0, 16);
    }

    private static File hostCacheDir(Context ctx, String hostKey) throws Exception {
        File dir = new File(new File(ctx.getCacheDir(), "artifacts"), hostBucket(hostKey));
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    static String sha256File(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] buf = new byte[32768];
        try (InputStream in = new FileInputStream(f)) {
            int n;
            while ((n = in.read(buf)) != -1) md.update(buf, 0, n);
        }
        return Vault.hex(md.digest());
    }

    static File cachedArtifactFile(Context ctx, String hostKey, String artifactId, int version) throws Exception {
        if (artifactId == null || !artifactId.matches("[a-f0-9]{24}")) throw new IllegalArgumentException("invalid");
        return new File(hostCacheDir(ctx, hostKey), artifactId + "-v" + Math.max(1, version) + ".bin");
    }

    static void clearForHost(Context ctx, String hostKey) {
        try {
            File dir = hostCacheDir(ctx, hostKey);
            deleteRecursive(dir);
        } catch (Exception ignored) {}
    }

    private static void deleteRecursive(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) deleteRecursive(c);
            }
        }
        try { f.delete(); } catch (Exception ignored) {}
    }

    static JSONObject download(
        Context ctx,
        String hostKey,
        JSONObject hostCfg,
        String artifactId,
        int expectedVersion,
        String expectedSha256,
        long expectedSize,
        String taskId,
        String collabId,
        ProgressListener progress
    ) throws Exception {
        if (artifactId == null || !artifactId.matches("[a-f0-9]{24}")) {
            return new JSONObject().put("error", "invalid");
        }
        if (expectedSize > MAX_ARTIFACT_BYTES) {
            return new JSONObject().put("error", "fileTooLarge");
        }
        String wantSha = expectedSha256 == null ? "" : expectedSha256.trim().toLowerCase(java.util.Locale.ROOT);
        File dir = hostCacheDir(ctx, hostKey);
        File finalFile = cachedArtifactFile(ctx, hostKey, artifactId, expectedVersion);
        if (finalFile.isFile() && !wantSha.isEmpty()) {
            if ((expectedSize <= 0 || finalFile.length() == expectedSize) && wantSha.equals(sha256File(finalFile))) {
                if (progress != null) progress.onProgress(100);
                return new JSONObject()
                    .put("ok", true)
                    .put("artifactId", artifactId)
                    .put("version", expectedVersion)
                    .put("sha256", wantSha)
                    .put("size", finalFile.length())
                    .put("reused", true);
            }
            finalFile.delete();
        }

        File partFile = new File(dir, artifactId + ".part");
        File metaFile = new File(dir, artifactId + ".meta");
        long offset = 0L;
        if (partFile.isFile() && metaFile.isFile()) {
            try {
                JSONObject meta = new JSONObject(readSmallText(metaFile));
                if (meta.optInt("version", -1) == expectedVersion
                    && wantSha.equals(meta.optString("sha256", ""))
                    && partFile.length() <= MAX_ARTIFACT_BYTES) {
                    offset = partFile.length();
                } else {
                    partFile.delete();
                    metaFile.delete();
                }
            } catch (Exception e) {
                partFile.delete();
                metaFile.delete();
            }
        }
        writeSmallText(metaFile, new JSONObject().put("version", expectedVersion).put("sha256", wantSha).toString());

        long totalSize = expectedSize;
        String serverSha = wantSha;
        int serverVer = expectedVersion;

        try (RandomAccessFile raf = new RandomAccessFile(partFile, "rw")) {
            raf.seek(offset);
            boolean eof = false;
            int guard = 0;
            while (!eof && guard < 128) {
                guard++;
                JSONObject reqBody = new JSONObject()
                    .put("artifactId", artifactId)
                    .put("offset", offset)
                    .put("length", CHUNK_SIZE);
                if (expectedVersion > 0) reqBody.put("expectedVersion", expectedVersion);
                if (!wantSha.isEmpty()) reqBody.put("expectedSha256", wantSha);
                if (taskId != null && !taskId.isEmpty()) reqBody.put("taskId", taskId);
                if (collabId != null && !collabId.isEmpty()) reqBody.put("collabId", collabId);

                HttpsURLConnection c = Vault.openConnection(hostCfg, "artifacts/chunk", 30000, "application/json");
                byte[] raw = reqBody.toString().getBytes(StandardCharsets.UTF_8);
                c.setFixedLengthStreamingMode(raw.length);
                try {
                    try (OutputStream out = c.getOutputStream()) { out.write(raw); }
                    int code = c.getResponseCode();
                    if (code >= 400) {
                        JSONObject errObj = parseErrorStream(c);
                        String errCode = errObj.optString("error", code == 401 ? "unauthorized" : "unavailable");
                        if ("artifactChanged".equals(errCode) || "artifactRevoked".equals(errCode)
                            || "expired".equals(errCode) || "artifactsDisabled".equals(errCode)
                            || "forbidden".equals(errCode) || "projectOutOfScope".equals(errCode)) {
                            partFile.delete();
                            metaFile.delete();
                            finalFile.delete();
                        }
                        return new JSONObject().put("error", errCode);
                    }
                    String hdrTotal = c.getHeaderField("X-Artifact-Total");
                    String hdrSha = c.getHeaderField("X-Artifact-Sha256");
                    String hdrVer = c.getHeaderField("X-Artifact-Version");
                    String hdrEof = c.getHeaderField("X-Artifact-Eof");
                    if (hdrTotal != null) totalSize = Long.parseLong(hdrTotal.trim());
                    if (totalSize > MAX_ARTIFACT_BYTES) {
                        partFile.delete();
                        metaFile.delete();
                        return new JSONObject().put("error", "fileTooLarge");
                    }
                    if (hdrSha != null && !hdrSha.trim().isEmpty()) {
                        String s = hdrSha.trim().toLowerCase(java.util.Locale.ROOT);
                        if (!wantSha.isEmpty() && !wantSha.equals(s)) {
                            partFile.delete();
                            metaFile.delete();
                            return new JSONObject().put("error", "artifactChanged");
                        }
                        serverSha = s;
                    }
                    if (hdrVer != null && !hdrVer.trim().isEmpty()) {
                        serverVer = Integer.parseInt(hdrVer.trim());
                        if (expectedVersion > 0 && serverVer != expectedVersion) {
                            partFile.delete();
                            metaFile.delete();
                            return new JSONObject().put("error", "artifactChanged");
                        }
                    }
                    try (InputStream in = c.getInputStream()) {
                        byte[] buf = new byte[16384];
                        int n;
                        long chunkRead = 0;
                        while ((n = in.read(buf)) != -1) {
                            if (offset + chunkRead + n > MAX_ARTIFACT_BYTES) {
                                partFile.delete();
                                metaFile.delete();
                                return new JSONObject().put("error", "fileTooLarge");
                            }
                            raf.write(buf, 0, n);
                            chunkRead += n;
                        }
                        offset += chunkRead;
                    }
                    eof = "1".equals(hdrEof) || (totalSize > 0 && offset >= totalSize);
                    if (progress != null && totalSize > 0) {
                        progress.onProgress((int) Math.min(99, (offset * 100L) / totalSize));
                    }
                } finally {
                    c.disconnect();
                }
            }
            if (!eof) {
                return new JSONObject().put("error", "incomplete");
            }
        }

        // Verify full-file SHA-256 BEFORE promoting part file to verified cache!
        String actualSha = sha256File(partFile);
        if (serverSha.isEmpty() || !actualSha.equals(serverSha) || (!wantSha.isEmpty() && !actualSha.equals(wantSha))) {
            partFile.delete();
            metaFile.delete();
            return new JSONObject().put("error", "checksum");
        }
        if (finalFile.exists()) finalFile.delete();
        if (!partFile.renameTo(finalFile)) {
            copyFile(partFile, finalFile);
            partFile.delete();
        }
        metaFile.delete();
        if (progress != null) progress.onProgress(100);
        return new JSONObject()
            .put("ok", true)
            .put("artifactId", artifactId)
            .put("version", serverVer)
            .put("sha256", actualSha)
            .put("size", finalFile.length())
            .put("reused", false);
    }

    static boolean saveToUri(Context ctx, File cachedFile, String expectedSha256, Uri destUri) throws Exception {
        if (cachedFile == null || !cachedFile.isFile() || destUri == null) return false;
        if (expectedSha256 != null && !expectedSha256.isEmpty()) {
            String curSha = sha256File(cachedFile);
            if (!curSha.equalsIgnoreCase(expectedSha256.trim())) return false;
        }
        try (InputStream in = new FileInputStream(cachedFile);
             OutputStream out = ctx.getContentResolver().openOutputStream(destUri)) {
            if (out == null) return false;
            byte[] buf = new byte[32768];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            out.flush();
        }
        return true;
    }

    private static JSONObject parseErrorStream(HttpsURLConnection c) {
        try (InputStream err = c.getErrorStream()) {
            if (err == null) return new JSONObject();
            ByteArrayOutputStream os = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = err.read(buf)) != -1 && os.size() < 65536) os.write(buf, 0, n);
            return new JSONObject(os.toString("UTF-8"));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private static String readSmallText(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            ByteArrayOutputStream os = new ByteArrayOutputStream();
            byte[] buf = new byte[1024];
            int n;
            while ((n = in.read(buf)) != -1) os.write(buf, 0, n);
            return os.toString("UTF-8");
        }
    }

    private static void writeSmallText(File f, String s) throws IOException {
        try (OutputStream out = new FileOutputStream(f)) {
            out.write(s.getBytes(StandardCharsets.UTF_8));
        }
    }

    private static void copyFile(File src, File dst) throws IOException {
        try (InputStream in = new FileInputStream(src); OutputStream out = new FileOutputStream(dst)) {
            byte[] buf = new byte[32768];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
        }
    }
}
