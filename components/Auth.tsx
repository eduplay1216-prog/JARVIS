import React, { useState, useEffect } from 'react';
import { SupabaseClient } from '@supabase/supabase-js';

interface AuthProps {
  supabase: SupabaseClient;
}

export const Auth: React.FC<AuthProps> = ({ supabase }) => {
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'signIn' | 'signUp' | 'forgotPassword' | 'updatePassword'>('signIn');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setView('updatePassword');
        setMessage('Você está atualizando sua senha. Por favor, insira uma nova senha.');
      }
    });

    return () => {
      subscription?.unsubscribe();
    };
  }, [supabase]);


  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setError(error.message);
    setLoading(false);
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    const { error } = await supabase.auth.signUp({ email, password });
    if (error) setError(error.message);
    else setMessage('Verifique seu e-mail para o link de confirmação!');
    setLoading(false);
  };
  
  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.href,
    });
    if (error) {
      setError(error.message);
    } else {
      setMessage('Verifique seu e-mail para as instruções de redefinição de senha.');
    }
    setLoading(false);
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setError(error.message);
    } else {
      setMessage('Senha atualizada com sucesso! Você já pode fazer login.');
      setView('signIn');
    }
    setLoading(false);
    setPassword('');
  };

  const renderTitle = () => {
    switch(view) {
        case 'signIn': return 'Bem-vindo de volta, Senhor.';
        case 'signUp': return 'Crie sua conta para começar.';
        case 'forgotPassword': return 'Recuperar Senha';
        case 'updatePassword': return 'Definir Nova Senha';
    }
  }

  const resetState = () => {
      setError(null);
      setMessage(null);
      setEmail('');
      setPassword('');
  }

  return (
    <div className="flex items-center justify-center h-screen bg-gray-900 text-white">
      <div className="w-full max-w-md p-8 space-y-6 bg-gray-800 rounded-lg shadow-lg border border-gray-700">
        <h1 className="text-3xl font-bold text-center text-blue-300">J.A.R.V.I.S.</h1>
        <p className="text-center text-gray-400">{renderTitle()}</p>
        
        {/* Sign In / Sign Up Form */}
        {(view === 'signIn' || view === 'signUp') && (
            <form onSubmit={view === 'signUp' ? handleSignUp : handleLogin} className="space-y-6">
                 <div>
                    <label htmlFor="email" className="text-sm font-bold text-gray-400 block">Email</label>
                    <input
                    id="email"
                    className="w-full p-3 mt-1 text-white bg-gray-700 rounded-md border border-gray-600 focus:border-blue-500 focus:ring focus:ring-blue-500 focus:ring-opacity-50"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="seu@email.com"
                    />
                </div>
                <div>
                    <label htmlFor="password" className="text-sm font-bold text-gray-400 block">Senha</label>
                    <input
                    id="password"
                    className="w-full p-3 mt-1 text-white bg-gray-700 rounded-md border border-gray-600 focus:border-blue-500 focus:ring focus:ring-blue-500 focus:ring-opacity-50"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="••••••••"
                    />
                </div>
                 {view === 'signIn' && (
                    <div className="text-right">
                        <button type="button" onClick={() => { setView('forgotPassword'); resetState(); }} className="text-sm font-medium text-blue-400 hover:underline">
                            Esqueceu sua senha?
                        </button>
                    </div>
                )}
                <div>
                    <button type="submit" disabled={loading} className="w-full p-3 text-lg font-bold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:bg-gray-500 transition-colors">
                    {loading ? 'Carregando...' : (view === 'signUp' ? 'Criar Conta' : 'Login')}
                    </button>
                </div>
            </form>
        )}

        {/* Forgot Password Form */}
        {view === 'forgotPassword' && (
             <form onSubmit={handlePasswordReset} className="space-y-6">
                <div>
                    <label htmlFor="email" className="text-sm font-bold text-gray-400 block">Email</label>
                    <input
                        id="email"
                        className="w-full p-3 mt-1 text-white bg-gray-700 rounded-md border border-gray-600 focus:border-blue-500 focus:ring focus:ring-blue-500 focus:ring-opacity-50"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        placeholder="seu@email.com"
                    />
                </div>
                <div>
                    <button type="submit" disabled={loading} className="w-full p-3 text-lg font-bold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:bg-gray-500 transition-colors">
                        {loading ? 'Enviando...' : 'Enviar Instruções'}
                    </button>
                </div>
            </form>
        )}

        {/* Update Password Form */}
        {view === 'updatePassword' && (
            <form onSubmit={handleUpdatePassword} className="space-y-6">
                <div>
                    <label htmlFor="password" className="text-sm font-bold text-gray-400 block">Nova Senha</label>
                    <input
                        id="password"
                        className="w-full p-3 mt-1 text-white bg-gray-700 rounded-md border border-gray-600 focus:border-blue-500 focus:ring focus:ring-blue-500 focus:ring-opacity-50"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        placeholder="••••••••"
                    />
                </div>
                <div>
                    <button type="submit" disabled={loading} className="w-full p-3 text-lg font-bold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:bg-gray-500 transition-colors">
                        {loading ? 'Atualizando...' : 'Atualizar Senha'}
                    </button>
                </div>
            </form>
        )}

        {error && <p className="text-center text-red-400">{error}</p>}
        {message && (
            <div className="text-center p-3 bg-green-900/50 border border-green-700 rounded-md text-sm">
                <p className="font-medium text-green-300">{message}</p>
                {message.includes('Verifique seu e-mail para o link de confirmação') && (
                    <p className="text-xs text-gray-400 mt-2">
                        Não recebeu? Verifique sua pasta de spam. Para que os e-mails de autenticação funcionem de forma confiável, pode ser necessário configurar um provedor SMTP personalizado nas configurações de autenticação do seu projeto Supabase.
                    </p>
                )}
            </div>
        )}

        {view !== 'updatePassword' && (
            <p className="text-center text-sm pt-6">
                {view === 'signIn' && 'Não tem uma conta?'}
                {view === 'signUp' && 'Já tem uma conta?'}
                {view === 'forgotPassword' && 'Lembrou sua senha?'}
                <button onClick={() => { setView(view === 'signIn' || view === 'forgotPassword' ? 'signUp' : 'signIn'); resetState(); }} className="font-medium text-blue-400 hover:underline ml-1">
                    {view === 'signIn' || view === 'forgotPassword' ? 'Crie uma conta' : 'Faça Login'}
                </button>
            </p>
        )}
      </div>
    </div>
  );
};