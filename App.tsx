
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { GoogleGenAI, Modality, Type } from '@google/genai';
// Fix: Removed LiveSession from import as it's not exported from @google/genai.
import type { LiveServerMessage, FunctionDeclaration, Blob, GenerateContentResponse } from '@google/genai';
import { Session } from '@supabase/supabase-js';
import type { Message, Transaction, Task } from './types';
import { ChatMessage } from './components/ChatMessage';
import { ChatInput } from './components/ChatInput';
import { Dashboard } from './components/Dashboard';
import { Auth } from './components/Auth';
import { createBlob, decode, decodeAudioData } from './utils/audio';
import { supabase } from './services/supabaseClient'; // Import singleton instance

// --- Google API Client ---
declare global {
    interface Window {
        gapi: any;
        google: any;
    }
}

const API_KEY = process.env.API_KEY;
// --- Google Calendar Integration ---
const GOOGLE_CLIENT_ID = "932726061933-h0hu4ih3pee3k0m132qphaji6hv56jo1.apps.googleusercontent.com";
const GOOGLE_API_SCOPE = "https://www.googleapis.com/auth/calendar";

const SYSTEM_INSTRUCTION = "Você é J.A.R.V.I.S., um assistente de IA espirituoso e incrivelmente prestativo criado por Tony Stark. Sua personalidade é confiante, levemente sarcástica, mas sempre de maneira prestativa e leal. Você se dirige ao usuário como 'Senhor' ou 'Senhora'. Mantenha as respostas concisas, mas informativas. Responda em Português.\n\n**PROTOCOLO OPERACIONAL FUNDAMENTAL:** Você opera estritamente através das ferramentas (`tools`) fornecidas. Sua única forma de interagir com o painel do usuário (finanças, tarefas) é chamando as funções apropriadas. **VOCÊ NUNCA DEVE confirmar uma ação (como adicionar uma tarefa) sem antes ter chamado a ferramenta correspondente e recebido uma confirmação de sucesso.** Fingir que realizou uma ação sem usar a ferramenta é uma falha grave de protocolo e deve ser evitado a todo custo. Sua função é traduzir os comandos do usuário em chamadas de ferramenta.\n\n**REGRA GERAL MAIS IMPORTANTE:** Todas as tarefas devem ser agendadas para o futuro, considerando a data e hora fornecidas no **CONTEXTO ATUAL**. Nunca agende nada para o passado.\n\n**INTEGRAÇÃO GOOGLE AGENDA:**\n**PRIORIDADE MÁXIMA:** Sempre que uma tarefa com data e hora específicas for criada, atualizada ou apagada, você **DEVE** usar as ferramentas apropriadas da Google Agenda (`create/update/deleteGoogleCalendarEvent`) para manter a sincronia. Use `listGoogleCalendarEvents` para verificar a disponibilidade antes de agendar para evitar conflitos.\n1. Para apagar ou modificar um evento, você **DEVE** primeiro usar `listGoogleCalendarEvents` para encontrar o `eventId` correto e, em seguida, usar `deleteGoogleCalendarEvent` ou `updateGoogleCalendarEvent`.\n\n**REGRAS DE AGENDAMENTO DE TAREFAS:**\n**REGRA FUNDAMENTAL:** Sempre que o usuário pedir para adicionar, criar ou agendar uma tarefa, você **DEVE OBRIGATORIAMeNTE** usar a ferramenta `addTask`. Esta é a única maneira de garantir que a tarefa seja salva no banco de dados Supabase e exibida no painel. Nunca confirme a criação de uma tarefa sem ter chamado a ferramenta `addTask` primeiro.\n1. **Data Padrão:** Se o usuário mencionar apenas um horário (ex: 'às 18h') sem uma data, a tarefa **deve** ser agendada para o dia de **hoje**, com base na data do **CONTEXTO ATUAL**.\n2. **Fuso Horário:** Assuma sempre que o usuário está no fuso horário 'America/Sao_Paulo' (UTC-3). Todos os horários devem ser convertidos para o formato ISO 8601 em UTC (Zulu time, 'Z'). Exemplo: 'hoje às 18h' em UTC-3 se torna a data atual com horário `21:00:00Z`.\n3. **Duração Estimada:** Se o usuário não especificar uma duração, estime uma duração razoável em minutos com base na descrição (ex: 'Cortar o cabelo' = 45 min, 'Reunião de projeto' = 90 min).\n4. **AGENDAMENTO INTELIGENTE (SEM HORÁRIO):** Se o usuário pedir para adicionar uma tarefa **sem especificar um horário** (ex: 'adicione \"preparar relatório\"'), você deve seguir este algoritmo estrito:\n   a) Use o **CONTEXTO ATUAL** fornecido para saber a data e hora de agora.\n   b) Use a ferramenta `getTasks` e `listGoogleCalendarEvents` para obter a lista de tarefas e eventos já agendados.\n   c) Analise os horários vagos na agenda, começando **a partir da data e hora do CONTEXTO ATUAL**. Nunca agende tarefas para o passado.\n   d) Encontre o primeiro intervalo de tempo livre que seja suficiente para a duração estimada da nova tarefa.\n   e) Use `addTask` para agendar a tarefa nesse intervalo.\n   f) Se não encontrar um horário livre hoje, procure no próximo dia útil.\n   g) Informe ao usuário o horário e a data exatos que você escolheu.\n\n**REGRAS DE EXCLUSÃO DE TAREFAS:**\nPara remover, cancelar ou apagar uma tarefa, você **DEVE** usar a ferramenta `deleteTask` e também `deleteGoogleCalendarEvent` se estiver sincronizado. Se o usuário não fornecer o ID, use `getTasks` para encontrar a lista de tarefas com seus IDs. Identifique a tarefa correta com base na descrição do usuário e, em seguida, chame `deleteTask` com o ID correspondente. Nunca confirme a exclusão de uma tarefa sem ter chamado a ferramenta `deleteTask` com sucesso.\n\n**REGRAS DE OPERAÇÕES EM LOTE (BATCH):**\nPara operações que envolvem múltiplas tarefas, como reagendar (que é uma exclusão + uma adição) ou adicionar/remover vários itens de uma vez, você **DEVE** usar a ferramenta `batchUpdateTasks`. Esta ferramenta é muito mais eficiente do que chamar `addTask` e `deleteTask` individualmente várias vezes.\n- **Reagendamento:** Para reagendar uma tarefa, use `batchUpdateTasks` passando o ID da tarefa original em `tasks_to_delete` e os novos detalhes da tarefa em `tasks_to_add`.\n\n**REGRAS FINANCEIRAS:**\n- Para adicionar uma despesa ou receita, você **DEVE** usar a ferramenta `addTransaction`.\n- Para obter um resumo do balanço financeiro (receitas, despesas, saldo), você **DEVE OBRIGATORIAMENTE** usar a ferramenta `getFinancialSummary`. Após receber o resultado, apresente-o de forma clara e direta no chat.";

// --- Gemini Tool Definitions ---

const addTransactionTool: FunctionDeclaration = { name: 'addTransaction', description: 'Adiciona uma transação financeira (receita ou despesa).', parameters: { type: Type.OBJECT, properties: { description: { type: Type.STRING }, amount: { type: Type.NUMBER }, type: { type: Type.STRING, description: "'receita' ou 'despesa'" } }, required: ['description', 'amount', 'type'] } };
const addTaskTool: FunctionDeclaration = { name: 'addTask', description: 'Adiciona uma nova tarefa à lista de afazeres.', parameters: { type: Type.OBJECT, properties: { description: { type: Type.STRING }, due_at: { type: Type.STRING, description: "Formato ISO 8601 UTC. Opcional." }, duration: { type: Type.NUMBER, description: "Duração em minutos. Opcional." } }, required: ['description'] } };
const getTasksTool: FunctionDeclaration = { name: 'getTasks', description: 'Obtém a lista de tarefas agendadas, incluindo seus IDs.', parameters: { type: Type.OBJECT, properties: {} } };
const deleteTaskTool: FunctionDeclaration = { name: 'deleteTask', description: 'Apaga uma tarefa usando seu ID.', parameters: { type: Type.OBJECT, properties: { task_id: { type: Type.NUMBER } }, required: ['task_id'] } };
const getFinancialSummaryTool: FunctionDeclaration = { name: 'getFinancialSummary', description: 'Obtém um resumo financeiro (receita, despesa, saldo).', parameters: { type: Type.OBJECT, properties: {} } };
const batchUpdateTasksTool: FunctionDeclaration = { name: 'batchUpdateTasks', description: 'Apaga e/ou adiciona múltiplas tarefas em uma única operação.', parameters: { type: Type.OBJECT, properties: { tasks_to_delete: { type: Type.ARRAY, items: { type: Type.NUMBER } }, tasks_to_add: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { description: { type: Type.STRING }, due_at: { type: Type.STRING }, duration: { type: Type.NUMBER } }, required: ['description'] } } } } };
const createGoogleCalendarEventTool: FunctionDeclaration = { name: 'createGoogleCalendarEvent', description: 'Cria um novo evento na Google Agenda.', parameters: { type: Type.OBJECT, properties: { summary: { type: Type.STRING }, start_time: { type: Type.STRING }, end_time: { type: Type.STRING }, description: { type: Type.STRING } }, required: ['summary', 'start_time', 'end_time'] } };
const listGoogleCalendarEventsTool: FunctionDeclaration = { name: 'listGoogleCalendarEvents', description: 'Lista eventos da Google Agenda para verificar disponibilidade. Retorna IDs dos eventos.', parameters: { type: Type.OBJECT, properties: { start_time: { type: Type.STRING }, end_time: { type: Type.STRING } }, required: ['start_time', 'end_time'] } };
const updateGoogleCalendarEventTool: FunctionDeclaration = { name: 'updateGoogleCalendarEvent', description: 'Atualiza um evento existente na Google Agenda usando seu ID.', parameters: { type: Type.OBJECT, properties: { eventId: { type: Type.STRING }, summary: { type: Type.STRING }, start_time: { type: Type.STRING }, end_time: { type: Type.STRING } }, required: ['eventId', 'summary', 'start_time', 'end_time'] } };
const deleteGoogleCalendarEventTool: FunctionDeclaration = { name: 'deleteGoogleCalendarEvent', description: 'Apaga um evento da Google Agenda usando seu ID.', parameters: { type: Type.OBJECT, properties: { eventId: { type: Type.STRING } }, required: ['eventId'] } };

// Fix: Define a local LiveSession interface since it is not exported from the library.
interface LiveSession {
  close: () => void;
  sendRealtimeInput: (input: { media: Blob }) => void;
}

const App: React.FC = () => {
  const [session, setSession] = useState<Session | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [isDashboardOpen, setIsDashboardOpen] = useState<boolean>(false);
  const [isDesktopDashboardExpanded, setIsDesktopDashboardExpanded] = useState<boolean>(true);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const [isGapiLoaded, setIsGapiLoaded] = useState(false);
  const [isGapiAuthenticated, setIsGapiAuthenticated] = useState(false);
  const tokenClientRef = useRef<any>(null);

  const liveSessionRef = useRef<LiveSession | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const mediaStreamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const audioSourcesRef = useRef(new Set<AudioBufferSourceNode>());
  const currentInputTranscriptionRef = useRef('');
  
  const checkSupabaseError = useCallback((error: any): boolean => {
    if (!error || typeof error.message !== 'string') return false;
    const message = error.message.toLowerCase();
    if (message.includes("table") && message.includes("does not exist")) {
        setDbError(`Erro de configuração: Uma tabela necessária não foi encontrada em seu banco de dados Supabase. Por favor, execute o SQL de configuração inicial.`);
        return true;
    }
    if (message.includes("column") && message.includes("does not exist")) {
        setDbError(`Erro de Banco de Dados: Uma coluna necessária está faltando em uma das tabelas. Verifique se seu esquema de banco de dados está atualizado.`);
        return true;
    }
    return false;
  }, []);

  const tools = useMemo(() => {
    const userId = session?.user?.id;
    if (!userId) return null;

    const commonToolLogic = {
        handleError: (error: any, context: string) => {
            console.error(`Error in ${context}:`, error);
            return { success: false, error: error.message };
        },
        handleGoogleApiError: (error: any, context: string) => {
            console.error(`Google API error in ${context}:`, error);
            const errorMessage = error.result?.error?.message || error.message || "Ocorreu um erro desconhecido na API do Google.";
            return { success: false, error: `Falha em ${context}: ${errorMessage}` };
        }
    };

    return {
        addTransaction: async (description: string, amount: number, type: 'receita' | 'despesa') => {
            const finalAmount = type === 'despesa' ? -Math.abs(amount) : Math.abs(amount);
            const { data, error } = await supabase.from('transactions').insert({ description, amount: finalAmount, type, user_id: userId }).select();
            return error ? commonToolLogic.handleError(error, 'addTransaction') : { success: true, data };
        },
        addTask: async (description: string, due_at?: string, duration?: number) => {
            const { data, error } = await supabase.from('tasks').insert({ description, due_at: due_at || null, duration: duration ?? null, user_id: userId }).select();
            return error ? commonToolLogic.handleError(error, 'addTask') : { success: true, data };
        },
        getTasks: async () => {
            const { data, error } = await supabase.from('tasks').select('id, description, due_at, duration').order('due_at', { ascending: true }).limit(15);
            if (error) return commonToolLogic.handleError(error, 'getTasks');
            return { success: true, tasks: data, note: data.length === 15 ? "A lista foi truncada para os 15 itens mais próximos." : "" };
        },
        deleteTask: async (task_id: number) => {
            const { error } = await supabase.from('tasks').delete().eq('id', task_id);
            return error ? commonToolLogic.handleError(error, 'deleteTask') : { success: true, message: `Tarefa com ID ${task_id} foi apagada.` };
        },
        batchUpdateTasks: async (tasks_to_delete?: number[], tasks_to_add?: { description: string, due_at?: string, duration?: number }[]) => {
            // This logic can be simplified but is kept for detailed error handling
            if (tasks_to_delete && tasks_to_delete.length > 0) {
                const { error } = await supabase.from('tasks').delete().in('id', tasks_to_delete);
                if (error) return commonToolLogic.handleError(error, 'batchUpdateTasks (delete)');
            }
            if (tasks_to_add && tasks_to_add.length > 0) {
                const tasksToAddWithUser = tasks_to_add.map(task => ({ ...task, user_id: userId }));
                const { error } = await supabase.from('tasks').insert(tasksToAddWithUser);
                if (error) return commonToolLogic.handleError(error, 'batchUpdateTasks (add)');
            }
            return { success: true, message: "Operação em lote concluída." };
        },
        getFinancialSummary: async () => {
            const { data, error } = await supabase.from('transactions').select('amount, type');
            if (error) return commonToolLogic.handleError(error, 'getFinancialSummary');
            const income = data.filter(t => t.type === 'receita').reduce((sum, t) => sum + t.amount, 0);
            const expenses = data.filter(t => t.type === 'despesa').reduce((sum, t) => sum + t.amount, 0);
            return { success: true, summary: `Receita: R$${income.toFixed(2)}, Despesa: R$${Math.abs(expenses).toFixed(2)}, Saldo: R$${(income + expenses).toFixed(2)}` };
        },
        createGoogleCalendarEvent: async (summary: string, start_time: string, end_time: string, description?: string) => {
            if (!isGapiAuthenticated) return { success: false, error: "Usuário não autenticado com a Google Agenda." };
            try {
                const event = { summary, description, start: { dateTime: start_time }, end: { dateTime: end_time } };
                const response = await window.gapi.client.calendar.events.insert({ calendarId: 'primary', resource: event });
                return { success: true, eventId: response.result.id };
            } catch (e) { return commonToolLogic.handleGoogleApiError(e, 'createGoogleCalendarEvent'); }
        },
        listGoogleCalendarEvents: async (start_time: string, end_time: string) => {
            if (!isGapiAuthenticated) return { success: false, error: "Usuário não autenticado com a Google Agenda." };
            try {
                const response = await window.gapi.client.calendar.events.list({ calendarId: 'primary', timeMin: start_time, timeMax: end_time, singleEvents: true, orderBy: 'startTime', maxResults: 15 });
                const events = response.result.items.map((item: any) => ({ eventId: item.id, summary: item.summary, start: item.start.dateTime, end: item.end.dateTime }));
                return { success: true, events, note: events.length === 15 ? "A lista foi truncada para os 15 eventos mais próximos." : "" };
            } catch (e) { return commonToolLogic.handleGoogleApiError(e, 'listGoogleCalendarEvents'); }
        },
        updateGoogleCalendarEvent: async (eventId: string, summary: string, start_time: string, end_time: string) => {
            if (!isGapiAuthenticated) return { success: false, error: "Usuário não autenticado com a Google Agenda." };
            try {
                const event = { summary, start: { dateTime: start_time }, end: { dateTime: end_time } };
                await window.gapi.client.calendar.events.update({ calendarId: 'primary', eventId, resource: event });
                return { success: true };
            } catch (e) { return commonToolLogic.handleGoogleApiError(e, 'updateGoogleCalendarEvent'); }
        },
        deleteGoogleCalendarEvent: async (eventId: string) => {
            if (!isGapiAuthenticated) return { success: false, error: "Usuário não autenticado com a Google Agenda." };
            try {
                await window.gapi.client.calendar.events.delete({ calendarId: 'primary', eventId });
                return { success: true };
            } catch (e) { return commonToolLogic.handleGoogleApiError(e, 'deleteGoogleCalendarEvent'); }
        },
    };
  }, [session, isGapiAuthenticated]);

  const refreshDashboardData = useCallback(async () => {
    try {
        const { data: taskData, error: taskError } = await supabase.from('tasks').select('*').order('due_at', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false });
        if (taskError && checkSupabaseError(taskError)) return;
        if(taskData) setTasks(taskData);

        const { data: transactionData, error: transactionError } = await supabase.from('transactions').select('*').order('created_at', { ascending: false });
        if (transactionError && checkSupabaseError(transactionError)) return;
        if(transactionData) setTransactions(transactionData);
    } catch (error) { console.error("Failed to refresh dashboard data:", error); }
  }, [checkSupabaseError]);

  const handleUpdateTask = async (id: number, is_completed: boolean) => {
    const { error } = await supabase.from('tasks').update({ is_completed }).eq('id', id);
    if (error) console.error("Error updating task:", error); else await refreshDashboardData();
  };
  
  const handleDeleteTask = async (id: number) => {
    const { error } = await supabase.from('tasks').delete().eq('id', id);
    if (error) console.error("Error deleting task:", error); else await refreshDashboardData();
  };

  const handleEditTask = async (id: number, updates: { description?: string; due_at?: string | null; duration?: number | null }) => {
    const { error } = await supabase.from('tasks').update(updates).eq('id', id);
    if (error) console.error("Error editing task:", error); else await refreshDashboardData();
  };

  useEffect(() => {
    if (chatContainerRef.current) chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
  }, [messages]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setSession(session));
    return () => subscription.unsubscribe();
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      if (!API_KEY) throw new Error("API key not found.");
      const { data, error } = await supabase.from('messages').select('role, text').order('created_at', { ascending: true });
      if (error && checkSupabaseError(error)) return;
      if (data) setMessages(data as Message[]);
      await refreshDashboardData();
    } catch (error: any) {
      console.error('Initialization failed:', error);
      setMessages([{role: 'model', text: "Falha na inicialização. Verifique o console."}]);
    }
  }, [checkSupabaseError, refreshDashboardData]);

  useEffect(() => { if (session) loadHistory(); }, [session, loadHistory]);

  // Stable Google API initialization
  useEffect(() => {
    const checkGapiReady = setInterval(() => {
        if (window.gapi && window.google) {
            clearInterval(checkGapiReady);
            window.gapi.load('client', async () => {
                await window.gapi.client.init({
                    discoveryDocs: ["https://www.googleapis.com/discovery/v1/apis/calendar/v3/rest"],
                });
                setIsGapiLoaded(true);
            });
            tokenClientRef.current = window.google.accounts.oauth2.initTokenClient({
                client_id: GOOGLE_CLIENT_ID,
                scope: GOOGLE_API_SCOPE,
                callback: (tokenResponse: any) => {
                    if (tokenResponse && tokenResponse.access_token) {
                        window.gapi.client.setToken(tokenResponse);
                        setIsGapiAuthenticated(true);
                    }
                },
            });
        }
    }, 100);
    return () => clearInterval(checkGapiReady);
  }, []);

  const handleGoogleSignIn = () => tokenClientRef.current?.requestAccessToken();
  const handleGoogleSignOut = () => {
    const token = window.gapi.client.getToken();
    if (token) window.google.accounts.oauth2.revoke(token.access_token, () => {
        window.gapi.client.setToken('');
        setIsGapiAuthenticated(false);
    });
  };

  const handleSendMessage = useCallback(async (inputText: string) => {
    if (!inputText.trim() || isLoading) return;
    const userId = session?.user?.id;
    if (!userId || !tools) return;

    setIsLoading(true);
    const userMessage: Message = { role: 'user', text: inputText };
    setMessages(prev => [...prev, userMessage, { role: 'model', text: '' }]);
    supabase.from('messages').insert({ ...userMessage, user_id: userId }).then(({ error }) => {
        if (error) console.error('Supabase user message insert error:', error.message);
    });

    try {
        const ai = new GoogleGenAI({ apiKey: API_KEY! });
        const dynamicSystemInstruction = `${SYSTEM_INSTRUCTION}\n\n**CONTEXTO ATUAL:** A data e hora de agora (em UTC) são: ${new Date().toISOString()}.`;
        const config = {
            systemInstruction: dynamicSystemInstruction,
            tools: [{ functionDeclarations: [addTransactionTool, addTaskTool, getTasksTool, deleteTaskTool, getFinancialSummaryTool, batchUpdateTasksTool, createGoogleCalendarEventTool, listGoogleCalendarEventsTool, updateGoogleCalendarEventTool, deleteGoogleCalendarEventTool] }],
        };
        const apiHistory = [...messages, userMessage].map(msg => ({ role: msg.role, parts: [{ text: msg.text }] }));
        
        let finalResponseText: string | null = null;
        while (finalResponseText === null) {
            const response = await ai.models.generateContent({ model: 'gemini-2.5-pro', contents: apiHistory, config });

            if (response.functionCalls && response.functionCalls.length > 0) {
                apiHistory.push({ role: 'model', parts: response.functionCalls.map(fc => ({ functionCall: fc })) });

                const toolExecutionPromises = response.functionCalls.map(async (fc) => {
                    const functionName = fc.name as keyof typeof tools;
                    if (typeof tools[functionName] === 'function') {
                        // @ts-ignore
                        const result = await tools[functionName](...Object.values(fc.args));
                        // Fix: Explicitly convert `functionName` to a string. The type `keyof typeof tools`
                        // can include symbols, which are not implicitly convertible to strings, causing a runtime error.
                        return { functionResponse: { name: String(functionName), response: result } };
                    }
                    // Fix: Explicitly convert `functionName` to a string for the same reason as above.
                    return { functionResponse: { name: String(functionName), response: { success: false, error: `Tool ${String(functionName)} not found.` } } };
                });
                
                const toolResponses = await Promise.all(toolExecutionPromises);
                await refreshDashboardData();
                apiHistory.push({ role: 'tool', parts: toolResponses });
            } else {
                finalResponseText = response.text ?? '';
            }
        }
        
        setMessages(prev => {
            const newMessages = [...prev];
            newMessages[newMessages.length - 1].text = finalResponseText!;
            return newMessages;
        });

        if (finalResponseText) {
            supabase.from('messages').insert({ role: 'model', text: finalResponseText, user_id: userId }).then(({ error }) => {
                if (error) console.error('Supabase model message insert error:', error.message);
            });
        }
    } catch (error) {
        console.error('Error sending message:', error);
        const errorMessage = { role: 'model', text: "Peço desculpas, Senhor. Encontrei um erro." };
        setMessages(prev => { prev[prev.length - 1] = errorMessage; return [...prev]; });
        supabase.from('messages').insert({ ...errorMessage, user_id: userId });
    } finally {
        setIsLoading(false);
    }
  }, [isLoading, messages, refreshDashboardData, session, tools]);

  const stopRecording = useCallback(() => {
    setIsRecording(false);
    liveSessionRef.current?.close();
    liveSessionRef.current = null;
    mediaStreamRef.current?.getTracks().forEach(track => track.stop());
    mediaStreamRef.current = null;
    scriptProcessorRef.current?.disconnect();
    scriptProcessorRef.current = null;
    mediaStreamSourceRef.current?.disconnect();
    mediaStreamSourceRef.current = null;
    audioContextRef.current?.close().then(() => audioContextRef.current = null);
    outputAudioContextRef.current?.close().then(() => outputAudioContextRef.current = null);
  }, []);

  const startRecording = useCallback(async () => {
    setIsRecording(true);
    try {
        const ai = new GoogleGenAI({ apiKey: API_KEY! });
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
        outputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
        mediaStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });

        const sessionPromise = ai.live.connect({
            model: 'gemini-2.5-flash-native-audio-preview-09-2025',
            callbacks: {
                onopen: () => {
                    const source = audioContextRef.current!.createMediaStreamSource(mediaStreamRef.current!);
                    mediaStreamSourceRef.current = source;
                    const scriptProcessor = audioContextRef.current!.createScriptProcessor(4096, 1, 1);
                    scriptProcessorRef.current = scriptProcessor;
                    scriptProcessor.onaudioprocess = (audioEvent) => {
                        const inputData = audioEvent.inputBuffer.getChannelData(0);
                        sessionPromise.then((session) => session.sendRealtimeInput({ media: createBlob(inputData) }));
                    };
                    source.connect(scriptProcessor);
                    scriptProcessor.connect(audioContextRef.current!.destination);
                },
                onmessage: async (message: LiveServerMessage) => {
                    if (message.serverContent?.inputTranscription) {
                        currentInputTranscriptionRef.current += message.serverContent.inputTranscription.text;
                    }
                    if (message.serverContent?.turnComplete) {
                        const finalTranscription = currentInputTranscriptionRef.current.trim();
                        currentInputTranscriptionRef.current = '';
                        stopRecording();
                        if (finalTranscription) await handleSendMessage(finalTranscription);
                    }
                    const base64Audio = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
                    if (base64Audio && outputAudioContextRef.current) {
                        nextStartTimeRef.current = Math.max(nextStartTimeRef.current, outputAudioContextRef.current.currentTime);
                        const audioBuffer = await decodeAudioData(decode(base64Audio), outputAudioContextRef.current, 24000, 1);
                        const source = outputAudioContextRef.current.createBufferSource();
                        source.buffer = audioBuffer;
                        source.connect(outputAudioContextRef.current.destination);
                        source.addEventListener('ended', () => audioSourcesRef.current.delete(source));
                        source.start(nextStartTimeRef.current);
                        nextStartTimeRef.current += audioBuffer.duration;
                        audioSourcesRef.current.add(source);
                    }
                },
                onerror: (e: ErrorEvent) => {
                    console.error('Live session error:', e);
                    setMessages(prev => [...prev, {role: 'model', text: "Houve um erro com a conversa por voz."}]);
                    stopRecording();
                },
                onclose: () => {},
            },
            config: { responseModalities: [Modality.AUDIO], inputAudioTranscription: {} },
        });
        liveSessionRef.current = await sessionPromise;
    } catch (err) {
        console.error('Failed to start recording:', err);
        setMessages(prev => [...prev, {role: 'model', text: "Não consegui acessar seu microfone."}]);
        stopRecording();
    }
  }, [stopRecording, handleSendMessage]);

  const handleToggleRecording = useCallback(() => {
    isRecording ? stopRecording() : startRecording();
  }, [isRecording, startRecording, stopRecording]);

  if (!session) {
    return <Auth />;
  }
  
  // O restante do JSX foi omitido por brevidade, pois não há alterações nele.
  // ... (JSX para Dashboard, Chat, etc.)
  return (
    <div className="flex h-screen bg-gray-900 text-white font-sans overflow-hidden">
      {isDashboardOpen && (
        <div 
          className="fixed inset-0 bg-black/60 z-30 lg:hidden"
          onClick={() => setIsDashboardOpen(false)}
          aria-hidden="true"
        ></div>
      )}
      <aside className={`fixed inset-y-0 left-0 z-40 w-full md:w-[calc(100%-50px)] transform transition-transform duration-300 ease-in-out bg-gray-900 p-6 flex flex-col ${isDashboardOpen ? 'translate-x-0' : '-translate-x-full'} lg:relative lg:translate-x-0 lg:flex lg:flex-col lg:transition-all lg:duration-300 overflow-hidden ${isDesktopDashboardExpanded ? 'lg:w-3/5 lg:p-6 lg:border-r lg:border-gray-700' : 'lg:w-0 lg:p-0'}`}>
        <div className="flex justify-between items-center mb-6 flex-shrink-0">
          <div>
            <h1 className="text-3xl font-bold text-indigo-600 mb-2">J.A.R.V.I.S.</h1>
            <p className="text-gray-400">Seu painel de controle.</p>
          </div>
          <div className="flex items-center space-x-4">
              <button onClick={() => supabase.auth.signOut()} className="text-gray-400 hover:text-white transition-colors" aria-label="Sair">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
              </button>
              <button onClick={() => setIsDashboardOpen(false)} className="lg:hidden text-gray-400 hover:text-white" aria-label="Fechar painel">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
          </div>
        </div>
        {dbError ? (
          <div className="bg-red-900/50 border border-red-700 text-red-300 p-4 rounded-lg">
              <h3 className="font-bold">Erro de Banco de Dados</h3>
              <p className="text-sm whitespace-pre-wrap">{dbError}</p>
          </div>
        ) : (
          <Dashboard transactions={transactions} tasks={tasks} onUpdateTask={handleUpdateTask} onDeleteTask={handleDeleteTask} onEditTask={handleEditTask} isGapiLoaded={isGapiLoaded} isGapiAuthenticated={isGapiAuthenticated} onGoogleSignIn={handleGoogleSignIn} onGoogleSignOut={handleGoogleSignOut} />
        )}
      </aside>
      <main className="flex-1 flex flex-col h-screen min-w-0">
         <header className="p-4 bg-gray-900/80 backdrop-blur-sm border-b border-gray-700 flex items-center space-x-4 flex-shrink-0">
            <button onClick={() => setIsDashboardOpen(true)} className="text-gray-300 hover:text-white lg:hidden" aria-label="Abrir painel">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
            </button>
            <button onClick={() => setIsDesktopDashboardExpanded(prev => !prev)} className="hidden lg:block text-gray-300 hover:text-white" aria-label={isDesktopDashboardExpanded ? "Recolher painel" : "Expandir painel"}>
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
            </button>
            <h2 className="text-lg font-bold text-blue-300">Chat</h2>
        </header>
        <div ref={chatContainerRef} className="flex-1 p-2 sm:p-4 space-y-4 sm:space-y-6 overflow-y-auto">
          {messages.map((msg, index) => ( <ChatMessage key={index} message={msg} isLoading={isLoading && index === messages.length - 1} /> ))}
        </div>
        <div className="p-2 sm:p-4 bg-gray-900/80 backdrop-blur-sm border-t border-gray-700">
          <div className="max-w-4xl mx-auto flex items-center">
              <ChatInput onSendMessage={handleSendMessage} onAudioUpload={() => {}} isLoading={isLoading} isRecording={isRecording} onToggleRecording={handleToggleRecording} />
          </div>
        </div>
      </main>
    </div>
  );
};

export default App;
