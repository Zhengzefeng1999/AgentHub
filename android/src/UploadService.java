package dev.agenthub.mobile;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.os.*;
import java.util.concurrent.atomic.AtomicInteger;

// Visible foreground upload service (v0.7.5 P3): runs ONLY while user-initiated uploads are active,
// allows cancelling from the notification, stops immediately when active count drops to 0,
// and does NOT depend on TaskSyncService / task watch mode!
public final class UploadService extends Service {
    static final String CH_UPLOAD = "agenthub_upload_active";
    static final String ACTION_START = "dev.agenthub.mobile.UPLOAD_START";
    static final String ACTION_STOP = "dev.agenthub.mobile.UPLOAD_STOP";
    static final String ACTION_CANCEL_ALL = "dev.agenthub.mobile.UPLOAD_CANCEL_ALL";
    private static final int NOTIF_ID = 43801;

    private static final AtomicInteger activeUploads = new AtomicInteger(0);
    private static final java.util.concurrent.atomic.AtomicLong notifGen = new java.util.concurrent.atomic.AtomicLong(0);
    private static final java.util.concurrent.atomic.AtomicLong issuedNotifGen = new java.util.concurrent.atomic.AtomicLong(0);
    private static volatile Runnable cancelCallback = null;

    static void setCancelCallback(Runnable cb) {
        cancelCallback = cb;
    }

    static long nextNotificationGen() {
        return issuedNotifGen.incrementAndGet();
    }

    static void syncActiveCount(Context ctx, int remaining) {
        syncActiveCount(ctx, remaining, nextNotificationGen());
    }

    // 710-U1 + S3 (0.7.11): Drop stale out-of-order notification count updates using lock-allocated monotonic generation!
    static void syncActiveCount(Context ctx, int remaining, long gen) {
        int n = Math.max(0, remaining);
        synchronized (UploadService.class) {
            if (gen < notifGen.get()) return;
            notifGen.set(gen);
            activeUploads.set(n);
        }
        if (n <= 0) {
            try {
                ctx.startService(new Intent(ctx, UploadService.class).setAction(ACTION_STOP).putExtra("gen", gen));
            } catch (Exception ignored) {
                try { ctx.stopService(new Intent(ctx, UploadService.class)); } catch (Exception ignored2) {}
            }
        } else {
            try {
                Intent i = new Intent(ctx, UploadService.class).setAction(ACTION_START).putExtra("count", n).putExtra("gen", gen);
                if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i);
                else ctx.startService(i);
            } catch (Exception ignored) {}
        }
    }

    static void onUploadStarted(Context ctx) {
        syncActiveCount(ctx, activeUploads.incrementAndGet());
    }

    static void onUploadFinished(Context ctx) {
        syncActiveCount(ctx, Math.max(0, activeUploads.decrementAndGet()));
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CH_UPLOAD, "附件上传进度", NotificationManager.IMPORTANCE_LOW);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    private Notification buildNotif(int count) {
        ensureChannel();
        Intent open = new Intent(this, Main.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPi = PendingIntent.getActivity(this, 43802, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Intent cancel = new Intent(this, UploadService.class).setAction(ACTION_CANCEL_ALL);
        PendingIntent cancelPi = PendingIntent.getService(this, 43803, cancel, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder nb = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CH_UPLOAD)
            : new Notification.Builder(this);
        return nb
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle("AgentHub 正在上传附件")
            .setContentText("正在分块上传 " + Math.max(1, count) + " 个文件，完成后自动结束")
            .setOngoing(true)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setContentIntent(openPi)
            .addAction(new Notification.Action.Builder(null, "取消上传", cancelPi).build())
            .build();
    }

    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_CANCEL_ALL.equals(action)) {
            Runnable cb = cancelCallback;
            if (cb != null) {
                try { cb.run(); } catch (Exception ignored) {}
                if (activeUploads.get() <= 0) {
                    stopForeground(true);
                    stopSelf();
                }
            } else {
                activeUploads.set(0);
                stopForeground(true);
                stopSelf();
            }
            return START_NOT_STICKY;
        }
        if (ACTION_STOP.equals(action) || activeUploads.get() <= 0) {
            long g = intent != null ? intent.getLongExtra("gen", 0L) : 0L;
            if (g > 0 && g < notifGen.get() && activeUploads.get() > 0) return START_NOT_STICKY;
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }
        long g = intent != null ? intent.getLongExtra("gen", 0L) : 0L;
        if (g > 0 && g < notifGen.get()) return START_NOT_STICKY;
        Notification n = buildNotif(activeUploads.get());
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            } else {
                startForeground(NOTIF_ID, n);
            }
        } catch (Exception e) {
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    public IBinder onBind(Intent intent) { return null; }
}
