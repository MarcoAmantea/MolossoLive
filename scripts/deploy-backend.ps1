# Run from PowerShell after login, link and Vault setup. No mobile build.
[CmdletBinding()]
param([Parameter(Mandatory)][ValidatePattern('^[a-z0-9]{20}$')][string]$ProjectRef)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
function Invoke-MolossoCli {
    & npx.cmd --yes supabase@3.6.0 @args
    if ($LASTEXITCODE -ne 0) { throw 'Supabase CLI ha interrotto la procedura.' }
}
$remote="--remote=$ProjectRef"
$listing=(Invoke-MolossoCli projects list --output-format json --agent no | Out-String) | ConvertFrom-Json
if ($listing.data) { $listing=$listing.data }
if ($listing.projects) { $listing=$listing.projects }
$target=@($listing | Where-Object { ($_.id -eq $ProjectRef -or $_.ref -eq $ProjectRef) -and $_.name -eq 'MolossoLive' })
if ($target.Count -ne 1 -or $target[0].status -ne 'ACTIVE_HEALTHY') {
    throw 'Serve un unico progetto MolossoLive attivo e verificabile. Nessuna modifica remota.'
}
$migrations = Get-ChildItem supabase/migrations/*.sql | Sort-Object Name
$combined = ($migrations | ForEach-Object { (Get-Content -LiteralPath $_.FullName -Raw).Trim() }) -join "`n`n"
if ((Get-Content supabase/schema.sql -Raw).Trim().Replace("`r","") -cne $combined.Replace("`r","")) {
    throw 'Verificare la migrazione prima di procedere.'
}
$backup=Join-Path $env:LOCALAPPDATA ("MolossoLive\backup\"+$ProjectRef+"-"+(Get-Date -Format yyyyMMdd-HHmmss))
New-Item -ItemType Directory -Path $backup | Out-Null
Write-Host "Backup locale in $backup"
Invoke-MolossoCli migration list $remote
Invoke-MolossoCli db query $remote --read-only "select table_schema,table_name from information_schema.tables where table_schema in ('public','private') order by 1,2"
Invoke-MolossoCli db dump $remote --file (Join-Path $backup 'schema.sql')
Invoke-MolossoCli db dump $remote --data-only --file (Join-Path $backup 'data.sql')
Invoke-MolossoCli db dump $remote --role-only --file (Join-Path $backup 'roles.sql')
foreach ($name in 'schema.sql','data.sql','roles.sql') {
    if ((Get-Item -LiteralPath (Join-Path $backup $name)).Length -lt 1) {throw 'Dump incompleto'}
}
Get-ChildItem -LiteralPath $backup -File | Get-FileHash
# Require matching Vault URL and a dedicated secret. No secret values in output.
$check=@'
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name='molosso_url' and decrypted_secret='https://REF.supabase.co')
    or not exists(select 1 from vault.decrypted_secrets where name='molosso_cron' and length(decrypted_secret)>=32)
  then raise exception 'Configurare molosso_url e molosso_cron in Vault'; end if;
end $$;
'@
Invoke-MolossoCli db query $remote --read-only ($check.Replace('REF',$ProjectRef))
Invoke-MolossoCli db push $remote --dry-run
Invoke-MolossoCli db push $remote
Invoke-MolossoCli migration list $remote
Invoke-MolossoCli db advisors $remote
Invoke-MolossoCli functions deploy sync-match-and-notify sync-media $remote --use-api
Invoke-MolossoCli functions list $remote
Invoke-MolossoCli db query $remote --file supabase/cron.sql
Invoke-MolossoCli db query $remote --read-only "select jobname,schedule,active from cron.job where jobname in ('molosso-match','molosso-media')"
