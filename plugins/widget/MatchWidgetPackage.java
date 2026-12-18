package it.molossolive.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.os.Build;
import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.uimanager.ViewManager;
import java.util.Collections;
import java.util.List;

public final class MatchWidgetPackage implements ReactPackage {
  @Override public List<NativeModule> createNativeModules(ReactApplicationContext c){
    return Collections.singletonList(new Bridge(c));
  }
  @Override public List<ViewManager> createViewManagers(ReactApplicationContext c){return Collections.emptyList();}
  @Override public NativeModule getModule(String name,ReactApplicationContext c){
    return "MolossoWidget".equals(name)?new Bridge(c):null;
  }
  public static final class Bridge extends ReactContextBaseJavaModule {
    Bridge(ReactApplicationContext context){super(context);}
    @Override public String getName(){return "MolossoWidget";}
    @ReactMethod public void sync(String matches){MatchWidget.fromApp(getReactApplicationContext(),matches);}
    @ReactMethod public void standings(String rows){
      MatchWidget.updateTable(getReactApplicationContext(),rows,System.currentTimeMillis());
    }
    @ReactMethod public void getTheme(Promise result){
      result.resolve(MatchWidget.prefs(getReactApplicationContext()).getInt("theme",0));
    }
    @ReactMethod public void setTheme(int theme,Promise result){
      if(theme<0||theme>2){result.reject("theme","Tema non valido");return;}
      ReactApplicationContext c=getReactApplicationContext();
      MatchWidget.prefs(c).edit().putInt("theme",theme).apply();
      MatchWidget.redraw(c);
      result.resolve(true);
    }
    @ReactMethod public void preview(int index,int theme,Promise result){
      ReactApplicationContext c=getReactApplicationContext();
      c.runOnUiQueueThread(()->{
        try{
          android.widget.RemoteViews views=new android.widget.RemoteViews(c.getPackageName(),WidgetViews.layouts[index]);
          WidgetViews.theme(views,index,theme,0);
          WidgetViews.example(views,index);
          android.view.View v=views.apply(c,new android.widget.FrameLayout(c));
          float scale=c.getResources().getDisplayMetrics().density;
          int w=Math.round(scale*(index==1?150:330));
          int h=Math.round(scale*(index==2?56:156));
          v.measure(android.view.View.MeasureSpec.makeMeasureSpec(w,android.view.View.MeasureSpec.EXACTLY),
              android.view.View.MeasureSpec.makeMeasureSpec(h,android.view.View.MeasureSpec.EXACTLY));
          v.layout(0,0,w,h);
          android.graphics.Bitmap image=android.graphics.Bitmap.createBitmap(w,h,android.graphics.Bitmap.Config.ARGB_8888);
          v.draw(new android.graphics.Canvas(image));
          com.facebook.react.bridge.UiThreadUtil.assertOnUiThread();
          previews.execute(()->{
            try{
              java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
              image.compress(android.graphics.Bitmap.CompressFormat.PNG,100,bytes);
              result.resolve("data:image/png;base64,"+android.util.Base64.encodeToString(bytes.toByteArray(),android.util.Base64.NO_WRAP));
            }catch(Exception e){result.reject("preview",e);}
            finally{image.recycle();}
          });
        }catch(Exception e){result.reject("preview",e);}
      });
    }
    private static final java.util.concurrent.ExecutorService previews=java.util.concurrent.Executors.newSingleThreadExecutor();
    @ReactMethod public void pin(int index,Promise result){
      ReactApplicationContext c=getReactApplicationContext();
      AppWidgetManager manager=AppWidgetManager.getInstance(c);
      try {
        result.resolve(Build.VERSION.SDK_INT>=26 && manager.isRequestPinAppWidgetSupported() &&
          manager.requestPinAppWidget(new ComponentName(c,MatchWidget.providers[index]),null,null));
      } catch(RuntimeException e){result.resolve(false);}
    }
  }
}
