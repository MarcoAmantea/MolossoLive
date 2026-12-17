package it.molossolive.app;

/** Run with -ea after compiling together with plugins/widget/MatchTime.java. */
public class WidgetTimeTest {
  public static void main(String[] args) {
    long h=MatchTime.HOUR;
    long now=MatchTime.parse("2026-12-20T14:00:00.000Z");
    assert now>0 && now==MatchTime.parse("2026-12-20T15:00:00+01:00");
    assert MatchTime.format(now,"HH:mm").equals("15:00");
    assert MatchTime.format(MatchTime.parse("2026-08-05T13:00:00Z"),"HH:mm").equals("15:00");
    assert MatchTime.parse("missing")==0;
    assert MatchTime.liveLabel("break").equals("INTERVALLO");
    assert MatchTime.liveLabel("second").contains("2°");
    MatchTime m=new MatchTime();
    assert m.pick(now)==-1;
    m.consider(0,now+h*168,"scheduled",now);
    m.consider(1,now-h*24,"finished",now);
    assert m.pick(now)==0;
    m.consider(2,now-2*h,"finished",now);
    assert m.pick(now)==2;
    m.consider(3,now+h,"scheduled",now);
    assert m.pick(now)==3;
    m.consider(4,now,"scheduled",now);
    assert m.pick(now)==4;
    m.consider(5,now-h,"live",now);
    assert m.pick(now)==5;
    MatchTime stale=new MatchTime();
    stale.consider(0,now-6*h,"live",now);
    stale.consider(1,now-4*h,"scheduled",now);
    stale.consider(2,now+3*h,"scheduled",now);
    assert stale.pick(now)==2;
    System.out.println("PASS MatchTime");
  }
}
