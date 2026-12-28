import type { MouseEvent } from 'react';

/** Stops a button from taking focus, which would save automatically before its click. */
export const keepEditorFocus = (e: MouseEvent) => e.preventDefault();
