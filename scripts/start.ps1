# Helper PowerShell script: installs dependencies and starts the app
Set-Location -Path (Split-Path -Path $MyInvocation.MyCommand.Definition -Parent)\..\
npm install
npm start
