package com.easytier.jni;

/**
 * Exact JNI binding matching libeasytier_android_jni.so exports (LGPLv3 EasyTier).
 * Package and method signatures must remain identical to com.easytier.jni.EasyTierJNI.
 */
public final class EasyTierJNI {
    private static volatile boolean loaded = false;
    private static volatile boolean loadFailed = false;
    private static volatile String loadError = "";

    private EasyTierJNI() {}

    public static synchronized boolean ensureLoaded() {
        if (loaded) return true;
        if (loadFailed) return false;
        try {
            System.loadLibrary("easytier_android_jni");
            loaded = true;
            return true;
        } catch (Throwable t) {
            loadFailed = true;
            loadError = t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName();
            return false;
        }
    }

    public static boolean isLoaded() {
        return loaded;
    }

    public static String getLoadError() {
        return loadError;
    }

    public static native int setTunFd(String instanceName, int fd);
    public static native int parseConfig(String config);
    public static native int runNetworkInstance(String config);
    public static native int stopConfigServerClient();
    public static native boolean isConfigServerClientConnected();
    public static native int retainNetworkInstance(String[] instanceNames);
    public static native int deleteNetworkInstance(String instanceName);
    public static native String collectNetworkInfos(int maxLength);
    public static native String listInstances(int maxLength);
    public static native String callJsonRpc(String serviceName, String methodName, String domainName, String payloadJson);
    public static native String getLastError();

    public static int stopAllInstances() {
        return retainNetworkInstance(null);
    }
}
