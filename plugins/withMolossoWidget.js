const fs=require('node:fs');
const path=require('node:path');
const {withAndroidManifest,withDangerousMod,withAppBuildGradle,withMainApplication}=require('expo/config-plugins');

function publicConfig(){
  const url=process.env.EXPO_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/,'')||'';
  const key=process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim()||'';
  if(!url||!key)return {url:'',key:''};
  let valid=/^sb_publishable_[\w-]{16,}$/.test(key);
  if(!valid&&/^[\w-]+\.[\w-]+\.[\w-]+$/.test(key)){
    try{valid=JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString()).role==='anon'}catch{}
  }
  if(!valid||!/^https:\/\/[a-z\d-]+\.supabase\.co$/.test(url))throw Error('Widget: usa solo URL Supabase e chiave pubblica');
  return {url,key};
}

module.exports=function withMolossoWidget(config){
  const pkg=config.android.package;
  config=withAndroidManifest(config,c=>{
    const manifest=c.modResults.manifest, app=manifest.application[0];
    manifest.$['xmlns:tools']='http://schemas.android.com/tools';
    const receivers={match:'',heart:'$Heart',strip:'$Strip',table:'$Table',identity:'$Identity'};
    for(const [layout,suffix] of Object.entries(receivers)){
      const receiver=pkg+'.MatchWidget'+suffix;
      app.receiver=(app.receiver||[]).filter(r=>r.$['android:name']!==receiver);
      app.receiver.push({
        $:{'android:name':receiver,'android:exported':'false','android:label':'@string/mol_title_'+layout},
        'intent-filter':[{action:[{$:{'android:name':'android.appwidget.action.APPWIDGET_UPDATE'}}]}],
        'meta-data':[{$:{'android:name':'android.appwidget.provider','android:resource':'@xml/mol_'+layout+'_info'}}]
      });
    }
    // Exactly one FCM handler. The subclass always delegates to Expo first.
    const expo='expo.modules.notifications.service.ExpoFirebaseMessagingService', push=pkg+'.MatchPushService';
    app.service=(app.service||[]).filter(r=>![expo,push].includes(r.$['android:name']));
    app.service.push({$:{'android:name':expo,'tools:node':'remove'}},
      {$:{'android:name':push,'android:exported':'false'},
       'intent-filter':[{$:{'android:priority':'-1'},action:[{$:{'android:name':'com.google.firebase.MESSAGING_EVENT'}}]}]});
    return c;
  });
  config=withAppBuildGradle(config,c=>{
    if(!c.modResults.contents.includes('// Molosso widget dependencies')){
      const version=require('expo-notifications/package.json').version;
      c.modResults.contents+="\n// Molosso widget dependencies\ndependencies {\n  implementation(findProject(':expo-notifications') ?: 'host.exp.exponent:expo.modules.notifications:"+version+"')\n  implementation 'com.google.firebase:firebase-messaging:24.0.1'\n}\n";
    }
    return c;
  });
  config=withMainApplication(config,c=>{
    const tag='PackageList(this).packages.apply {';
    if(!c.modResults.contents.includes('add(MatchWidgetPackage())')){
      if(!c.modResults.contents.includes(tag))throw Error('Verifica template MainApplication.kt del widget');
      c.modResults.contents=c.modResults.contents.replace(tag,tag+'\n              add(MatchWidgetPackage())');
    }
    return c;
  });
  return withDangerousMod(config,['android',async c=>{
    const {url,key}=publicConfig();
    const root=c.modRequest.projectRoot;
    const main=path.join(c.modRequest.platformProjectRoot,'app/src/main');
    const java=path.join(main,'java',...pkg.split('.'));
    const res=path.join(main,'res');
    fs.mkdirSync(java,{recursive:true});
    for(const name of ['MatchWidget','MatchWidgetPackage','MatchPushService','MatchTime','WidgetViews']){
      fs.copyFileSync(path.join(__dirname,'widget',name+'.java'),path.join(java,name+'.java'));
    }
    fs.writeFileSync(path.join(java,'MatchConfig.java'),'package '+pkg+';\nfinal class MatchConfig { static final String URL='+JSON.stringify(url)+', KEY='+JSON.stringify(key)+'; }\n');
    fs.cpSync(path.join(__dirname,'widget/res'),res,{recursive:true});
    const img=path.join(res,'drawable-nodpi');
    fs.mkdirSync(img,{recursive:true});
    for(const file of fs.readdirSync(path.join(root,'assets/opponents')).filter(f=>f.endsWith('.png'))){
      fs.copyFileSync(path.join(root,'assets/opponents',file),path.join(img,'mol_'+file.replaceAll('-','_')));
    }
    // Same shield as ClubBadge. Compile it once for both the picker and the launcher.
    const sharp=require('sharp');
    // Prepare the Home backgrounds once, so the launcher can use resource IDs.
    const tint=Buffer.from(`<svg width="840" height="380" xmlns="http://www.w3.org/2000/svg">
      <defs><linearGradient id="t" x2="0" y2="1"><stop stop-color="#320414" stop-opacity=".85"/>
        <stop offset=".52" stop-color="#0b060e" stop-opacity=".56"/>
        <stop offset="1" stop-color="#0c050e" stop-opacity=".97"/></linearGradient></defs>
      <rect width="840" height="380" fill="url(#t)"/>
      <rect x="2" y="2" width="836" height="376" rx="50" fill="none" stroke="#ffb985" stroke-opacity=".38" stroke-width="3"/>
    </svg>`);
    const edge=Buffer.from('<svg width="840" height="380" xmlns="http://www.w3.org/2000/svg"><rect width="840" height="380" rx="52"/></svg>');
    for(const [name,file] of Object.entries({night:'san-francesco-sera.jpg',dusk:'tramonto.png',stands:'san-francesco.jpg'})){
      await sharp(path.join(root,'assets/matchday',file)).resize(840,380).ensureAlpha()
        .composite([{input:tint},{input:edge,blend:'dest-in'}]).webp({quality:86})
        .toFile(path.join(img,'mol_'+name+'.webp'));
    }
    const mask=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="227" height="290" viewBox="110 80 227 290">'+
      '<path fill="white" d="M223.5 81 Q260 119 333 116 C345 231 302 330 223.5 368 C145 330 102 231 114 116 Q187 119 223.5 81Z"/></svg>');
    await sharp(path.join(root,'assets/brand/nocerina.png'))
      .extract({left:110,top:80,width:227,height:290}).ensureAlpha()
      .composite([{input:mask,blend:'dest-in'}]).png().toFile(path.join(img,'mol_nocerina.png'));
    fs.copyFileSync(path.join(root,'assets/images/crest.png'),path.join(img,'mol_crest.png'));
    return c;
  }]);
};
