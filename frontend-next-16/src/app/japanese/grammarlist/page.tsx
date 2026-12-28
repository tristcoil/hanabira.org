import { Metadata } from 'next';
import GrammarListClient from './GrammarListClient';
import GrammarLinkIndex from '@/components/GrammarLinkIndex';
import { jlptTabFromParam } from '@/features/grammarpoint/grammarCaption';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Japanese Grammar List: JLPT N5 to N1',
  description: 'Complete Japanese grammar guide for JLPT N5, N4, N3, N2, and N1. Learn all grammar points with explanations and examples. Free study resource.',
  keywords: [
    'Japanese grammar',
    'JLPT grammar',
    'JLPT N5 grammar',
    'JLPT N4 grammar',
    'JLPT N3 grammar',
    'JLPT N2 grammar',
    'JLPT N1 grammar',
    'learn Japanese grammar',
    'Japanese grammar list',
  ],
  openGraph: {
    title: 'Japanese Grammar List: JLPT N5 to N1 | Hanabira',
    description: 'Complete Japanese grammar guide for all JLPT levels. Free study resource with explanations and examples.',
    type: 'website',
    siteName: 'Hanabira',
  },
  alternates: {
    canonical: '/japanese/grammarlist',
  },
};

const levels = [
  { id: 'JLPT_N5', label: 'N5', description: 'Beginner', color: 'emerald' },
  { id: 'JLPT_N4', label: 'N4', description: 'Elementary', color: 'sky' },
  { id: 'JLPT_N3', label: 'N3', description: 'Intermediate', color: 'violet' },
  { id: 'JLPT_N2', label: 'N2', description: 'Upper-Intermediate', color: 'amber' },
  { id: 'JLPT_N1', label: 'N1', description: 'Advanced', color: 'rose' },
];

type Comparison = {
  slug: string;
  a: { term: string; meaning: string };
  b: { term: string; meaning: string };
};

function loadComparisons(): Comparison[] {
  try {
    const file = path.join(process.cwd(), 'content', 'grammar_comparisons_japanese.json');
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Comparison[];
  } catch {
    return [];
  }
}

async function fetchGrammarData(pTag: string) {
  let apiUrl;
  if (process.env.REACT_APP_HOST_IP) {
    apiUrl = `http://${process.env.REACT_APP_HOST_IP}:8000/e-api/v1/grammar-titles?p_tag=${pTag}`;
  } else {
    apiUrl = `http://127.0.0.1:8000/e-api/v1/grammar-titles?p_tag=${pTag}`;
  }
  
  try {
    const response = await fetch(apiUrl, { next: { revalidate: 3600 } });
    const data = await response.json();
    return data.titles || [];
  } catch (error) {
    console.error(`Error fetching grammar for ${pTag}:`, error);
    return [];
  }
}

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string; level?: string }> }) {
  const { tab, level } = await searchParams;
  // Grammar point breadcrumbs link here with ?level=N3: open on that level.
  const initialTab = tab === 'compare' ? 'compare' : jlptTabFromParam(level) ?? undefined;
  // Fetch all levels in parallel for better performance
  const grammarDataPromises = levels.map(async (level) => {
    const titles = await fetchGrammarData(level.id);
    return { ...level, titles };
  });
  
  const grammarData = await Promise.all(grammarDataPromises);

  return (
    <>
      <GrammarListClient
        levels={grammarData}
        comparisons={loadComparisons()}
        initialTab={initialTab}
      />
      <GrammarLinkIndex
        levels={grammarData.map((l) => ({ label: `JLPT ${l.label}`, titles: l.titles }))}
        basePath="/japanese/grammarpoint"
        heading="All JLPT Grammar Points"
        intro="Jump straight to any grammar point - organized by JLPT level."
      />
    </>
  );
}
