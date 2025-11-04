import React, { useState } from 'react';
import type { Transaction, Task } from '../types';

interface DashboardProps {
    transactions: Transaction[];
    tasks: Task[];
    onUpdateTask: (id: number, isCompleted: boolean) => void;
    onDeleteTask: (id: number) => void;
    onEditTask: (id: number, updates: { description?: string; due_at?: string | null; duration?: number | null }) => void;
}

const FinancialCard: React.FC<{ title: string; amount: number; colorClass: string }> = ({ title, amount, colorClass }) => (
    <div className="bg-gray-800 p-4 rounded-lg shadow-lg">
        <h3 className="text-sm font-medium text-gray-400">{title}</h3>
        <p className={`text-2xl font-bold ${colorClass}`}>R${amount.toFixed(2)}</p>
    </div>
);

// Helper to group tasks by day
const groupTasksByDay = (tasks: Task[]) => {
    const groups: { [key: string]: Task[] } = {};

    tasks.forEach(task => {
        const key = task.due_at 
            ? new Date(task.due_at).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) 
            : 'no-date';
        if (!groups[key]) {
            groups[key] = [];
        }
        groups[key].push(task);
    });
    return groups;
};

// Helper to format date headings
const formatDateHeading = (dateKey: string): string => {
    if (dateKey === 'no-date') return "Caixa de Entrada";
    
    const today = new Date();
    const tomorrow = new Date();
    tomorrow.setDate(today.getDate() + 1);

    const taskDate = new Date(dateKey + 'T12:00:00Z'); // Use noon UTC to avoid timezone day-shifting issues

    const todayStr = today.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    const tomorrowStr = tomorrow.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

    if (dateKey === todayStr) return "Hoje";
    if (dateKey === tomorrowStr) return "Amanhã";

    return new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        timeZone: 'America/Sao_Paulo'
    }).format(taskDate);
};

// Helper to format the time of a task
const formatTaskTime = (due_at: string | null | undefined): string | null => {
    if (!due_at) return null;
    const date = new Date(due_at);
    return new Intl.DateTimeFormat('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'America/Sao_Paulo'
    }).format(date);
};

// Helper to format ISO string to a datetime-local input string for Sao Paulo timezone
const formatToDateTimeLocal = (isoString: string | null | undefined): string => {
    if (!isoString) return '';
    try {
        const date = new Date(isoString);
        // Intl.DateTimeFormat is safer for timezones
        const year = date.toLocaleString('en-CA', { year: 'numeric', timeZone: 'America/Sao_Paulo' });
        const month = date.toLocaleString('en-CA', { month: '2-digit', timeZone: 'America/Sao_Paulo' });
        const day = date.toLocaleString('en-CA', { day: '2-digit', timeZone: 'America/Sao_Paulo' });
        const time = date.toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Sao_Paulo' });
        
        return `${year}-${month}-${day}T${time}`;
    } catch (e) {
        return '';
    }
};


export const Dashboard: React.FC<DashboardProps> = ({ transactions, tasks, onUpdateTask, onDeleteTask, onEditTask }) => {
    const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
    const [editFormData, setEditFormData] = useState<{ description: string; due_at: string; duration: string }>({ description: '', due_at: '', duration: '' });
    
    const income = transactions.filter(t => t.type === 'receita').reduce((sum, t) => sum + t.amount, 0);
    const expenses = transactions.filter(t => t.type === 'despesa').reduce((sum, t) => sum + t.amount, 0);
    const balance = income + expenses;

    const handleStartEdit = (task: Task) => {
        setEditingTaskId(task.id);
        setEditFormData({
            description: task.description,
            due_at: formatToDateTimeLocal(task.due_at),
            duration: task.duration?.toString() || ''
        });
    };

    const handleCancelEdit = () => {
        setEditingTaskId(null);
    };

    const handleSaveEdit = (taskId: number) => {
        const { description, due_at, duration } = editFormData;

        // Convert local datetime string back to UTC ISO string
        // Assume the input time is in Sao Paulo timezone (UTC-3)
        const dueAtUTC = due_at ? new Date(`${due_at}:00-03:00`).toISOString() : null;
        
        const updates = {
            description: description,
            due_at: dueAtUTC,
            duration: duration ? parseInt(duration, 10) : null
        };
        onEditTask(taskId, updates);
        setEditingTaskId(null);
    };
    
    const handleFormChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        setEditFormData(prev => ({ ...prev, [name]: value }));
    };


    const groupedTasks = groupTasksByDay(tasks);
    const sortedDateKeys = Object.keys(groupedTasks).sort((a, b) => {
        if (a === 'no-date') return 1;
        if (b === 'no-date') return -1;
        return a.localeCompare(b);
    });

    return (
        <div className="flex flex-col space-y-6 overflow-y-auto flex-1">
            {/* Financial Summary */}
            <section>
                <h2 className="text-xl font-semibold text-gray-200 mb-3">Resumo Financeiro</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FinancialCard title="Receita Total" amount={income} colorClass="text-green-400" />
                    <FinancialCard title="Despesa Total" amount={Math.abs(expenses)} colorClass="text-red-400" />
                    <FinancialCard title="Saldo Atual" amount={balance} colorClass="text-blue-400" />
                </div>
            </section>

            {/* To-Do List */}
            <section className="flex flex-col flex-1 min-h-0">
                <h2 className="text-xl font-semibold text-gray-200 mb-3">Lista de Afazeres</h2>
                <div className="flex-1 overflow-y-auto bg-gray-800/50 p-3 rounded-lg">
                    {tasks.length > 0 ? (
                        <div className="space-y-4">
                            {sortedDateKeys.map(dateKey => (
                                <div key={dateKey}>
                                    <h3 className="font-semibold text-blue-300 mb-2 sticky top-0 bg-gray-800/90 backdrop-blur-sm py-1 px-1">
                                        {formatDateHeading(dateKey)}
                                    </h3>
                                    <ul className="space-y-2">
                                        {groupedTasks[dateKey]
                                            .sort((a, b) => {
                                                if (!a.due_at) return 1;
                                                if (!b.due_at) return -1;
                                                return new Date(a.due_at).getTime() - new Date(b.due_at).getTime();
                                            })
                                            .map(task => {
                                                const time = formatTaskTime(task.due_at);
                                                const isEditing = editingTaskId === task.id;

                                                if (isEditing) {
                                                    return (
                                                        <li key={task.id} className="bg-gray-700 p-3 rounded-md space-y-3">
                                                            <input type="text" name="description" value={editFormData.description} onChange={handleFormChange} className="w-full bg-gray-800 border border-gray-600 rounded p-2 text-white focus:ring-blue-500 focus:border-blue-500" />
                                                            <div className="flex space-x-2">
                                                                <input type="datetime-local" name="due_at" value={editFormData.due_at} onChange={handleFormChange} className="w-full bg-gray-800 border border-gray-600 rounded p-2 text-white focus:ring-blue-500 focus:border-blue-500" />
                                                                <input type="number" name="duration" value={editFormData.duration} onChange={handleFormChange} placeholder="Duração (min)" className="w-32 bg-gray-800 border border-gray-600 rounded p-2 text-white focus:ring-blue-500 focus:border-blue-500" />
                                                            </div>
                                                            <div className="flex justify-end space-x-2">
                                                                <button onClick={handleCancelEdit} className="px-3 py-1 text-sm bg-gray-600 hover:bg-gray-500 rounded text-white">Cancelar</button>
                                                                <button onClick={() => handleSaveEdit(task.id)} className="px-3 py-1 text-sm bg-blue-600 hover:bg-blue-500 rounded text-white">Salvar</button>
                                                            </div>
                                                        </li>
                                                    );
                                                }

                                                return (
                                                    <li key={task.id} className="flex items-center justify-between bg-gray-700/80 p-3 rounded-md group">
                                                        <div className="flex items-center flex-1 min-w-0 mr-4">
                                                            <input
                                                                type="checkbox"
                                                                checked={task.is_completed}
                                                                onChange={(e) => onUpdateTask(task.id, e.target.checked)}
                                                                className="h-5 w-5 rounded bg-gray-900 border-gray-600 text-blue-500 focus:ring-blue-600 flex-shrink-0"
                                                            />
                                                            <span className={`ml-3 truncate ${task.is_completed ? 'line-through text-gray-500' : 'text-gray-200'}`}>
                                                                {task.description}
                                                            </span>
                                                        </div>

                                                        <div className="flex items-center flex-shrink-0">
                                                            {time && (
                                                                <span className="text-sm font-mono text-gray-300">
                                                                    {time}
                                                                </span>
                                                            )}
                                                            {task.duration && task.duration > 0 && (
                                                                <span className="text-xs font-mono text-gray-400 ml-3 bg-gray-600/50 px-2 py-1 rounded-md">
                                                                    {task.duration} min
                                                                </span>
                                                            )}
                                                            <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity">
                                                                <button
                                                                    onClick={() => handleStartEdit(task)}
                                                                    className="ml-4 text-gray-500 hover:text-blue-400"
                                                                    aria-label="Edit task"
                                                                >
                                                                    <svg xmlns="http://www.w.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.5L16.732 3.732z" />
                                                                    </svg>
                                                                </button>
                                                                <button 
                                                                    onClick={() => onDeleteTask(task.id)}
                                                                    className="ml-2 text-gray-500 hover:text-red-400"
                                                                    aria-label="Delete task"
                                                                >
                                                                    <svg xmlns="http://www.w.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                                                    </svg>
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </li>
                                                );
                                            })}
                                    </ul>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="text-gray-500 text-center py-4 px-2">
                            Nenhuma tarefa pendente. Diga ao J.A.R.V.I.S. para adicionar uma, como "me lembre de ligar para a mamãe amanhã às 17h".
                        </p>
                    )}
                </div>
            </section>
        </div>
    );
};
