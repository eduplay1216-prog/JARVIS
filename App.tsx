
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createClient, Session, SupabaseClient, PostgrestError } from '@supabase/supabase-js';
import {
  GoogleGenAI,
  FunctionDeclaration,
  Type,
  Content,
  FunctionCall,
  LiveServerMessage,
  Modality,
  Blob as GenAI_Blob,
  GenerateContentResponse,
  Part,
} from '@google/genai';

import { Auth } from './components/Auth';
import { Dashboard } from './components/Dashboard';
import { ChatMessage } from './components/ChatMessage';
import { ChatInput } from './components/ChatInput';
import type { Message, Task, Transaction } from './types';
import { encode, decode, decodeAudioData, createBlob } from './utils/audio';
import { env } from './env'; // Import credentials safely

// --- Configuration Check ---
const isConfigured = 
    env.SUPABASE_URL && !env.SUPABASE_URL.includes('COLE_SUA_URL_SUPABASE_AQUI') &&
    env.SUPABASE_ANON_KEY && !env.SUPABASE_ANON_KEY.includes('COLE_SUA_CHAVE_ANON_SUPABASE_AQUI') &&
    env.GEMINI_API_KEY && !env.GEMINI_API_KEY.includes('COLE_SUA_CHAVE_GEMINI_API_AQUI');

// --- Supabase and Gemini AI Setup (conditional) ---
let supabase: SupabaseClient;
let ai: GoogleGenAI;

if (isConfigured) {
    supabase = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY);
    ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
} else {
    console.warn("As credenciais no arquivo env.ts não foram configuradas. O app não funcionará corretamente. Por favor, adicione suas chaves.");
    // Assign dummy objects to prevent module-level crashes. The app component will render a warning.
    supabase = {} as SupabaseClient;
    ai = {} as GoogleGenAI;
}


// --- Error Handling ---
const checkSupabaseError = (error: PostgrestError | null, setError: (msg: string) => void): boolean => {
    if (error) {
        console.error("Supabase Error:", error);
        if (error.message.includes('column') && error.message.includes('does not exist')) {
             setError(`Erro de Banco de Dados: Uma coluna necessária não foi encontrada. Por favor, execute os scripts SQL de migração no seu editor SQL do Supabase para adicionar a coluna 'user_id' e configurar a segurança.`);
        } else {
             setError(`Erro de Banco de Dados: ${error.message}`);
        }
        return true;
    }
    return false;
};

// --- Gemini Function Declarations ---
const functionDeclarations: FunctionDeclaration[] = [
    {
        name: 'create_task',
        description: 'Cria uma nova tarefa ou evento no calendário do usuário.',
        parameters: {
            type: Type.OBJECT,
            properties: {
                description: { type: Type.STRING, description: 'Uma descrição detalhada da tarefa.' },
                due_at: { type: Type.STRING, description: 'A data e hora de vencimento da tarefa no formato ISO 8601 (ex: "2024-07-28T10:00:00.000Z"). Necessário para tarefas agendadas.' },
                duration: { type: Type.NUMBER, description: 'A duração da tarefa em minutos. O padrão é 60 se não for fornecido para uma tarefa agendada.' },
            },
            required: ['description'],
        },
    },
    {
        name: 'update_task',
        description: 'Atualiza uma tarefa existente.',
        parameters: {
            type: Type.OBJECT,
            properties: {
                id: { type: Type.NUMBER, description: 'O ID da tarefa a ser atualizada.' },
                updates: {
                    type: Type.OBJECT,
                    description: 'Os campos a serem atualizados.',
                    properties: {
                        description: { type: Type.STRING },
                        due_at: { type: Type.STRING, description: 'Nova data/hora em formato ISO 8601.' },
                        duration: { type: Type.NUMBER, description: 'Nova duração em minutos.' },
                        is_completed: { type: Type.BOOLEAN },
                    }
                }
            },
            required: ['id', 'updates'],
        },
    },
    {
        name: 'delete_task',
        description: 'Exclui uma tarefa com base em seu ID.',
        parameters: {
            type: Type.OBJECT,
            properties: {
                id: { type: Type.NUMBER, description: 'O ID da tarefa a ser excluída.' },
            },
            required: ['id'],
        },
    },
    {
        name: 'create_transaction',
        description: 'Registra uma nova transação financeira (receita ou despesa).',
        parameters: {
            type: Type.OBJECT,
            properties: {
                description: { type: Type.STRING, description: 'Descrição da transação.' },
                amount: { type: Type.NUMBER, description: 'O valor da transação. Use um número negativo para despesas.' },
                type: { type: Type.STRING, description: "O tipo de transação: 'receita' ou 'despesa'." },
            },
            required: ['description', 'amount', 'type'],
        },
    },
];

const App: React.FC = () => {
    if (!isConfigured) {
        return (
            <div className="flex items-center justify-center h-screen bg-gray-900 text-white font-sans">
                <div className="w-full max-w-2xl p-8 space-y-6 bg-gray-800 rounded-lg shadow-2xl border border-red-700/50">
                    <div className="text-center">
                        <svg xmlns="http://www.w3.org/2000/svg" className="mx-auto h-12 w-12 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                        </svg>
                        <h1 className="mt-4 text-2xl font-bold text-center text-red-300">Configuração Incompleta</h1>
                        <p className="mt-2 text-center text-gray-300">
                            As credenciais da API não foram configuradas no arquivo <code className="bg-gray-700 px-1.5 py-0.5 rounded-md text-sm text-yellow-300">env.ts</code>.
                        </p>
                    </div>
                    
                    <div className="bg-gray-900/50 p-4 rounded-md border border-gray-700">
                        <p className="text-gray-400 text-sm">
                            Por favor, abra o arquivo <code className="bg-gray-700 px-1.5 py-0.5 rounded-md text-sm text-yellow-300">env.ts</code> no seu projeto e substitua os valores de placeholder pelas suas chaves reais do Supabase e do Google AI Studio.
                        </p>
                         <div className="bg-gray-900 mt-3 p-4 rounded-md text-left overflow-x-auto">
                            <pre className="text-gray-400 text-xs whitespace-pre-wrap">
                                <code>
{`// env.ts

export const env: Environment = {
  GEMINI_API_KEY: 'COLE_SUA_CHAVE_GEMINI_API_AQUI',
  SUPABASE_URL: 'COLE_SUA_URL_SUPABASE_AQUI',
  SUPABASE_ANON_KEY: 'COLE_SUA_CHAVE_ANON_SUPABASE_AQUI',
};`}
                                </code>
                            </pre>
                        </div>
                    </div>
                    <p className="text-center text-gray-500 text-xs pt-2">
                        Após atualizar o arquivo, salve e recarregue a página.
                    </p>
                </div>
            </div>
        );
    }

    const [session, setSession] = useState<Session | null>(null);
    const [messages, setMessages] = useState<Message[]>([
        { role: 'model', text: 'Olá! Eu sou J.A.R.V.I.S., seu assistente pessoal. Como posso ajudar hoje?' }
    ]);
    const [tasks, setTasks] = useState<Task[]>([]);
    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [isRecording, setIsRecording] = useState(false);
    const [dbError, setDbError] = useState<string | null>(null);


    // FIX: The LiveSession type is not exported from @google/genai. Using `any` as a workaround for the promise type in the ref.
    const sessionPromiseRef = useRef<Promise<any> | null>(null);
    const inputAudioContextRef = useRef<AudioContext | null>(null);
    const outputAudioContextRef = useRef<AudioContext | null>(null);
    const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
    const mediaStreamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
    const mediaStreamRef = useRef<MediaStream | null>(null);
    const audioSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
    const nextAudioStartTimeRef = useRef<number>(0);
    const chatContainerRef = useRef<HTMLDivElement>(null);

    // --- Auth & Data Fetching ---
    useEffect(() => {
        supabase.auth.getSession().then(({ data: { session } }) => {
            setSession(session);
        });

        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            setSession(session);
        });

        return () => subscription.unsubscribe();
    }, []);

    const fetchData = useCallback(async () => {
        if (!session) return;
        setDbError(null);
        try {
            const userId = session.user.id;
            const [tasksRes, transactionsRes, messagesRes] = await Promise.all([
                supabase.from('tasks').select('*').eq('user_id', userId).order('due_at', { ascending: true }),
                supabase.from('transactions').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
                supabase.from('messages').select('role, text').eq('user_id', userId).order('created_at', { ascending: true })
            ]);

            if (checkSupabaseError(tasksRes.error, setDbError)) return;
            if (checkSupabaseError(transactionsRes.error, setDbError)) return;
            if (checkSupabaseError(messagesRes.error, setDbError)) return;


            setTasks(tasksRes.data as Task[]);
            setTransactions(transactionsRes.data as Transaction[]);
            if (messagesRes.data && messagesRes.data.length > 0) {
                 setMessages(messagesRes.data as Message[]);
            }
        } catch (error) {
            console.error('Error fetching data:', error);
            setDbError("Ocorreu um erro inesperado ao buscar seus dados.");
        }
    }, [session]);

    useEffect(() => {
        fetchData();
    }, [session, fetchData]);

    useEffect(() => {
        chatContainerRef.current?.scrollTo({ top: chatContainerRef.current.scrollHeight, behavior: 'smooth' });
    }, [messages]);


    // --- Database Operations (called by Gemini) ---
    const dbFunctions: { [key: string]: (...args: any[]) => Promise<any> } = {
        create_task: async ({ description, due_at, duration }) => {
            if (!session) return { error: "Usuário não autenticado." };
            const taskData: any = { description, user_id: session.user.id };
            if (due_at) {
                taskData.due_at = due_at;
                taskData.duration = duration || 60;
            }
            const { data, error } = await supabase.from('tasks').insert([taskData]).select();
            if (error) return { error: error.message };
            fetchData();
            return { success: true, task: data?.[0] };
        },
        update_task: async ({ id, updates }) => {
            if (!session) return { error: "Usuário não autenticado." };
            const cleanUpdates: any = {};
            if (updates.description !== undefined) cleanUpdates.description = updates.description;
            if (updates.due_at !== undefined) cleanUpdates.due_at = updates.due_at;
            if (updates.duration !== undefined) cleanUpdates.duration = updates.duration;
            if (updates.is_completed !== undefined) cleanUpdates.is_completed = updates.is_completed;
            const { data, error } = await supabase.from('tasks').update(cleanUpdates).eq('id', id).eq('user_id', session.user.id).select();
            if (error) return { error: error.message };
            fetchData();
            return { success: true, updated_task: data?.[0] };
        },
        delete_task: async ({ id }) => {
            if (!session) return { error: "Usuário não autenticado." };
            const { error } = await supabase.from('tasks').delete().eq('id', id).eq('user_id', session.user.id);
            if (error) return { error: error.message };
            fetchData();
            return { success: true, deleted_id: id };
        },
        create_transaction: async ({ description, amount, type }) => {
            if (!session) return { error: "Usuário não autenticado." };
            if (type !== 'receita' && type !== 'despesa') {
                return { error: "Tipo deve ser 'receita' ou 'despesa'." };
            }
            const finalAmount = type === 'despesa' ? -Math.abs(amount) : Math.abs(amount);
            const { data, error } = await supabase.from('transactions').insert([{ description, amount: finalAmount, type, user_id: session.user.id }]).select();
            if (error) return { error: error.message };
            fetchData();
            return { success: true, transaction: data?.[0] };
        },
    };

    // --- Gemini Text Chat Logic ---
    const handleSendMessage = async (text: string) => {
        if (!text.trim() || !session) return;
    
        const userMessage: Message = { role: 'user', text, user_id: session.user.id };
        const newMessages = [...messages, userMessage];
        setMessages(newMessages);
        setIsLoading(true);
    
        // Save user message to DB
        await supabase.from('messages').insert({ role: 'user', text, user_id: session.user.id });
    
        const history: Content[] = newMessages.map(msg => ({
            role: msg.role as 'user' | 'model',
            parts: [{ text: msg.text }],
        }));
        
        // The last message is the current prompt, so we pass it separately.
        const currentPrompt = history.pop()!;
    
        try {
            let response = await ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: [...history, currentPrompt],
                config: {
                    tools: [{ functionDeclarations }],
                },
            });
            
            let responseText = '';
            // Handle potential function calls
            while (response.functionCalls && response.functionCalls.length > 0) {
                 const functionCalls = response.functionCalls;
                 const functionResponses: Part[] = [];
    
                for (const call of functionCalls) {
                    const { name, args } = call;
                    if (dbFunctions[name]) {
                        console.log(`Calling function: ${name} with args:`, args);
                        const result = await dbFunctions[name](args);
                        functionResponses.push({
                            functionResponse: {
                                name,
                                response: { result },
                            },
                        });
                    } else {
                         console.warn(`Function ${name} not found.`);
                    }
                }
    
                // Send function responses back to the model
                // FIX: Correctly construct the chat history for function calling by using the model's response content.
                response = await ai.models.generateContent({
                     model: 'gemini-2.5-flash',
                     contents: [...history, currentPrompt, response.candidates![0].content, { role: 'user', parts: functionResponses }],
                     config: {
                        tools: [{ functionDeclarations }],
                     },
                });
            }
            
            responseText = response.text;
            const modelMessage: Message = { role: 'model', text: responseText, user_id: session.user.id };
            setMessages(prev => [...prev, modelMessage]);
             // Save model message to DB
            await supabase.from('messages').insert({ role: 'model', text: responseText, user_id: session.user.id });
    
        } catch (error) {
            console.error('Error generating content:', error);
            const errorMessage: Message = { role: 'model', text: 'Desculpe, ocorreu um erro ao processar sua solicitação.' };
            setMessages(prev => [...prev, errorMessage]);
        } finally {
            setIsLoading(false);
        }
    };
    
    // --- Gemini Audio Logic ---
    const blobToBase64 = (blob: Blob): Promise<string> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
                const base64data = reader.result as string;
                resolve(base64data.split(',')[1]);
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    };

    const handleAudioUpload = async (file: File) => {
        setIsLoading(true);
        setMessages(prev => [...prev, { role: 'user', text: `[Arquivo de áudio: ${file.name}]` }]);
        try {
            const base64Data = await blobToBase64(file);
            const audioPart = { inlineData: { data: base64Data, mimeType: file.type } };
            const textPart = { text: "Por favor, transcreva este áudio." };

            const result: GenerateContentResponse = await ai.models.generateContent({
                model: 'gemini-2.5-flash', // A model that supports audio input
                contents: { parts: [textPart, audioPart] }
            });

            const transcription = result.text;
            setMessages(prev => [...prev, { role: 'model', text: `Transcrição:\n${transcription}` }]);
            // Optionally, process the transcription with another call
            await handleSendMessage(`Com base na transcrição a seguir, responda adequadamente: "${transcription}"`);

        } catch (error) {
            console.error('Error handling audio upload:', error);
            setMessages(prev => [...prev, { role: 'model', text: 'Desculpe, não consegui processar o arquivo de áudio.' }]);
        } finally {
            setIsLoading(false);
        }
    };

    const stopRecording = useCallback(() => {
        setIsRecording(false);
        
        sessionPromiseRef.current?.then(session => session.close());
        sessionPromiseRef.current = null;
        
        mediaStreamRef.current?.getTracks().forEach(track => track.stop());
        mediaStreamRef.current = null;
        
        scriptProcessorRef.current?.disconnect();
        scriptProcessorRef.current = null;
        
        mediaStreamSourceRef.current?.disconnect();
        mediaStreamSourceRef.current = null;

        inputAudioContextRef.current?.close();
        inputAudioContextRef.current = null;
        
        console.log("Recording stopped and resources released.");
    }, []);

    const startRecording = useCallback(async () => {
        if (!session) return;
        setIsRecording(true);
        setMessages(prev => [...prev, { role: 'model', text: "Ouvindo..." }]);

        // Initialize audio contexts
        // FIX: Use `(window as any).webkitAudioContext` to support older browsers without causing a TypeScript error.
        inputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
        outputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
        
        const outputNode = outputAudioContextRef.current.createGain();
        outputNode.connect(outputAudioContextRef.current.destination);

        let currentInputTranscription = '';
        let currentOutputTranscription = '';

        try {
            mediaStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });

            sessionPromiseRef.current = ai.live.connect({
                model: 'gemini-2.5-flash-native-audio-preview-09-2025',
                config: {
                    responseModalities: [Modality.AUDIO],
                    inputAudioTranscription: {},
                    outputAudioTranscription: {},
                    tools: [{ functionDeclarations }],
                },
                callbacks: {
                    onopen: () => {
                        console.log('Live session opened.');
                        if (!inputAudioContextRef.current || !mediaStreamRef.current) return;
                        
                        mediaStreamSourceRef.current = inputAudioContextRef.current.createMediaStreamSource(mediaStreamRef.current);
                        scriptProcessorRef.current = inputAudioContextRef.current.createScriptProcessor(4096, 1, 1);
                        
                        scriptProcessorRef.current.onaudioprocess = (audioProcessingEvent) => {
                            const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
                            const pcmBlob = createBlob(inputData);
                            sessionPromiseRef.current?.then((session) => {
                                session.sendRealtimeInput({ media: pcmBlob });
                            });
                        };
                        
                        mediaStreamSourceRef.current.connect(scriptProcessorRef.current);
                        scriptProcessorRef.current.connect(inputAudioContextRef.current.destination);
                    },
                    onmessage: async (message: LiveServerMessage) => {
                        if (message.serverContent?.inputTranscription) {
                            currentInputTranscription += message.serverContent.inputTranscription.text;
                        }
                        if (message.serverContent?.outputTranscription) {
                            currentOutputTranscription += message.serverContent.outputTranscription.text;
                        }

                        const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
                        if (base64Audio && outputAudioContextRef.current) {
                           const audioBuffer = await decodeAudioData(decode(base64Audio), outputAudioContextRef.current, 24000, 1);
                           const source = outputAudioContextRef.current.createBufferSource();
                           source.buffer = audioBuffer;
                           source.connect(outputNode);
                           
                           const currentTime = outputAudioContextRef.current.currentTime;
                           nextAudioStartTimeRef.current = Math.max(nextAudioStartTimeRef.current, currentTime);
                           source.start(nextAudioStartTimeRef.current);
                           nextAudioStartTimeRef.current += audioBuffer.duration;
                           
                           audioSourcesRef.current.add(source);
                           source.onended = () => audioSourcesRef.current.delete(source);
                        }
                        
                        if (message.toolCall?.functionCalls) {
                            for (const call of message.toolCall.functionCalls) {
                                if(dbFunctions[call.name]) {
                                    const result = await dbFunctions[call.name](call.args);
                                    sessionPromiseRef.current?.then(session => {
                                        session.sendToolResponse({
                                            functionResponses: { id: call.id, name: call.name, response: { result } }
                                        });
                                    });
                                }
                            }
                        }

                        if (message.serverContent?.turnComplete) {
                            if (currentInputTranscription || currentOutputTranscription) {
                                setMessages(prev => {
                                    // Remove "Ouvindo..." message
                                    const filtered = prev.filter(m => m.text !== "Ouvindo...");
                                    const newMsgs: Message[] = [];
                                    if(currentInputTranscription) {
                                        // FIX: Explicitly type `userMsg` as `Message` to prevent type inference issues.
                                        const userMsg: Message = { role: 'user', text: currentInputTranscription, user_id: session.user.id };
                                        newMsgs.push(userMsg);
                                        supabase.from('messages').insert(userMsg).then();
                                    }
                                    if(currentOutputTranscription) {
                                        // FIX: Explicitly type `modelMsg` as `Message` to prevent type inference issues.
                                        const modelMsg: Message = { role: 'model', text: currentOutputTranscription, user_id: session.user.id };
                                        newMsgs.push(modelMsg);
                                        supabase.from('messages').insert(modelMsg).then();
                                    }
                                    return [...filtered, ...newMsgs];
                                });
                            }
                            currentInputTranscription = '';
                            currentOutputTranscription = '';
                        }
                        
                         if (message.serverContent?.interrupted) {
                            audioSourcesRef.current.forEach(source => source.stop());
                            audioSourcesRef.current.clear();
                            nextAudioStartTimeRef.current = 0;
                        }
                    },
                    onclose: () => {
                        console.log('Live session closed.');
                        stopRecording();
                    },
                    onerror: (e: ErrorEvent) => {
                        console.error('Live session error:', e);
                        setMessages(prev => [...prev, { role: 'model', text: "Houve um erro com a conexão de áudio." }]);
                        stopRecording();
                    },
                },
            });

        } catch (error) {
            console.error('Error starting recording:', error);
            setMessages(prev => [...prev, { role: 'model', text: "Não foi possível iniciar a gravação. Verifique as permissões do microfone." }]);
            stopRecording();
        }
    }, [stopRecording, session]);

    const handleToggleRecording = () => {
        if (isRecording) {
            stopRecording();
        } else {
            startRecording();
        }
    };
    
    // --- Dashboard Callbacks ---
    const handleTaskUpdate = async (id: number, is_completed: boolean) => {
        await dbFunctions.update_task({ id, updates: { is_completed } });
    };
    
    const handleTaskDelete = async (id: number) => {
        await dbFunctions.delete_task({ id });
    };

    const handleTaskEdit = async (id: number, updates: { description?: string; due_at?: string | null; duration?: number | null }) => {
         await dbFunctions.update_task({ id, updates });
    };

    const handleSignOut = async () => {
        await supabase.auth.signOut();
    }

    if (!session) {
        return <Auth supabase={supabase} />;
    }

    return (
        <div className="flex flex-col lg:flex-row h-screen bg-gray-900 text-white font-sans">
            <aside className="w-full lg:w-2/5 xl:w-1/3 flex flex-col bg-gray-800 p-4 gap-4 overflow-y-auto">
                 <div className="flex justify-between items-center">
                    <h1 className="text-2xl font-bold text-blue-300">J.A.R.V.I.S.</h1>
                    <button onClick={handleSignOut} className="text-sm text-gray-400 hover:text-white">Sair</button>
                </div>
                <p className="text-gray-400">Seu painel de controle.</p>
                {dbError && (
                    <div className="bg-red-900/50 border border-red-500 text-red-300 p-4 rounded-lg">
                        <h3 className="font-bold">Erro de Banco de Dados</h3>
                        <p className="text-sm">{dbError}</p>
                    </div>
                )}
                <Dashboard 
                    transactions={transactions} 
                    tasks={tasks}
                    onUpdateTask={handleTaskUpdate}
                    onDeleteTask={handleTaskDelete}
                    onEditTask={handleTaskEdit}
                />
            </aside>
            <main className="flex-1 flex flex-col bg-gray-900/80">
                <div ref={chatContainerRef} className="flex-1 p-4 sm:p-6 space-y-4 overflow-y-auto">
                    {messages.map((msg, index) => (
                        <ChatMessage key={index} message={msg} isLoading={isLoading && index === messages.length - 1} />
                    ))}
                </div>
                <div className="p-4 sm:p-6 bg-gray-800/70 border-t-2 border-gray-700/50">
                    <ChatInput
                        onSendMessage={handleSendMessage}
                        onAudioUpload={handleAudioUpload}
                        isLoading={isLoading}
                        isRecording={isRecording}
                        onToggleRecording={handleToggleRecording}
                    />
                </div>
            </main>
        </div>
    );
};

export default App;
