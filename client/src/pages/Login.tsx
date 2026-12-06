import React, { useState } from 'react';
import axios from 'axios';
import { Lock, Mail } from 'lucide-react';
import { AUTH_API, errorText } from './archive/archiveApi';

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await axios.post(`${AUTH_API}/login`, { email, password });
      localStorage.setItem('token', res.data.token);
      localStorage.setItem('user', JSON.stringify(res.data.user));
      window.location.href = '/';
    } catch (err) {
      setError(await errorText(err, 'تعذر الاتصال بالخادم'));
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-iph-burgundy to-iph-burgundy-active p-4">
      <div className="bg-white/10 backdrop-blur-lg border border-white/20 p-8 rounded-2xl shadow-2xl w-full max-w-md">
        <div className="text-center mb-8">
          <div className="w-32 h-32 bg-white rounded-3xl mx-auto mb-6 flex justify-center items-center shadow-2xl p-4">
            <img src="/logo.png" alt="IPH" className="w-full h-full object-contain" />
          </div>
          <h1 className="text-2xl font-bold text-white">أرشيف بريد مجلس الإدارة</h1>
          <p className="text-iph-gold-light mt-2">سجل الدخول للوصول إلى الأرشيف</p>
        </div>

        {error && <div className="bg-red-500/20 border border-red-500/50 text-red-100 p-3 rounded-lg mb-6 text-center text-sm" role="alert">{error}</div>}

        <form onSubmit={handleLogin} className="space-y-5">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-iph-gold-light mb-2">البريد الإلكتروني</label>
            <div className="relative">
              <Mail className="absolute right-3 top-3.5 h-5 w-5 text-iph-gold-base" />
              <input id="email" type="email" dir="ltr" required autoComplete="username"
                className="w-full bg-black/20 border border-white/10 rounded-lg py-3 pr-10 pl-4 text-white placeholder-white/40 focus:outline-none focus:border-iph-gold-base"
                value={email} onChange={e => setEmail(e.target.value)} />
            </div>
          </div>
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-iph-gold-light mb-2">كلمة المرور</label>
            <div className="relative">
              <Lock className="absolute right-3 top-3.5 h-5 w-5 text-iph-gold-base" />
              <input id="password" type="password" dir="ltr" required autoComplete="current-password"
                className="w-full bg-black/20 border border-white/10 rounded-lg py-3 pr-10 pl-4 text-white placeholder-white/40 focus:outline-none focus:border-iph-gold-base"
                value={password} onChange={e => setPassword(e.target.value)} />
            </div>
          </div>
          <button type="submit" disabled={loading}
            className="w-full bg-iph-gold-base hover:bg-iph-gold-dark text-iph-burgundy hover:text-white font-bold py-3 rounded-lg shadow-lg transition-colors disabled:opacity-60">
            {loading ? 'جار الدخول...' : 'دخول'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default Login;
