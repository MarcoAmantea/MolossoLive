package it.molossolive.app;

import java.text.SimpleDateFormat;
import java.util.Locale;
import java.util.TimeZone;

/** Android API 24 compatible. Times arrive as UTC or ISO-8601 with offset. */
final class MatchTime {
  static final long HOUR=3600000L;
  static int firstRow(int index,int total){
    return Math.max(0,Math.min(index-2,total-5));
  }
  static boolean radioWindow(long start,long now){
    return now>=start-90*60000L&&now<start+4*HOUR&&format(start,"yyyyMMdd").equals(format(now,"yyyyMMdd"));
  }
  static boolean yesterday(long start,long now){
    java.util.Calendar day=java.util.Calendar.getInstance(TimeZone.getTimeZone("Europe/Rome"));
    day.setTimeInMillis(now);
    day.add(java.util.Calendar.DATE,-1);
    return format(start,"yyyyMMdd").equals(format(day.getTimeInMillis(),"yyyyMMdd"));
  }
  static String dayLabel(long start,long now){
    if(start<=now)return "IN ATTESA";
    if(format(start,"yyyyMMdd").equals(format(now,"yyyyMMdd")))return "OGGI SI GIOCA";
    java.util.Calendar day=java.util.Calendar.getInstance(TimeZone.getTimeZone("Europe/Rome"));
    day.setTimeInMillis(now);
    long localNow=now+day.getTimeZone().getOffset(now);
    long localStart=start+day.getTimeZone().getOffset(start);
    long n=localStart/(24*HOUR)-localNow/(24*HOUR);
    return n==1?"DOMANI IN CAMPO":"TRA "+n+" GIORNI";
  }
  static String liveLabel(String phase) {
    if("break".equals(phase))return "INTERVALLO";
    if("first".equals(phase))return "● LIVE · 1° T";
    if("second".equals(phase))return "● LIVE · 2° T";
    if("end".equals(phase))return "ATTESA FINALE";
    return "● LIVE";
  }
  static long parse(String value) {
    try {
      String iso=value.replaceFirst("\\.\\d+","").replaceFirst("Z$","+0000")
        .replaceFirst("([+-]\\d{2}):(\\d{2})$","$1$2");
      SimpleDateFormat parser=new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssZ",Locale.US);
      parser.setLenient(false);
      return parser.parse(iso).getTime();
    } catch (Exception e) {return 0;}
  }
  static String format(long time,String pattern) {
    SimpleDateFormat f=new SimpleDateFormat(pattern,Locale.ITALIAN);
    f.setTimeZone(TimeZone.getTimeZone("Europe/Rome"));
    return f.format(new java.util.Date(time));
  }
  int live=-1,waiting=-1,next=-1,last=-1;
  long liveAt=0,waitingAt=0,nextAt=Long.MAX_VALUE,lastAt=0;
  void consider(int index,long start,String status,long now){
    if(start<=0)return;
    long age=now-start;
    if(status.equals("live")&&age>=-900000&&age<4*HOUR&&start>liveAt){live=index;liveAt=start;}
    if(status.equals("scheduled")){
      if(age>=0&&age<4*HOUR&&start>waitingAt){waiting=index;waitingAt=start;}
      if(age<0&&start<nextAt){next=index;nextAt=start;}
    }
    if(status.equals("finished")&&age>=0&&start>lastAt){last=index;lastAt=start;}
  }
  int pick(long now){
    if(live>=0)return live;
    if(waiting>=0)return waiting;
    if(next>=0&&(last<0||now-lastAt>=12*HOUR||nextAt-now<=90*60000L))return next;
    return last;
  }
}
