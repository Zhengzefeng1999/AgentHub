package dev.agenthub.mobile;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

public final class ApkProvider extends ContentProvider {
    public static final String AUTHORITY = "dev.agenthub.mobile.apk";
    public static final Uri UPDATE_URI = Uri.parse("content://" + AUTHORITY + "/update.apk");

    private File targetFile() {
        Context ctx = getContext();
        return ctx == null ? null : new File(ctx.getCacheDir(), "update.apk");
    }

    public boolean onCreate() { return true; }

    public String getType(Uri uri) {
        return "/update.apk".equals(uri.getPath()) ? "application/vnd.android.package-archive" : null;
    }

    public Cursor query(Uri uri, String[] projection, String sel, String[] selArgs, String sort) {
        if (!"/update.apk".equals(uri.getPath())) return null;
        File f = targetFile();
        if (f == null || !f.isFile()) return null;
        String[] cols = (projection != null && projection.length > 0)
            ? projection
            : new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor mc = new MatrixCursor(cols, 1);
        Object[] row = new Object[cols.length];
        for (int i = 0; i < cols.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) row[i] = "AgentHub-update.apk";
            else if (OpenableColumns.SIZE.equals(cols[i])) row[i] = f.length();
            else row[i] = null;
        }
        mc.addRow(row);
        return mc;
    }

    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"/update.apk".equals(uri.getPath()) || !"r".equals(mode)) throw new FileNotFoundException("denied");
        File f = targetFile();
        if (f == null || !f.isFile()) throw new FileNotFoundException("missing");
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
    public int delete(Uri u, String s, String[] a) { throw new UnsupportedOperationException(); }
    public int update(Uri u, ContentValues v, String s, String[] a) { throw new UnsupportedOperationException(); }
}
