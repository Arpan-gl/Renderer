/**
 * Speech-to-Text API Route
 * 
 * Pipeline:
 * 1. Receive audio from MediaRecorder (FormData)
 * 2. Save to temp file
 * 3. Get duration and determine if normalization is needed
 * 4. Normalize audio if duration >= 5 seconds
 * 5. Call Groq Whisper API
 * 6. Return transcribed text
 * 7. Always cleanup temp files
 * 
 * Credit costs:
 * - < 5 sec: Free (0 credits)
 * - 5-30 sec: 2 credits
 * - > 30 sec: 5 credits
 */

import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getUserCredits, deductCredits } from '@/lib/database';
import {
  getAudioDuration,
  preprocessAudioForSTT,
  cleanupFiles,
  getSTTCreditCost,
  isFFmpegAvailable,
} from '@/lib/ffmpeg';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

export const runtime = 'nodejs';

// Groq API endpoint for audio transcription
const GROQ_API_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';

export async function POST(request: NextRequest) {
  const filesToCleanup: string[] = [];
  
  try {
    // 1. Check authentication
    const user = await getCurrentUser();
    if (!user?.dbUser?.id) {
      return NextResponse.json(
        { error: 'Unauthorized - Please sign in' },
        { status: 401 }
      );
    }

    // 2. Parse multipart form data
    const formData = await request.formData();
    const audioFile = formData.get('audio') as File;

    if (!audioFile) {
      return NextResponse.json(
        { error: 'No audio file provided' },
        { status: 400 }
      );
    }

    // Validate file type (check base MIME type, ignoring codec parameters)
    const baseMimeType = audioFile.type.split(';')[0].trim();
    const allowedTypes = [
      'audio/webm',
      'audio/wav',
      'audio/mp3',
      'audio/mpeg',
      'audio/m4a',
      'audio/ogg',
      'audio/flac',
      'audio/x-m4a',
      'audio/mp4',
      'video/webm', // MediaRecorder sometimes uses video/webm for audio
    ];
    
    if (!allowedTypes.includes(baseMimeType)) {
      return NextResponse.json(
        { error: `Invalid file type: ${audioFile.type}. Allowed: ${allowedTypes.join(', ')}` },
        { status: 400 }
      );
    }

    // Check file size (max 25MB - Groq limit)
    const MAX_FILE_SIZE = 25 * 1024 * 1024;
    if (audioFile.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: 'File too large. Maximum 25MB allowed.' },
        { status: 400 }
      );
    }

    // 3. Save audio to temp file
    const tempDir = os.tmpdir();
    const fileExtension = getFileExtension(audioFile.type);
    const tempFileName = `stt_${Date.now()}_${Math.random().toString(36).substring(7)}${fileExtension}`;
    const tempFilePath = path.join(tempDir, tempFileName);
    
    const arrayBuffer = await audioFile.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    fs.writeFileSync(tempFilePath, buffer);
    filesToCleanup.push(tempFilePath);

    // 4. Get audio duration
    const duration = await getAudioDuration(tempFilePath);
    console.log(`Audio duration: ${duration} seconds`);

    // 5. Calculate credit cost and check balance
    const creditCost = getSTTCreditCost(duration);
    
    if (creditCost > 0) {
      const currentCredits = await getUserCredits(user.clerkUser.id);
      if (currentCredits < creditCost) {
        return NextResponse.json(
          { 
            error: 'Insufficient credits',
            required: creditCost,
            current: currentCredits,
            duration: Math.round(duration),
          },
          { status: 402 }
        );
      }
    }

    // 6. Preprocess audio for better transcription (always when FFmpeg available)
    // This improves accuracy by: removing noise, normalizing volume, trimming silence
    let audioPathForTranscription = tempFilePath;
    let wasProcessed = false;
    
    if (await isFFmpegAvailable()) {
      console.log('Preprocessing audio for better transcription...');
      const processedPath = path.join(tempDir, `stt_processed_${Date.now()}.wav`);
      audioPathForTranscription = await preprocessAudioForSTT(tempFilePath, processedPath);
      
      if (audioPathForTranscription !== tempFilePath) {
        filesToCleanup.push(audioPathForTranscription);
        wasProcessed = true;
      }
    } else {
      console.log('Audio preprocessing skipped - FFmpeg not available');
    }

    // 7. Call Groq Whisper API
    const groqApiKey = process.env.GROQ_API_KEY;
    if (!groqApiKey) {
      console.error('GROQ_API_KEY not configured');
      return NextResponse.json(
        { error: 'Speech-to-text service not configured' },
        { status: 500 }
      );
    }

    const transcribedText = await transcribeWithGroq(audioPathForTranscription, groqApiKey);

    if (!transcribedText) {
      return NextResponse.json(
        { error: 'Failed to transcribe audio. Please try again.' },
        { status: 500 }
      );
    }

    // 8. Deduct credits if applicable
    let creditsRemaining: number | null = null;
    
    if (creditCost > 0) {
      const creditResult = await deductCredits(user.clerkUser.id, creditCost);
      if (!creditResult.success) {
        return NextResponse.json(
          { error: 'Failed to deduct credits' },
          { status: 500 }
        );
      }
      creditsRemaining = creditResult.newBalance;
    } else {
      // Get current balance for response
      creditsRemaining = await getUserCredits(user.clerkUser.id);
    }

    // 9. Return success response
    return NextResponse.json({
      success: true,
      text: transcribedText,
      duration: Math.round(duration),
      creditCost,
      creditsRemaining,
      preprocessed: wasProcessed,
    });

  } catch (error) {
    console.error('STT API Error:', error);
    return NextResponse.json(
      { error: 'Internal server error during transcription' },
      { status: 500 }
    );
  } finally {
    // Always cleanup temp files
    await cleanupFiles(...filesToCleanup);
  }
}

/**
 * Transcribe audio using Groq Whisper API
 */
async function transcribeWithGroq(
  audioPath: string,
  apiKey: string
): Promise<string | null> {
  try {
    // Read the audio file
    const audioBuffer = fs.readFileSync(audioPath);
    const audioBlob = new Blob([audioBuffer]);
    
    // Determine filename with proper extension
    const ext = path.extname(audioPath) || '.wav';
    const filename = `audio${ext}`;

    // Create form data for Groq API
    const formData = new FormData();
    formData.append('file', audioBlob, filename);
    formData.append('model', 'whisper-large-v3-turbo');
    formData.append('response_format', 'json');
    formData.append('language', 'en');
    
    // Add prompt to improve accuracy with expected vocabulary
    // This helps Whisper understand domain-specific terms
    formData.append('prompt', 
      'Generate create research paper report resume document PDF ' +
      'AI ML machine learning artificial intelligence IoT Internet of Things ' +
      'abstract introduction methodology results conclusion ' +
      'technology software programming code algorithm data science'
    );
    
    // Set temperature to 0 for more deterministic/accurate results
    formData.append('temperature', '0');

    const response = await fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Groq API error:', response.status, errorText);
      return null;
    }

    const result = await response.json();
    return result.text || null;
  } catch (error) {
    console.error('Error calling Groq API:', error);
    return null;
  }
}

/**
 * Get file extension from MIME type
 */
function getFileExtension(mimeType: string): string {
  const mimeToExt: Record<string, string> = {
    'audio/webm': '.webm',
    'video/webm': '.webm',
    'audio/wav': '.wav',
    'audio/mp3': '.mp3',
    'audio/mpeg': '.mp3',
    'audio/m4a': '.m4a',
    'audio/ogg': '.ogg',
    'audio/flac': '.flac',
  };
  return mimeToExt[mimeType] || '.webm';
}
