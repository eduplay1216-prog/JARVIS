export type Role = 'user' | 'model';

export interface Message {
  role: Role;
  text: string;
  user_id?: string;
}

export interface Transaction {
  id: number;
  created_at: string;
  description: string;
  amount: number;
  type: 'receita' | 'despesa';
  user_id?: string;
}

export interface Task {
  id: number;
  created_at: string;
  description: string;
  is_completed: boolean;
  due_at?: string | null;
  duration: number | null;
  user_id?: string;
}
