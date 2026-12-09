'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import MangoLogo from '@/components/dashboard/MangoLogo';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { User, Eye, EyeOff, Mail, Lock, ArrowRight, Zap } from 'lucide-react';

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email({ message: 'Invalid email address' }),
  password: z.string().min(1, { message: 'Password is required' })
});

interface LoginUser {
  id: string;
  name: string;
  email: string;
  role?: {
    name?: string;
  };
}

export default function LoginClient({ users }: { users: LoginUser[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const { register, handleSubmit, setValue, formState: { errors } } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema)
  });

  const handleRoute = (role: string) => {
    if (typeof window !== 'undefined') {
      const redirectTo = new URLSearchParams(window.location.search).get('redirect');
      if (redirectTo && redirectTo.startsWith('/') && !redirectTo.startsWith('//')) {
        window.location.assign(redirectTo);
        return;
      }
    }
    if (role === 'CEO' || role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'DATA_ANALYST' || role === 'SUPER_MANAGER') router.push('/admin/departments');
    else router.push('/departments/my');
  };

  const onSubmit = async (data: z.infer<typeof loginSchema>) => {
    setLoading(true);
    setError(null);
    try {
      const normalizedPayload = {
        ...data,
        email: data.email.trim().toLowerCase(),
      };
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(normalizedPayload)
      });
      
      const json = await res.json();
      
      if (!res.ok) {
        throw new Error(json.error || 'Failed to login');
      }
      
      handleRoute(json.user.role);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to login');
      setLoading(false);
    }
  };

  const handleQuickLogin = (email: string) => {
    // Fill the form fields
    setValue('email', email, { shouldValidate: true });
    setValue('password', 'password123', { shouldValidate: true });
  };

  const getRoleColor = (role?: string) => {
    switch (role) {
      case 'ADMIN': return 'bg-rose-50 text-rose-600 border-rose-200';
      case 'CEO': return 'bg-purple-50 text-purple-700 border-purple-200';
      case 'SUPER_MANAGER': return 'bg-teal-50 text-teal-700 border-teal-200';
      case 'DEPARTMENT_MANAGER': return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'DATA_ANALYST': return 'bg-amber-50 text-amber-700 border-amber-200';
      default: return 'bg-slate-50 text-slate-700 border-slate-200';
    }
  };

  return (
    <div 
      className="min-h-screen relative flex items-center justify-center p-4 sm:p-6 bg-cover bg-center bg-no-repeat overflow-hidden"
      style={{ backgroundImage: "url('/login-bg.jpg')" }}
    >
      <div className="w-full max-w-[960px] flex flex-col md:flex-row gap-6 md:gap-7 items-stretch z-10 my-auto">
        
        {/* Left Side: Standard Login Form with Golden Border */}
        <Card className="w-full md:w-[380px] shadow-2xl border-2 border-[#E2BF75]/80 bg-white/20 backdrop-blur-xl rounded-3xl flex flex-col justify-center shrink-0 relative overflow-hidden ring-0">
          {/* Bottom-right elegant golden curved waves accent */}
          <div className="absolute -bottom-1 -right-1 w-36 h-28 pointer-events-none select-none opacity-60">
            <svg viewBox="0 0 140 100" fill="none" className="w-full h-full">
              <defs>
                <linearGradient id="cardGoldWave" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#F5DF9E" stopOpacity="0.4" />
                  <stop offset="50%" stopColor="#DEBA72" stopOpacity="0.6" />
                  <stop offset="100%" stopColor="#B88A28" stopOpacity="0.8" />
                </linearGradient>
              </defs>
              <path d="M0,100 C30,70 70,85 140,55 L140,100 Z" fill="url(#cardGoldWave)" />
              <path d="M20,100 C50,75 85,88 140,68" stroke="#DEBA72" strokeWidth="1.5" strokeOpacity="0.7" fill="none" />
              <path d="M40,100 C70,82 105,92 140,80" stroke="#E2BF75" strokeWidth="1" strokeOpacity="0.5" fill="none" />
            </svg>
          </div>

          <CardHeader className="space-y-1 px-8 pt-7 pb-2 flex flex-col items-center">
            <div className="mb-2 w-full flex items-center justify-center">
              <MangoLogo priority className="w-56 max-w-[210px]" />
            </div>
            <CardTitle className="text-2xl font-bold tracking-tight text-center text-slate-900 mb-0.5">
              Daily Work Portal
            </CardTitle>
            <CardDescription className="text-center text-slate-700 text-xs font-semibold">
              Enter your credentials to access your account
            </CardDescription>
          </CardHeader>
          <CardContent className="px-8 pb-7 relative z-10">
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-slate-900" />
                  Email
                </Label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-600 pointer-events-none" />
                  <Input 
                    id="email" 
                    type="email" 
                    autoCapitalize="none"
                    autoCorrect="off"
                    placeholder="me@example.com"
                    {...register('email', {
                      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                        e.target.value = e.target.value.toLowerCase();
                      }
                    })}
                    className="pl-10 h-11 text-sm bg-white/30 border-white/50 focus:bg-white/60 text-slate-900 placeholder:text-slate-600 rounded-xl focus-visible:ring-2 focus-visible:ring-[#1B3629]"
                  />
                </div>
                {errors.email && <p className="text-xs text-rose-600 font-medium">{errors.email.message as string}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password" className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-slate-900" />
                  Password
                </Label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-600 pointer-events-none" />
                  <Input 
                    id="password" 
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    {...register('password')}
                    className="pl-10 pr-10 h-11 text-sm bg-white/30 border-white/50 focus:bg-white/60 text-slate-900 placeholder:text-slate-600 rounded-xl focus-visible:ring-2 focus-visible:ring-[#1B3629]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-0 top-0 h-11 w-11 flex items-center justify-center text-slate-700 hover:text-slate-950 transition-colors focus:outline-hidden cursor-pointer"
                    title={showPassword ? 'Hide password' : 'Show password'}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4 text-slate-700" />
                    ) : (
                      <Eye className="h-4 w-4 text-slate-700" />
                    )}
                  </button>
                </div>
                {errors.password && <p className="text-xs text-rose-600 font-medium">{errors.password.message as string}</p>}
              </div>
              
              {error && (
                <div className="p-3 bg-red-100/90 text-red-800 text-xs rounded-xl border border-red-300 font-medium">
                  {error}
                </div>
              )}
              
              <Button 
                type="submit" 
                className="w-full bg-[#1B3629] hover:bg-[#12241C] text-white h-11 text-sm font-semibold rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 mt-4 cursor-pointer"
                disabled={loading}
              >
                {loading ? 'Signing in...' : (
                  <>
                    Sign In
                    <ArrowRight className="h-4 w-4 stroke-[2.5]" />
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Right Side: Quick Login Profiles */}
        <Card className="w-full flex-1 shadow-2xl border border-white/50 bg-white/20 backdrop-blur-xl rounded-3xl overflow-hidden flex flex-col justify-between ring-0">
          <div className="p-6 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-[#EAB308] text-white flex items-center justify-center shadow-xs">
                <Zap className="h-4 w-4 fill-white text-white" />
              </div>
              <h3 className="font-bold text-lg text-slate-900">
                Quick Access Profiles
              </h3>
            </div>
            <p className="text-xs text-slate-700 mt-1 font-semibold">One-click login for development and testing</p>
          </div>
          
          <div className="p-6 pt-1 overflow-y-auto max-h-[500px]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {users.map((user) => (
                <button
                  key={user.id}
                  onClick={() => handleQuickLogin(user.email)}
                  type="button"
                  className="flex flex-col text-left p-4 rounded-2xl border border-white/40 bg-white/30 hover:bg-white/50 hover:border-amber-400/80 hover:shadow-md transition-all group cursor-pointer backdrop-blur-md"
                >
                  <div className="w-8 h-8 rounded-full bg-blue-100/90 text-blue-700 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                    <User className="h-4 w-4" />
                  </div>
                  
                  <div className="w-full">
                    <h4 className="font-bold text-slate-950 text-sm truncate">{user.name}</h4>
                    <p className="text-[11px] text-slate-700 truncate mb-2.5 font-medium">{user.email}</p>
                    <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border w-fit ${getRoleColor(user.role?.name)}`}>
                      {user.role?.name?.replace('_', ' ')}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="px-6 py-3 bg-white/20 border-t border-white/30 flex items-center justify-between text-[11px] text-slate-700 font-semibold">
            <span>Mango Tree Portal v2.0</span>
            <span>Secured Access</span>
          </div>
        </Card>

      </div>
    </div>
  );
}
