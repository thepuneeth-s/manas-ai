import { Suspense } from 'react';
import { AuthScreen } from '@/components/auth/AuthScreen';

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-white/70">Loading sign up...</div>}>
      <AuthScreen mode="signup" />
    </Suspense>
  );
}
