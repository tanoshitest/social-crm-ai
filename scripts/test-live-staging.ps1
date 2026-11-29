param([string]$CredentialPath)
$ErrorActionPreference='Stop'
# Customers may use their own secret manager/environment; DPAPI is optional.
$crmOldUrl=$env:SUPABASE_URL
$crmOldAnon=$env:SUPABASE_ANON_KEY
$crmOldService=$env:SUPABASE_SERVICE_ROLE_KEY
try {
  if ($CredentialPath) {
    $crmKeyCredential=Import-Clixml -LiteralPath $CredentialPath
    $crmKeys=$crmKeyCredential.GetNetworkCredential().Password | ConvertFrom-Json
    $crmResources=Get-Content -Raw -Encoding UTF8 -LiteralPath 'deploy/resources.json' | ConvertFrom-Json
    $env:SUPABASE_URL="https://$($crmResources.staging.supabase_ref).supabase.co"
    $env:SUPABASE_ANON_KEY=($crmKeys|Where-Object name -EQ anon).api_key
    $env:SUPABASE_SERVICE_ROLE_KEY=($crmKeys|Where-Object name -EQ service_role).api_key
  }
  node tests/live/supabase.mjs
  if($LASTEXITCODE -ne 0){throw 'Live staging verification failed'}
} finally {
  $env:SUPABASE_URL=$crmOldUrl
  $env:SUPABASE_ANON_KEY=$crmOldAnon
  $env:SUPABASE_SERVICE_ROLE_KEY=$crmOldService
}
