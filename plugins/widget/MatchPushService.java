package it.molossolive.app;

import com.google.firebase.messaging.RemoteMessage;
import expo.modules.notifications.service.ExpoFirebaseMessagingService;

// Preserve Expo delivery, channels, listeners and token handling for every push.
public final class MatchPushService extends ExpoFirebaseMessagingService {
  @Override public void onMessageReceived(RemoteMessage message){
    super.onMessageReceived(message);
    String body=message.getData().get("body");
    if((body!=null && body.contains("matchId")) || message.getData().containsKey("matchId")
        || "gol".equals(message.getData().get("channelId")) || "partita".equals(message.getData().get("channelId")))
      MatchWidget.signal(this);
  }
}
