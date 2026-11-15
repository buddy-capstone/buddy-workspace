/* Folder and file marks shared by the documents screen, work cards and chat. */

export function FolderGlyph({ size = 18, open = false }: { size?: number; open?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path d="M2.5 6.5A1.5 1.5 0 0 1 4 5h5l2 2h9a1.5 1.5 0 0 1 1.5 1.5V9H2.5Z" fill="#E8A419" />
      <path d={open ? 'M2.5 9h19l-2 9.5a1.5 1.5 0 0 1-1.5 1H4a1.5 1.5 0 0 1-1.5-1.5Z' : 'M2.5 8.5h19V18a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 18Z'} fill="#FFC83D" />
    </svg>
  );
}

/*
 * File type icon (Brainly File Icons, Figma Eymp5PrLZHve10bpQhocyK): a colored
 * sheet with a folded corner and the type in white bold letters. The sheet and
 * fold are the kit's own SVGs in /public/file-icons; only the color differs.
 */
const SHEET_COLORS: Record<string, string> = {
  pdf: 'red', doc: 'blue', docx: 'blue', hwp: 'blue', hwpx: 'blue', xls: 'green', xlsx: 'green', csv: 'green',
  ppt: 'orange', pptx: 'orange', png: 'violet', jpg: 'violet', jpeg: 'violet', gif: 'violet', webp: 'violet', mp3: 'pink', zip: 'gray', txt: 'gray',
};
const IMAGE_TYPES = ['png', 'jpg', 'jpeg', 'gif', 'webp'];

export function FileGlyph({ extension, size = 18 }: { extension: string; size?: number }) {
  const ext = extension.toLowerCase();
  const color = SHEET_COLORS[ext] ?? 'gray';
  const label = (IMAGE_TYPES.includes(ext) ? 'img' : ext.slice(0, 4)).toUpperCase();
  return (
    <span aria-hidden="true" className="relative block shrink-0 overflow-hidden" style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" src={`/file-icons/${color}.svg`} className="absolute inset-y-0 left-[10%] h-full w-[80%] max-w-none" />
      {/* The red sheet already carries its fold. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {color !== 'red' && <img alt="" src="/file-icons/fold.svg" className="absolute right-[10%] top-0 size-[30%] max-w-none" />}
      {size >= 28 && <span className="absolute inset-x-0 bottom-[12.5%] top-[55%] grid place-items-center font-bold leading-none text-white" style={{ fontSize: size * 0.225 }}>{label}</span>}
    </span>
  );
}
