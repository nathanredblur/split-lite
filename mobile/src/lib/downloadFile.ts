/**
 * Web only: saves `content` as a file through the browser's download (a `Blob` and an
 * `<a download>`). Safari needs the link in the page and the URL alive until the click is handled.
 */
export const downloadFile = (content: string, fileName: string, mimeType: string) => {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
