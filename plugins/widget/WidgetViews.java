package it.molossolive.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

final class WidgetViews {
  static final int[] layouts={R.layout.mol_match,R.layout.mol_heart,R.layout.mol_strip,R.layout.mol_table,R.layout.mol_identity};
  private static final String[] quotes={
    "Ovunque tu sia, il San Francesco è casa tua.",
    "Nocera, la mia voce la riconosci tra mille.",
    "La prima volta in curva non si scorda mai.",
    "Due colori, tutte le domeniche della mia vita.",
    "Ogni trasferta comincia da Nocera.",
    "Il rumore più bello è il boato della Sud.",
    "Porto Nocera con me, anche lontano da qui.",
    "Di padre in figlio, dal 1910.",
    "La domenica ha il colore della tua sciarpa.",
    "Novanta minuti, una città che canta."
  };

  static void theme(RemoteViews v,int type,int theme,int day){
    int bg=R.drawable.mol_widget_bg;
    if(type==0)bg=R.drawable.mol_night;
    if(type==4)bg=new int[]{R.drawable.mol_dusk,R.drawable.mol_stands,R.drawable.mol_night}[day%3];
    if(theme==1)bg=R.drawable.mol_oled;
    if(theme==2)bg=R.drawable.mol_heritage;
    v.setInt(R.id.mol_root,"setBackgroundResource",bg);
  }

  private static PendingIntent open(Context c,String path){
    Intent i=new Intent(Intent.ACTION_VIEW,Uri.parse("molossolive:///"+path))
      .setClassName(c,c.getPackageName()+".MainActivity")
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP);
    return PendingIntent.getActivity(c,1,i,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  }

  private static int goals(JSONObject g){
    return g.optInt("Nocerina".equals(g.optString("home"))?"home_score":"away_score",0);
  }
  static void detectGoal(SharedPreferences prefs,JSONArray games,long now){
    try{
      JSONArray previous=new JSONArray(prefs.getString("games","[]"));
      for(int i=0;i<games.length();i++){
        JSONObject next=games.getJSONObject(i);
        if(!"live".equals(next.optString("status")))continue;
        for(int j=0;j<previous.length();j++){
          JSONObject old=previous.getJSONObject(j);
          if(!old.getString("id").equals(next.getString("id")))continue;
          if(goals(next)==goals(old))break;
          boolean goal=goals(next)>goals(old)&&now-prefs.getLong("time",0)<5*60000L;
          prefs.edit().putString("flashId",next.getString("id"))
            .putLong("flashUntil",goal?now+60000L:0).apply();
          break;
        }
      }
    }catch(Exception ignored){ /* Recover even with a malformed old cache. */ }
  }

  static String winner(JSONArray totals)throws Exception{
    double best=0;
    int most=0;
    String name="";
    for(int i=0;i<totals.length();i++){
      JSONObject total=totals.getJSONObject(i);
      JSONObject player=total.optJSONObject("players");
      int votes=total.optInt("vote_count");
      if(player==null||votes<=0)continue;
      double average=total.getDouble("rating_sum")/votes;
      String candidate=player.optString("name");
      if(average>best||(average==best&&(votes>most||votes==most&&candidate.compareToIgnoreCase(name)<0))){
        name=candidate;best=average;most=votes;
      }
    }
    return name.isEmpty()?"":"★ "+name+" · "+String.format(Locale.ITALIAN,"%.1f",best);
  }

  private static String scorer(JSONObject g,JSONObject report){
    if(report==null||report.optInt("home",-1)!=g.optInt("home_score")||
        report.optInt("away",-1)!=g.optInt("away_score"))return "";
    JSONArray events=report.optJSONArray("events");
    if(events==null)return "";
    int latest=-2;
    String label="";
    for(int i=0;i<events.length();i++){
      JSONObject e=events.optJSONObject(i);
      if(e==null||!"goal".equals(e.optString("kind"))||e.isNull("player"))continue;
      int minute=e.optInt("minute",-1),added=e.optInt("added");
      if(minute+added<=latest)continue;
      latest=minute+added;
      label=(minute<0?"Gol · ":minute+(added>0?"+"+added:"")+"′ · ")+e.optString("player");
    }
    return label;
  }

  private static String abbreviation(String club){
    if(club.equals("Virtus Francavilla"))return "VFR";
    String letters=club.replaceAll("[^A-Za-zÀ-ÿ]","").toUpperCase(Locale.ITALIAN);
    return letters.substring(0,Math.min(letters.length(),3));
  }

  private static String liveClock(RemoteViews v,JSONObject game,JSONObject report,long now,long start,boolean strip){
    JSONObject manual=game.optJSONObject("clock");
    String phase=manual!=null?manual.optString("phase"):report!=null?report.optString("phase"):game.optString("manual_phase",game.optString("phase"));
    if("break".equals(phase))return strip?"INT.":"INTERVALLO";
    if("end".equals(phase))return strip?"ATTESA":"ATTESA FINALE";
    long liveSince=MatchTime.parse(game.optString("live_since"));
    long firstSince=report==null?0:MatchTime.parse(report.optString("first_since"));
    long origin=firstSince>0&&firstSince<=now?firstSince:
      (liveSince>0&&(liveSince<start||liveSince>start+300000)?liveSince:start);
    long elapsed=Math.max(0,now-origin)/1000;
    boolean second="second".equals(phase);
    int endFirst=2700+60*(report==null?3:report.optInt("first_added",3));
    if(manual!=null){
      long at=MatchTime.parse(manual.optString("at"));
      if(at==0)return "LIVE";
      elapsed=manual.optInt("seconds")+Math.max(0,now-at)/1000;
    }else{
      if(!second&&elapsed>=endFirst+900)second=true;
      if(second){
        long restart=report==null?0:MatchTime.parse(report.optString("second_since"));
        elapsed=2700+Math.max(0,restart>0?(now-restart)/1000:elapsed-endFirst-900);
      }else if(elapsed>=endFirst&&!"first".equals(phase))return strip?"≈ INT.":"≈ INTERVALLO";
      if(report!=null&&report.optInt("minute")>0&&second=="second".equals(phase)){
        long checked=MatchTime.parse(report.optString("checked"));
        if(checked>0&&checked<=now)elapsed=Math.max(elapsed,60L*(report.optInt("minute")+report.optInt("added")-1)+(now-checked)/1000);
      }
    }
    if(elapsed>=7200)return "LIVE";
    v.setViewVisibility(R.id.mol_elapsed,View.VISIBLE);
    v.setChronometer(R.id.mol_elapsed,SystemClock.elapsedRealtime()-elapsed*1000,manual==null?"≈ %s":null,true);
    if(elapsed>=(second?5400:2700))return strip?"REC.":"RECUPERO";
    return (strip?"":"● LIVE · ")+(second?"2° T":"1° T");
  }

  static RemoteViews match(Context c,int type,JSONObject game,long now,boolean failed,PendingIntent refresh){
    SharedPreferences p=MatchWidget.prefs(c);
    RemoteViews v=new RemoteViews(c.getPackageName(),layouts[type]);
    int day=Integer.parseInt(MatchTime.format(now,"D"));
    theme(v,type,p.getInt("theme",0),day);
    boolean premium=type==0,heart=type==1,strip=type==2;
    String date=MatchTime.format(now,"EEE dd MMM").toUpperCase(Locale.ITALIAN);
    v.setOnClickPendingIntent(R.id.mol_root,open(c,""));
    if(type==4){
      v.setTextViewText(R.id.mol_day,date);
      v.setTextViewText(R.id.mol_quote,quotes[day%quotes.length]);
      String text="NOCERA INFERIORE   /   1910";
      if(game!=null){
        String pair=game.optString("home")+" – "+game.optString("away");
        long start=MatchTime.parse(game.optString("kickoff"));
        String when=MatchTime.dayLabel(start,now);
        text="scheduled".equals(game.optString("status"))?when+"  ·  "+pair:pair+"   "+game.optInt("home_score")+" – "+game.optInt("away_score");
      }
      v.setTextViewText(R.id.mol_detail,text);
      return v;
    }
    if(premium)v.setOnClickPendingIntent(R.id.mol_refresh,refresh);
    v.setViewVisibility(R.id.mol_score,View.VISIBLE);
    v.setViewVisibility(R.id.mol_clock,View.GONE);
    v.setChronometer(R.id.mol_clock,0,null,false);
    if(!heart){
      v.setViewVisibility(R.id.mol_date,View.VISIBLE);
      v.setViewVisibility(R.id.mol_elapsed,View.GONE);
      v.setChronometer(R.id.mol_elapsed,0,null,false);
    }
    if(premium)v.setViewVisibility(R.id.mol_action,View.VISIBLE);
    if(game==null){
      v.setTextViewText(R.id.mol_status,failed?"RIPROVA":"ATTESA");
      if(premium){
        v.setTextViewText(R.id.mol_detail,"");
        v.setTextViewText(R.id.mol_info,"Apri per sincronizzare");
        v.setViewVisibility(R.id.mol_action,View.GONE);
      }
      if(strip)v.setTextViewText(R.id.mol_date,"");
      return v;
    }
    String home=game.optString("home"),away=game.optString("away"),state=game.optString("status");
    boolean live=state.equals("live"),scheduled=state.equals("scheduled");
    long start=MatchTime.parse(game.optString("kickoff"));
    boolean upcoming=scheduled&&start>now;
    JSONObject report=game.optJSONObject("commentary");
    String label=live?"● LIVE":upcoming?"AL VIA":scheduled?"ATTESA":"FINALE";
    String path="partita?id="+Uri.encode(game.optString("id"));
    v.setOnClickPendingIntent(R.id.mol_root,open(c,path));
    if(!heart){
      v.setImageViewResource(R.id.mol_home_badge,MatchWidget.logo(c,home));
      v.setImageViewResource(R.id.mol_away_badge,MatchWidget.logo(c,away));
      v.setTextViewText(R.id.mol_home,strip?abbreviation(home):home);
      v.setTextViewText(R.id.mol_away,strip?abbreviation(away):away);
      if(live)label=liveClock(v,game,report,now,start,strip);
      v.setTextViewText(R.id.mol_date,strip?(live?"":MatchTime.format(start,"dd/MM")):
         MatchTime.format(start,"EEE dd MMM · HH:mm").toUpperCase(Locale.ITALIAN));
      if(strip&&live)v.setViewVisibility(R.id.mol_date,View.GONE);
    }else{
      v.setTextViewText(R.id.mol_detail,abbreviation(home)+"  /  "+abbreviation(away));
      if(live)label=MatchTime.liveLabel(game.optJSONObject("clock")!=null?game.optJSONObject("clock").optString("phase"):report==null?"":report.optString("phase"));
    }
    if(!strip){
      v.setInt(R.id.mol_status,"setBackgroundResource",live?R.drawable.mol_live:R.drawable.mol_pill);
      v.setTextColor(R.id.mol_status,live?0xffffffff:0xffffdf9c);
    }
    v.setTextViewText(R.id.mol_status,label);
    if(upcoming){
      v.setViewVisibility(R.id.mol_clock,View.VISIBLE);
      v.setViewVisibility(R.id.mol_score,View.GONE);
      v.setChronometerCountDown(R.id.mol_clock,true);
      v.setChronometer(R.id.mol_clock,SystemClock.elapsedRealtime()+start-now,null,true);
    }else{
      v.setTextViewText(R.id.mol_score,scheduled?"VS":game.optInt("home_score")+" – "+game.optInt("away_score"));
    }
    if(premium){
      String detail=scheduled?MatchTime.dayLabel(start,now):scorer(game,report);
      if(live&&p.getLong("flashUntil",0)>now&&p.getString("flashId","").equals(game.optString("id"))){
        detail="GOOOL MOLOSSO!";
        v.setInt(R.id.mol_root,"setBackgroundResource",R.drawable.mol_heritage);
      }
      v.setTextViewText(R.id.mol_detail,detail);
      v.setTextViewText(R.id.mol_info,(failed?"Dati salvati · ":"Agg. ")+MatchTime.format(p.getLong("time",0),"dd/MM HH:mm"));
      boolean radio=MatchTime.radioWindow(start,now)&&!"finished".equals(state);
      boolean finished="finished".equals(state);
      String winner=p.getString("winner","");
      if(!winner.isEmpty()&&!live&&!radio&&!p.getString("recap","").isEmpty()){
        v.setTextViewText(R.id.mol_detail,winner);
        v.setTextViewText(R.id.mol_action,"Pagelle  ›");
        v.setOnClickPendingIntent(R.id.mol_action,open(c,"pagelle"));
        return v;
      }
      v.setTextViewText(R.id.mol_action,radio?"Radio  ›":finished?"Pagelle  ›":"Calendario  ›");
      v.setOnClickPendingIntent(R.id.mol_action,open(c,radio?"radio":finished?"pagelle":"campionato?vista=calendario"));
    }
    return v;
  }

  private static final int[] rows={R.id.mol_row0,R.id.mol_row1,R.id.mol_row2,R.id.mol_row3,R.id.mol_row4};
  private static final int[] ranks={R.id.mol_rank0,R.id.mol_rank1,R.id.mol_rank2,R.id.mol_rank3,R.id.mol_rank4};
  private static final int[] badges={R.id.mol_badge0,R.id.mol_badge1,R.id.mol_badge2,R.id.mol_badge3,R.id.mol_badge4};
  private static final int[] teams={R.id.mol_team0,R.id.mol_team1,R.id.mol_team2,R.id.mol_team3,R.id.mol_team4};
  private static final int[] points={R.id.mol_pts0,R.id.mol_pts1,R.id.mol_pts2,R.id.mol_pts3,R.id.mol_pts4};
  private static final int[] form={R.id.mol_form0,R.id.mol_form1,R.id.mol_form2,R.id.mol_form3,R.id.mol_form4};

  static void example(RemoteViews v,int type){
    if(type==4)return;
    if(type==3){
      String[] clubs={"Martina","Barletta","Nocerina","Nardò","Francavilla"};
      for(int i=0;i<5;i++){
        v.setTextViewText(ranks[i],(i+3)+".");
        v.setTextViewText(teams[i],clubs[i]);
        v.setTextViewText(points[i],Integer.toString(32-i));
        v.setViewVisibility(badges[i],View.GONE);
        v.setTextViewText(form[i],new String[]{"V","P","S","V","V"}[i]);
      }
      v.setInt(rows[2],"setBackgroundColor",0xffa40f30);
      return;
    }
    v.setTextViewText(R.id.mol_score,"2 – 1");
    v.setTextViewText(R.id.mol_status,"● LIVE");
    if(type==1){v.setTextViewText(R.id.mol_detail,"NOC  /  FRA");return;}
    v.setImageViewResource(R.id.mol_away_badge,R.drawable.mol_francavilla);
    v.setTextViewText(R.id.mol_away,type==2?"FRA":"Francavilla");
    v.setTextViewText(R.id.mol_date,type==2?"67′":"2° TEMPO");
    if(type==0){
      v.setTextViewText(R.id.mol_detail,"64′ · Vitelli");
      v.setTextViewText(R.id.mol_action,"Radio  ›");
    }
  }

  static void table(Context c,int[] ids)throws Exception{
    SharedPreferences p=MatchWidget.prefs(c);
    RemoteViews v=new RemoteViews(c.getPackageName(),R.layout.mol_table);
    theme(v,3,p.getInt("theme",0),0);
    v.setOnClickPendingIntent(R.id.mol_root,open(c,"campionato?vista=classifica"));
    JSONArray data=new JSONArray(p.getString("table","[]"));
    int season=0,index=-1;
    for(int i=0;i<data.length();i++){
      JSONObject team=data.getJSONObject(i);
      if("Nocerina".equals(team.optString("team")))season=Math.max(season,team.optInt("season"));
    }
    ArrayList<JSONObject> league=new ArrayList<>();
    for(int i=0;i<data.length();i++){
      JSONObject team=data.getJSONObject(i);
      if(team.optInt("season")==season)league.add(team);
    }
    league.sort(Comparator.comparingInt(t->t.optInt("position")));
    for(int i=0;i<league.size();i++)if("Nocerina".equals(league.get(i).optString("team")))index=i;
    int first=MatchTime.firstRow(index,league.size());
    for(int i=0;i<5;i++){
      boolean show=index>=0&&first+i<league.size();
      v.setViewVisibility(rows[i],show?View.VISIBLE:View.GONE);
      if(!show)continue;
      JSONObject t=league.get(first+i);
      String club=t.getString("team");
      boolean mine=first+i==index;
      v.setInt(rows[i],"setBackgroundColor",mine?0xffa40f30:0x00000000);
      v.setTextViewText(ranks[i],t.getInt("position")+".");
      v.setImageViewResource(badges[i],MatchWidget.logo(c,club));
      v.setTextViewText(teams[i],club);
      v.setTextViewText(points[i],Integer.toString(t.getInt("points")));
    }
    String gap="Apri la classifica";
    if(index>=0){
      gap=MatchTime.format(p.getLong("tableTime",0),"dd/MM HH:mm");
      if(league.size()>=8){
        int pts=league.get(index).getInt("points");
        int cut=league.size()-6;
        if(index<5)gap=index==0?"Capolista":"Playoff";
        else if(index>=cut)gap=(league.get(cut-1).getInt("points")-pts)+" pt alla salvezza";
        else {
          int play=league.get(4).getInt("points")-pts;
          int risk=pts-league.get(cut).getInt("points");
          gap=play<=risk?play+" pt dai playoff":"+"+risk+" sui playout";
        }
      }
    }
    v.setTextViewText(R.id.mol_gap,gap);
    JSONArray games=new JSONArray(p.getString("games","[]"));
    ArrayList<JSONObject> finished=new ArrayList<>();
    for(int i=0;i<games.length();i++){
      JSONObject g=games.getJSONObject(i);
      if(g.optString("id").startsWith("d-"+season+"-")&&"finished".equals(g.optString("status")))finished.add(g);
    }
    finished.sort((a,b)->b.optString("kickoff").compareTo(a.optString("kickoff")));
    for(int i=0;i<5;i++){
      if(i>=finished.size()){v.setTextViewText(form[i],"·");continue;}
      JSONObject g=finished.get(Math.min(5,finished.size())-1-i);
      int diff=g.getInt("home_score")-g.getInt("away_score");
      if(!"Nocerina".equals(g.getString("home")))diff=-diff;
      v.setTextViewText(form[i],diff>0?"V":diff<0?"S":"P");
      v.setTextColor(form[i],diff>0?0xff75f5b5:diff<0?0xffff8298:0xffffdb91);
    }
    v.setTextViewText(R.id.mol_info,index<0?"In attesa dei dati":"Forma · "+MatchTime.format(p.getLong("tableTime",0),"dd/MM HH:mm"));
    AppWidgetManager.getInstance(c).updateAppWidget(ids,v);
  }
}
