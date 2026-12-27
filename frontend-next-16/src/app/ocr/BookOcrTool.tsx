'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useUser } from '@/lib/localUser';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Spinner } from '@/components/ui/spinner';
import { useToast } from '@/components/ui/use-toast';
import { ClipboardPaste, Upload, Copy, Trash2 } from 'lucide-react';
import { getTokens } from '@/utils/api';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';

/** Hand the OCR text to the knowledge-aware reader (text parser), which
 *  marks the words you already know. */
const READER_HREF = '/text-parser?type=custom_text&source=library&lang=ja';
function handOffToReader(text: string, title: string) {
  try {
    sessionStorage.setItem('readerText', JSON.stringify({ text, lang: 'ja', title }));
  } catch {
    /* storage blocked: the reader opens empty */
  }
}

// Types
interface Tokens {
  idToken: string;
  accessToken: string;
}

export default function BookOcrTool() {
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isCompressing, setIsCompressing] = useState<boolean>(false);
  const [ocrError, setOcrError] = useState<string>('');
  const [ocrResult, setOcrResult] = useState<string>('');
  // New: translation states
  const [isTranslating, setIsTranslating] = useState<boolean>(false);
  const [translateResult, setTranslateResult] = useState<string>('');
  const [translateError, setTranslateError] = useState<string>('');
  // New: allow manual editing of extracted text
  const [isEditingText, setIsEditingText] = useState<boolean>(false);
  // New: OCR mode toggle (textbook vs light novel)
  const [ocrMode, setOcrMode] = useState<'textbook' | 'lightNovel'>('textbook');
  const [tokens, setTokens] = useState<Tokens>({ idToken: '', accessToken: '' });

  // Toast notifications
  const { toast } = useToast();

  // User authentication state
  const { user, isLoading } = useUser();
  const userId = user?.sub || "";

  // Safely parse API responses that may not be valid JSON
  // Contract:
  // - Returns JSON if content-type indicates JSON and parsing succeeds
  // - Otherwise returns raw text (first body read) to display meaningful errors
  // - Prevents unhandled exceptions from response.json() when payload is malformed
  const parseResponseSafe = async (response: Response) => {
    const contentType = response.headers.get('content-type') || '';
    const requestId =
      response.headers.get('x-request-id') ||
      response.headers.get('x-correlation-id') ||
      response.headers.get('traceparent') ||
      response.headers.get('x-amzn-trace-id') ||
      undefined;
    const result: {
      ok: boolean;
      status: number;
      data?: any;
      text?: string;
      contentType?: string;
      requestId?: string;
    } = {
      ok: response.ok,
      status: response.status,
      contentType,
      requestId,
    };

    // Always work on a clone so we can fall back to text if JSON parsing fails
    const clone = response.clone();
    if (contentType.toLowerCase().includes('application/json')) {
      try {
        result.data = await clone.json();
      } catch {
        // If JSON parsing fails, fall back to text
        try {
          result.text = await response.text();
        } catch {
          // ignore
        }
      }
    } else {
      // Not JSON, read as text
      try {
        result.text = await response.text();
      } catch {
        // ignore
      }
    }
    return result;
  };

  // Sanitize error details before showing to users or logging in the browser
  const sanitizeForUser = (raw?: string, maxLen = 280): string => {
    if (!raw) return '';
    let s = String(raw);
    // Remove typical stack trace lines and collapse whitespace
    s = s
      .split('\n')
      .filter((line) => !/^\s*at\s+/.test(line))
      .filter((line) => !/Traceback \(most recent call last\)/i.test(line))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    // Hide HTML pages or XML error payloads
    if (/<!doctype html|<html[\s>]|<body[\s>]|<\?xml/i.test(s)) {
      s = 'Server returned an error page';
    }
    // Truncate long messages
    if (s.length > maxLen) s = s.slice(0, maxLen - 1) + '…';
    return s;
  };

  // Get auth tokens when user is logged in
  useEffect(() => {
    getTokens(setTokens).catch((error) => {
      console.error('Error fetching tokens:', error);
    });
  }, []);

  // Handle file upload from button
  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) {
      const file = files[0];
      handleImageFile(file);
    }
  };

  // Handle file from clipboard paste (button-based)
  const handleImageFromClipboardButton = async () => {
    try {
      const items = await navigator.clipboard.read();
      
      for (const item of items) {
        if (item.types.some(t => t.startsWith('image/'))) {
          const imageType = item.types.find(type => type.startsWith('image/')) as string | undefined;
          if (imageType) {
            const blob = await item.getType(imageType);
            const ext = imageType.split('/')[1] || 'png';
            const file = new File([blob], `clipboard-image.${ext}`, { type: imageType });
            handleImageFile(file);
            return;
          }
        }
      }
      
      toast({
        title: "No image found in clipboard",
        description: "Please copy an image to your clipboard first.",
        variant: "destructive",
      });
    } catch (error) {
      console.error('Error accessing clipboard:', error);
      toast({
        title: "Clipboard error",
        description: "Could not access clipboard content. Make sure you've granted clipboard permissions.",
        variant: "destructive",
      });
    }
  };

  // Allow pasting with Ctrl+V anywhere on the page
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      try {
        if (!e.clipboardData) return;
        const items = Array.from(e.clipboardData.items);
        const imageItem = items.find(i => i.type.startsWith('image/'));
        if (imageItem) {
          e.preventDefault();
          const blob = imageItem.getAsFile();
          if (blob) {
            const file = new File([blob], `pasted-image.${blob.type.split('/')[1] || 'png'}`, { type: blob.type });
            handleImageFile(file);
          }
        }
      } catch (err) {
        console.error('Paste handling failed:', err);
      }
    };

    window.addEventListener('paste', onPaste as unknown as EventListener);
    return () => window.removeEventListener('paste', onPaste as unknown as EventListener);
  }, []);

  // Clear selected image and results
  const clearSelection = () => {
    setSelectedImage(null);
    setImageFile(null);
    setOcrResult('');
    setOcrError('');
    const input = document.getElementById('image-upload') as HTMLInputElement | null;
    if (input) input.value = '';
  };

  // Process the image file (create preview & prepare for upload)
  const handleImageFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast({
        title: "Invalid file type",
        description: "Please select an image file (PNG, JPEG, etc.)",
        variant: "destructive",
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      if (e.target?.result) {
        setSelectedImage(e.target.result as string);
        setImageFile(file);
        setOcrResult(''); // Clear previous results
        setOcrError('');
      }
    };
    reader.readAsDataURL(file);
  };

  // Image compression utility
  const compressImage = (file: File, maxWidth = 1600, maxHeight = 1600): Promise<File> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        if (!event.target?.result) {
          reject(new Error('Could not read image file'));
          return;
        }

        const img = new Image();
        img.src = event.target.result as string;
        
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          
          // Calculate the new dimensions
          if (width > maxWidth) {
            height = (height * maxWidth) / width;
            width = maxWidth;
          }
          
          if (height > maxHeight) {
            width = (width * maxHeight) / height;
            height = maxHeight;
          }
          
          canvas.width = width;
          canvas.height = height;
          
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Could not create canvas context'));
            return;
          }
          
          // Draw image on canvas with new dimensions
          ctx.drawImage(img, 0, 0, width, height);
          
          // Convert canvas to blob
          canvas.toBlob(
            (blob) => {
              if (!blob) {
                reject(new Error('Could not compress image'));
                return;
              }
              
              // Create new file from blob
              const newFile = new File([blob], file.name, {
                type: 'image/jpeg',
                lastModified: Date.now(),
              });
              
              resolve(newFile);
            },
            'image/jpeg',
            0.85 // Quality parameter
          );
        };
        
        img.onerror = () => {
          reject(new Error('Could not load image'));
        };
      };
      
      reader.onerror = () => {
        reject(new Error('Could not read file'));
      };
    });
  };

  // Process image and send to OCR API
  const processImage = async () => {
    if (!imageFile) {
      toast({
        title: "No image selected",
        description: "Please select an image first.",
        variant: "destructive",
      });
      return;
    }

    if (!tokens.idToken) {
      toast({ title: "Not ready yet", description: "Please try again in a moment." });
      return;
    }

    setIsProcessing(true);
    setOcrError('');

    try {
      // Show compression state for large images
      if (imageFile.size > 2 * 1024 * 1024) {
        setIsCompressing(true);
      }

      // Compress image before uploading
      const compressedFile = await compressImage(imageFile);
      setIsCompressing(false);

      // Create form data for the API request
      const formData = new FormData();
      formData.append('image', compressedFile);

      // Get backend API URL from environment variable or use default
      const apiUrl = process.env.NEXT_PUBLIC_BACKEND_API_URL || '';

      // Choose endpoint based on OCR mode
      const endpoint = ocrMode === 'lightNovel' ? 'light-novel-ocr' : 'book-ocr';

      // Send the image directly to our backend OCR API endpoint
      const response = await fetch(`${apiUrl}/llm-api/v1/${endpoint}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${tokens.idToken}`,
        },
        body: formData,
      });

      const parsed = await parseResponseSafe(response);

      if (!parsed.ok) {
        const rawMessage =
          (parsed.data && (parsed.data.error || parsed.data.message)) ||
          parsed.text ||
          '';
        const safe = sanitizeForUser(rawMessage);
        const suffix = `status ${parsed.status}${parsed.requestId ? `, ref ${parsed.requestId}` : ''}`;
        const message = safe ? `${safe} (${suffix})` : `Failed to process image (${suffix})`;
        throw new Error(message);
      }

      // Prefer structured JSON `text`, fall back to raw text if server returned text body
      const extractedText =
        (parsed.data && typeof parsed.data.text === 'string' && parsed.data.text) ||
        (typeof parsed.data === 'string' ? parsed.data : undefined) ||
        parsed.text ||
        '';

      setOcrResult(extractedText);
    } catch (error) {
      // Avoid exposing stack traces in browser console
      console.warn('OCR processing failed');
      setOcrError(error instanceof Error ? sanitizeForUser(error.message) : 'An unknown error occurred');
      toast({
        title: "OCR Processing Failed",
        description: error instanceof Error ? sanitizeForUser(error.message) : 'An unknown error occurred',
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
      setIsCompressing(false);
    }
  };

  // Translate extracted text via backend API
  const translateExtractedText = async () => {
    if (!ocrResult.trim()) {
      toast({ title: 'Nothing to translate', description: 'Extract text first.', variant: 'destructive' });
      return;
    }
    if (!tokens.idToken) {
      toast({ title: "Not ready yet", description: "Please try again in a moment." });
      return;
    }

    setIsTranslating(true);
    setTranslateError('');
    setTranslateResult('');

    try {
      const apiUrl = process.env.NEXT_PUBLIC_BACKEND_API_URL || '';
      const resp = await fetch(`${apiUrl}/llm-api/v1/translate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${tokens.idToken}`,
        },
        body: JSON.stringify({ userPrompt: ocrResult })
      });
      const parsed = await parseResponseSafe(resp);
      if (!parsed.ok) {
        const rawMessage =
          (parsed.data && (parsed.data.error || parsed.data.message)) ||
          parsed.text ||
          '';
        const safe = sanitizeForUser(rawMessage);
        const suffix = `status ${parsed.status}${parsed.requestId ? `, ref ${parsed.requestId}` : ''}`;
        const message = safe ? `${safe} (${suffix})` : `Failed to translate text (${suffix})`;
        throw new Error(message);
      }
      const content =
        parsed?.data?.choices?.[0]?.message?.content?.trim?.() ||
        (parsed.text || '').trim();
      setTranslateResult(content);
    } catch (err) {
      // Avoid exposing stack traces in browser console
      console.warn('Translation failed');
      setTranslateError(err instanceof Error ? sanitizeForUser(err.message) : 'Unknown error');
      toast({ title: 'Translation failed', description: err instanceof Error ? sanitizeForUser(err.message) : 'Unknown error', variant: 'destructive' });
    } finally {
      setIsTranslating(false);
    }
  };

  // Copy OCR result to clipboard
  const copyToClipboard = async () => {
    if (!ocrResult) return;
    
    try {
      await navigator.clipboard.writeText(ocrResult);
      toast({
        title: "Copied to clipboard",
        description: "Text has been copied to your clipboard.",
      });
    } catch (error) {
      console.error('Failed to copy text:', error);
      toast({
        title: "Copy failed",
        description: "Could not copy text to clipboard.",
        variant: "destructive",
      });
    }
  };

  // Copy translation to clipboard
  const copyTranslation = async () => {
    if (!translateResult) return;
    try {
      await navigator.clipboard.writeText(translateResult);
      toast({ title: 'Copied to clipboard', description: 'Translation copied to clipboard.' });
    } catch (error) {
      console.error('Failed to copy translation:', error);
      toast({ title: 'Copy failed', description: 'Could not copy translation.', variant: 'destructive' });
    }
  };

  return (
    <>
    <div className="container mx-auto py-6 px-4">
      <h1 className="text-3xl font-bold mb-1">Japanese Textbook OCR</h1>
      <h2 className="text-base font-normal text-indigo-600 mb-3">
        Also great for Japanese light novels (one paragraph per image)
      </h2>
      <p className="mb-4 text-slate-600 dark:text-slate-400">
        Upload images from Japanese textbooks or light novels to extract text. For light novels, one paragraph per image works best.
      </p>

      {/* Mokuro Reader Banner */}
      <div className="mb-4 bg-indigo-50 border border-indigo-200 rounded-lg p-4 flex flex-col sm:flex-row items-start sm:items-center gap-3">
        <div className="flex-1">
          <p className="text-sm font-semibold text-indigo-800">Looking for a full manga reading experience?</p>
          <p className="text-xs text-indigo-600 mt-0.5">Try our free, open-source self-hosted manga reader: browse whole volumes with furigana support.</p>
        </div>
        <a href="/mokuro-reader" className="shrink-0 inline-flex items-center px-4 py-2 rounded-md bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition-colors">
          Open Mokuro Reader →
        </a>
      </div>

      {/* Legal Notice (mirrors manga OCR style) */}
      <div className="mb-4">
        <details className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
          <summary className="cursor-pointer text-sm font-semibold text-yellow-800 hover:text-yellow-900">
            ⚖️ Legal Notice
          </summary>
          <div className="mt-3 text-xs text-yellow-700 space-y-2 leading-relaxed">
            <p>
              This feature transcribes text from user-provided textbook images to facilitate accessibility and personal study. It does not grant any license to the underlying content.
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                Authorized use only: You may upload and process images solely if you have a legal right to do so (e.g., ownership, license, explicit permission, or a lawful exception such as fair use under applicable law).
              </li>
              <li>
                Your responsibility: You are solely responsible for ensuring compliance with all applicable laws, including copyright and related rights, and for respecting third‑party terms and policies.
              </li>
              <li>
                No legal advice / No warranties: This tool is provided “as is” without warranties. We do not provide legal advice and make no representations regarding the legality of your use.
              </li>
              <li>
                No liability / Indemnity: We are not responsible or liable for any violations, misuse, or resulting claims, damages, or losses. You agree to indemnify and hold us harmless from any claims arising from your use.
              </li>
              <li>
                Prohibited uses: Do not use this feature to infringe copyrights, circumvent technical protection measures, distribute copyrighted material without authorization, or otherwise violate third‑party rights.
              </li>
              <li>
                Content handling: Uploaded images are processed to extract text and may be cached temporarily to improve performance. We do not claim ownership of your content and do not retain it longer than necessary for processing and caching operations.
              </li>
            </ul>
            <p>
              By using this feature, you certify that you have all necessary rights to the content you submit and acknowledge that we are not responsible for your use of the results.
            </p>
          </div>
        </details>
      </div>

      {/* Feature description (blue box) */}
      <div className="mb-6 bg-indigo-50 border border-indigo-100 rounded-lg p-3 flex items-start space-x-3">
        <div className="text-indigo-400 flex-shrink-0 mt-0.5">
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="16" x2="12" y2="12"></line>
            <line x1="12" y1="8" x2="12.01" y2="8"></line>
          </svg>
        </div>
        <div className="text-sm text-indigo-700">
          <p className="font-medium mb-1">Textbook OCR Reader</p>
          <p className="text-indigo-600 text-xs leading-relaxed">
            Extracts Japanese and any English text from textbook images, preserving line breaks and general layout. Ideal for creating study notes, improving accessibility, and quickly capturing vocabulary lists, example sentences, and grammar explanations. Also works well for Japanese light novels - capture a single paragraph per image for optimal results.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left column - Image upload and preview */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Upload Image</CardTitle>
              <CardDescription>
                Select or paste an image from a Japanese textbook or a light novel (ideally one paragraph)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between mb-4">
                <div className="text-sm">
                  <span className="font-medium mr-2">OCR Mode:</span>
                  <span className="text-slate-600 dark:text-slate-300">
                    {ocrMode === 'textbook' 
                      ? 'Textbook (extracts both Japanese and English text, keeps furigana)' 
                      : 'Light Novel (verbatim Japanese only)'}
                  </span>
                </div>
                <div className="flex items-center space-x-2">
                  <span className={`text-xs ${ocrMode === 'textbook' ? 'font-semibold' : ''}`}>Textbook</span>
                  <Switch
                    checked={ocrMode === 'lightNovel'}
                    onCheckedChange={(checked) => setOcrMode(checked ? 'lightNovel' : 'textbook')}
                    aria-label="Toggle OCR mode"
                  />
                  <span className={`text-xs ${ocrMode === 'lightNovel' ? 'font-semibold' : ''}`}>Light novel</span>
                </div>
              </div>
              
              {/* Add note about textbook mode supporting English */}
              {ocrMode === 'textbook' && (
                <div className="text-xs text-indigo-600 mb-3 bg-indigo-50 p-2 rounded-md border border-indigo-100">
                  Textbook mode extracts both Japanese text AND English translations/vocabulary as they appear in the image.
                </div>
              )}
              
              {/* Moved Extract button to top for visibility */}
              <div className="flex justify-end mb-3">
                <Button 
                  onClick={processImage}
                  disabled={!selectedImage || isProcessing}
                >
                  {isCompressing ? (
                    <>
                      <Spinner className="mr-2" />
                      Compressing Image...
                    </>
                  ) : isProcessing ? (
                    <>
                      <Spinner className="mr-2" />
                      Processing...
                    </>
                  ) : (
                    'Extract Text'
                  )}
                </Button>
              </div>
              <div className="flex flex-col space-y-4">
                <div className="flex space-x-2">
                  <Button 
                    variant="outline" 
                    className="w-1/2"
                    onClick={() => document.getElementById('image-upload')?.click()}
                  >
                    <Upload className="mr-2 h-4 w-4" />
                    Select Image
                  </Button>
                  <input
                    id="image-upload"
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageUpload}
                  />
                  <Button 
                    variant="outline" 
                    className="w-1/2"
                    onClick={handleImageFromClipboardButton}
                    title="You can also paste anywhere with Ctrl+V"
                  >
                    <ClipboardPaste className="mr-2 h-4 w-4" />
                    Paste Image
                  </Button>
                </div>

                {selectedImage && (
                  <div className="mt-4 border rounded-md overflow-hidden relative">
                    <img
                      src={selectedImage}
                      alt="Selected for OCR"
                      className="w-full h-auto object-contain max-h-[1100px]"
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="absolute top-2 right-2 bg-white/70 hover:bg-white"
                      onClick={clearSelection}
                      title="Remove image"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right column - OCR results */}
        <div className="space-y-6">
          {/* Extracted Text Card */}
          <Card>
            <CardHeader>
              <CardTitle>Extracted Text</CardTitle>
              <CardDescription>
                Kanji and text extracted from your image
              </CardDescription>
            </CardHeader>
            <CardContent>
              {ocrError && (
                <Alert variant="destructive" className="mb-4">
                  <AlertTitle>Error</AlertTitle>
                  <AlertDescription>{ocrError}</AlertDescription>
                </Alert>
              )}

              {!ocrResult && !ocrError && !isProcessing && (
                <div className="p-6 text-center text-slate-500 dark:text-slate-400">
                  {selectedImage 
                    ? "Click 'Extract Text' to process your image"
                    : "Upload an image to get started"}
                </div>
              )}

              {ocrResult && (
                <div className="relative">
                  {isEditingText ? (
                    <div>
                      <Textarea
                        value={ocrResult}
                        onChange={(e) => setOcrResult(e.target.value)}
                        className="mb-4 min-h-[200px]"
                        placeholder="Edit extracted text..."
                      />
                      <Button
                        onClick={() => setIsEditingText(false)}
                        className="mr-2"
                      >
                        Done Editing
                      </Button>
                      <Button
                        onClick={copyToClipboard}
                        variant="outline"
                        size="sm"
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <div>
                      <pre className="p-4 bg-slate-100 dark:bg-slate-800 rounded-md overflow-auto max-h-[500px] whitespace-pre-wrap">
                        {ocrResult}
                      </pre>
                      <Button
                        variant="outline"
                        size="sm"
                        className="absolute top-2 right-2"
                        onClick={copyToClipboard}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                      <Button
                        onClick={() => setIsEditingText(true)}
                        className="mt-2"
                      >
                        Edit Text
                      </Button>
                      <Link
                        href={READER_HREF}
                        onClick={() => handOffToReader(ocrResult, 'Book OCR')}
                        className="ml-3 text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
                      >
                        Read with my words →
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Translation Card */}
          <Card>
            <CardHeader>
              <CardTitle>Translation</CardTitle>
              <CardDescription>
                Translate the extracted text to English
              </CardDescription>
            </CardHeader>
            <CardContent>
              {translateError && (
                <Alert variant="destructive" className="mb-4">
                  <AlertTitle>Error</AlertTitle>
                  <AlertDescription>{translateError}</AlertDescription>
                </Alert>
              )}

              {!translateResult && !translateError && !isTranslating && (
                <div className="p-4 text-slate-500 dark:text-slate-400 text-sm">
                  {ocrResult ? 'Click Translate to translate the extracted text.' : 'Extract text first, then translate it here.'}
                </div>
              )}

              {translateResult && (
                <div className="relative">
                  <pre className="p-4 bg-slate-100 dark:bg-slate-800 rounded-md overflow-auto max-h-[400px] whitespace-pre-wrap">
                    {translateResult}
                  </pre>
                  <Button
                    variant="outline"
                    size="sm"
                    className="absolute top-2 right-2"
                    onClick={copyTranslation}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </CardContent>
            <CardFooter>
              <Button
                onClick={translateExtractedText}
                disabled={!ocrResult || isTranslating}
                className="w-full"
              >
                {isTranslating ? (
                  <>
                    <Spinner className="mr-2" />
                    Translating...
                  </>
                ) : (
                  'Translate Extracted Text'
                )}
              </Button>
            </CardFooter>
          </Card>
        </div>
      </div>

    </div>
    </>
  );
}
