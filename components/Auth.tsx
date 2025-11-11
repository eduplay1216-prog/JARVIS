import React, { useState } from 'react';
import { supabase } from '../services/supabaseClient'; // Import singleton instance

export const Auth: React.FC = () => {
    const [isSignUp, setIsSignUp] = useState(false);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);


    const handleAuthAction = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        setMessage(null);

        try {
            if (isSignUp) {
                const { error } = await supabase.auth.signUp({ email, password });
                if (error) throw error;
                setMessage('Verifique seu e-mail para o link de confirmação.');
            } else {
                const { error } = await supabase.auth.signInWithPassword({ email, password });
                if (error) throw error;
            }
        } catch (error: any) {
            setError(error.error_description || error.message);
        } finally {
            setLoading(false);
        }
    };
    
    const handleGoogleSignIn = async () => {
        setLoading(true);
        setError(null);
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
        });
        if (error) {
            setError(error.message);
            setLoading(false);
        }
    };

    return (
        <div className="flex items-center justify-center h-screen bg-gray-900 text-white">
            <div className="w-full max-w-sm p-8 space-y-6 bg-gray-800 rounded-lg shadow-lg border border-gray-700">
                <div>
                    <h1 className="text-3xl font-bold text-center text-indigo-600">J.A.R.V.I.S.</h1>
                    <p className="mt-2 text-center text-gray-400">
                        {isSignUp ? 'Iniciando novo protocolo de usuário.' : 'Autenticação de usuário necessária.'}
                    </p>
                </div>
                <div className="space-y-4">
                     <form className="space-y-4" onSubmit={handleAuthAction}>
                        <input
                            id="email"
                            type="email"
                            placeholder="E-mail"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                            className="w-full px-4 py-2 text-white bg-gray-700 border border-gray-600 rounded-md focus:ring-blue-500 focus:border-blue-500"
                        />
                        <input
                            id="password"
                            type="password"
                            placeholder="Senha"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            required
                            className="w-full px-4 py-2 text-white bg-gray-700 border border-gray-600 rounded-md focus:ring-blue-500 focus:border-blue-500"
                        />
                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full px-4 py-2 font-bold text-white bg-blue-600 rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
                        >
                            {loading ? 'Processando...' : (isSignUp ? 'Registrar' : 'Entrar')}
                        </button>
                    </form>
                    <div className="relative flex py-2 items-center">
                        <div className="flex-grow border-t border-gray-600"></div>
                        <span className="flex-shrink mx-4 text-gray-400 text-xs">OU</span>
                        <div className="flex-grow border-t border-gray-600"></div>
                    </div>
                     <button
                        onClick={handleGoogleSignIn}
                        disabled={loading}
                        className="w-full flex justify-center items-center gap-2 px-4 py-2 font-bold text-gray-800 bg-white rounded-md hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-100 disabled:opacity-50"
                    >
                         <svg className="w-5 h-5" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 488 512">
                            <path fill="currentColor" d="M488 261.8C488 403.3 381.5 512 244 512 111.8 512 0 398.8 0 256S111.8 0 244 0c71.8 0 139.6 29.2 188.1 77.9L401 140.7c-33.5-31.4-78.1-50.4-124.1-50.4-97.1 0-175.8 78.8-175.8 176.2s78.7 176.2 175.8 176.2c99.5 0 161.4-67.8 166.7-104.2H244V261.8h244z"/>
                        </svg>
                        Entrar com Google
                    </button>
                </div>

                {error && <p className="text-sm text-center text-red-400">{error}</p>}
                {message && <p className="text-sm text-center text-green-400">{message}</p>}
                
                <p className="text-sm text-center text-gray-400">
                    {isSignUp ? 'Já tem uma conta?' : 'Não tem uma conta?'}
                    <button
                        onClick={() => { setIsSignUp(!isSignUp); setError(null); setMessage(null); }}
                        className="font-medium text-blue-400 hover:underline ml-1"
                    >
                        {isSignUp ? 'Entrar' : 'Registrar'}
                    </button>
                </p>
            </div>
        </div>
    );
};