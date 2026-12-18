export const queryKeys = {
  foods: {
    all: ['foods'] as const,
    search: (keyword: string) => ['foods', 'search', keyword] as const,
    detail: (id: string) => ['foods', 'detail', id] as const,
  },
  mealLogs: {
    all: ['mealLogs'] as const,
    byDate: (date: string, userId: string) => ['mealLogs', userId, 'byDate', date] as const,
  },
  summary: {
    byDate: (userId: string, date: string) => ['summary', userId, date] as const,
  },
  report: {
    weekly: (referenceDate: string, userId: string) =>
      ['report', 'weekly', userId, referenceDate] as const,

    period: (referenceDate: string, period: string, userId: string) =>
      ['report', period, userId, referenceDate] as const,
  },
  goals: {
    user: (userId: string) => ['goals', userId] as const,
  },
  sync: {
    pendingCount: ['sync', 'pendingCount'] as const,
  },
};

