import { useEffect, useState } from 'react';
import type { View } from '../components/TopBar';

const VIEWS: View[] = ['window', 'map', 'sky'];

const readView = (): View => {
  const name = window.location.hash.slice(1) as View;
  return VIEWS.includes(name) ? name : 'window';
};

/** The open view, kept in the address so that it can be linked to and the back button works. */
export function useView(): [View, (view: View) => void] {
  const [view, setView] = useState<View>(readView);

  useEffect(() => {
    const onHashChange = () => {
      setView(readView());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return [
    view,
    (next) => {
      window.location.hash = next;
    },
  ];
}
