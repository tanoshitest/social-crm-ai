$ErrorActionPreference='Stop'
$crmKeyCredential=Import-Clixml -LiteralPath 'C:/Users/ADMIN/.codex/deployment-state/social-crm-ai-staging-keys.xml'
$crmKeys=$crmKeyCredential.GetNetworkCredential().Password | ConvertFrom-Json
$env:SUPABASE_URL='https://aovpjmlrmdsrxjxexexu.supabase.co'
$env:SUPABASE_ANON_KEY=($crmKeys|Where-Object name -EQ anon).api_key
$env:SUPABASE_SERVICE_ROLE_KEY=($crmKeys|Where-Object name -EQ service_role).api_key
try { node tests/live/supabase.mjs; if($LASTEXITCODE -ne 0){throw 'Live staging verification failed'} }
finally { Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY; Remove-Item Env:SUPABASE_ANON_KEY; Remove-Item Env:SUPABASE_URL }
