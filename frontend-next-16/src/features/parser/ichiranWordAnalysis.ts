"use client";

/**
 * Word-level ichiran analysis - conjugation, dictionary form, compound
 * parts, alternative reading. Moved out of the Precise engine's inline card
 * so the word card can show this depth for a Japanese word tapped in ANY
 * engine (Quick, Precise or AI).
 */
export interface IchiranWordAnalysis {
  word: string;
  reading: string;
  meanings: string[];
  pos: string;
  lemma?: string;       // Dictionary form (e.g., 導く for 導かれ)
  conjugation?: string; // Conjugation type (e.g., "Negative Non-past", "Passive")
  compoundParts?: { text: string; role?: string }[]; // Parts of compound words
  alternativeInterpretation?: { lemma: string; conjugation: string; meanings: string[] }; // Alt reading (e.g., 変わらない can also be neg of 変わる)
}

/** Parse an /i-api/v1/ichiran "full" response for a single word. */
export function parseIchiranWord(data: any, word: string): IchiranWordAnalysis | null {
  // Extract word information from Ichiran response
  // Structure: data.data[0][0][0] contains array of word segments
  if (data.data && Array.isArray(data.data) && data.data.length > 0) {
    const firstItem = data.data[0];
    
    if (Array.isArray(firstItem) && firstItem.length > 0) {
      const wordArray = firstItem[0];
      
      if (Array.isArray(wordArray) && wordArray.length > 0) {
        // wordArray[0] contains the segments array
        const segments = wordArray[0];
        
        if (Array.isArray(segments) && segments.length > 0) {
          // Find the first segment with actual word data
          let wordInfo = null;
          
          for (const segment of segments) {
            if (Array.isArray(segment) && segment.length >= 2) {
              const segmentData = segment[1];
              
              if (segmentData && typeof segmentData === "object") {
                // Check if it has gloss directly, conj array, components, or alternative array
                if (segmentData.gloss || segmentData.conj || segmentData.components || segmentData.alternative) {
                  wordInfo = segmentData;
                  break;
                }
              }
            }
          }
          
          if (wordInfo) {
            let meanings: string[] = [];
            let pos = "";
            let reading = "";
            let lemma = "";
            let conjugation = "";
            let compoundParts: { text: string; role?: string }[] | undefined;
            let alternativeInterpretation: IchiranWordAnalysis['alternativeInterpretation'] | undefined;
            
            // Check if this is a compound word with components
            if (wordInfo.components && Array.isArray(wordInfo.components) && wordInfo.components.length > 0) {
              const mainComponent = wordInfo.components[0];
              
              // Extract meanings from the first component's conj array (the main verb)
              if (mainComponent.conj && Array.isArray(mainComponent.conj) && mainComponent.conj.length > 0) {
                const conjItem = mainComponent.conj[0];
                if (conjItem.gloss && Array.isArray(conjItem.gloss)) {
                  meanings = conjItem.gloss.slice(0, 5).map((g: any) => g.gloss).filter(Boolean);
                  pos = conjItem.gloss[0]?.pos || "";
                }
                // Extract lemma from main component (e.g., 使う 【つかう】)
                if (conjItem.reading) {
                  lemma = conjItem.reading;
                }
              }
              
              // Fallback: if main component has gloss directly (e.g., noun+する compounds like 勉強できる)
              if (meanings.length === 0 && mainComponent.gloss && Array.isArray(mainComponent.gloss) && mainComponent.gloss.length > 0) {
                meanings = mainComponent.gloss.slice(0, 5).map((g: any) => g.gloss).filter(Boolean);
                pos = mainComponent.gloss[0]?.pos || "";
              }
              if (!lemma && mainComponent.reading) {
                lemma = mainComponent.reading;
              }
              
              // Build conjugation chain from all components (with neg info)
              const conjParts: string[] = [];
              wordInfo.components.forEach((comp: any) => {
                if (comp.conj && Array.isArray(comp.conj) && comp.conj.length > 0) {
                  const compConjItem = comp.conj[0];
                  if (compConjItem.prop && Array.isArray(compConjItem.prop) && compConjItem.prop.length > 0) {
                    const labels = compConjItem.prop.map((p: any) => {
                      let label = p.type || '';
                      if (p.neg) label = `Negative ${label}`;
                      return label;
                    }).filter(Boolean);
                    if (labels.length > 0) conjParts.push(labels.join(', '));
                  }
                }
                if (comp.suffix) conjParts.push(comp.suffix);
              });
              if (conjParts.length > 0) conjugation = conjParts.join(' + ');
              
              // Extract reading from the compound
              const readingRaw = wordInfo.reading || wordInfo.kana || "";
              if (readingRaw) {
                const m = /【(.+?)】/.exec(readingRaw);
                reading = m ? m[1] : wordInfo.kana || readingRaw;
              }
              
            } else if (wordInfo.alternative && Array.isArray(wordInfo.alternative) && wordInfo.alternative.length > 0) {
              // Handle alternative array format - use the first (highest-scored) alternative
              const bestAlt = wordInfo.alternative[0];
              
              // Try to get meanings from gloss first
              if (bestAlt.gloss && Array.isArray(bestAlt.gloss)) {
                meanings = bestAlt.gloss.map((g: any) => g.gloss).filter(Boolean);
                pos = bestAlt.gloss[0]?.pos || "";
              }
              
              // If no gloss, try to get from conj array (conjugated forms)
              if (meanings.length === 0 && bestAlt.conj && Array.isArray(bestAlt.conj) && bestAlt.conj.length > 0) {
                const conjItem = bestAlt.conj[0];
                if (conjItem.gloss && Array.isArray(conjItem.gloss)) {
                  meanings = conjItem.gloss.map((g: any) => g.gloss).filter(Boolean);
                  pos = conjItem.gloss[0]?.pos || "";
                }
                // Extract conjugation type from prop (include neg info)
                if (conjItem.prop && Array.isArray(conjItem.prop) && conjItem.prop.length > 0) {
                  conjugation = conjItem.prop.map((p: any) => {
                    let label = p.type || '';
                    if (p.neg) label = `Negative ${label}`;
                    return label;
                  }).filter(Boolean).join(", ");
                }
                // Extract lemma from reading (e.g., "知る 【しる】")
                if (conjItem.reading) {
                  lemma = conjItem.reading;
                }
                // If no direct gloss, check for "via" array (conjugated forms like passive)
                if (meanings.length === 0 && conjItem.via && Array.isArray(conjItem.via) && conjItem.via.length > 0) {
                  const viaItem = conjItem.via[0];
                  if (viaItem.gloss && Array.isArray(viaItem.gloss)) {
                    meanings = viaItem.gloss.map((g: any) => g.gloss).filter(Boolean);
                    pos = viaItem.gloss[0]?.pos || "";
                  }
                  // Extract lemma from via reading
                  if (viaItem.reading) {
                    lemma = viaItem.reading;
                  }
                  // Combine conjugation types (include neg info)
                  const viaProp = viaItem.prop?.map((p: any) => { let l = p.type || ''; if (p.neg) l = `Negative ${l}`; return l; }).filter(Boolean) || [];
                  const conjProp = conjItem.prop?.map((p: any) => { let l = p.type || ''; if (p.neg) l = `Negative ${l}`; return l; }).filter(Boolean) || [];
                  conjugation = [...viaProp, ...conjProp].join(" → ");
                }
              }
              
              // Extract reading
              const readingRaw = bestAlt.reading || bestAlt.kana || "";
              if (readingRaw) {
                const m = /【(.+?)】/.exec(readingRaw);
                if (m) {
                  reading = m[1];
                } else {
                  const parts = readingRaw.split(/\s+/);
                  reading = parts.length > 1 ? parts.slice(1).join(" ") : readingRaw;
                }
              }
              
              // Check secondary alternatives for conjugation info (useful for learners)
              // e.g., 変わらない: best alt is adj-i "constant", but alt[1] shows it's negative of 変わる
              if (wordInfo.alternative.length > 1) {
                for (const alt of wordInfo.alternative.slice(1)) {
                  if (alt.conj && Array.isArray(alt.conj) && alt.conj.length > 0) {
                    const altConj = alt.conj[0];
                    const altMeanings = altConj.gloss?.map((g: any) => g.gloss).filter(Boolean) || [];
                    const altConjStr = altConj.prop?.map((p: any) => {
                      let label = p.type || '';
                      if (p.neg) label = `Negative ${label}`;
                      return label;
                    }).filter(Boolean).join(", ") || '';
                    const altLemma = altConj.reading || '';
                    
                    if (altLemma && altMeanings.length > 0) {
                      // Store as alternative interpretation
                      alternativeInterpretation = {
                        lemma: altLemma,
                        conjugation: altConjStr,
                        meanings: altMeanings.slice(0, 3),
                      };
                      break; // Use first useful alternative
                    }
                  }
                }
              }
              
            } else {
              // Standard word (not compound, not alternative)
              
              // Try to get meanings from gloss first
              if (wordInfo.gloss && Array.isArray(wordInfo.gloss)) {
                meanings = wordInfo.gloss.map((g: any) => g.gloss).filter(Boolean);
                pos = wordInfo.gloss[0]?.pos || "";
              }
              
              // If no gloss, try to get from conj array
              if (meanings.length === 0 && wordInfo.conj && Array.isArray(wordInfo.conj) && wordInfo.conj.length > 0) {
                const conjItem = wordInfo.conj[0];
                if (conjItem.gloss && Array.isArray(conjItem.gloss)) {
                  meanings = conjItem.gloss.map((g: any) => g.gloss).filter(Boolean);
                  pos = conjItem.gloss[0]?.pos || "";
                }
                // Extract conjugation type from prop (include neg info)
                if (conjItem.prop && Array.isArray(conjItem.prop) && conjItem.prop.length > 0) {
                  conjugation = conjItem.prop.map((p: any) => {
                    let label = p.type || '';
                    if (p.neg) label = `Negative ${label}`;
                    return label;
                  }).filter(Boolean).join(", ");
                }
                // Extract lemma from reading (e.g., "知る 【しる】")
                if (conjItem.reading) {
                  lemma = conjItem.reading;
                }
                // If no direct gloss, check for "via" array (conjugated forms like passive)
                if (meanings.length === 0 && conjItem.via && Array.isArray(conjItem.via) && conjItem.via.length > 0) {
                  const viaItem = conjItem.via[0];
                  if (viaItem.gloss && Array.isArray(viaItem.gloss)) {
                    meanings = viaItem.gloss.map((g: any) => g.gloss).filter(Boolean);
                    pos = viaItem.gloss[0]?.pos || "";
                  }
                  // Extract lemma from via reading
                  if (viaItem.reading) {
                    lemma = viaItem.reading;
                  }
                  // Combine conjugation types (include neg info)
                  const viaProp = viaItem.prop?.map((p: any) => { let l = p.type || ''; if (p.neg) l = `Negative ${l}`; return l; }).filter(Boolean) || [];
                  const conjProp = conjItem.prop?.map((p: any) => { let l = p.type || ''; if (p.neg) l = `Negative ${l}`; return l; }).filter(Boolean) || [];
                  conjugation = [...viaProp, ...conjProp].join(" → ");
                }
              }
              
              // Extract reading - split on space and take the part after the word
              const readingRaw = wordInfo.reading || wordInfo.kana || "";
              if (readingRaw) {
                // If reading contains the word followed by brackets, extract just the bracketed part
                const m = /【(.+?)】/.exec(readingRaw);
                if (m) {
                  reading = m[1];
                } else {
                  const parts = readingRaw.split(/\s+/);
                  reading = parts.length > 1 ? parts.slice(1).join(" ") : readingRaw;
                }
              }
            }
            
            // Build compoundParts for compound words
            if (wordInfo.components && Array.isArray(wordInfo.components) && wordInfo.components.length > 0) {
              compoundParts = wordInfo.components.map((comp: any) => {
                let role = comp.suffix || undefined;
                if (!role && comp.conj && comp.conj[0]?.prop) {
                  role = comp.conj[0].prop.map((p: any) => {
                    let l = p.type || '';
                    if (p.neg) l = `Negative ${l}`;
                    return l;
                  }).filter(Boolean).join(', ');
                }
                return { text: comp.text, role };
              });
            }
            
            return {
              word: wordInfo.text || wordInfo.alternative?.[0]?.text || word,
              reading: reading,
              meanings: meanings,
              pos: pos,
              lemma: lemma || undefined,
              conjugation: conjugation || undefined,
              compoundParts: compoundParts,
              alternativeInterpretation: alternativeInterpretation,
            };
            
          }
        }
      }
    }
  }
  return null;
}

const cache = new Map<string, Promise<IchiranWordAnalysis | null>>();

/** Analyze one word with ichiran (cached per word for the session). */
export function analyzeIchiranWord(word: string): Promise<IchiranWordAnalysis | null> {
  const hit = cache.get(word);
  if (hit) return hit;
  const req = fetch("/i-api/v1/ichiran", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: word, format: "full" }),
  })
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
    .then((data) => parseIchiranWord(data, word));
  req.catch(() => cache.delete(word));
  cache.set(word, req);
  return req;
}
