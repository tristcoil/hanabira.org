// components/MarkdownContent.tsx

import fs from 'fs';
import path from 'path';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';


//tailwind markdown pkg documentation
//https://www.npmjs.com/package/@tailwindcss/typography

interface MarkdownContentProps {
  lang: string;
  slug: string;
}

function MarkdownContent({ lang, slug }: MarkdownContentProps) {
  const decodedSlug = decodeURIComponent(slug);

  // Sanitize and process the slug
  //const sanitizedSlug = decodedSlug.replace(/\s+/g, '_');
  // Sanitize and process the slug: slashes become -, matching the file naming
  const sanitizedSlug = decodedSlug.replace(/\s+/g, '_').replace(/\//g, '-');


  // Validate the slug to prevent path traversal attacks
  // if (!/^[a-zA-Z0-9-_]+$/.test(sanitizedSlug)) {
  //   return <div>Invalid slug.</div>;
  // }

  const fileName = `${sanitizedSlug}.md`;

  // Construct the file path
  //const contentDirectory = path.join(process.cwd(), 'content');
  
  // Determine the content directory based on the language
  let contentDirectory;
  if (lang === 'jap') {
    contentDirectory = path.join(process.cwd(), 'content', 'markdown_grammar_japanese');
  } else {
    contentDirectory = path.join(process.cwd(), 'content'); // default path if needed
  }  
  
  const markdownFilePath = path.join(contentDirectory, fileName);

  // Resolve the file path and ensure it is within the content directory
  const resolvedPath = path.resolve(markdownFilePath);
  if (!resolvedPath.startsWith(contentDirectory)) {
    return <div>Invalid slug.</div>;
  }



  // Check if the file exists
  if (!fs.existsSync(resolvedPath)) {
    return <div>Markdown file not found.</div>;
  }

  // Read the file content
  const fileContents = fs.readFileSync(resolvedPath, 'utf8');

  // Convert Markdown to HTML
  const rawContent = marked(fileContents) as string;

  // Demote the leading "# title" to <h2> so the page keeps a single <h1>
  // (the styled grammar-point header) - better for SEO and the table of contents.
  const demotedContent = rawContent.replace(
    /<h1([^>]*)>([\s\S]*?)<\/h1>/,
    '<h2$1>$2</h2>'
  );

  // Set up DOMPurify with jsdom
  const DOMPurifyInstance = DOMPurify(new JSDOM('').window as unknown as Parameters<typeof DOMPurify>[0]);

  // Sanitize the HTML
  const content = DOMPurifyInstance.sanitize(demotedContent);

  return (
    <article
      className="prose prose-slate dark:prose-invert mx-auto p-4 max-w-full"
    >
      <div dangerouslySetInnerHTML={{ __html: content }} />
    </article>
  );
}

export default MarkdownContent;
