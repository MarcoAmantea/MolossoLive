// Exercise the iOS Expo plugins from Windows too. No signing or remote calls.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const plist=require('@expo/plist').default;
const root=path.resolve(__dirname,'..');
const app=require('../app.json').expo;
const eas=require('../eas.json');
const group='com.apple.security.application-groups';
const widget=app.extra.eas.build.experimental.ios.appExtensions[0];
const read=file=>plist.parse(fs.readFileSync(file,'utf8'));
async function main(){
  assert.equal(eas.build.iphone.distribution,'internal');
  assert.equal(eas.build.testflight.distribution,'store');
  assert.equal(eas.build.testflight.ios.autoIncrement,true);
  assert.ok(eas.submit.testflight.ios);
  assert.equal(widget.bundleIdentifier,app.ios.bundleIdentifier+'.widgets');
  assert.deepEqual(widget.entitlements[group],app.ios.entitlements[group]);
  for(const name of ['Widgets','HomeBridge']){
    assert.ok(fs.readFileSync(path.join(root,'plugins/apple',name+'.swift'),'utf8').includes('"'+app.ios.entitlements[group][0]+'"'));
  }
  const icon=await require('sharp')(path.join(root,app.icon)).metadata();
  assert.ok(icon.width===1024&&icon.height===1024&&!icon.hasAlpha,'Controlla l’icona iOS');
  const base=path.join(root,'.expo');
  fs.mkdirSync(base,{recursive:true});
  const tmp=fs.mkdtempSync(path.join(base,'check-ios-'));
  try{
    process.env.EXPO_OFFLINE='1';
    process.env.EXPO_NO_DOTENV='1';
    process.env.EAS_BUILD_PROFILE='iphone';
    process.env.EXPO_PUBLIC_GOOGLE_LOGIN='1';
    process.env.EXPO_PUBLIC_SUPABASE_URL='https://example.supabase.co';
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY='sb_publishable_TEST_ONLY_NOT_VALID_123';
    for(const entry of ['package.json','app.json','plugins','assets']){
      fs.cpSync(path.join(root,entry),path.join(tmp,entry),{recursive:true});
    }
    const template=path.join(path.dirname(require.resolve('expo/package.json')),'template.tgz');
    execFileSync('tar',['-xf',template,'--strip-components=1','package/ios'],{cwd:tmp});
    const {exp}=await require('@expo/prebuild-config').getPrebuildConfigAsync(root,{platforms:['ios'],bundleIdentifier:app.ios.bundleIdentifier});
    await require('expo/config-plugins').compileModsAsync(exp,{projectRoot:tmp,platforms:['ios'],assertMissingModProviders:false});
    const ios=path.join(tmp,'ios');
    const project=require('xcode').project(path.join(ios,'HelloWorld.xcodeproj/project.pbxproj')).parseSync();
    const obj=project.hash.project.objects;
    const targets=project.getFirstProject().firstProject.targets.map(t=>obj.PBXNativeTarget[t.value]);
    assert.equal(targets.length,2);
    const [host,extension]=targets;
    assert.equal(extension.name.replaceAll('"',''),widget.targetName);
    assert.ok(host.dependencies.length);
    assert.ok(host.buildPhases.some(p=>obj.PBXCopyFilesBuildPhase?.[p.value]?.dstSubfolderSpec==13));
    const hostEnt=read(path.join(ios,'HelloWorld',app.name+'.entitlements'));
    assert.ok(hostEnt['aps-environment']);
    assert.ok(hostEnt['com.apple.developer.applesignin']);
    assert.deepEqual(hostEnt[group],app.ios.entitlements[group]);
    const folder=path.join(ios,widget.targetName);
    for(const target of [host,extension]){
      const resources=target.buildPhases.map(p=>obj.PBXResourcesBuildPhase[p.value]).find(Boolean);
      const names=resources.files.map(f=>obj.PBXFileReference[obj.PBXBuildFile[f.value].fileRef].path.replaceAll('"','').replaceAll('\\','/'));
      const privacy=names.filter(s=>s.endsWith('PrivacyInfo.xcprivacy'));
      assert.equal(privacy.length,1,JSON.stringify(names));
      const declaration=read(path.join(ios,privacy[0]));
      assert.ok(declaration.NSPrivacyAccessedAPITypes.some(item=>item.NSPrivacyAccessedAPITypeReasons.includes('1C8F.1')));
    }
    assert.deepEqual(read(path.join(folder,widget.targetName+'.entitlements'))[group],hostEnt[group]);
    assert.equal(read(path.join(folder,'Info.plist')).ClubURL,process.env.EXPO_PUBLIC_SUPABASE_URL);
    for(const ref of Object.values(obj.PBXFileReference)){
      if(ref?.path?.includes(widget.targetName+'/')){
        assert.ok(fs.existsSync(path.join(ios,ref.path.replaceAll('"',''))),ref.path);
      }
    }
    console.log('Configurazione iPhone OK · app, widget, icona, gruppo, Apple e APNs. Compilazione Xcode separata.');
  }finally{
    if(path.dirname(tmp)===base&&path.basename(tmp).startsWith('check-ios-'))fs.rmSync(tmp,{recursive:true,force:true});
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
