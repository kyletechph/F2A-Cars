import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

const KEY = 'f2a.compare';
const MAX = 3;

interface CompareValue {
  ids: string[];
  toggle: (stockId: string) => boolean;
  has: (stockId: string) => boolean;
  clear: () => void;
  full: boolean;
}
const Ctx = createContext<CompareValue | null>(null);

function load(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export function CompareProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<string[]>(load);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(ids));
    } catch {
      /* storage unavailable; comparison still works for this visit */
    }
  }, [ids]);
  const value: CompareValue = {
    ids,
    has: (id) => ids.includes(id),
    toggle: (id) => {
      if (ids.includes(id)) {
        setIds(ids.filter((x) => x !== id));
        return true;
      }
      if (ids.length >= MAX) return false;
      setIds([...ids, id]);
      return true;
    },
    clear: () => setIds([]),
    full: ids.length >= MAX,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCompare() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCompare outside provider');
  return v;
}
