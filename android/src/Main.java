package dev.agenthub.mobile;

import android.app.*;
import android.os.*;
import android.content.*;
import android.content.pm.*;
import android.graphics.Color;
import android.net.Uri;
import android.provider.Settings;
import android.view.*;
import android.webkit.*;
import android.security.keystore.*;
import android.util.Base64;
import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.cert.X509Certificate;
import javax.crypto.*;
import javax.crypto.spec.*;
import javax.net.ssl.*;
import org.json.*;

public final class Main extends Activity {
    WebView web;
    final ExecutorService io=Executors.newFixedThreadPool(6);
    final ExecutorService streamIo=Executors.newCachedThreadPool();
    final ConcurrentHashMap<Integer, HttpsURLConnection> streams=new ConcurrentHashMap<>();
    final String base="https://app.agenthub.invalid/";
    boolean active;
    JSONObject hosts;

    private SecretKey secret() throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        String name="AgentHubP1";
        if(store.containsAlias(name))return (SecretKey)store.getKey(name,null);
        KeyGenerator kg=KeyGenerator.getInstance("AES","AndroidKeyStore");
        kg.init(new KeyGenParameterSpec.Builder(name,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
          .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return kg.generateKey();
    }
    private JSONObject load() throws Exception {
        String data=getSharedPreferences("paired",0).getString("vault",null);
        if(data==null)return new JSONObject();
        byte[] b=Base64.decode(data,Base64.NO_WRAP);
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE,secret(),new GCMParameterSpec(128,b,0,12));
        return new JSONObject(new String(c.doFinal(b,12,b.length-12),StandardCharsets.UTF_8));
    }
    private synchronized void save(JSONObject next) throws Exception {
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,secret());
        ByteArrayOutputStream os=new ByteArrayOutputStream();
        os.write(c.getIV());os.write(c.doFinal(next.toString().getBytes(StandardCharsets.UTF_8)));
        if(!getSharedPreferences("paired",0).edit().putString("vault",Base64.encodeToString(os.toByteArray(),Base64.NO_WRAP)).commit())throw new IOException();
        hosts=next;
    }
    static String hex(byte[] b){
        StringBuilder sb=new StringBuilder();
        for(byte x:b)sb.append(String.format(Locale.ROOT,"%02x",x&255));
        return sb.toString();
    }
    private boolean isTunnel(JSONObject host){
        return "tunnel".equals(host.optString("mode","tailscale"));
    }
    private HttpsURLConnection openConnection(JSONObject host,String api,int readTimeoutMs) throws Exception {
        HttpsURLConnection c;
        if(isTunnel(host)){
            String domain=host.getString("domain");
            URL url=new URL("https://"+domain+"/"+api);
            c=(HttpsURLConnection)url.openConnection();
        }else{
            final String pin=host.getString("pin");
            X509TrustManager manager=new X509TrustManager(){
              public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
              public void checkClientTrusted(X509Certificate[] a,String s) throws java.security.cert.CertificateException {throw new java.security.cert.CertificateException();}
              public void checkServerTrusted(X509Certificate[] certs,String kind) throws java.security.cert.CertificateException {
                if(certs==null||certs.length!=1)throw new java.security.cert.CertificateException();
                certs[0].checkValidity();
                try{
                  if(!hex(MessageDigest.getInstance("SHA-256").digest(certs[0].getEncoded())).equals(pin))throw new java.security.cert.CertificateException();
                }catch(NoSuchAlgorithmException e){throw new java.security.cert.CertificateException(e);}
              }
            };
            SSLContext ctx=SSLContext.getInstance("TLS");ctx.init(null,new TrustManager[]{manager},null);
            URL url=new URL("https://"+host.getString("ip")+":43726/"+api);
            c=(HttpsURLConnection)url.openConnection(Proxy.NO_PROXY);
            c.setSSLSocketFactory(ctx.getSocketFactory());
        }
        c.setInstanceFollowRedirects(false);c.setUseCaches(false);
        c.setConnectTimeout(10000);c.setReadTimeout(readTimeoutMs);
        c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");
        if(host.has("access"))c.setRequestProperty("Authorization","Bearer "+host.getString("access"));
        return c;
    }
    private JSONObject requestOnce(JSONObject host,String api,JSONObject body) throws Exception {
        long t0=System.currentTimeMillis();
        int timeout=(api.equals("send")||api.equals("create"))?45000:24000;
        HttpsURLConnection c=openConnection(host,api,timeout);
        byte[] raw=body.toString().getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(raw.length);
        try{
            try(OutputStream out=c.getOutputStream()){out.write(raw);}
            int code=c.getResponseCode();
            try(InputStream in=code>=400?c.getErrorStream():c.getInputStream()){
                if(in==null)throw new IOException("empty response "+code);
                ByteArrayOutputStream os=new ByteArrayOutputStream();
                byte[] buf=new byte[16384];int n;
                while((n=in.read(buf))!=-1){if(os.size()+n>10000000)throw new IOException();os.write(buf,0,n);}
                JSONObject obj=new JSONObject(os.toString("UTF-8"));
                if(api.equals("list"))obj.put("latencyMs",System.currentTimeMillis()-t0);
                return obj;
            }
        }finally{c.disconnect();}
    }
    private JSONObject request(JSONObject host,String api,JSONObject body) throws Exception {
        boolean retryable=api.equals("list")||api.equals("history")||api.equals("options")||api.equals("version");
        try{
            return requestOnce(host,api,body);
        }catch(SSLException e){
            throw e;
        }catch(Exception e){
            if(!retryable)throw e;
            try{Thread.sleep(600);}catch(InterruptedException ignored){}
            return requestOnce(host,api,body);
        }
    }
    private JSONObject downloadAndInstall(JSONObject host,String expectedSha) throws Exception {
        HttpsURLConnection c=openConnection(host,"apk",60000);
        byte[] raw="{}".getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(raw.length);
        File tmp=new File(getCacheDir(),"update.tmp");
        File dest=new File(getCacheDir(),"update.apk");
        try{
            try(OutputStream out=c.getOutputStream()){out.write(raw);}
            int code=c.getResponseCode();
            if(code==401)return new JSONObject().put("error","unauthorized");
            if(code!=200)return new JSONObject().put("error","unavailable");
            String serverSha=c.getHeaderField("X-Apk-Sha256");
            String wantSha=(expectedSha!=null&&expectedSha.length()==64)?expectedSha.toLowerCase(Locale.ROOT):(serverSha!=null?serverSha.toLowerCase(Locale.ROOT):"");
            long total=c.getContentLengthLong();
            MessageDigest md=MessageDigest.getInstance("SHA-256");
            long done=0;int lastPct=-1;
            try(InputStream in=c.getInputStream(); FileOutputStream fos=new FileOutputStream(tmp)){
                byte[] buf=new byte[16384];int n;
                while((n=in.read(buf))!=-1){
                    fos.write(buf,0,n);
                    md.update(buf,0,n);
                    done+=n;
                    if(done>60000000)throw new IOException("apk too large");
                    if(total>0){
                        int pct=(int)((done*100)/total);
                        if(pct!=lastPct&&(pct%5==0||pct==100)){
                            lastPct=pct;
                            event("updateProgress",String.valueOf(pct));
                        }
                    }
                }
            }
            String actualSha=hex(md.digest());
            if(!wantSha.isEmpty()&&!actualSha.equals(wantSha)){
                tmp.delete();
                return new JSONObject().put("error","checksum");
            }
            if(dest.exists())dest.delete();
            if(!tmp.renameTo(dest))throw new IOException("rename failed");
        }catch(Exception e){
            tmp.delete();
            throw e;
        }finally{c.disconnect();}

        if(Build.VERSION.SDK_INT>=26&&!getPackageManager().canRequestPackageInstalls()){
            runOnUiThread(()->{
                try{
                    Intent perm=new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+getPackageName()));
                    perm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(perm);
                }catch(Exception ignored){}
            });
            return new JSONObject().put("ok",true).put("needPermission",true);
        }
        launchInstaller();
        return new JSONObject().put("ok",true);
    }
    private void launchInstaller(){
        runOnUiThread(()->{
            try{
                Intent intent=new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(ApkProvider.UPDATE_URI,"application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            }catch(Exception e){
                event("notice",JSONObject.quote("无法调起系统安装器，请检查安装权限"));
            }
        });
    }
    private void runStream(int streamId,JSONObject params){
        HttpsURLConnection conn=null;
        String reason="eof";
        try{
            String id=params.getString("host");
            JSONObject h;
            synchronized(this){h=hosts.getJSONObject(id);}
            JSONObject body=new JSONObject()
                .put("runId",params.getString("runId"))
                .put("afterSeq",params.optInt("afterSeq",0));
            conn=openConnection(h,"stream",45000);
            conn.setRequestProperty("Accept","text/event-stream");
            conn.setRequestProperty("Accept-Encoding","identity");
            conn.setRequestProperty("Cache-Control","no-cache");
            streams.put(streamId,conn);
            byte[] raw=body.toString().getBytes(StandardCharsets.UTF_8);
            conn.setFixedLengthStreamingMode(raw.length);
            try(OutputStream out=conn.getOutputStream()){out.write(raw);}
            int code=conn.getResponseCode();
            if(code==401){reason="unauthorized";return;}
            if(code==404){reason="missing";return;}
            if(code>=400){reason="offline";return;}
            try(BufferedReader br=new BufferedReader(new InputStreamReader(conn.getInputStream(),StandardCharsets.UTF_8),512)){
                String line;
                while((line=br.readLine())!=null){
                    if(line.startsWith("data:")){
                        String payload=line.substring(5).trim();
                        if(!payload.isEmpty()){
                            event("streamData",streamId+","+JSONObject.quote(payload));
                        }
                    }
                }
            }
        }catch(SSLException e){
            reason=streams.containsKey(streamId)?"certificate":"aborted";
        }catch(Exception e){
            reason=streams.containsKey(streamId)?"offline":"aborted";
        }finally{
            HttpsURLConnection removed=streams.remove(streamId);
            if(removed!=null){try{removed.disconnect();}catch(Exception ignored){}}
            else if(conn!=null){try{conn.disconnect();}catch(Exception ignored){}}
            event("streamDone",streamId+","+JSONObject.quote(reason));
        }
    }
    private synchronized JSONObject devices() throws Exception{
        JSONArray list=new JSONArray();Iterator<String> iter=hosts.keys();
        while(iter.hasNext()){
            String k=iter.next();JSONObject o=hosts.getJSONObject(k);
            String mode=o.optString("mode","tailscale");
            String addr="tunnel".equals(mode)?o.optString("domain",k):o.optString("ip",k);
            list.put(new JSONObject().put("host",k).put("name",o.getString("name")).put("ip",addr).put("mode",mode));
        }
        return new JSONObject().put("devices",list);
    }
    private JSONObject appInfo() throws Exception {
        PackageInfo pi=getPackageManager().getPackageInfo(getPackageName(),0);
        int code=Build.VERSION.SDK_INT>=28?(int)pi.getLongVersionCode():pi.versionCode;
        boolean canInstall=Build.VERSION.SDK_INT<26||getPackageManager().canRequestPackageInstalls();
        File cached=new File(getCacheDir(),"update.apk");
        return new JSONObject().put("versionName",pi.versionName).put("versionCode",code).put("canInstall",canInstall).put("hasCachedApk",cached.isFile());
    }
    JSONObject run(String op,JSONObject params) throws Exception{
        if(op.equals("devices"))return devices();
        if(op.equals("appInfo"))return appInfo();
        if(op.equals("installCached")){
            File cached=new File(getCacheDir(),"update.apk");
            if(!cached.isFile())return new JSONObject().put("error","missing");
            launchInstaller();
            return new JSONObject().put("ok",true);
        }
        if(op.equals("pair")){
            String val=params.getString("value").trim();
            if(val.startsWith("AH2-")){
                int last=val.lastIndexOf('-');
                if(last<=4)return new JSONObject().put("error","invalidPair");
                String domain=val.substring(4,last).toLowerCase(Locale.ROOT);
                String secret=val.substring(last+1);
                if(!domain.matches("^[a-z0-9](?:[a-z0-9.-]{1,120})[a-z0-9]$")||!domain.contains(".")||!secret.matches("[a-f0-9]{64}"))
                    return new JSONObject().put("error","invalidPair");
                JSONObject h=new JSONObject().put("mode","tunnel").put("domain",domain);
                JSONObject r=request(h,"pair",new JSONObject().put("secret",secret));
                if(r.has("error"))return new JSONObject().put("error",r.optString("error","invalidPair"));
                h.put("access",r.getString("access")).put("name",r.getString("name"));
                synchronized(this){save(new JSONObject(hosts.toString()).put("cf:"+domain,h));}
                return devices();
            }
            String[] a=val.split("-");
            if(a.length!=4||!a[0].equals("AH1")||!a[1].matches("100\\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\\.[0-9]{1,3}\\.[0-9]{1,3}")||!a[2].matches("[a-f0-9]{64}")||!a[3].matches("[a-f0-9]{64}"))return new JSONObject().put("error","invalidPair");
            for(String x:a[1].split("\\."))if(Integer.parseInt(x)>255)return new JSONObject().put("error","invalidPair");
            JSONObject h=new JSONObject().put("mode","tailscale").put("ip",a[1]).put("pin",a[2]);
            JSONObject r=request(h,"pair",new JSONObject().put("secret",a[3]));
            if(r.has("error"))return new JSONObject().put("error",r.optString("error","invalidPair"));
            h.put("access",r.getString("access")).put("name",r.getString("name"));
            synchronized(this){save(new JSONObject(hosts.toString()).put(a[1],h));}
            return devices();
        }
        String id=params.getString("host");JSONObject h;
        synchronized(this){h=hosts.getJSONObject(id);}
        if(op.equals("downloadUpdate")){
            return downloadAndInstall(h,params.optString("sha256",""));
        }
        if(op.equals("forget")){
            boolean remote=false;
            try{remote=request(h,op,new JSONObject()).optBoolean("ok");}catch(Exception ignored){}
            synchronized(this){JSONObject copy=new JSONObject(hosts.toString());copy.remove(id);save(copy);}
            return devices().put("remote",remote);
        }
        if(!Arrays.asList("list","history","send","options","create","version","abort").contains(op))throw new JSONException("operation");
        if(op.equals("send")||op.equals("create"))params.put("request",UUID.randomUUID().toString());
        return request(h,op,params);
    }
    void event(String fn,String json){
        runOnUiThread(()->{if(!isDestroyed())web.evaluateJavascript("window."+fn+"&&window."+fn+"("+json+")",null);});
    }
    class Bridge{
        @JavascriptInterface public void invoke(int id,String cmd,String input){
            if(cmd.equals("scan")){runOnUiThread(()->scan());return;}
            if(cmd.equals("copy")){
                runOnUiThread(()->{
                    try{
                        String text=new JSONObject(input).optString("text","");
                        ClipboardManager cm=(ClipboardManager)getSystemService(Context.CLIPBOARD_SERVICE);
                        if(cm!=null)cm.setPrimaryClip(ClipData.newPlainText("AgentHub",text));
                        event("reply",id+",{\"ok\":true}");
                    }catch(Exception e){
                        event("reply",id+",{\"ok\":false}");
                    }
                });
                return;
            }
            if(cmd.equals("stream")){
                streamIo.submit(()->{
                    try{runStream(id,new JSONObject(input));}
                    catch(Exception e){event("streamDone",id+",\"offline\"");}
                });
                return;
            }
            if(cmd.equals("stopStream")){
                try{
                    int target=new JSONObject(input).optInt("streamId",0);
                    HttpsURLConnection c=streams.remove(target);
                    if(c!=null)streamIo.submit(()->{try{c.disconnect();}catch(Exception ignored){}});
                }catch(Exception ignored){}
                return;
            }
            io.submit(()->{
                String reply;
                try{reply=run(cmd,new JSONObject(input)).toString();}
                catch(SSLException e){reply="{\"error\":\"certificate\"}";}
                catch(SocketTimeoutException e){reply=(cmd.equals("send")||cmd.equals("create"))?"{\"error\":\"uncertain\"}":"{\"error\":\"timeout\"}";}
                catch(UnknownHostException e){reply="{\"error\":\"dns\"}";}
                catch(Exception e){reply=(cmd.equals("send")||cmd.equals("create"))?"{\"error\":\"uncertain\"}":"{\"error\":\"offline\"}";}
                event("reply",id+","+JSONObject.quote(reply));
            });
        }
    }
    void scan(){
        if(checkSelfPermission(android.Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{android.Manifest.permission.CAMERA},5);
        else startActivityForResult(new Intent(this,Scan.class),7);
    }
    public void onRequestPermissionsResult(int req,String[] p,int[] g){
        super.onRequestPermissionsResult(req,p,g);
        if(req==5&&g.length>0&&g[0]==PackageManager.PERMISSION_GRANTED)scan();
        else event("notice",JSONObject.quote("未开启相机，可粘贴电脑端配对码"));
    }
    protected void onActivityResult(int req,int result,Intent data){
        super.onActivityResult(req,result,data);
        if(req==7&&result==RESULT_OK)event("pairWith",JSONObject.quote(data.getStringExtra("code")));
    }
    static void safeContent(Activity activity,View content){
        Window win=activity.getWindow();
        int background=Color.rgb(243,245,248);
        win.setStatusBarColor(background);
        win.setNavigationBarColor(Color.WHITE);
        win.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        if(Build.VERSION.SDK_INT<30){activity.setContentView(content);return;}
        win.setDecorFitsSystemWindows(false);
        android.widget.FrameLayout root=new android.widget.FrameLayout(activity);
        root.setBackgroundColor(background);
        root.addView(content,new android.widget.FrameLayout.LayoutParams(-1,-1));
        root.setOnApplyWindowInsetsListener((v,i)->{
            android.graphics.Insets bars=i.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
            android.graphics.Insets ime=i.getInsets(WindowInsets.Type.ime()|WindowInsets.Type.mandatorySystemGestures());
            v.setPadding(Math.max(bars.left,ime.left),Math.max(bars.top,ime.top),
                         Math.max(bars.right,ime.right),Math.max(bars.bottom,ime.bottom));
            return WindowInsets.CONSUMED;
        });
        activity.setContentView(root);
        root.requestApplyInsets();
    }
    protected void onCreate(Bundle state){
        super.onCreate(state);
        try{hosts=load();}catch(Exception e){hosts=new JSONObject();android.widget.Toast.makeText(this,"本机凭据无法读取，请重新配对",1).show();}
        web=new WebView(this);
        safeContent(this,web);
        WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setDomStorageEnabled(false);
        web.setWebViewClient(new WebViewClient(){
            public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
            public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
                String u=r.getUrl().toString();
                for(String name:new String[]{"index.html","hub.js","style.css"})if(u.equals(base+name)){
                    try{return new WebResourceResponse(name.endsWith("html")?"text/html":name.endsWith("css")?"text/css":"application/javascript","UTF-8",getAssets().open(name));}catch(IOException ignored){}
                }
                return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
            }
        });
        web.addJavascriptInterface(new Bridge(),"Hub");
        web.loadUrl(base+"index.html");
    }
    public void onBackPressed(){web.evaluateJavascript("window.back&&window.back()",v->{if(!"true".equals(v))moveTaskToBack(true);});}
    protected void onPause(){super.onPause();if(web!=null){event("foreground","false");web.onPause();}}
    protected void onResume(){super.onResume();if(web!=null){web.onResume();event("foreground","true");}}
    protected void onDestroy(){
        for(HttpsURLConnection c:streams.values()){try{c.disconnect();}catch(Exception ignored){}}
        streams.clear();
        io.shutdownNow();
        streamIo.shutdownNow();
        web.destroy();
        super.onDestroy();
    }
}
