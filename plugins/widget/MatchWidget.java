package it.molossolive.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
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

public final class MatchWidget extends AppWidgetProvider {
  private static final String UPDATE="it.molossolive.app.MATCH_REFRESH";
  private static final ExecutorService worker=Executors.newSingleThreadExecutor();
  // Never queue Realtime data from the app behind a slow HTTP request.
  private static final ExecutorService network=Executors.newFixedThreadPool(2);
  private static final int FLAGS=PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT;
  private static final Object lock=new Object();
  private static long lastTap;
  private static SharedPreferences prefs(Context c){return c.getSharedPreferences("widget.matches.v1",Context.MODE_PRIVATE);}
  private static int[] widgets(Context c){
    return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c,MatchWidget.class));
  }
  private static PendingIntent refresh(Context c,int id){
    return PendingIntent.getBroadcast(c,id,new Intent(c,MatchWidget.class).setAction(UPDATE).putExtra("manual",id==1).putExtra("alarm",id==2),FLAGS);
  }
  static void signal(Context c){
    if(widgets(c).length>0)c.sendBroadcast(new Intent(c,MatchWidget.class).setAction(UPDATE));
  }
  static void fromApp(Context c,String data){
    long now=System.currentTimeMillis();
    worker.execute(()->{
      try { save(c,data,now); }catch(Exception ignored){}
    });
  }
  @Override public void onDisabled(Context c){
    AlarmManager alarm=(AlarmManager)c.getSystemService(Context.ALARM_SERVICE);
    alarm.cancel(refresh(c,2));
    alarm.cancel(retry(c));
  }
  private static PendingIntent retry(Context c){
    return PendingIntent.getBroadcast(c,3,new Intent(c,MatchWidget.class)
        .setAction(UPDATE).putExtra("retry",true),FLAGS);
  }
  @Override public void onReceive(Context context,Intent intent){
    String action=intent.getAction();
    if(!UPDATE.equals(action)&&!AppWidgetManager.ACTION_APPWIDGET_UPDATE.equals(action)){
      super.onReceive(context,intent);return;
    }
    Context c=context.getApplicationContext();
    if(widgets(c).length==0)return;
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
    boolean boundary=intent.getBooleanExtra("alarm",false)&&now>=prefs(c).getLong("boundary",Long.MAX_VALUE);
    if(initial||boundary||MatchConfig.URL.isEmpty()){
      worker.execute(()->{
        try{draw(c,false);}catch(Exception ignored){}
        finally{if(MatchConfig.URL.isEmpty())result.finish();}
      });
    }
    if(MatchConfig.URL.isEmpty())return;
    network.execute(()->{
      String snapshot=null;
      Exception failure=null;
      try{snapshot=download();}catch(Exception e){failure=e;}
      final String data=snapshot;
      final Exception error=failure;
      worker.execute(()->{
        try{
          if(error!=null)throw error;
          save(c,data,now);
        }catch(Exception e){
          android.util.Log.w("MolossoWidget","Calendar refresh failed: "+e.getClass().getSimpleName());
          try{
            if(now>=prefs(c).getLong("time",0)&&widgets(c).length>0){
              draw(c,true);
              if(!intent.getBooleanExtra("retry",false)){
                // One recovery attempt while the phone is awake. Keep the kickoff alarm separate.
                AlarmManager alarm=(AlarmManager)c.getSystemService(Context.ALARM_SERVICE);
                alarm.set(AlarmManager.ELAPSED_REALTIME,SystemClock.elapsedRealtime()+60000L,retry(c));
              }
            }
          }catch(Exception ignored){}
        }finally{result.finish();}
      });
    });
  }
  private static String download() throws Exception {
    // Public fixtures only. Do not copy the user's session into the widget.
    URL url=new URL(MatchConfig.URL+"/rest/v1/matches?select=id,kickoff,home,away,home_score,away_score,status,phase:commentary-%3E%3Ephase,manual_phase:desk-%3Eclock-%3E%3Ephase&order=kickoff.desc&limit=100");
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
    p.edit().putString("games",json).putLong("time",time).apply();
    if(widgets(c).length>0){
      ((AlarmManager)c.getSystemService(Context.ALARM_SERVICE)).cancel(retry(c));
      draw(c,false);
    }
  }
  private static int logo(Context c,String club){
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
    RemoteViews views=new RemoteViews(c.getPackageName(),R.layout.mol_match);
    String route="molossolive:///";
    AlarmManager alarm=(AlarmManager)c.getSystemService(Context.ALARM_SERVICE);
    PendingIntent wake=refresh(c,2);
    alarm.cancel(wake);
    long boundary=Long.MAX_VALUE;
    if(game!=null){
      long start=MatchTime.parse(game.getString("kickoff"));
      boolean live=index==choice.live, waiting=index==choice.waiting, upcoming=index==choice.next;
      String home=game.getString("home"),away=game.getString("away");
      String phase=game.optString("manual_phase","");
      if(phase.isEmpty()||phase.equals("null"))phase=game.optString("phase","");
      String label=live?MatchTime.liveLabel(phase):upcoming?"AL VIA":waiting?"IN ATTESA":"FINALE";
      views.setTextViewText(R.id.mol_status,label);
      views.setTextColor(R.id.mol_status,live?0xffffffff:0xffffdf9c);
      views.setInt(R.id.mol_status,"setBackgroundResource",live?R.drawable.mol_live:R.drawable.mol_pill);
      views.setTextViewText(R.id.mol_home,home);views.setTextViewText(R.id.mol_away,away);
      views.setImageViewResource(R.id.mol_home_badge,logo(c,home));
      views.setImageViewResource(R.id.mol_away_badge,logo(c,away));
      views.setTextViewText(R.id.mol_date,MatchTime.format(start,"EEE dd MMM · HH:mm").toUpperCase(Locale.ITALIAN));
      views.setViewVisibility(R.id.mol_clock,upcoming?View.VISIBLE:View.GONE);
      views.setViewVisibility(R.id.mol_score,upcoming?View.GONE:View.VISIBLE);
      if(upcoming){
        views.setChronometerCountDown(R.id.mol_clock,true);
        views.setChronometer(R.id.mol_clock,SystemClock.elapsedRealtime()+start-now,null,true);
        boundary=start;
        alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,start,wake);
      }else{
        views.setTextViewText(R.id.mol_score,waiting?"VS":game.getInt("home_score")+" – "+game.getInt("away_score"));
        // A non-wakeup safety check for delayed pushes or fans who opted out.
        // Never wake the phone repeatedly, and stop entirely after the match.
        if(live||waiting)alarm.set(AlarmManager.RTC,now+120000L,wake);
        else if(choice.next>=0)alarm.set(AlarmManager.RTC,Math.min(start+12*MatchTime.HOUR,choice.nextAt-90*60000L),wake);
      }
      String updated=MatchTime.format(p.getLong("time",0),"dd/MM HH:mm");
      views.setTextViewText(R.id.mol_info,(failed?"Dati salvati":"Agg.")+" · "+updated);
      route="molossolive:///partita?id="+Uri.encode(game.getString("id"));
    }else{
      views.setTextViewText(R.id.mol_home,"Nocerina");views.setTextViewText(R.id.mol_away,"–");
      views.setTextViewText(R.id.mol_info,failed?"Dati non disponibili · Riprova":"Apri per sincronizzare");
      views.setTextViewText(R.id.mol_date,"MOLOSSO LIVE");
    }
    if(p.getLong("boundary",Long.MAX_VALUE)!=boundary)p.edit().putLong("boundary",boundary).apply();
    Intent launch=new Intent(Intent.ACTION_VIEW,Uri.parse(route)).setClassName(c,c.getPackageName()+".MainActivity")
       .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP);
    views.setOnClickPendingIntent(R.id.mol_root,PendingIntent.getActivity(c,1,launch,FLAGS));
    views.setOnClickPendingIntent(R.id.mol_refresh,refresh(c,1));
    AppWidgetManager.getInstance(c).updateAppWidget(widgets(c),views);
  }
}
