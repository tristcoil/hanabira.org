import { permanentRedirect } from 'next/navigation';

export default function BookOcrRedirect() {
  permanentRedirect('/ocr?tab=book');
}
