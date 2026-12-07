import React, { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChartColumn,
  Code,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Table2,
  Underline,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useEditorTick } from '../lib/useEditorTick';
import { useDialogs } from '../lib/dialogs';
import { imageFileToDataUrl, pickImageFiles } from '../lib/images';
import { ChartDialog } from '../editor/ChartDialog';
import { Dropdown } from './Dropdown';

const StylePreview: React.FC<{ name: string; hint: string; className: string }> = ({ name, hint, className }) => (
  <span className="flex items-baseline justify-between gap-3">
    <span className={`font-serif ${className}`}>{name}</span>
    <span className="text-[11px] text-mute">{hint}</span>
  </span>
);

const btn = (active: boolean) =>
  `flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors disabled:opacity-35 ${
    active ? 'bg-card-hover text-ink' : 'text-mute hover:bg-card-hover hover:text-ink'
  }`;
const Sep = () => <span className="mx-1 h-5 w-px shrink-0 bg-line" />;
const small =
  'shrink-0 rounded-md border border-line px-2 py-1 text-[11.5px] text-ink hover:bg-card-hover disabled:opacity-35';

const TableGrid: React.FC<{ onPick: (rows: number, cols: number) => void; onClose: () => void }> = ({ onPick, onClose }) => {
  const [hover, setHover] = useState<[number, number]>([3, 3]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('mousedown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [onClose]);
  return (
    <div ref={ref} className="absolute left-0 top-9 z-40 rounded-xl border border-line bg-side p-3 shadow-pop">
      <div className="grid gap-1" style={{ gridTemplateColumns: 'repeat(8, 1.35rem)' }}>
        {Array.from({ length: 48 }, (_, i) => {
          const r = Math.floor(i / 8) + 1;
          const c = (i % 8) + 1;
          const on = r <= hover[0] && c <= hover[1];
          return (
            <button
              key={i}
              aria-label={`${r} by ${c} table`}
              onMouseEnter={() => setHover([r, c])}
              onFocus={() => setHover([r, c])}
              onClick={() => onPick(r, c)}
              className={`h-[1.35rem] rounded-[4px] border ${on ? 'border-accent bg-accent/25' : 'border-line bg-card'}`}
            />
          );
        })}
      </div>
      <div className="mt-2 text-center text-[11.5px] text-mute">
        {hover[0]} × {hover[1]} table
      </div>
    </div>
  );
};

/** Formatting and insert tools above the page: text style, lists with tick boxes, pictures, tables, charts. */
export const FormatBar: React.FC<{ editor: Editor }> = ({ editor }) => {
  useEditorTick(editor);
  const dialogs = useDialogs();
  const [tableOpen, setTableOpen] = useState(false);
  const [chartOpen, setChartOpen] = useState(false);
  const chain = () => editor.chain().focus();

  const setLink = async () => {
    const prev = editor.getAttributes('link').href as string | undefined;
    const url = await dialogs.prompt({
      title: 'Link',
      label: 'Web address (leave empty to remove the link)',
      initial: prev ?? 'https://',
      allowEmpty: true,
      confirmLabel: 'Apply',
    });
    if (url === null) return;
    if (!url || url === 'https://') chain().extendMarkRange('link').unsetLink().run();
    else chain().extendMarkRange('link').setLink({ href: url }).run();
  };

  const addImages = async (files?: File[]) => {
    const list = files ?? (await pickImageFiles());
    for (const f of list) {
      try {
        const { src, alt } = await imageFileToDataUrl(f);
        chain().setImage({ src, alt }).run();
      } catch (err) {
        await dialogs.alert('Could not add the picture', (err as Error).message);
      }
    }
  };

  const heading = editor.isActive('heading', { level: 1 })
    ? 'h1'
    : editor.isActive('heading', { level: 2 })
    ? 'h2'
    : editor.isActive('heading', { level: 3 })
    ? 'h3'
    : 'p';

  const tool = (Icon: LucideIcon, title: string, run: () => void, active = false, disabled = false) => (
    <button key={title} title={title} aria-label={title} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={run} className={btn(active)}>
      <Icon className="h-[17px] w-[17px]" strokeWidth={1.9} />
    </button>
  );

  const inTable = editor.isActive('table');
  const imageSelected = editor.isActive('image');
  const imageWidth = editor.getAttributes('image').width as number | null | undefined;

  return (
    <div className="no-print shrink-0 border-y border-line bg-main/60">
      <div className="flex flex-wrap items-center gap-y-1 gap-x-0.5 px-4 py-1.5">
        <Dropdown
          ariaLabel="Text style"
          returnFocus={false}
          value={heading}
          className="mr-1 h-8 w-[8.6rem] px-2.5 text-[12.5px] font-medium"
          menuClassName="w-60"
          onChange={(v) => {
            if (v === 'p') chain().setParagraph().run();
            else chain().setHeading({ level: Number(v[1]) as 1 | 2 | 3 }).run();
          }}
          options={[
            { value: 'p', label: 'Paragraph', preview: <StylePreview name="Paragraph" hint="Body text" className="text-[14px]" /> },
            { value: 'h1', label: 'Heading 1', preview: <StylePreview name="Heading 1" hint="Title" className="text-[20px] font-bold leading-tight" /> },
            { value: 'h2', label: 'Heading 2', preview: <StylePreview name="Heading 2" hint="Section" className="text-[17px] font-bold leading-tight" /> },
            { value: 'h3', label: 'Heading 3', preview: <StylePreview name="Heading 3" hint="Sub-section" className="text-[15px] font-semibold leading-tight" /> },
          ]}
        />
        {tool(Bold, 'Bold', () => chain().toggleBold().run(), editor.isActive('bold'))}
        {tool(Italic, 'Italic', () => chain().toggleItalic().run(), editor.isActive('italic'))}
        {tool(Underline, 'Underline', () => chain().toggleUnderline().run(), editor.isActive('underline'))}
        {tool(Strikethrough, 'Strikethrough', () => chain().toggleStrike().run(), editor.isActive('strike'))}
        {tool(Highlighter, 'Highlight', () => chain().toggleHighlight().run(), editor.isActive('highlight'))}
        {tool(Link2, 'Link', () => void setLink(), editor.isActive('link'))}
        <Sep />
        {tool(List, 'Bullet list', () => chain().toggleBulletList().run(), editor.isActive('bulletList'))}
        {tool(ListOrdered, 'Numbered list', () => chain().toggleOrderedList().run(), editor.isActive('orderedList'))}
        {tool(ListChecks, 'To-do list with tick boxes', () => chain().toggleTaskList().run(), editor.isActive('taskList'))}
        {tool(Quote, 'Quote', () => chain().toggleBlockquote().run(), editor.isActive('blockquote'))}
        {tool(Code, 'Code block', () => chain().toggleCodeBlock().run(), editor.isActive('codeBlock'))}
        <Sep />
        {tool(AlignLeft, 'Align left', () => chain().setTextAlign('left').run(), editor.isActive({ textAlign: 'left' }))}
        {tool(AlignCenter, 'Align centre', () => chain().setTextAlign('center').run(), editor.isActive({ textAlign: 'center' }))}
        {tool(AlignRight, 'Align right', () => chain().setTextAlign('right').run(), editor.isActive({ textAlign: 'right' }))}
        <Sep />
        {tool(ImagePlus, 'Add picture', () => void addImages())}
        <div className="relative shrink-0">
          {tool(Table2, 'Insert table', () => setTableOpen((v) => !v), inTable)}
          {tableOpen && (
            <TableGrid
              onClose={() => setTableOpen(false)}
              onPick={(rows, cols) => {
                setTableOpen(false);
                chain().insertTable({ rows, cols, withHeaderRow: true }).run();
              }}
            />
          )}
        </div>
        {tool(ChartColumn, 'Insert chart', () => setChartOpen(true))}
        {tool(Minus, 'Divider line', () => chain().setHorizontalRule().run())}
        <Sep />
        {tool(Undo2, 'Undo', () => chain().undo().run(), false, !editor.can().undo())}
        {tool(Redo2, 'Redo', () => chain().redo().run(), false, !editor.can().redo())}
      </div>

      {inTable && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-line px-4 py-1.5 text-mute">
          <span className="shrink-0 text-[11.5px]">Table</span>
          <button className={small} onClick={() => chain().addRowAfter().run()}>+ Row below</button>
          <button className={small} onClick={() => chain().addColumnAfter().run()}>+ Column right</button>
          <button className={small} onClick={() => chain().addRowBefore().run()}>+ Row above</button>
          <button className={small} onClick={() => chain().addColumnBefore().run()}>+ Column left</button>
          <button className={small} onClick={() => chain().deleteRow().run()}>Delete row</button>
          <button className={small} onClick={() => chain().deleteColumn().run()}>Delete column</button>
          <button className={small} onClick={() => chain().toggleHeaderRow().run()}>Header row</button>
          <button className={`${small} !text-danger`} onClick={() => chain().deleteTable().run()}>Delete table</button>
        </div>
      )}

      {imageSelected && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-line px-4 py-1.5 text-mute">
          <span className="shrink-0 text-[11.5px]">Picture</span>
          {([['Small', 240], ['Medium', 420], ['Large', 600], ['Full width', null]] as const).map(([label, w]) => (
            <button
              key={label}
              className={`${small} ${(imageWidth ?? null) === w ? '!bg-card-hover' : ''}`}
              onClick={() => chain().updateAttributes('image', { width: w }).run()}
            >
              {label}
            </button>
          ))}
          <button className={`${small} !text-danger`} onClick={() => chain().deleteSelection().run()}>Remove</button>
        </div>
      )}

      {chartOpen && (
        <ChartDialog
          onClose={() => setChartOpen(false)}
          onSubmit={(data) => {
            setChartOpen(false);
            chain().insertChart(data).run();
          }}
        />
      )}
    </div>
  );
};
