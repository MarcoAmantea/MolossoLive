const fs=require('node:fs');
const path=require('node:path');
const plist=require('@expo/plist').default;
const {withXcodeProject}=require('expo/config-plugins');
const publicConfig=require('./publicWidgetConfig');

module.exports=config=>withXcodeProject(config,async c=>{
  const project=c.modResults;
  const {platformProjectRoot:ios,projectRoot:root}=c.modRequest;
  const spec=c.extra.eas.build.experimental.ios.appExtensions[0];
  const name=spec.targetName;
  const folder=path.join(ios,name);
  const {url,key}=publicConfig();
  if(['iphone','testflight'].includes(process.env.EAS_BUILD_PROFILE)&&
      (!url||!key||process.env.EXPO_PUBLIC_GOOGLE_LOGIN!=='1')){
    throw Error('Configurazione iPhone incompleta. Verifica le variabili pubbliche Supabase e login su EAS.');
  }
  fs.mkdirSync(folder,{recursive:true});
  const write=(file,contents)=>fs.writeFileSync(path.join(folder,file),contents);
  write('Info.plist',plist.build({
    CFBundleDisplayName:'MolossoLive',CFBundleExecutable:'$(EXECUTABLE_NAME)',
    CFBundleIdentifier:'$(PRODUCT_BUNDLE_IDENTIFIER)',CFBundleInfoDictionaryVersion:'6.0',
    CFBundleName:'$(PRODUCT_NAME)',CFBundlePackageType:'XPC!',
    CFBundleShortVersionString:'$(MARKETING_VERSION)',CFBundleVersion:'$(CURRENT_PROJECT_VERSION)',
    NSExtension:{NSExtensionPointIdentifier:'com.apple.widgetkit-extension'},
    ClubURL:url,ClubKey:key,
  }));
  write(name+'.entitlements',plist.build(spec.entitlements));
  // The extension only reads and writes defaults shared with the host app.
  write('PrivacyInfo.xcprivacy',plist.build({NSPrivacyAccessedAPITypes:[{
    NSPrivacyAccessedAPIType:'NSPrivacyAccessedAPICategoryUserDefaults',
    NSPrivacyAccessedAPITypeReasons:['1C8F.1'],
  }]}));
  for(const file of ['Widgets.swift','HomeBridge.swift','HomeBridge.m']){
    fs.copyFileSync(path.join(__dirname,'apple',file),path.join(folder,file));
  }
  const sharp=require('sharp');
  const files=['stadium.jpg','stands.jpg','sunset.jpg','nocerina.png','PrivacyInfo.xcprivacy'];
  for(const [target,source] of [['stadium.jpg','san-francesco-sera.jpg'],['stands.jpg','san-francesco.jpg'],['sunset.jpg','tramonto.png']]){
    await sharp(path.join(root,'assets/matchday',source)).resize(800,390).jpeg({quality:84}).toFile(path.join(folder,target));
  }
  const mask=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="227" height="290" viewBox="110 80 227 290"><path fill="white" d="M223.5 81 Q260 119 333 116 C345 231 302 330 223.5 368 C145 330 102 231 114 116 Q187 119 223.5 81Z"/></svg>');
  await sharp(path.join(root,'assets/brand/nocerina.png')).extract({left:110,top:80,width:227,height:290})
    .ensureAlpha().composite([{input:mask,blend:'dest-in'}]).png().toFile(path.join(folder,'nocerina.png'));
  const opponents=path.join(root,'assets/opponents');
  for(const file of fs.readdirSync(opponents).filter(f=>f.endsWith('.png'))){
    await sharp(path.join(opponents,file)).resize(180,180,{fit:'inside'}).png().toFile(path.join(folder,file));
    files.push(file);
  }
  const app=project.getFirstTarget().uuid;
  const targets=project.pbxNativeTargetSection();
  let target=Object.keys(targets).find(id=>targets[id]?.name?.replaceAll('"','')===name);
  if(!target){
    // xcode's addTarget also embeds the .appex and adds the host dependency.
    const objects=project.hash.project.objects;
    objects.PBXTargetDependency??={};
    objects.PBXContainerItemProxy??={};
    target=project.addTarget(name,'app_extension',name,spec.bundleIdentifier).uuid;
    project.addBuildPhase([name+'/Widgets.swift'],'PBXSourcesBuildPhase','Sources',target);
    project.addBuildPhase(files.map(f=>name+'/'+f),'PBXResourcesBuildPhase','Resources',target);
    project.addBuildPhase([],'PBXFrameworksBuildPhase','Frameworks',target);
    // Keep the extension before the React Native and CocoaPods shell phases.
    const phases=targets[app].buildPhases;
    const embed=phases.findIndex(p=>objects.PBXCopyFilesBuildPhase?.[p.value]?.dstSubfolderSpec==13);
    const resources=phases.findIndex(p=>p.comment==='Resources');
    if(resources>=0&&embed>resources)phases.splice(resources+1,0,...phases.splice(embed,1));
    for(const file of ['HomeBridge.swift','HomeBridge.m']){
      project.addSourceFile(name+'/'+file,{target:app},project.getFirstProject().firstProject.mainGroup);
    }
  }
  const objects=project.hash.project.objects;
  for(const file of Object.values(objects.PBXFileReference)){
    if(typeof file!=='object')continue;
    const relative=file.path?.replaceAll('"','')??'';
    if(!relative.startsWith(name+'/')&&relative!==name+'.appex')continue;
    for(const field of Object.keys(file))if(file[field]===undefined)delete file[field];
    if(relative.endsWith('.jpg'))file.lastKnownFileType='image.jpeg';
    if(relative.endsWith('.png'))file.lastKnownFileType='image.png';
    if(relative.endsWith('.xcprivacy'))file.lastKnownFileType='text.xml';
    if(relative.startsWith(name+'/'))file.sourceTree='SOURCE_ROOT';
  }
  const list=objects.XCConfigurationList[targets[target].buildConfigurationList];
  for(const {value} of list.buildConfigurations){
    const settings=objects.XCBuildConfiguration[value].buildSettings;
    Object.assign(settings,{
      INFOPLIST_FILE:name+'/Info.plist',CODE_SIGN_ENTITLEMENTS:name+'/'+name+'.entitlements',
      IPHONEOS_DEPLOYMENT_TARGET:'15.1',TARGETED_DEVICE_FAMILY:'1',SWIFT_VERSION:'5.0',
      APPLICATION_EXTENSION_API_ONLY:'YES',CODE_SIGN_STYLE:'Automatic',
      MARKETING_VERSION:c.version,CURRENT_PROJECT_VERSION:c.ios.buildNumber,
    });
  }
  return c;
});
