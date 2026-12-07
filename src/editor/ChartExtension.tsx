import React, { useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Pencil } from 'lucide-react';
import type { ChartData } from '../types/document';
import { ChartGraphic } from './ChartGraphic';
import { ChartDialog } from './ChartDialog';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    chart: {
      insertChart: (data: ChartData) => ReturnType;
    };
  }
}

const ChartView: React.FC<NodeViewProps> = ({ node, selected, editor, updateAttributes }) => {
  const [editing, setEditing] = useState(false);
  const data = node.attrs as ChartData;
  const editable = editor.isEditable;

  return (
    <NodeViewWrapper className="my-0">
      <figure
        className={`chart-node ${selected ? 'is-selected' : ''}`}
        contentEditable={false}
        data-drag-handle
        onDoubleClick={() => editable && setEditing(true)}
      >
        <ChartGraphic data={data} />
        {editable && (
          <button
            type="button"
            className="chart-edit inline-flex items-center gap-1 rounded-lg border border-line bg-main px-2 py-1 text-[11.5px] text-ink hover:bg-card-hover"
            onClick={() => setEditing(true)}
          >
            <Pencil className="h-3 w-3" /> Edit
          </button>
        )}
      </figure>
      {editing && (
        <ChartDialog
          initial={data}
          onClose={() => setEditing(false)}
          onSubmit={(next) => {
            updateAttributes({ ...next });
            setEditing(false);
          }}
        />
      )}
    </NodeViewWrapper>
  );
};

/** A block chart (bars, line or pie) whose numbers live in the document, so it saves, exports and prints. */
export const Chart = Node.create({
  name: 'chart',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      chartType: { default: 'bar', rendered: false },
      title: { default: '', rendered: false },
      labels: { default: [], rendered: false },
      series: { default: [], rendered: false },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-type="chart"]',
        getAttrs: (el) => {
          try {
            const parsed = JSON.parse((el as HTMLElement).getAttribute('data-chart') ?? '');
            return parsed && typeof parsed === 'object' ? parsed : false;
          } catch {
            return false;
          }
        },
      },
    ];
  },

  renderHTML({ node }) {
    const { chartType, title, labels, series } = node.attrs as ChartData;
    return [
      'div',
      mergeAttributes({ 'data-type': 'chart', 'data-chart': JSON.stringify({ chartType, title, labels, series }) }),
      `Chart: ${title || chartType}`,
    ];
  },

  renderText({ node }) {
    const { chartType, title, labels, series } = node.attrs as ChartData;
    const rows = (labels ?? []).map((l, i) => `${l}: ${(series ?? []).map((s) => s.values[i] ?? 0).join(' / ')}`);
    return `[Chart: ${title || chartType}] ${rows.join(', ')}`;
  },

  addCommands() {
    return {
      insertChart:
        (data) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: data }),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(ChartView);
  },
});
