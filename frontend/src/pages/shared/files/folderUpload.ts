/** Thu thập file + thư mục (đường dẫn tương đối) từ kéo thả hoặc <input webkitdirectory>. */
export type UploadItem = { file: File; path: string }; // "A/B/c.pdf" hoặc "c.pdf"
export type UploadBatch = { files: UploadItem[]; dirs: string[] };

const dirname = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));

/** Mọi thư mục cha của các file, kèm thư mục rỗng đã biết; sắp theo độ sâu để tạo cha trước con. */
const withParentDirs = (files: UploadItem[], dirs: string[] = []) => {
  const all = new Set(dirs);
  for (const { path } of files) {
    for (let d = dirname(path); d; d = dirname(d)) all.add(d);
  }
  return [...all].sort((a, b) => a.split("/").length - b.split("/").length);
};

export const batchFromFiles = (files: File[]): UploadBatch => {
  const items = files.map((file) => ({ file, path: file.webkitRelativePath || file.name }));
  return { files: items, dirs: withParentDirs(items) };
};

/**
 * Phải gọi đồng bộ trong sự kiện drop (sau đó DataTransfer bị xoá).
 * null nếu trình duyệt không hỗ trợ duyệt thư mục; khi đó dùng dataTransfer.files.
 */
export const entriesFromDrop = (dt: DataTransfer): FileSystemEntry[] | null => {
  const items = Array.from(dt.items ?? []).filter((i) => i.kind === "file");
  if (!items.length || typeof items[0].webkitGetAsEntry !== "function") return null;
  return items.map((i) => i.webkitGetAsEntry()).filter((e): e is FileSystemEntry => !!e);
};

export const batchFromEntries = async (entries: FileSystemEntry[]): Promise<UploadBatch> => {
  const files: UploadItem[] = [];
  const dirs: string[] = [];
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
      files.push({ file, path });
      return;
    }
    if (!entry.isDirectory) return;
    dirs.push(path);
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // readEntries trả từng đợt (~100 mục), đọc đến khi rỗng
    for (;;) {
      const chunk = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
      if (!chunk.length) break;
      for (const child of chunk) await walk(child, path);
    }
  };
  for (const entry of entries) await walk(entry, "");
  return { files, dirs: withParentDirs(files, dirs) };
};

/** Chạy tối đa `limit` tác vụ song song. */
export const runPool = async <T,>(items: T[], limit: number, worker: (item: T) => Promise<void>) => {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await worker(items[next++]);
    }),
  );
};
