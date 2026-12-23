#Requires -Version 7.0
[CmdletBinding()]
param(
    [ValidateRange(1, 100)]
    [int]$Limit = 20,

    [switch]$Json
)

$ErrorActionPreference = 'Stop'

$client = Join-Path $PSScriptRoot 'portMasterClient.js'
if (-not (Test-Path -LiteralPath $client)) {
    throw "portMasterClient.js not found next to this script: $client"
}

$arguments = @($client, 'requested', '--limit', $Limit)
if ($Json) { $arguments += '--json' }

& node @arguments
exit $LASTEXITCODE
