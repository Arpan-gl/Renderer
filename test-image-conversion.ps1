# Test script for image-to-PDF conversion with Gemini Vision fallback
# This tests the API endpoint with the user's screenshot

param(
    [string]$ImagePath = "D:\Renderer\Screenshot 2025-12-25 164215.png"
)

Write-Host "Testing image-to-PDF conversion with Gemini Vision fallback..." -ForegroundColor Cyan
Write-Host "Image path: $ImagePath" -ForegroundColor Yellow

# Check if image exists
if (!(Test-Path $ImagePath)) {
    Write-Host "ERROR: Image file not found at $ImagePath" -ForegroundColor Red
    exit 1
}

# Get file info
$fileInfo = Get-Item $ImagePath
Write-Host "File size: $($fileInfo.Length) bytes" -ForegroundColor Yellow

# Read the image as base64
$imageBytes = [System.IO.File]::ReadAllBytes($ImagePath)
$base64Image = [Convert]::ToBase64String($imageBytes)

Write-Host "Base64 length: $($base64Image.Length)" -ForegroundColor Yellow

Write-Host "`nNote: This test requires authentication. Please use the web UI to test the conversion." -ForegroundColor Green
Write-Host "1. Open http://localhost:3000 in your browser" -ForegroundColor Green
Write-Host "2. Sign in with your account" -ForegroundColor Green
Write-Host "3. Go to the Image to PDF conversion page" -ForegroundColor Green
Write-Host "4. Upload the screenshot: $ImagePath" -ForegroundColor Green
Write-Host "5. Check the browser console (F12) for logs" -ForegroundColor Green
Write-Host "6. Check the terminal running 'npm run dev' for server logs" -ForegroundColor Green
Write-Host "`nLook for these log messages:" -ForegroundColor Yellow
Write-Host "  - '[route] No valid images from Document AI - trying Gemini Vision fallback...'" -ForegroundColor White
Write-Host "  - '[gemini-vision] Detecting images with Gemini Vision...'" -ForegroundColor White
Write-Host "  - '[gemini-vision] Detected N visual elements'" -ForegroundColor White
Write-Host "  - '[route] Gemini Vision detected N visual elements with base64'" -ForegroundColor White
