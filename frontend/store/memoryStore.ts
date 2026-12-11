import { create } from 'zustand';

type MemoryState = {
  query: string;
  setQuery: (query: string) => void;
};

export const useMemoryStore = create<MemoryState>((set) => ({
  query: '',
  setQuery: (query) => set({ query }),
}));
