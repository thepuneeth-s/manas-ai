import { create } from 'zustand';

type ChatState = {
  message: string;
  setMessage: (message: string) => void;
};

export const useChatStore = create<ChatState>((set) => ({
  message: '',
  setMessage: (message) => set({ message }),
}));
