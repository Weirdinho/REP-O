import { useEffect, useRef } from 'react';
import { openLayer } from './navHistory';

/** While `open`, the Back button calls `close` instead of leaving the page. For steps inside a page; popups have it built in. */
export function useLayer(open: boolean, close: () => void): void {
  const ref = useRef(close);
  ref.current = close;
  useEffect(() => (open ? openLayer(() => ref.current()) : undefined), [open]);
}
