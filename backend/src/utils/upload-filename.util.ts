/** Multer reads multipart filenames as latin1; decode to UTF-8 for Vietnamese names. */
export function decodeUploadedFileName(originalname: string): string {
  if (!originalname) return '';
  return Buffer.from(originalname, 'latin1').toString('utf8');
}

const MOJIBAKE_PATTERN = /Ã|Ä.|á»|Â.|â€™|â€œ|â€/;

/** Fix filenames already stored with latin1 mojibake; leave valid UTF-8 unchanged. */
export function maybeFixMojibakeFileName(fileName: string): string {
  if (!fileName || !MOJIBAKE_PATTERN.test(fileName)) return fileName;
  return decodeUploadedFileName(fileName);
}
