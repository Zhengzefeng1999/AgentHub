package dev.agenthub.mobile;
import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.hardware.Camera;
import android.view.*;
import android.widget.*;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import java.util.*;
import java.util.concurrent.*;

@SuppressWarnings("deprecation")
public class Scan extends Activity implements SurfaceHolder.Callback {
    Camera camera;
    final ExecutorService reader=Executors.newSingleThreadExecutor();
    boolean busy;
    SurfaceView surface;
    protected void onCreate(Bundle s){
        super.onCreate(s);
        FrameLayout container=new FrameLayout(this);
        surface=new SurfaceView(this);surface.getHolder().addCallback(this);container.addView(surface);
        TextView hint=new TextView(this);hint.setText("扫描电脑端的「生成配对码」二维码\n对准画面中心，按返回键取消");hint.setTextColor(-1);
        hint.setGravity(Gravity.CENTER);hint.setTextSize(17);hint.setPadding(40,80,40,40);hint.setBackgroundColor(0xb0000000);
        container.addView(hint,new FrameLayout.LayoutParams(-1,-2,Gravity.TOP));Main.safeContent(this,container);
    }
    public void surfaceCreated(SurfaceHolder h){open(h);}
    public void surfaceChanged(SurfaceHolder h,int f,int w,int ht){}
    public void surfaceDestroyed(SurfaceHolder h){closeCamera();}
    protected void onResume(){super.onResume();if(surface.getHolder().getSurface().isValid())open(surface.getHolder());}
    protected void onPause(){closeCamera();super.onPause();}
    protected void onDestroy(){reader.shutdownNow();super.onDestroy();}
    void closeCamera(){if(camera!=null){camera.setPreviewCallback(null);camera.stopPreview();camera.release();camera=null;}}
    void open(SurfaceHolder holder){
        if(camera!=null)return;
        try{
            camera=Camera.open();camera.setDisplayOrientation(90);camera.setPreviewDisplay(holder);
            Camera.Parameters p=camera.getParameters();
            if(p.getSupportedFocusModes().contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE))p.setFocusMode(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE);
            for(Camera.Size s:p.getSupportedPreviewSizes())if(s.width==1280&&s.height==720)p.setPreviewSize(s.width,s.height);
            camera.setParameters(p);Camera.Size size=camera.getParameters().getPreviewSize();
            camera.setPreviewCallback((data,c)->{
                if(busy||data==null||reader.isShutdown())return;
                busy=true;reader.submit(()->{
                    String value=null;
                    try{
                        PlanarYUVLuminanceSource src=new PlanarYUVLuminanceSource(data,size.width,size.height,0,0,size.width,size.height,false);
                        Map<DecodeHintType,Object> hints=new EnumMap<>(DecodeHintType.class);
                        hints.put(DecodeHintType.TRY_HARDER,Boolean.TRUE);
                        value=new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(src)),hints).getText();
                    }catch(Exception ignored){}
                    String code=value;
                    runOnUiThread(()->{if(code!=null&&(code.startsWith("AH1-")||code.startsWith("AH2-"))&&code.length()<260){setResult(RESULT_OK,new Intent().putExtra("code",code));finish();}else busy=false;});
                });
            });camera.startPreview();
        }catch(Exception e){Toast.makeText(this,"相机不可用，请粘贴配对码",1).show();finish();}
    }
}
