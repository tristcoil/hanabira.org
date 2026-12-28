import { Metadata } from "next";
import NotificationSettingsClient from "./NotificationSettingsClient";

export const metadata: Metadata = {
  title: "Notification settings",
  description:
    "Choose when Hanabira contacts you: daily review reminders, a weekly progress summary, and occasional nudges if you drift away.",
  alternates: { canonical: "/settings/notifications" },
  robots: { index: false, follow: false },
};

export default function NotificationSettingsPage() {
  return <NotificationSettingsClient />;
}
