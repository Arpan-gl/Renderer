# Activation script for the Translation Service virtual environment
# Run this script with: .\activate.ps1

Write-Host "Activating Translation Service virtual environment..." -ForegroundColor Green

# Activate the virtual environment
& .\venv\Scripts\Activate.ps1

Write-Host "Virtual environment activated!" -ForegroundColor Green
Write-Host "You can now run the application with: python src/main.py" -ForegroundColor Yellow
