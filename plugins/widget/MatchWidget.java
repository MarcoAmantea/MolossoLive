package it.molossolive.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.SystemClock;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.text.Normalizer;
import java.util.Locale;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

public class MatchWidget extends AppWidgetProvider {
  public static final class Heart extends MatchWidget {}
  public static final class Strip extends MatchWidget {}
  public static final class Table extends MatchWidget {}
  public static final class Identity extends MatchWidget {}
  static final Class<?>[] providers={MatchWidget.class,Heart.class,Strip.class,Table.class,Identity.class};
  private static long lastAutomatic,tableRequest,ratingRequest;
  private static final String REDRAW="it.molossolive.app.WIDGET_REDRAW";
  private static final String UPDATE="it.molossolive.app.MATCH_REFRESH";
  private static final ExecutorService worker=Executors.newSingleThreadExecutor();
  // Never queue Realtime data from the app behind a slow HTTP request.
  private static final ExecutorService network=Executors.newFixedThreadPool(2);
  private static final int FLAGS=PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT;
  private static final Object lock=new Object();
  private static long lastTap;
  static SharedPreferences prefs(Context c){return c.getSharedPreferences("widget.matches.v1",Context.MODE_PRIVATE);}
  private static int[] widgets(Context c,int index){
    return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c,providers[index]));
  }
  private static boolean installed(Context c){
    for(int i=0;i<providers.length;i++)if(widgets(c,i).length>0)return true;
    return false;
  }
  static void redraw(Context c){
    worker.execute(()->{
      try{if(installed(c))draw(c,prefs(c).getBoolean("failed",false));}
      catch(Exception e){android.util.Log.w("MolossoWidget","Render failed",e);}
    });
  }
  static void updateTable(Context c,String rows,long time){
    worker.execute(()->{
      try{
        SharedPreferences p=prefs(c);
        if(time<p.getLong("tableTime",0)||new JSONArray(rows).length()==0)return;
        p.edit().putString("table",rows).putLong("tableTime",time).apply();
        if(widgets(c,3).length>0)WidgetViews.table(c,widgets(c,3));
      }catch(Exception e){android.util.Log.w("MolossoWidget","Invalid standings");}
    });
  }
  private static PendingIntent repaint(Context c){
    return PendingIntent.getBroadcast(c,4,new Intent(c,MatchWidget.class).setAction(REDRAW),FLAGS);
  }
  private static PendingIntent refresh(Context c,int id){
    return PendingIntent.getBroadcast(c,id,new Intent(c,MatchWidget.class).setAction(UPDATE).putExtra("manual",id==1).putExtra("alarm",id==2),FLAGS);
  }
  static void signal(Context c){
    if(installed(c))c.sendBroadcast(new Intent(c,MatchWidget.class).setAction(UPDATE));
  }
  static void fromApp(Context c,String data){
    long now=System.currentTimeMillis();
    worker.execute(()->{
      try { save(c,data,now); }catch(Exception ignored){}
    });
  }
  @Override public void onDisabled(Context c){
    if(installed(c))return;
    AlarmManager alarm=(AlarmManager)c.getSystemService(Context.ALARM_SERVICE);
    alarm.cancel(refresh(c,2));
    alarm.cancel(retry(c));
    alarm.cancel(repaint(c));
  }
  private static PendingIntent retry(Context c){
    return PendingIntent.getBroadcast(c,3,new Intent(c,MatchWidget.class)
        .setAction(UPDATE).putExtra("retry",true),FLAGS);
  }
  @Override public void onReceive(Context context,Intent intent){
    String action=intent.getAction();
    if(REDRAW.equals(action)){
      PendingResult result=goAsync();
      Context app=context.getApplicationContext();
      worker.execute(()->{
        try{if(installed(app))draw(app,prefs(app).getBoolean("failed",false));}
        catch(Exception e){android.util.Log.w("MolossoWidget","Render failed",e);}
        finally{result.finish();}
      });
      return;
    }
    if(!UPDATE.equals(action)&&!AppWidgetManager.ACTION_APPWIDGET_UPDATE.equals(action)){
      super.onReceive(context,intent);return;
    }
    Context c=context.getApplicationContext();
    if(!installed(c))return;
    PendingResult result=goAsync();
    long now=System.currentTimeMillis();
    // Only repeated taps are throttled. Pushes and kickoff always get through.
    if(intent.getBooleanExtra("manual",false)){
      synchronized(lock){
        long tick=SystemClock.elapsedRealtime();
        if(lastTap!=0&&tick-lastTap<1800){result.finish();return;}
        lastTap=tick;
      }
    }
    boolean initial=AppWidgetManager.ACTION_APPWIDGET_UPDATE.equals(action);
    // Each provider gets its own Android update broadcast. Share one download.
    boolean duplicate=false;
    synchronized(lock){
      if(initial){
        duplicate=now>=lastAutomatic&&now-lastAutomatic<30000;
        if(!duplicate)lastAutomatic=now;
      }
    }
    boolean cachedOnly=duplicate||MatchConfig.URL.isEmpty();
    boolean needsTable=!MatchConfig.URL.isEmpty()&&widgets(c,3).length>0 &&
        now-Math.max(tableRequest,prefs(c).getLong("tableTime",0))>=15*60000L;
    String recap=prefs(c).getString("recap","");
    boolean needsRatings=!cachedOnly&&!recap.isEmpty()&&widgets(c,0).length>0&&
        now-Math.max(ratingRequest,prefs(c).getLong("ratedAt",0))>=30*60000L;
    java.util.concurrent.atomic.AtomicInteger pending=new java.util.concurrent.atomic.AtomicInteger(
        1+(needsTable?1:0)+(needsRatings?1:0));
    Runnable done=()->{if(pending.decrementAndGet()==0)result.finish();};
    boolean boundary=intent.getBooleanExtra("alarm",false)&&now>=prefs(c).getLong("boundary",Long.MAX_VALUE);
    if(initial||boundary||cachedOnly){
      worker.execute(()->{
        try{draw(c,prefs(c).getBoolean("failed",false));}catch(Exception ignored){}
        finally{if(cachedOnly)done.run();}
      });
    }
    if(!cachedOnly)network.execute(()->{
      String snapshot=null;
      Exception failure=null;
      try{snapshot=download("matches?select=id,kickoff,home,away,home_score,away_score,status,live_since,commentary,clock:desk-%3Eclock&order=kickoff.desc&limit=100");}catch(Exception e){failure=e;}
      final String data=snapshot;
      final Exception error=failure;
      worker.execute(()->{
        try{
          if(error!=null)throw error;
          save(c,data,now);
        }catch(Exception e){
          android.util.Log.w("MolossoWidget","Calendar refresh failed: "+e.getClass().getSimpleName());
          try{
            if(now>=prefs(c).getLong("time",0)&&installed(c)){
              prefs(c).edit().putBoolean("failed",true).apply();
              draw(c,true);
              if(!intent.getBooleanExtra("retry",false)){
                // One recovery attempt while the phone is awake. Keep the kickoff alarm separate.
                AlarmManager alarm=(AlarmManager)c.getSystemService(Context.ALARM_SERVICE);
                alarm.set(AlarmManager.ELAPSED_REALTIME,SystemClock.elapsedRealtime()+60000L,retry(c));
              }
            }
          }catch(Exception ignored){}
        }finally{done.run();}
      });
    });
    if(needsTable){
      tableRequest=now;
      network.execute(()->{
        try{
          String rows=download("standings?select=season,team,points,position&order=season.desc,position.asc&limit=100");
          updateTable(c,rows,now);
        }catch(Exception e){android.util.Log.w("MolossoWidget","Standings unavailable");}
        finally{worker.execute(done);}
      });
    }
    if(needsRatings){
      ratingRequest=now;
      network.execute(()->{
        try{
          String totals=download("rating_totals?select=vote_count,rating_sum,players(name)&vote_count=gt.0&match_id=eq."+recap);
          String star=WidgetViews.winner(new JSONArray(totals));
          worker.execute(()->{
            SharedPreferences p=prefs(c);
            if(!recap.equals(p.getString("recap","")))return;
            p.edit().putString("winner",star).putLong("ratedAt",now).apply();
            try{if(installed(c))draw(c,p.getBoolean("failed",false));}catch(Exception ignored){}
          });
        }catch(Exception e){android.util.Log.w("MolossoWidget","Ratings unavailable");}
        finally{worker.execute(done);}
      });
    }
  }
  private static String download(String query) throws Exception {
    URL url=new URL(MatchConfig.URL+"/rest/v1/"+query);
    HttpsURLConnection http=(HttpsURLConnection)url.openConnection();
    http.setInstanceFollowRedirects(false);
    http.setConnectTimeout(3500);http.setReadTimeout(4200);
    http.setRequestProperty("apikey",MatchConfig.KEY);
    if(!MatchConfig.KEY.startsWith("sb_publishable_"))http.setRequestProperty("Authorization","Bearer "+MatchConfig.KEY);
    try{
      int status=http.getResponseCode();
      if(status!=200){
        android.util.Log.w("MolossoWidget","Calendar HTTP "+status);
        throw new java.io.IOException();
      }
      try(InputStream input=http.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
        byte[] chunk=new byte[4096];int read;
        while((read=input.read(chunk))!=-1){
          if(out.size()+read>512000)throw new java.io.IOException();
          out.write(chunk,0,read);
        }
        return out.toString("UTF-8");
      }
    }finally{http.disconnect();}
  }
  private static void save(Context c,String json,long time) throws Exception {
    SharedPreferences p=prefs(c);
    if(time<p.getLong("time",0))return;
    JSONArray games=new JSONArray(json);
    if(games.length()==0||games.length()>100)throw new java.io.IOException();
    for(int i=0;i<games.length();i++){
      JSONObject g=games.getJSONObject(i);
      String status=g.getString("status");
      if(!g.getString("id").matches("[a-zA-Z0-9_-]{1,100}")||MatchTime.parse(g.getString("kickoff"))==0||
          !status.matches("scheduled|live|finished")||
          "Nocerina".equals(g.getString("home"))=="Nocerina".equals(g.getString("away"))||
          (!status.equals("scheduled")&&(g.getInt("home_score")<0||g.getInt("away_score")<0)))
        throw new java.io.IOException();
    }
    WidgetViews.detectGoal(p,games,time);
    p.edit().putString("games",json).putLong("time",time).putBoolean("failed",false).apply();
    if(installed(c)){
      ((AlarmManager)c.getSystemService(Context.ALARM_SERVICE)).cancel(retry(c));
      draw(c,false);
    }
  }
  static int logo(Context c,String club){
    String id=Normalizer.normalize(club,Normalizer.Form.NFD).replaceAll("\\p{M}","")
      .toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+","_");
    if(id.equals("nocerina"))return R.drawable.mol_nocerina;
    if(id.equals("real_normanna"))id="puteoli_real_normanna";
    int res=c.getResources().getIdentifier("mol_"+id,"drawable",c.getPackageName());
    return res!=0?res:R.drawable.mol_crest;
  }
  private static void draw(Context c,boolean failed) throws Exception{
    SharedPreferences p=prefs(c);
    JSONArray games=new JSONArray(p.getString("games","[]"));
    long now=System.currentTimeMillis();
    MatchTime choice=new MatchTime();
    for(int i=0;i<games.length();i++){
      JSONObject g=games.getJSONObject(i);
      choice.consider(i,MatchTime.parse(g.optString("kickoff")),g.optString("status"),now);
    }
    int index=choice.pick(now);
    JSONObject game=index<0?null:games.getJSONObject(index);
    String recap=choice.last>=0&&MatchTime.yesterday(choice.lastAt,now)
        ?games.getJSONObject(choice.last).getString("id"):"";
    if(!recap.equals(p.getString("recap",""))){
      p.edit().putString("recap",recap).remove("winner").remove("ratedAt").apply();
    }
    AlarmManager alarm=(AlarmManager)c.getSystemService(Context.ALARM_SERVICE);
    PendingIntent wake=refresh(c,2);
    alarm.cancel(wake);
    long boundary=Long.MAX_VALUE;
    if(game!=null){
      long start=MatchTime.parse(game.getString("kickoff"));
      if(index==choice.next){
        boundary=start;
        alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,start,wake);
      }else if(index==choice.live||index==choice.waiting){
        alarm.set(AlarmManager.RTC,now+120000L,wake);
      }else if(choice.next>=0){
        alarm.set(AlarmManager.RTC,Math.min(start+12*MatchTime.HOUR,choice.nextAt-90*60000L),wake);
      }
    }
    if(p.getLong("boundary",Long.MAX_VALUE)!=boundary)p.edit().putLong("boundary",boundary).apply();
    long flash=p.getLong("flashUntil",0);
    if(flash>now)alarm.set(AlarmManager.RTC,flash,repaint(c));
    AppWidgetManager manager=AppWidgetManager.getInstance(c);
    for(int i=0;i<providers.length;i++){
      int[] ids=widgets(c,i);
      if(ids.length==0)continue;
      try{
        if(i==3)WidgetViews.table(c,ids);
        else manager.updateAppWidget(ids,WidgetViews.match(c,i,game,now,failed,refresh(c,1)));
      }catch(Exception e){android.util.Log.w("MolossoWidget","Layout "+i,e);}
    }
  }
}
