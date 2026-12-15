# WOSU! - lets the game send files straight to your Backblaze B2 bucket (CORS rules).
# Run it once from PowerShell:  powershell -ExecutionPolicy Bypass -File supabase\b2-cors.ps1
# It asks for your B2 master key (Account > Application Keys > Master Application Key). The key is only used on
# this computer, to talk to Backblaze, and is not saved anywhere.
$ErrorActionPreference = 'Stop'
$keyId  = Read-Host 'B2 keyID (master key)'
$appKey = Read-Host 'B2 applicationKey (master key)'
$bucket = Read-Host 'Bucket name'
$origins = @('https://sabrinaouallal17-netizen.github.io', 'http://localhost:8765')

$basic = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("${keyId}:${appKey}"))
$auth = Invoke-RestMethod -Uri 'https://api.backblazeb2.com/b2api/v3/b2_authorize_account' -Headers @{ Authorization = "Basic $basic" }
$api = $auth.apiInfo.storageApi.apiUrl
$h = @{ Authorization = $auth.authorizationToken }

$list = Invoke-RestMethod -Method Post -Uri "$api/b2api/v3/b2_list_buckets" -Headers $h -ContentType 'application/json' `
  -Body (@{ accountId = $auth.accountId; bucketName = $bucket } | ConvertTo-Json)
if (-not $list.buckets -or $list.buckets.Count -eq 0) { throw "Bucket '$bucket' not found" }
$b = $list.buckets[0]

$rules = @(@{
  corsRuleName      = 'wosuGame'
  allowedOrigins    = $origins
  allowedOperations = @('s3_put', 's3_get', 's3_head', 'b2_download_file_by_name')
  allowedHeaders    = @('content-type', 'range')
  exposeHeaders     = @('etag', 'content-length', 'content-range')
  maxAgeSeconds     = 3600
})
$body = @{ accountId = $auth.accountId; bucketId = $b.bucketId; bucketType = 'allPublic'; corsRules = $rules } | ConvertTo-Json -Depth 5
$r = Invoke-RestMethod -Method Post -Uri "$api/b2api/v3/b2_update_bucket" -Headers $h -ContentType 'application/json' -Body $body
Write-Host "OK: bucket '$($r.bucketName)' is public and accepts uploads from:" ($origins -join ', ')
