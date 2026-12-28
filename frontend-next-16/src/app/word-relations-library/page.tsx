import { redirect } from "next/navigation";

// The verb library now lives inside /word-relations (sidebar). Keep this URL
// alive for old bookmarks and inbound links.
export default function WordRelationsLibraryRedirect() {
  redirect("/word-relations");
}
