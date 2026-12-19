import { create } from 'zustand';

interface UIState {
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  resetToToday: () => void;
}

export function getTodayLocalString(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export const useUIStore = create<UIState>((set) => ({
  selectedDate: getTodayLocalString(),
  setSelectedDate: (date: string) => set({ selectedDate: date }),
  resetToToday: () => set({ selectedDate: getTodayLocalString() }),
}));
