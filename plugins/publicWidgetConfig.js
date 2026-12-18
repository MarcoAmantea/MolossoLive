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

module.exports=publicConfig;
