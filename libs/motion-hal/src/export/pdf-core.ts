/**
 * Minimal PDF document assembler with computed cross-reference offsets.
 * Hand-rolled PDFs fail when xref byte positions are hardcoded; every offset
 * here is tracked while objects are emitted, guaranteeing a valid table.
 */

export type PdfObjectBody = string | Uint8Array;

export interface AssembledPdf {
  blob: Blob;
  objectCount: number;
}

/** Byte length of a body chunk (UTF-8 strings are avoided; inputs stay ASCII/Latin-1 safe). */
function chunkLength(chunk: PdfObjectBody): number {
  return typeof chunk === 'string' ? chunk.length : chunk.length;
}

/**
 * Assembles `%PDF-1.4` from numbered object bodies (index 0 → object 1).
 * Uint8Array bodies (e.g. JPEG streams) must embed their own trailing
 * newlines convention; string bodies get `endobj\n` appended automatically.
 */
export function assemblePdf(bodies: PdfObjectBody[]): AssembledPdf {
  const chunks: PdfObjectBody[] = ['%PDF-1.4\n'];
  let pos = chunks[0]!.length;

  const offsets: number[] = [];
  bodies.forEach((body, index) => {
    offsets.push(pos);
    const header = `${index + 1} 0 obj\n`;
    const binary = body instanceof Uint8Array;
    const footer = binary ? '' : 'endobj\n';
    // Binary bodies arrive as "<</Dict>>\nstream\n" prefix handled by caller,
    // with their own endstream/endobj suffix embedded where required.
    const tail = binary ? '\nendstream\nendobj\n' : '';
    chunks.push(header);
    pos += header.length;
    chunks.push(body);
    pos += chunkLength(body);
    if (tail) {
      chunks.push(tail);
      pos += tail.length;
    }
    if (footer) {
      chunks.push(footer);
      pos += footer.length;
    }
  });

  const xrefStart = pos;
  let xref = `xref\n0 ${bodies.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    xref += `${off.toString().padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${bodies.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  chunks.push(xref);
  return {
    blob: new Blob(chunks, { type: 'application/pdf' }),
    objectCount: bodies.length,
  };
}
