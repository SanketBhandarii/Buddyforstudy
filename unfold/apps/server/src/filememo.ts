// The files a server keeps in memory: the ones it has just written (so the reader who is waiting for them gets them
// without a round trip to the bucket) and the ones it has just served. It is bounded by the number of files and by
// their size together, and the oldest go first. Without the size limit a server kept every file of every lesson it
// made, about 10 MB a lesson: 2.7 GB after 260 lessons.
export type MemoFile = { bytes: Buffer; mime: string };

export class FileMemo {
  private files = new Map<string, { file: Promise<MemoFile | null>; size: number }>();
  private total = 0;
  constructor(private maxFiles = 400, private maxBytes = Number(process.env.FILE_MEMO_MB || 160) * 1024 * 1024) {}

  get(key: string): Promise<MemoFile | null> | undefined { return this.files.get(key)?.file; }

  /** Keep a file. `size` is its length when it is known (a file that is still being read is given its size later). */
  set(key: string, file: Promise<MemoFile | null>, size = 0) {
    this.delete(key);
    this.files.set(key, { file, size });
    this.total += size;
    this.trim();
  }

  /** The size of a file that was being read when it was kept. Nothing happens when the entry has been replaced. */
  sized(key: string, file: Promise<MemoFile | null>, size: number) {
    const e = this.files.get(key);
    if (!e || e.file !== file) return;
    this.total += size - e.size;
    e.size = size;
    this.trim();
  }

  delete(key: string) {
    const e = this.files.get(key);
    if (!e) return;
    this.total -= e.size;
    this.files.delete(key);
  }

  keys(): string[] { return [...this.files.keys()]; }
  get count() { return this.files.size; }
  get bytes() { return this.total; }

  private trim() {
    for (const key of this.files.keys()) {
      if (this.files.size <= this.maxFiles && this.total <= this.maxBytes) return;
      this.delete(key);
    }
  }
}
