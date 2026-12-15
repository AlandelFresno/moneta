export interface Goal {
  id: string;
  name: string;
  targetAmount: number;
  /** Saved before any recorded contribution; editing the amount by hand changes this. */
  openingAmount: number;
  /** `openingAmount` plus every contribution. Recomputed after a sync, never merged. */
  currentAmount: number;
  deadline?: Date;
  color: string;
  icon: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date;
}

export interface GoalContribution {
  id: string;
  goalId: string;
  amount: number;
  date: Date;
  description: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date;
}
