import { useEffect, useReducer } from 'react';
import type { Editor } from '@tiptap/react';

/** Re-render whenever the editor's selection or content changes so active states stay correct. */
export function useEditorTick(editor: Editor | null) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!editor) return;
    editor.on('transaction', tick);
    return () => void editor.off('transaction', tick);
  }, [editor]);
}
