// Fetch furigana HTML (<ruby>…</ruby>) for plain reading mode via the d-api
// endpoint. Splits into paragraphs so the returned markup keeps its structure.
export async function fetchFurigana(text: string): Promise<string> {
  const paras = text
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const results = await Promise.all(
    paras.map(async (p) => {
      try {
        const res = await fetch("/d-api/v1/convert/furigana", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: p }),
        });
        if (!res.ok) return p;
        const data = await res.json();
        return data.furigana || p;
      } catch {
        return p;
      }
    })
  );

  return results.map((h) => `<p>${h}</p>`).join("");
}
