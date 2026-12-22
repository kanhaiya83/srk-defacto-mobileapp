/** Downloads the file, as any browser does. */
export async function saveFile(name: string, content: Uint8Array | string, mimeType: string) {
  const url = URL.createObjectURL(new Blob([content as BlobPart], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name.replace(/[^\w. -]+/g, '-');
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
