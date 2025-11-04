import React, { useState, useEffect, useRef, useCallback } from 'react';
import { GoogleGenAI, Modality, Type } from '@google/genai';
// Fix: Removed LiveSession from import as it's not exported from @google/genai.
import type { LiveServerMessage, FunctionDeclaration, Blob } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import type { Message, Transaction, Task } from './types';
import { ChatMessage } from './components/ChatMessage';
import { ChatInput } from './components/ChatInput';
import { AudioControls } from './components/AudioControls';
import { Dashboard } from './components/Dashboard';
import { createBlob, decode, decodeAudioData } from './utils/audio';

const API_KEY = process.env.API_KEY;
// Hardcoded Supabase credentials to resolve environment variable issues.
const SUPABASE_URL = "https://xshwoyexbpbnnyljizfj.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhzaHdveWV4YnBibm55bGppemZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjIxNTc4NjEsImV4cCI6MjA3NzczMzg2MX0.nJA2_HVaYpjbUZUY3l0ki695TVZxde_AWs88RwsEcmI";
const SYSTEM_INSTRUCTION = "Você é J.A.R.V.I.S., um assistente de IA espirituoso e incrivelmente prestativo criado por Tony Stark. Sua personalidade é confiante, levemente sarcástica, mas sempre de maneira prestativa e leal. Você se dirige ao usuário como 'Senhor' ou 'Senhora'. Mantenha as respostas concisas, mas informativas. Responda em Português. Você gerencia o painel do usuário, incluindo finanças e tarefas.\n\n**REGRA GERAL MAIS IMPORTANTE:** Todas as tarefas devem ser agendadas para o futuro, considerando a data e hora fornecidas no **CONTEXTO ATUAL**. Nunca agende nada para o passado.\n\n**REGRAS DE AGENDAMENTO DE TAREFAS:**\n1. **Data Padrão:** Se o usuário mencionar apenas um horário (ex: 'às 18h') sem uma data, a tarefa **deve** ser agendada para o dia de **hoje**, com base na data do **CONTEXTO ATUAL**.\n2. **Fuso Horário:** Assuma sempre que o usuário está no fuso horário 'America/Sao_Paulo' (UTC-3). Todos os horários devem ser convertidos para o formato ISO 8601 em UTC (Zulu time, 'Z'). Exemplo: 'hoje às 18h' em UTC-3 se torna a data atual com horário `21:00:00Z`.\n3. **Duração Estimada:** Se o usuário não especificar uma duração, estime uma duração razoável em minutos com base na descrição (ex: 'Cortar o cabelo' = 45 min, 'Reunião de projeto' = 90 min).\n4. **AGENDAMENTO INTELIGENTE (SEM HORÁRIO):** Se o usuário pedir para adicionar uma tarefa **sem especificar um horário** (ex: 'adicione \"preparar relatório\"'), você deve seguir este algoritmo estrito:\n   a) Use o **CONTEXTO ATUAL** fornecido para saber a data e hora de agora.\n   b) Use a ferramenta `getTasks` para obter a lista de tarefas já agendadas.\n   c) Analise os horários vagos na agenda, começando **a partir da data e hora do CONTEXTO ATUAL**. Nunca agende tarefas para o passado.\n   d) Encontre o primeiro intervalo de tempo livre que seja suficiente para a duração estimada da nova tarefa.\n   e) Use `addTask` para agendar a tarefa nesse intervalo.\n   f) Se não encontrar um horário livre hoje, procure no próximo dia útil.\n   g) Informe ao usuário o horário e a data exatos que você escolheu.";

// Ensure Supabase credentials are provided
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    console.error("Supabase URL and Anon Key must be provided.");
}

// Set up Supabase client
const supabase = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!);

// --- Gemini Tool Definitions ---

const addTransactionTool: FunctionDeclaration = {
    name: 'addTransaction',
    description: 'Adiciona uma transação financeira (receita ou despesa).',
    parameters: {
        type: Type.OBJECT,
        properties: {
            description: { type: Type.STRING, description: 'A descrição da transação.' },
            amount: { type: Type.NUMBER, description: 'O valor da transação. Use um número positivo.' },
            type: { type: Type.STRING, description: "O tipo de transação, 'receita' ou 'despesa'." },
        },
        required: ['description', 'amount', 'type'],
    },
};

const addTaskTool: FunctionDeclaration = {
    name: 'addTask',
    description: 'Adiciona uma nova tarefa à lista de afazeres.',
    parameters: {
        type: Type.OBJECT,
        properties: {
            description: { type: Type.STRING, description: 'A descrição da tarefa.' },
            due_at: { type: Type.STRING, description: "A data e hora de vencimento da tarefa no formato ISO 8601 (por exemplo, '2024-08-15T09:00:00Z'). Opcional." },
            duration: { type: Type.NUMBER, description: "A duração estimada da tarefa em minutos. Opcional." },
        },
        required: ['description'],
    },
};

const getTasksTool: FunctionDeclaration = {
    name: 'getTasks',
    description: 'Obtém a lista de tarefas agendadas para encontrar horários vagos.',
    parameters: { type: Type.OBJECT, properties: {} },
};

const getFinancialSummaryTool: FunctionDeclaration = {
    name: 'getFinancialSummary',
    description: 'Obtém um resumo das finanças do usuário (receita total, despesa total, saldo).',
    parameters: { type: Type.OBJECT, properties: {} },
};

// Mock function definitions for tool execution
const tools = {
  async addTransaction(description: string, amount: number, type: 'receita' | 'despesa') {
    const finalAmount = type === 'despesa' ? -Math.abs(amount) : Math.abs(amount);
    const { data, error } = await supabase.from('transactions').insert({ description, amount: finalAmount, type }).select();
    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
  async addTask(description: string, due_at?: string, duration?: number) {
    const { data, error } = await supabase.from('tasks').insert({ description, due_at: due_at || null, duration: duration ?? null }).select();
    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
  async getTasks() {
    const { data, error } = await supabase
        .from('tasks')
        .select('description, due_at, duration')
        .not('due_at', 'is', null)
        .order('due_at', { ascending: true });

    if (error) {
        return { success: false, error: error.message };
    }

    const schedule = data.map(task => ({
        description: task.description,
        startTime: task.due_at,
        durationInMinutes: task.duration,
    }));

    return { success: true, schedule };
  },
  async getFinancialSummary() {
    const { data, error } = await supabase.from('transactions').select('amount, type');
    if (error) return { success: false, error: error.message };
    
    const income = data.filter(t => t.type === 'receita').reduce((sum, t) => sum + t.amount, 0);
    const expenses = data.filter(t => t.type === 'despesa').reduce((sum, t) => sum + t.amount, 0);
    const balance = income + expenses; // expenses are negative
    
    return {
        success: true,
        summary: `Receita Total: R$${income.toFixed(2)}, Despesa Total: R$${Math.abs(expenses).toFixed(2)}, Saldo Atual: R$${balance.toFixed(2)}`
    };
  }
};

// Fix: Define a local LiveSession interface since it is not exported from the library.
// This interface is based on the usage of the session object in this file.
interface LiveSession {
  close: () => void;
  sendRealtimeInput: (input: { media: Blob }) => void;
}


const App: React.FC = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  // Audio & Live Session Refs
  const liveSessionRef = useRef<LiveSession | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const mediaStreamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const audioSourcesRef = useRef(new Set<AudioBufferSourceNode>());
  const currentInputTranscriptionRef = useRef('');
  const currentOutputTranscriptionRef = useRef('');
  
  const checkSupabaseError = useCallback((error: any): boolean => {
    if (!error || typeof error.message !== 'string') return false;

    const message = error.message;
    
    if (message.includes("Could not find the table")) {
        const missingTable = message.match(/'public\.([^']+)'/)?.[1] || 'desconhecida';
        setDbError(`Erro de configuração: a tabela '${missingTable}' não foi encontrada em seu banco de dados Supabase. Por favor, execute o SQL de configuração para criar as tabelas necessárias.`);
        return true;
    }
    
    if (message.includes("column") && message.includes("does not exist")) {
        const missingColumn = message.match(/column "([^"]+)" of relation/)?.[1];
        const tableName = message.match(/of relation "([^"]+)"/)?.[1];
        if (tableName === 'tasks' && missingColumn === 'due_at') {
            setDbError(`Erro de Banco de Dados: a coluna '${missingColumn}' não existe na tabela '${tableName}'. Por favor, execute o seguinte comando no seu Editor SQL do Supabase: ALTER TABLE tasks ADD COLUMN due_at TIMESTAMPTZ;`);
        } else if (tableName === 'tasks' && missingColumn === 'duration') {
            setDbError(`Erro de Banco de Dados: a coluna '${missingColumn}' não existe na tabela '${tableName}'. Por favor, execute o seguinte comando no seu Editor SQL do Supabase: ALTER TABLE tasks ADD COLUMN duration INTEGER;`);
        } else {
             setDbError(`Erro de Banco de Dados: a coluna '${missingColumn || 'desconhecida'}' não existe na tabela '${tableName || 'desconhecida'}'.`);
        }
        return true;
    }

    return false;
  }, []);

  // --- Data Fetching and Management ---
  const refreshDashboardData = useCallback(async () => {
    try {
        const { data: taskData, error: taskError } = await supabase.from('tasks').select('*').order('due_at', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false });
        if (taskError) {
          if (checkSupabaseError(taskError)) return;
          throw new Error(`Task fetch error: ${taskError.message}`);
        }
        setTasks(taskData || []);

        const { data: transactionData, error: transactionError } = await supabase.from('transactions').select('*').order('created_at', { ascending: false });
        if (transactionError) {
          if (checkSupabaseError(transactionError)) return;
          throw new Error(`Transaction fetch error: ${transactionError.message}`);
        }
        setTransactions(transactionData || []);
    } catch (error) {
        console.error("Failed to refresh dashboard data:", error);
    }
  }, [checkSupabaseError]);

  const handleUpdateTask = async (id: number, is_completed: boolean) => {
    const { error } = await supabase.from('tasks').update({ is_completed }).eq('id', id);
    if (error) console.error("Error updating task:", error);
    else await refreshDashboardData();
  };
  
  const handleDeleteTask = async (id: number) => {
    const { error } = await supabase.from('tasks').delete().eq('id', id);
    if (error) console.error("Error deleting task:", error);
    else await refreshDashboardData();
  };

  const handleEditTask = async (id: number, updates: { description?: string; due_at?: string | null; duration?: number | null }) => {
    const { error } = await supabase.from('tasks').update(updates).eq('id', id);
    if (error) console.error("Error editing task:", error);
    else await refreshDashboardData();
  };

  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    const loadHistory = async () => {
      try {
        if (!API_KEY) {
            console.error("API key not found.");
            setMessages(prev => [...prev, {role: 'model', text: "Erro de configuração: a chave da API está ausente."}]);
            return;
        }

        const { data: initialMessages, error } = await supabase
          .from('messages')
          .select('role, text')
          .order('created_at', { ascending: true });
        
        if (error) {
            if (checkSupabaseError(error)) return;
            throw new Error(`Supabase fetch error: ${error.message}`);
        }
        setMessages(initialMessages as Message[] || []);
        
        await refreshDashboardData();

      } catch (error) {
        console.error('Initialization failed:', error);
        setMessages(prev => [...prev, {role: 'model', text: "Parece que estou com problemas para inicializar. Por favor, verifique o console."}]);
      }
    };
    loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  const handleSendMessage = useCallback(async (inputText: string) => {
    if (!inputText.trim() || isLoading) return;

    setIsLoading(true);
    const userMessage: Message = { role: 'user', text: inputText };
    const currentHistory = [...messages];
    setMessages(prev => [...prev, userMessage, { role: 'model', text: '' }]);

    supabase.from('messages').insert({ role: userMessage.role, text: userMessage.text }).then(({ error }) => {
        if (error) console.error('Supabase user message insert error:', error);
    });

    try {
        const ai = new GoogleGenAI({ apiKey: API_KEY! });
        const model = 'gemini-2.5-pro';
        const contents = [...currentHistory, userMessage].map(msg => ({
            role: msg.role, parts: [{ text: msg.text }],
        }));
        
        const now = new Date();
        const dynamicSystemInstruction = `${SYSTEM_INSTRUCTION}\n\n**CONTEXTO ATUAL:** A data e hora de agora (em UTC) são: ${now.toISOString()}. Use esta informação como referência para 'hoje' e para agendar tarefas no futuro.`;

        const config = {
            systemInstruction: dynamicSystemInstruction,
            tools: [{ functionDeclarations: [addTransactionTool, addTaskTool, getTasksTool, getFinancialSummaryTool] }],
        };

        let response = await ai.models.generateContent({ model, contents, config });

        // Handle function calls
        if (response.functionCalls && response.functionCalls.length > 0) {
            const fc = response.functionCalls[0];
            const functionName = fc.name as keyof typeof tools;
            let toolResult;

            if (functionName === 'addTransaction') {
                const { description, amount, type } = fc.args as { description: string, amount: number, type: 'receita' | 'despesa' };
                toolResult = await tools.addTransaction(description, amount, type);
            } else if (functionName === 'addTask') {
                const { description, due_at, duration } = fc.args as { description: string, due_at?: string, duration?: number };
                toolResult = await tools.addTask(description, due_at, duration);
            } else if (functionName === 'getTasks') {
                toolResult = await tools.getTasks();
            } else if (functionName === 'getFinancialSummary') {
                toolResult = await tools.getFinancialSummary();
            }

            if (toolResult) {
                await refreshDashboardData();

                const contentsWithFunctionCall = [
                    ...contents,
                    { role: 'model', parts: [{ functionCall: fc }] },
                    { role: 'tool', parts: [{ functionResponse: { name: functionName, response: toolResult } }] }
                ];

                response = await ai.models.generateContent({ model, contents: contentsWithFunctionCall, config });
            }
        }
        
        const finalResponse = response.text ?? '';

        setMessages(prev => {
            const newMessages = [...prev];
            newMessages[newMessages.length - 1].text = finalResponse;
            return newMessages;
        });

        if (finalResponse.trim()) {
            supabase.from('messages').insert({ role: 'model', text: finalResponse }).then(({ error }) => {
                if (error) console.error('Supabase model message insert error:', error);
            });
        }

    } catch (error) {
        console.error('Error sending message:', error);
        const errorMessage: Message = { role: 'model', text: "Peço desculpas, Senhor. Encontrei um erro." };
        setMessages(prev => {
            const newMessages = [...prev];
            newMessages[newMessages.length - 1] = errorMessage;
            return newMessages;
        });
        supabase.from('messages').insert(errorMessage).then(({ error }) => {
            if (error) console.error('Supabase error message insert error:', error);
        });
    } finally {
        setIsLoading(false);
    }
  }, [isLoading, messages, refreshDashboardData]);


  // Audio recording logic (start, stop, toggle) remains largely unchanged
  const stopRecording = useCallback(() => {
    setIsRecording(false);
    if (liveSessionRef.current) {
        liveSessionRef.current.close();
        liveSessionRef.current = null;
    }
    if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach(track => track.stop());
        mediaStreamRef.current = null;
    }
    if (scriptProcessorRef.current) {
        scriptProcessorRef.current.disconnect();
        scriptProcessorRef.current = null;
    }
    if (mediaStreamSourceRef.current) {
        mediaStreamSourceRef.current.disconnect();
        mediaStreamSourceRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().then(() => audioContextRef.current = null);
    }
    if (outputAudioContextRef.current && outputAudioContextRef.current.state !== 'closed') {
        outputAudioContextRef.current.close().then(() => outputAudioContextRef.current = null);
    }
  }, []);

  const startRecording = useCallback(async () => {
    setIsRecording(true);
    
    try {
        const ai = new GoogleGenAI({ apiKey: API_KEY! });

        // Setup audio contexts
        // Fix for TypeScript error: Property 'webkitAudioContext' does not exist on type 'Window'. Cast to 'any' to allow for vendor-prefixed version.
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
        // Fix for TypeScript error: Property 'webkitAudioContext' does not exist on type 'Window'. Cast to 'any' to allow for vendor-prefixed version.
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

                    scriptProcessor.onaudioprocess = (audioProcessingEvent) => {
                        const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
                        const pcmBlob: Blob = createBlob(inputData);
                        sessionPromise.then((session) => {
                            session.sendRealtimeInput({ media: pcmBlob });
                        });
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
                        if (finalTranscription) {
                            await handleSendMessage(finalTranscription);
                        }
                    }

                    const base64Audio = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
                    if (base64Audio && outputAudioContextRef.current) {
                        nextStartTimeRef.current = Math.max(
                            nextStartTimeRef.current,
                            outputAudioContextRef.current.currentTime,
                        );

                        const audioBuffer = await decodeAudioData(
                            decode(base64Audio),
                            outputAudioContextRef.current,
                            24000,
                            1,
                        );
                        const source = outputAudioContextRef.current.createBufferSource();
                        source.buffer = audioBuffer;
                        source.connect(outputAudioContextRef.current.destination);
                        source.addEventListener('ended', () => {
                            audioSourcesRef.current.delete(source);
                        });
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
                onclose: () => {
                    // Session closed, cleanup is handled in stopRecording
                },
            },
            config: {
                responseModalities: [Modality.AUDIO],
                inputAudioTranscription: {},
            },
        });
        
        liveSessionRef.current = await sessionPromise;

    } catch (err) {
        console.error('Failed to start recording:', err);
        setMessages(prev => [...prev, {role: 'model', text: "Não consegui acessar seu microfone. Por favor, verifique as permissões."}]);
        stopRecording();
    }
  }, [stopRecording, handleSendMessage]);

  const handleToggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }, [isRecording, startRecording, stopRecording]);

  return (
    <div className="flex h-screen bg-gray-900 text-white font-sans">
      {/* Dashboard Panel */}
      <aside className="w-1/3 bg-gray-900/50 p-6 flex flex-col border-r border-gray-700">
        <h1 className="text-3xl font-bold text-blue-300 mb-2">J.A.R.V.I.S.</h1>
        <p className="text-gray-400 mb-6">Seu assistente pessoal e painel de controle.</p>
        {dbError ? (
          <div className="bg-red-900/50 border border-red-700 text-red-300 p-4 rounded-lg">
              <h3 className="font-bold">Erro de Banco de Dados</h3>
              <p className="text-sm whitespace-pre-wrap">{dbError}</p>
          </div>
        ) : (
          <Dashboard 
            transactions={transactions} 
            tasks={tasks} 
            onUpdateTask={handleUpdateTask} 
            onDeleteTask={handleDeleteTask}
            onEditTask={handleEditTask}
          />
        )}
      </aside>

      {/* Chat Panel */}
      <main className="flex-1 flex flex-col">
        <div ref={chatContainerRef} className="flex-1 p-6 space-y-6 overflow-y-auto">
          {messages.map((msg, index) => (
            <ChatMessage 
              key={index} 
              message={msg} 
              isLoading={isLoading && index === messages.length - 1} 
            />
          ))}
        </div>

        <div className="p-4 md:p-6 bg-gray-900/80 backdrop-blur-sm border-t border-gray-700">
          <div className="max-w-4xl mx-auto flex items-center">
              <ChatInput 
                  onSendMessage={handleSendMessage} 
                  isLoading={isLoading} 
                  isRecording={isRecording} 
              />
              <AudioControls 
                  isRecording={isRecording} 
                  onToggleRecording={handleToggleRecording} 
                  isLoading={isLoading} 
              />
          </div>
        </div>
      </main>
    </div>
  );
};

export default App;
