import { useRef, useState, type DragEvent } from 'react';

/** Lets an area accept files dragged from the computer. Spread `dropProps` on the area. */
export const useFileDrop = (onFiles: (files: FileList) => void, enabled = true) => {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0); // dragenter/leave fire for child elements too

  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types || []).includes('Files');

  const dropProps = enabled
    ? {
        onDragEnter: (e: DragEvent) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          depth.current++;
          setDragging(true);
        },
        onDragOver: (e: DragEvent) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        },
        onDragLeave: (e: DragEvent) => {
          if (!hasFiles(e)) return;
          depth.current = Math.max(0, depth.current - 1);
          if (depth.current === 0) setDragging(false);
        },
        onDrop: (e: DragEvent) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          depth.current = 0;
          setDragging(false);
          if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files);
        },
      }
    : {};

  return { dragging, dropProps };
};
