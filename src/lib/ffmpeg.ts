/**
 * FFmpeg Utility Functions for Audio Processing
 * 
 * Provides helpers for:
 * - Getting audio duration
 * - Normalizing audio levels
 * 
 * Note: FFmpeg is optional. If not installed, audio will be sent
 * directly to the STT API without normalization.
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';

const execAsync = promisify(exec);

// Cache FFmpeg availability check
let ffmpegAvailable: boolean | null = null;

/**
 * Check if FFmpeg is installed and available
 */
export async function isFFmpegAvailable(): Promise<boolean> {
  if (ffmpegAvailable !== null) {
    return ffmpegAvailable;
  }

  try {
    await execAsync('ffmpeg -version');
    ffmpegAvailable = true;
    console.log('FFmpeg is available');
    return true;
  } catch {
    ffmpegAvailable = false;
    console.warn('FFmpeg is not available - audio normalization will be skipped');
    return false;
  }
}

/**
 * Get audio duration in seconds using FFprobe
 * Returns estimated duration from file size if FFprobe fails
 */
export async function getAudioDuration(filePath: string): Promise<number> {
  // Helper to estimate duration from file size
  const estimateFromFileSize = (): number => {
    try {
      const stats = fs.statSync(filePath);
      // Rough estimate: ~16KB per second for compressed audio (webm/opus)
      const estimatedDuration = stats.size / 16000;
      console.log(`Estimated audio duration from file size: ${estimatedDuration.toFixed(2)}s`);
      return estimatedDuration;
    } catch {
      return 0;
    }
  };

  // Check if FFmpeg is available
  if (!(await isFFmpegAvailable())) {
    return estimateFromFileSize();
  }

  try {
    // Use ffprobe to get exact duration
    const { stdout, stderr } = await execAsync(
      `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${filePath}"`,
      { timeout: 10000 } // 10 second timeout
    );
    
    const duration = parseFloat(stdout.trim());
    if (isNaN(duration) || duration <= 0) {
      // FFprobe ran but returned invalid output - use fallback
      console.log('FFprobe returned invalid duration, using file size estimate');
      return estimateFromFileSize();
    }
    
    console.log(`Audio duration (ffprobe): ${duration.toFixed(2)}s`);
    return duration;
  } catch (error) {
    // FFprobe failed - use file size estimation silently
    console.log('FFprobe unavailable, using file size estimate');
    return estimateFromFileSize();
  }
}

/**
 * Preprocess audio for optimal STT transcription
 * Applies multiple filters to improve recognition:
 * - Convert to 16kHz mono WAV (optimal for Whisper)
 * - High-pass filter to remove low-frequency noise/rumble
 * - Silence removal from start and end
 * - Volume normalization (loudnorm)
 * - Compression to reduce dynamic range
 * 
 * Returns the path to the processed file, or original file if FFmpeg unavailable
 */
export async function preprocessAudioForSTT(
  inputPath: string,
  outputPath?: string
): Promise<string> {
  // Check if FFmpeg is available
  if (!(await isFFmpegAvailable())) {
    console.log('Skipping audio preprocessing - FFmpeg not available');
    return inputPath;
  }

  const processedPath = outputPath || inputPath.replace(/(\.[^.]+)$/, '_processed.wav');
  
  try {
    // Build comprehensive audio filter chain:
    // 1. highpass=f=80 - Remove frequencies below 80Hz (rumble, pops)
    // 2. lowpass=f=8000 - Remove frequencies above 8kHz (hiss, unnecessary for speech)
    // 3. afftdn=nf=-20 - FFT-based noise reduction
    // 4. silenceremove - Trim silence from beginning
    // 5. silenceremove (reversed) - Trim silence from end
    // 6. compand - Compress dynamic range for consistent volume
    // 7. loudnorm - Normalize to broadcast standard loudness
    const filterChain = [
      'highpass=f=80',                           // Remove low rumble
      'lowpass=f=8000',                          // Focus on speech frequencies
      'afftdn=nf=-25',                           // Noise reduction
      'silenceremove=start_periods=1:start_silence=0.1:start_threshold=-50dB',  // Trim leading silence
      'areverse',                                // Reverse to trim trailing
      'silenceremove=start_periods=1:start_silence=0.1:start_threshold=-50dB',  // Trim (now trailing) silence
      'areverse',                                // Reverse back
      'compand=attacks=0.1:decays=0.3:points=-80/-80|-45/-45|-27/-25|0/-10:gain=5',  // Compress dynamics
      'loudnorm=I=-16:TP=-1.5:LRA=11',           // Normalize loudness
    ].join(',');

    await execAsync(
      `ffmpeg -y -i "${inputPath}" -af "${filterChain}" -ar 16000 -ac 1 -c:a pcm_s16le "${processedPath}"`,
      { timeout: 30000 } // 30 second timeout for processing
    );
    
    console.log('Audio preprocessing complete');
    return processedPath;
  } catch (error) {
    console.error('Error preprocessing audio:', error);
    // Return original file if preprocessing fails
    return inputPath;
  }
}

/**
 * Simple normalization (legacy function, use preprocessAudioForSTT instead)
 * Normalize audio using FFmpeg loudnorm filter
 * Returns the path to the normalized file, or original file if FFmpeg unavailable
 */
export async function normalizeAudio(
  inputPath: string,
  outputPath?: string
): Promise<string> {
  // Use the comprehensive preprocessing function instead
  return preprocessAudioForSTT(inputPath, outputPath);
}

/**
 * Convert audio to optimal format for Whisper (16kHz mono WAV)
 * Returns original file if FFmpeg unavailable
 */
export async function convertToWhisperFormat(
  inputPath: string,
  outputPath?: string
): Promise<string> {
  // Check if FFmpeg is available
  if (!(await isFFmpegAvailable())) {
    console.log('Skipping audio conversion - FFmpeg not available');
    return inputPath;
  }

  const convertedPath = outputPath || inputPath.replace(/\.[^.]+$/, '.wav');
  
  try {
    await execAsync(
      `ffmpeg -y -i "${inputPath}" -ar 16000 -ac 1 -c:a pcm_s16le "${convertedPath}"`
    );
    return convertedPath;
  } catch (error) {
    console.error('Error converting audio:', error);
    return inputPath;
  }
}

/**
 * Clean up temporary files
 */
export async function cleanupFiles(...filePaths: string[]): Promise<void> {
  for (const filePath of filePaths) {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (error) {
      console.error(`Error deleting file ${filePath}:`, error);
    }
  }
}

/**
 * Determine credit cost based on audio duration
 * < 5 sec: 0 credits (free)
 * 5-30 sec: 2 credits
 * > 30 sec: 5 credits
 */
export function getSTTCreditCost(durationSeconds: number): number {
  if (durationSeconds < 5) {
    return 0; // Free for short audio
  } else if (durationSeconds <= 30) {
    return 2; // 2 credits for 5-30 seconds
  } else {
    return 5; // 5 credits for > 30 seconds
  }
}

/**
 * Determine if normalization is needed based on duration
 * < 5 sec: No normalization
 * >= 5 sec: Normalize
 */
export function shouldNormalize(durationSeconds: number): boolean {
  return durationSeconds >= 5;
}
