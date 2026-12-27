import { Metadata } from "next";
import ConstrainedChatClient from "./ConstrainedChatClient";

export const metadata: Metadata = {
  title: "Talk in Japanese - using only words you know",
  description:
    "A Japanese conversation partner that never uses a word you haven't learned. It reads your own vocabulary profile, stays inside it, and introduces new words only when you are ready for them.",
  keywords: [
    "Japanese conversation practice",
    "AI Japanese tutor",
    "comprehensible input Japanese",
    "Japanese speaking practice",
    "i+1 Japanese",
    "日本語会話練習",
  ],
  alternates: { canonical: "/japanese/conversations/practice" },
};

export default function ConstrainedChatPage() {
  return <ConstrainedChatClient />;
}
