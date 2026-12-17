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
    @ReactMethod public void pin(Promise result){
      ReactApplicationContext c=getReactApplicationContext();
      AppWidgetManager manager=AppWidgetManager.getInstance(c);
      try {
        result.resolve(Build.VERSION.SDK_INT>=26 && manager.isRequestPinAppWidgetSupported() &&
          manager.requestPinAppWidget(new ComponentName(c,MatchWidget.class),null,null));
      } catch(RuntimeException e){result.resolve(false);}
    }
  }
}
