function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function buildWordDocHtml(title: string, bodyText: string): string {
  const paragraphs = bodyText
    .split(/\n{2,}/)
    .map((p) => `<p style="margin: 0 0 12pt 0; line-height: 1.5;">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('\n');

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="font-family: Calibri, Arial, sans-serif; font-size: 11pt; color: #111827; margin: 1in;">
  ${paragraphs}
</body>
</html>`;
}

export function createWordDocBlob(title: string, bodyText: string): Blob {
  const html = buildWordDocHtml(title, bodyText);
  return new Blob([html], { type: 'application/msword' });
}

export function sanitizeDocFilename(rawTitle: string): string {
  const clean = rawTitle
    .replace(/[^a-zA-Z0-9\s_-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 48);
  return clean ? `Cover_Letter_${clean}.doc` : 'Cover_Letter.doc';
}

export function downloadWordDoc(filename: string, title: string, bodyText: string): void {
  const blob = createWordDocBlob(title, bodyText);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
