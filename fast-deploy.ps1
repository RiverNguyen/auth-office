# =========================================================================
# E-Office Bateco - Rapid Deployment Script
# Usage: .\fast-deploy.ps1
# =========================================================================

$SERVER_IP = "192.168.10.215"
$SERVER_USER = "bateco_supplier"
$REMOTE_PATH = "~/office-test"

$ErrorActionPreference = "Stop"

function Invoke-CheckedCommand {
	param(
		[Parameter(Mandatory = $true)]
		[string]$Description,
		[Parameter(Mandatory = $true)]
		[scriptblock]$Action
	)

	& $Action
	if ($LASTEXITCODE -ne 0) {
		throw "$Description failed with exit code $LASTEXITCODE"
	}
}

Write-Host "`n[1/5] Building Docker Images..." -ForegroundColor Cyan
Invoke-CheckedCommand -Description "Backend image build" -Action {
	docker build -t eoffice-backend:latest ./backend --target production
}
Invoke-CheckedCommand -Description "Frontend image build" -Action {
	docker build -t eoffice-frontend:latest ./frontend
}

Write-Host "`n[2/5] Archiving Images to .tar..." -ForegroundColor Cyan
Invoke-CheckedCommand -Description "Archive backend image" -Action {
	docker save -o backend.tar eoffice-backend:latest
}
Invoke-CheckedCommand -Description "Archive frontend image" -Action {
	docker save -o frontend.tar eoffice-frontend:latest
}

Write-Host "`n[3/5] Pushing to Server ($SERVER_IP)..." -ForegroundColor Cyan
Write-Host "Please enter server password when prompted." -ForegroundColor Yellow
Invoke-CheckedCommand -Description "Upload deployment artifacts" -Action {
	scp backend.tar frontend.tar .env docker-compose.clean.yml "${SERVER_USER}@${SERVER_IP}:${REMOTE_PATH}/"
}

Write-Host "`n[4/5] Deploying on Server..." -ForegroundColor Cyan
$REMOTE_CMD = "cd $REMOTE_PATH; mv docker-compose.clean.yml docker-compose.yml; docker load -i backend.tar; docker load -i frontend.tar; docker compose up -d --force-recreate; rm backend.tar frontend.tar"

Invoke-CheckedCommand -Description "Remote deploy" -Action {
	ssh "${SERVER_USER}@${SERVER_IP}" $REMOTE_CMD
}

Write-Host "`n[5/5] Cleaning up local files..." -ForegroundColor Cyan
Remove-Item backend.tar, frontend.tar -ErrorAction SilentlyContinue

Write-Host "=======================================================" -ForegroundColor Green
Write-Host " DEPLOYMENT SUCCESSFUL! " -ForegroundColor Green
Write-Host " URL: http://$SERVER_IP:8688 " -ForegroundColor Green
Write-Host "=======================================================" -ForegroundColor Green
