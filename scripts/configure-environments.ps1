param([string]$StateDirectory = 'C:/Users/ADMIN/.codex/deployment-state')
$ErrorActionPreference = 'Stop'
$crmResources = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot '../deploy/resources.json') | ConvertFrom-Json
foreach ($crmEnvironment in @('staging', 'production')) {
    $crmResource = $crmResources.$crmEnvironment
    $crmDatabaseCredential = Import-Clixml -LiteralPath (Join-Path $StateDirectory ('social-crm-ai-' + $crmEnvironment + '.xml'))
    $crmKeyCredential = Import-Clixml -LiteralPath (Join-Path $StateDirectory ('social-crm-ai-' + $crmEnvironment + '-keys.xml'))
    $crmKeys = $crmKeyCredential.GetNetworkCredential().Password | ConvertFrom-Json
    $crmAnon = ($crmKeys | Where-Object name -EQ 'anon').api_key
    $crmServiceRole = ($crmKeys | Where-Object name -EQ 'service_role').api_key
    if (!$crmAnon -or !$crmServiceRole) { throw 'Supabase keys unavailable' }
    $crmVaultPath = Join-Path $StateDirectory ('social-crm-ai-' + $crmEnvironment + '-vault.xml')
    if (Test-Path -LiteralPath $crmVaultPath) { $crmVaultCredential = Import-Clixml -LiteralPath $crmVaultPath }
    else {
        $crmBytes = New-Object byte[] 32
        $crmRng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        $crmRng.GetBytes($crmBytes)
        $crmVaultValue = '{"1":"' + [Convert]::ToBase64String($crmBytes) + '"}'
        $crmVaultCredential = [pscredential]::new('vault', (ConvertTo-SecureString $crmVaultValue -AsPlainText -Force))
        $crmVaultCredential | Export-Clixml -LiteralPath $crmVaultPath
    }
    $crmPassword = [Uri]::EscapeDataString($crmDatabaseCredential.GetNetworkCredential().Password)
    $crmValues = @{
        CLOUDFLARE_ACCOUNT_ID = 'e1c9ea7b3b808d94a58e3577b15ea6ce'
        SUPABASE_URL = ('https://' + $crmResource.supabase_ref + '.supabase.co')
        SUPABASE_ANON_KEY = $crmAnon
        SUPABASE_SERVICE_ROLE_KEY = $crmServiceRole
        DATABASE_URL = ('postgresql://postgres.' + $crmResource.supabase_ref + ':' + $crmPassword + '@aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres?sslmode=require')
        VAULT_KEYS = $crmVaultCredential.GetNetworkCredential().Password
        VAULT_ACTIVE_VERSION = '1'
        APP_ORIGIN = ('https://' + $crmResource.worker + '.tanomorivietnam.workers.dev')
    }
    foreach ($crmName in $crmValues.Keys) {
        $crmValues[$crmName] | gh secret set $crmName --env $crmEnvironment --repo tanoshitest/social-crm-ai
        if ($LASTEXITCODE -ne 0) { throw ('Unable to configure ' + $crmName) }
    }
    Write-Output ('Configured GitHub environment ' + $crmEnvironment + ' (secret names only).')
}
