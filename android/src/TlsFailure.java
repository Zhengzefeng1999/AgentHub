package dev.agenthub.mobile;

import java.net.SocketTimeoutException;
import java.security.cert.CertificateException;
import java.security.cert.CertPathBuilderException;
import java.security.cert.CertPathValidatorException;
import javax.net.ssl.SSLException;
import javax.net.ssl.SSLPeerUnverifiedException;

/** Classify failures only. Trust, hostname checks and pins stay in Vault. */
final class TlsFailure {
    private TlsFailure() {}

    // Android can wrap a handshake or a stream reset in an IOException.
    // Avoid provider-specific message matching and never expose the cause text.
    static String classify(Throwable error) {
        boolean tls = false, timeout = false;
        Throwable cause = error;
        for (int depth = 0; cause != null && depth < 16; depth++, cause = cause.getCause()) {
            if (cause instanceof CertificateException || cause instanceof CertPathValidatorException
                    || cause instanceof CertPathBuilderException || cause instanceof SSLPeerUnverifiedException) {
                return "certificate";
            }
            if (cause instanceof SSLException) tls = true;
            if (cause instanceof SocketTimeoutException) timeout = true;
        }
        if (timeout) return "timeout";
        return tls ? "tls" : null;
    }

    static String requestError(String command, String failure) {
        // A broken connection after the request body was sent is not a rejection.
        if (!"certificate".equals(failure) && ("send".equals(command) || "create".equals(command))) {
            return "uncertain";
        }
        return failure;
    }
}
